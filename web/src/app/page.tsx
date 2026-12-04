"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import styles from "./page.module.css";

type FrameResult = {
  timestamp: number;
  image: string;
  summary: {
    chairs: number;
    people: number;
    occupied_estimate: number;
    available_estimate: number;
  };
  detections: number;
};

type Analysis = {
  filename: string;
  duration_seconds: number;
  size_bytes: number;
  sample_interval_seconds: number;
  model: string;
  frames: FrameResult[];
  average: FrameResult["summary"];
  note: string;
};

type CameraResult = {
  image: string;
  summary: FrameResult["summary"];
  detections: number;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";
const MAX_SIZE = 100 * 1024 * 1024;
const MAX_DURATION = 10 * 60;

function formatTime(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(
    seconds % 60,
  ).padStart(2, "0")}`;
}

function formatSize(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [interval, setSampleInterval] = useState("10");
  const [mode, setMode] = useState<"video" | "camera">("video");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [cameraResult, setCameraResult] = useState<CameraResult | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraTimerRef = useRef<number | null>(null);
  const cameraBusyRef = useRef(false);

  useEffect(() => {
    if (!videoUrl) return;
    return () => URL.revokeObjectURL(videoUrl);
  }, [videoUrl]);

  useEffect(() => () => {
    if (cameraTimerRef.current) clearInterval(cameraTimerRef.current);
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function captureCameraFrame() {
    const video = cameraVideoRef.current;
    if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight || cameraBusyRef.current) return;
    cameraBusyRef.current = true;
    setCameraBusy(true);
    try {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 640 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Gagal mengambil frame kamera.")), "image/jpeg", 0.72);
      });
      const form = new FormData();
      form.append("frame", blob, "camera-frame.jpg");
      const response = await fetch(`${API_URL}/api/infer-frame`, { method: "POST", body: form });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail ?? "Inferensi kamera gagal.");
      setCameraResult(body as CameraResult);
      setCameraError("");
    } catch (reason) {
      setCameraError(reason instanceof Error ? reason.message : "Inferensi kamera gagal.");
    } finally {
      cameraBusyRef.current = false;
      setCameraBusy(false);
    }
  }

  async function startCamera() {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Browser ini tidak mendukung akses kamera. Gunakan localhost atau HTTPS.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        audio: false,
      });
      cameraStreamRef.current = stream;
      setCameraActive(true);
      if (cameraVideoRef.current) {
        cameraVideoRef.current.srcObject = stream;
        await cameraVideoRef.current.play();
      }
      void captureCameraFrame();
      cameraTimerRef.current = window.setInterval(() => void captureCameraFrame(), 5000);
    } catch {
      setCameraError("Kamera tidak dapat dibuka. Izinkan akses kamera di browser lalu coba lagi.");
    }
  }

  function stopCamera() {
    if (cameraTimerRef.current) clearInterval(cameraTimerRef.current);
    cameraTimerRef.current = null;
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    if (cameraVideoRef.current) cameraVideoRef.current.srcObject = null;
    setCameraActive(false);
    setCameraBusy(false);
    cameraBusyRef.current = false;
  }

  function chooseFile(nextFile?: File) {
    setError("");
    setAnalysis(null);
    setCameraResult(null);
    if (!nextFile) return;
    if (!nextFile.name.toLowerCase().endsWith(".mp4")) {
      setFile(null);
      setVideoUrl("");
      setError("Pilih berkas video MP4.");
      return;
    }
    if (nextFile.size > MAX_SIZE) {
      setFile(null);
      setVideoUrl("");
      setError("Ukuran video melebihi batas 100 MB.");
      return;
    }
    setVideoUrl(URL.createObjectURL(nextFile));
    setFile(nextFile);
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    chooseFile(event.target.files?.[0]);
    event.target.value = "";
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    chooseFile(event.dataTransfer.files[0]);
  }

  async function analyze() {
    if (!file) return;
    setBusy(true);
    setError("");
    setAnalysis(null);
    setCameraResult(null);
    const form = new FormData();
    form.append("video", file);
    form.append("sample_interval", interval);

    try {
      const response = await fetch(`${API_URL}/api/analyze`, {
        method: "POST",
        body: form,
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.detail ?? "Analisis gagal.");
      setAnalysis(body as Analysis);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Tidak dapat terhubung ke backend lokal.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.shell}>
      <a className={styles.skipLink} href="#main">Lewati ke konten</a>
      <header className={styles.topbar}>
        <Link className={styles.brand} href="/" aria-label="SeatScan, beranda">
          <span className={styles.brandMark} aria-hidden="true">S</span>
          <span>seat<span>scan</span></span>
        </Link>
        <div className={styles.topMeta}>
          <span className={styles.liveDot} />
          <span>LOCAL WORKSPACE</span>
          <span className={styles.metaDivider} />
          <span>MODEL <b>JARAK_ALL / 1</b></span>
        </div>
        <a className={styles.docsLink} href="#cara-kerja">Cara kerja <span aria-hidden="true">↘</span></a>
      </header>

      <main id="main" className={styles.main}>
        <section className={styles.intro}>
          <div>
            <p className={styles.kicker}><span>01</span> VIDEO INSPECTION</p>
            <h1>See the room.<br /><em>Count the seats.</em></h1>
            <p className={styles.lede}>
              Unggah rekaman atau gunakan kamera. SeatScan memeriksa frame, mendeteksi kursi dan orang, lalu merangkum estimasi okupansi.
            </p>
          </div>
          <div className={styles.introStamp} aria-label="Model detection classes: Kursi and Orang">
            <span className={styles.stampIcon} aria-hidden="true">
              <svg viewBox="0 0 48 48" fill="none"><path d="M14 25V13a4 4 0 0 1 8 0v11m0-7a4 4 0 0 1 8 0v8m0-5a4 4 0 0 1 8 0v9c0 8-5 13-13 13h-4c-5 0-8-2-11-6l-4-6a4 4 0 0 1 6-5l2 2V25Z" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </span>
            <span>OBJECT MODEL</span>
            <strong>Kursi <i>·</i> Orang</strong>
            <small>Roboflow Serverless</small>
          </div>
        </section>

        <section className={styles.workspace} aria-label="Unggah video dan hasil analisis">
          <div className={styles.uploadPanel}>
            <div className={styles.panelHeading}>
              <div><span className={styles.step}>A</span><h2>Analisis area</h2></div>
              <span className={styles.optional}>VIDEO / KAMERA</span>
            </div>

            <div className={styles.modeTabs} aria-label="Pilih sumber analisis">
              <button type="button" aria-pressed={mode === "video"} onClick={() => { if (cameraActive) stopCamera(); setCameraResult(null); setMode("video"); }}>Unggah video</button>
              <button type="button" aria-pressed={mode === "camera"} onClick={() => { setFile(null); setVideoUrl(""); setAnalysis(null); setMode("camera"); }}>Kamera realtime</button>
            </div>

            {mode === "video" && !file ? (
              <label
                className={styles.dropzone}
                onDragOver={(event) => event.preventDefault()}
                onDrop={onDrop}
                htmlFor="video-input"
              >
                <input id="video-input" type="file" accept="video/mp4,.mp4" onChange={onFileChange} />
                <span className={styles.uploadIcon} aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </span>
                <strong>Tarik video ke sini</strong>
                <span>atau <u>pilih dari perangkat</u></span>
                <small>MP4 · Maks. 100 MB · Maks. 10 menit</small>
              </label>
            ) : mode === "video" ? (
              <div className={styles.selectedFile}>
                <video src={videoUrl} controls preload="metadata" width="640" height="360" aria-label="Pratinjau video yang dipilih" onLoadedMetadata={(event) => {
                  if (event.currentTarget.duration > MAX_DURATION) {
                    setError("Durasi video maksimal 10 menit.");
                    setFile(null);
                    setVideoUrl("");
                  }
                }} />
                <div className={styles.fileRow}>
                  <span className={styles.fileGlyph} aria-hidden="true">MP4</span>
                  <span className={styles.fileName}>{file?.name}<small>{formatSize(file?.size ?? 0)} · Video lokal</small></span>
                  <button className={styles.removeFile} type="button" onClick={() => { setFile(null); setVideoUrl(""); setAnalysis(null); }} aria-label="Hapus video">×</button>
                </div>
                <label className={styles.intervalLabel} htmlFor="interval">
                  Jarak sampel
                  <span>
                    <select id="interval" value={interval} onChange={(event) => setSampleInterval(event.target.value)} disabled={busy}>
                      <option value="5">5 detik</option>
                      <option value="10">10 detik</option>
                      <option value="15">15 detik</option>
                      <option value="30">30 detik</option>
                    </select>
                  </span>
                </label>
                <button className={styles.analyzeButton} type="button" onClick={analyze} disabled={busy}>
                  {busy ? <>Menganalisis video <span className={styles.buttonSpinner} /></> : <>Mulai analisis <span aria-hidden="true">↗</span></>}
                </button>
              </div>
            ) : (
              <div className={styles.cameraPanel}>
                <div className={styles.cameraView}>
                  <video ref={cameraVideoRef} autoPlay playsInline muted aria-label="Pratinjau kamera langsung" />
                  {!cameraActive && <div className={styles.cameraPlaceholder}><span aria-hidden="true">⌁</span><strong>Kamera belum aktif</strong><p>Kamera hanya dibuka setelah kamu menekan tombol mulai.</p></div>}
                  {cameraActive && <span className={styles.cameraLive}><i />LIVE</span>}
                </div>
                <p className={styles.cameraPrivacy}>Kamera meminta izin browser. Satu frame dikirim ke Roboflow tiap ±5 detik untuk inferensi. Audio tidak diakses.</p>
                <button className={cameraActive ? styles.stopButton : styles.analyzeButton} type="button" onClick={cameraActive ? stopCamera : startCamera}>
                  {cameraActive ? "Hentikan kamera" : "Izinkan & mulai kamera"}
                  {cameraBusy && <span className={styles.buttonSpinner} />}
                </button>
                {cameraError && <p className={styles.error} role="alert">{cameraError}</p>}
                {cameraBusy && <p className={styles.cameraStatus} role="status">Memeriksa frame kamera ke model…</p>}
              </div>
            )}

            {error && <p className={styles.error} role="alert">{error}</p>}
            {busy && (
              <div className={styles.progressState} role="status" aria-live="polite">
                <progress aria-label="Analisis video sedang berjalan" />
                <span>Frame dikirim ke model. Video panjang perlu waktu lebih lama.</span>
              </div>
            )}
            {mode === "video" && !file && <p className={styles.privacyNote}><span aria-hidden="true">⌁</span> Sampel frame dikirim ke Roboflow. Video asli dihapus setelah analisis.</p>}
          </div>

          <aside className={styles.summaryPanel} aria-labelledby="summary-title">
            <div className={styles.panelHeading}>
              <div><span className={styles.step}>B</span><h2 id="summary-title">Ringkasan</h2></div>
              <span className={`${styles.statusBadge} ${analysis || cameraResult ? styles.statusDone : ""}`}><span />{analysis ? "SELESAI" : cameraActive ? "LIVE" : busy ? "PROSES" : "MENUNGGU"}</span>
            </div>
            {analysis ? (
              <>
                <div className={styles.statsGrid}>
                  <Stat label="Kursi terdeteksi" value={analysis.average.chairs} suffix="/ frame" />
                  <Stat label="Orang terdeteksi" value={analysis.average.people} suffix="/ frame" />
                  <Stat label="Estimasi terisi" value={analysis.average.occupied_estimate} suffix="/ frame" />
                  <Stat label="Estimasi tersedia" value={analysis.average.available_estimate} suffix="/ frame" />
                </div>
                <div className={styles.resultMeta}>
                  <div><span>VIDEO</span><strong>{analysis.filename}</strong></div>
                  <div><span>DURASI</span><strong>{formatTime(Math.round(analysis.duration_seconds))}</strong></div>
                  <div><span>SAMPEL</span><strong>{analysis.frames.length} frame · tiap {analysis.sample_interval_seconds} dtk</strong></div>
                  <div><span>MODEL</span><strong>{analysis.model}</strong></div>
                </div>
                <p className={styles.disclaimer}>{analysis.note}</p>
              </>
            ) : cameraResult ? (
              <>
                <div className={styles.cameraResultImage}>
                  <Image src={`data:image/jpeg;base64,${cameraResult.image}`} alt={`Hasil deteksi kamera, ${cameraResult.detections} objek`} fill sizes="(max-width: 760px) 100vw, 40vw" unoptimized />
                  <span className={styles.cameraLive}><i />HASIL TERBARU</span>
                </div>
                <div className={styles.statsGrid}>
                  <Stat label="Kursi terdeteksi" value={cameraResult.summary.chairs} suffix="/ frame" />
                  <Stat label="Orang terdeteksi" value={cameraResult.summary.people} suffix="/ frame" />
                  <Stat label="Indikasi terisi" value={cameraResult.summary.occupied_estimate} suffix="/ frame" />
                  <Stat label="Indikasi tersedia" value={cameraResult.summary.available_estimate} suffix="/ frame" />
                </div>
                <p className={styles.disclaimer}>Hasil dari frame terakhir. Okupansi diperkirakan dari overlap bounding box.</p>
              </>
            ) : (
              <div className={styles.emptySummary}>
                <div className={styles.emptyGraphic} aria-hidden="true">
                  <span className={styles.emptySeat}><i /><i /></span>
                  <span className={styles.emptyPerson}><i /><i /></span>
                  <span className={styles.scanLine} />
                </div>
                <strong>{busy ? "Sedang membaca frame" : "Hasil muncul di sini"}</strong>
                <p>{busy ? "Mengirim sampel video ke model Roboflow." : "Pilih video untuk melihat deteksi dan estimasi ketersediaan kursi."}</p>
                <div className={styles.classLegend}><span><i className={styles.chairDot} /> Kursi</span><span><i className={styles.personDot} /> Orang</span></div>
              </div>
            )}
          </aside>
        </section>

        {analysis && (
          <section className={styles.framesSection} aria-labelledby="frames-title">
            <div className={styles.framesHeader}>
              <div><p className={styles.kicker}><span>02</span> SAMPLE REVIEW</p><h2 id="frames-title">Frame yang diperiksa</h2></div>
              <p>{analysis.frames.length} sampel <span aria-hidden="true">·</span> interval {analysis.sample_interval_seconds} detik</p>
            </div>
            <div className={styles.framesGrid}>
              {analysis.frames.map((frame, index) => (
                <article className={styles.frameCard} key={`${frame.timestamp}-${index}`}>
                  <div className={styles.frameImage}>
                    {/* API returns annotated JPEG previews as base64. */}
                    <Image src={`data:image/jpeg;base64,${frame.image}`} alt={`Frame video pada ${formatTime(frame.timestamp)} dengan ${frame.detections} deteksi`} fill sizes="(max-width: 760px) 50vw, 33vw" unoptimized />
                    <span className={styles.frameTime}>{formatTime(frame.timestamp)}</span>
                  </div>
                  <div className={styles.frameDetails}>
                    <span>{frame.summary.chairs} kursi</span>
                    <span>{frame.summary.people} orang</span>
                    <span className={styles.frameOccupied}>{frame.summary.occupied_estimate} indikasi terisi</span>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        <section className={styles.howSection} id="cara-kerja">
          <div><p className={styles.kicker}><span>03</span> PIPELINE</p><h2>Frame in.<br /><em>Insight out.</em></h2></div>
          <ol className={styles.steps}>
            <li><span>01</span><div><strong>Unggah video</strong><p>MP4 dikirim ke backend lokal, bukan langsung dari browser ke Roboflow.</p></div></li>
            <li><span>02</span><div><strong>Ambil sampel</strong><p>Backend memilih frame sesuai interval dan mengirimkannya ke model.</p></div></li>
            <li><span>03</span><div><strong>Kamera near-realtime</strong><p>Browser mengirim satu frame tiap lima detik selama kamera aktif.</p></div></li>
          </ol>
        </section>
      </main>

      <footer className={styles.footer}>
        <span>SEATSCAN <i>·</i> LOCAL PROTOTYPE</span>
        <span>Model mendeteksi objek. Status okupansi tetap estimasi.</span>
      </footer>
    </div>
  );
}

function Stat({ label, value, suffix }: { label: string; value: number; suffix: string }) {
  return <div className={styles.stat}><span>{label}</span><strong>{value}</strong><small>{suffix}</small></div>;
}
