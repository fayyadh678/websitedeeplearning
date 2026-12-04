# SeatScan

Local-first video dashboard for testing the Roboflow `jarak_all/1` object-detection model.

## Run locally on Windows

1. Create the Python environment and install backend packages:

   ```powershell
   py -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   ```

2. Copy `.env.example` to `.env` and add the Roboflow key:

   ```env
   ROBOFLOW_API_KEY=your_private_key
   ```

3. Start the backend from the project root:

   ```powershell
   .\.venv\Scripts\python.exe -m uvicorn api.main:app --reload --port 8000
   ```

4. In a second terminal, start the web app:

   ```powershell
   cd web
   npm.cmd install --ignore-scripts
   npm.cmd run dev
   ```

5. Open <http://localhost:3000>.

The API key stays in the local Python backend. The backend sends sampled video frames to Roboflow Serverless; the original video is removed after the request. Camera mode sends one JPEG frame about every 5 seconds while active. The browser asks for camera permission only after the user starts camera mode, and audio is never requested. Never add `.env` to source control or expose the key through a `NEXT_PUBLIC_` variable.

## MVP limits

- MP4 only, maximum 100 MB and 10 minutes.
- Samples one frame every 5–30 seconds, with a maximum of 60 frames per video.
- Camera mode runs at a roughly five-second sampling interval, subject to Roboflow response time and account rate limits; it is not full-frame-rate inference.
- Roboflow returns Kursi and Orang object detections. Occupied/available counts use bounding-box overlap and are estimates, not model labels or validated occupancy accuracy.
- The web app shows annotated sample frames, not a complete annotated video.
- The dataset ZIP contains training data, not model weights. Inference uses the hosted model ID `jarak_all/1`.
