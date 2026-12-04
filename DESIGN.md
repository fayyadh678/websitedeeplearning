# SeatScan design

## Brief

Build a local-first dashboard for testing the `jarak_all/1` Roboflow model on uploaded coffee-shop videos. The audience is the project team and academic evaluators. The MVP accepts MP4 videos, samples frames, sends them to Roboflow from the Python backend, and displays detections and an explicitly labeled occupancy estimate.

## Concept

Idea: A quiet monitoring desk that turns a video into a readable seat report.
Metaphor: A coffee-shop shift log.
Signature: A video upload or consented camera feed becomes a sequence of timestamped inspection frames.
Emotion: Calm, precise, and trustworthy.
Motion verb: Frames settle into the report.
Screenshot: A sampled frame beside a compact occupied/available count.
Anchor: The uploaded `jarak_all` dataset detects only Kursi and Orang.

## System

- Palette: charcoal `#171916`, paper `#F4F3ED`, muted `#6D7168`, line `#D8D9D0`, signal green `#B7E16A`, warm white `#FFFFFF`.
- Type: system sans-serif for readable dashboard text; system monospace for timestamps and model metadata. No third-party font requests.
- Grid: 12-column desktop grid, 24px gutter, single-column mobile layout.
- Shape: 12px corners for panels; pill only for status.
- Motion: short opacity and translate transitions; disabled when reduced motion is requested.
- Sections: compact top navigation, split upload-and-summary workspace, then a timestamped detection gallery.

## Assumptions

- Backend runs on the same computer as the web app.
- Camera mode asks for browser permission and sends a sampled frame about every five seconds while active.
- Roboflow inference uses `jarak_all/1`, with classes Kursi and Orang.
- Videos are MP4, at most 100 MB and 10 minutes.
- The model returns object detections, not seat occupancy labels. Occupancy shown by this MVP is a spatial-overlap estimate, not validated ground truth.
- MVP previews sampled annotated frames; it does not render a full annotated output video or persist uploaded videos.

## Genericness check

Use a shift-log metaphor and timestamped frame trail instead of a generic analytics landing page. No fabricated model-accuracy claims.
