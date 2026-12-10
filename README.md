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

The API key stays server-side in the root `.env`; the Python API and Next.js WebRTC proxy read it there. Image/video samples are sent to Roboflow Serverless. Camera mode uses the Roboflow WebRTC workflow through a same-origin Next.js proxy, so the key is not sent to the browser. The browser asks for camera permission only after the user starts camera mode, and audio is never requested. Never add `.env` to source control or expose the key through a `NEXT_PUBLIC_` variable.

## MVP limits

- JPG, PNG, or WebP image uploads up to 8 MB; MP4 video uploads up to 100 MB and 10 minutes.
- Video uploads sample one frame every 5–30 seconds, with a maximum of 60 frames per video.
- Live camera uses WebRTC and requests the workflow's `predictions` data output.
- Roboflow returns Kursi and Orang object detections. Occupied/available counts use bounding-box overlap and are estimates, not model labels or validated occupancy accuracy.
- The web app shows annotated sample frames, not a complete annotated video.
- The dataset ZIP contains training data, not model weights. Inference uses the hosted model ID `jarak_all/1`.
