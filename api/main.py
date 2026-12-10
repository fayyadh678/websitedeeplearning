import base64
import os
import tempfile
from pathlib import Path

import cv2
import numpy as np
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from inference_sdk import InferenceConfiguration, InferenceHTTPClient

load_dotenv()

MODEL_ID = "jarak_all/1"
MAX_BYTES = 100 * 1024 * 1024
MAX_FRAME_BYTES = 8 * 1024 * 1024
MAX_DURATION_SECONDS = 10 * 60
MAX_SAMPLED_FRAMES = 60
SAMPLE_INTERVAL_SECONDS = 10

app = FastAPI(title="SeatScan inference API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["POST", "GET"],
    allow_headers=["*"],
)


def get_client() -> InferenceHTTPClient:
    api_key = os.getenv("ROBOFLOW_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="ROBOFLOW_API_KEY belum diatur. Isi file .env di folder proyek.",
        )
    return InferenceHTTPClient(
        api_url="https://serverless.roboflow.com",
        api_key=api_key,
    ).configure(
        InferenceConfiguration(api_key_transport="header")
    )


def summarize_predictions(predictions: list[dict]) -> dict:
    chairs = []
    people = []
    for prediction in predictions:
        x, y = prediction["x"], prediction["y"]
        width, height = prediction["width"], prediction["height"]
        box = (x - width / 2, y - height / 2, x + width / 2, y + height / 2)
        label = str(prediction.get("class", "")).casefold()
        if label in {"kursi", "chair"}:
            chairs.append((box, prediction))
        elif label in {"orang", "person"}:
            people.append((box, prediction))

    occupied = 0
    for (cx1, cy1, cx2, cy2), _ in chairs:
        chair_area = max(1.0, (cx2 - cx1) * (cy2 - cy1))
        if any(
            max(0.0, min(cx2, px2) - max(cx1, px1))
            * max(0.0, min(cy2, py2) - max(cy1, py1))
            / chair_area
            >= 0.12
            for (px1, py1, px2, py2), _ in people
        ):
            occupied += 1

    return {
        "chairs": len(chairs),
        "people": len(people),
        "occupied_estimate": occupied,
        "available_estimate": max(0, len(chairs) - occupied),
    }


def infer_and_annotate(client: InferenceHTTPClient, frame: np.ndarray) -> dict:
    with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as image_file:
        image_path = Path(image_file.name)
    try:
        cv2.imwrite(str(image_path), frame)
        result = client.infer(str(image_path), model_id=MODEL_ID)
    finally:
        image_path.unlink(missing_ok=True)

    predictions = result.get("predictions", [])
    summary = summarize_predictions(predictions)
    for prediction in predictions:
        x, y = prediction["x"], prediction["y"]
        box_width, box_height = prediction["width"], prediction["height"]
        x1, y1 = int(x - box_width / 2), int(y - box_height / 2)
        x2, y2 = int(x + box_width / 2), int(y + box_height / 2)
        label = str(prediction.get("class", "objek"))
        confidence = float(prediction.get("confidence", 0))
        color = (181, 225, 106) if label.casefold() in {"kursi", "chair"} else (110, 196, 255)
        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
        cv2.putText(
            frame,
            f"{label} {confidence:.0%}",
            (max(0, x1), max(22, y1 - 8)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            color,
            2,
        )

    encoded_ok, encoded = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 78])
    return {
        "image": base64.b64encode(encoded).decode("ascii") if encoded_ok else "",
        "summary": summary,
        "detections": len(predictions),
    }


async def save_upload(upload: UploadFile, destination: Path) -> int:
    size = 0
    with destination.open("wb") as output:
        while chunk := await upload.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_BYTES:
                destination.unlink(missing_ok=True)
                raise HTTPException(status_code=413, detail="Ukuran video maksimal 100 MB.")
            output.write(chunk)
    return size


@app.get("/api/health")
def health():
    return {"status": "ok", "model": MODEL_ID}


async def infer_uploaded_image(image: UploadFile):
    if image.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        await image.close()
        raise HTTPException(status_code=415, detail="Gunakan gambar JPG, PNG, atau WebP.")
    raw = await image.read(MAX_FRAME_BYTES + 1)
    await image.close()
    if len(raw) > MAX_FRAME_BYTES:
        raise HTTPException(status_code=413, detail="Ukuran gambar maksimal 8 MB.")
    decoded = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_COLOR)
    if decoded is None:
        raise HTTPException(status_code=400, detail="Gambar tidak dapat dibaca.")
    client = get_client()
    try:
        return await run_in_threadpool(infer_and_annotate, client, decoded)
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Inferensi Roboflow gagal. Periksa koneksi, API key, dan konfigurasi model.",
        ) from exc


@app.post("/api/infer-image")
async def infer_image_endpoint(image: UploadFile = File(...)):
    return await infer_uploaded_image(image)


@app.post("/api/infer-frame")
async def infer_frame_endpoint(frame: UploadFile = File(...)):
    return await infer_uploaded_image(frame)


@app.post("/api/analyze")
async def analyze_video(
    video: UploadFile = File(...),
    sample_interval: int = Form(SAMPLE_INTERVAL_SECONDS),
):
    if Path(video.filename or "").suffix.casefold() != ".mp4":
        raise HTTPException(status_code=415, detail="Gunakan video MP4.")
    if sample_interval < 5 or sample_interval > 30:
        raise HTTPException(status_code=422, detail="Interval sampel harus 5–30 detik.")

    client = get_client()
    temp_path = None
    capture = None
    try:
        with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as temp:
            temp_path = Path(temp.name)
        size = await save_upload(video, temp_path)
        capture = cv2.VideoCapture(str(temp_path))
        if not capture.isOpened():
            raise HTTPException(status_code=400, detail="Video tidak dapat dibaca.")

        fps = capture.get(cv2.CAP_PROP_FPS)
        frame_count = capture.get(cv2.CAP_PROP_FRAME_COUNT)
        duration = frame_count / fps if fps and frame_count else 0
        if duration <= 0 or duration > MAX_DURATION_SECONDS:
            capture.release()
            raise HTTPException(status_code=422, detail="Durasi video harus di bawah 10 menit.")

        interval = max(sample_interval, int(duration / MAX_SAMPLED_FRAMES) + 1)
        timestamps = list(range(0, int(duration), interval))[:MAX_SAMPLED_FRAMES]
        frames = []
        totals = {"chairs": 0, "people": 0, "occupied_estimate": 0, "available_estimate": 0}

        for timestamp in timestamps:
            capture.set(cv2.CAP_PROP_POS_MSEC, timestamp * 1000)
            ok, frame = capture.read()
            if not ok:
                continue
            result = await run_in_threadpool(infer_and_annotate, client, frame)
            summary = result["summary"]
            for key in totals:
                totals[key] += summary[key]
            if result["image"]:
                frames.append({
                    "timestamp": timestamp,
                    "image": result["image"],
                    "summary": summary,
                    "detections": result["detections"],
                })

        capture.release()
        if not frames:
            raise HTTPException(status_code=422, detail="Tidak ada frame yang berhasil dianalisis.")

        count = len(frames)
        average = {key: round(value / count, 1) for key, value in totals.items()}
        return {
            "filename": Path(video.filename or "video.mp4").name,
            "duration_seconds": round(duration, 1),
            "size_bytes": size,
            "sample_interval_seconds": interval,
            "model": MODEL_ID,
            "frames": frames,
            "average": average,
            "note": "Estimasi okupansi memakai overlap bounding box Kursi/Orang; bukan label okupansi langsung dari model.",
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="Inferensi Roboflow gagal. Periksa koneksi, API key, dan konfigurasi model.",
        ) from exc
    finally:
        if capture:
            capture.release()
        if temp_path:
            temp_path.unlink(missing_ok=True)
        await video.close()
