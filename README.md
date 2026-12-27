# Conveyor Sentinel AI: Autonomous Industrial Conveyor Belt Inspection System

[![Python Version](https://img.shields.io/badge/python-3.10%20%7C%203.11-blue.svg)](https://www.python.org/)
[![Framework](https://img.shields.io/badge/RT--DETR-Ultralytics-green.svg)](https://docs.ultralytics.com/models/rtdetr/)
[![Computer Vision](https://img.shields.io/badge/OpenCV-Computer%20Vision-red.svg)](https://opencv.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

An end-to-end industrial computer vision and deep learning monitoring system for real-time defect detection on conveyor belts. Conveyor Sentinel identifies punctures, holes, longitudinal tears, cracks, and foreign objects while reporting live operational telemetry and safety metrics through an interactive web dashboard.

---

## Key Features

- **Multi-Defect AI Detection**:
  - **Holes & Punctures** (Through-belt aperture detection with 5mm–500mm estimation)
  - **Cracks & Longitudinal Tears** (Fissure tracing and splice rip warnings)
  - **Foreign Objects** (Debris, rocks, metal scrap, tools)
- **Hybrid AI Engine**:
  - **Primary**: Real-time **RT-DETR** (`rtdetr-l.pt` / `weights/rtdetr_best.pt`) transformer object detector (NMS-free) with automatic legacy `.pt` checkpoint fallback.
  - **Offline / Browser**: In-browser **ONNX** (`onnxruntime-web`) inference via `assets/models/best.onnx`, plus an 8×6 local-grid OpenCV/Canvas optical fallback when no model is loaded.
- **Real-Time Sentinel Dashboard**:
  - **Clear Demo vs. Real Camera Modes**: Separated **Demo Simulation** (with physical defect models & fault injection) from **Live Webcam**, **Live RT-DETR Camera** (USB/RTSP), and **Upload Media** (photo/video inspection).
  - **5-Point Safety Health Checklist** (Operating Tension, Belt Thickness, Surface Cracks, Splice Breaks, Holes) & Dual HUD gauges.
  - **Control-Room Dark Theme**, **Belt Width (`mm`) Calibration**, **Belt Corridor ROI Mask**, **Click-to-Zoom** defect inspection, and **PWA** installability.
  - **Unified Defect & Event Log**: Auto-captured defect thumbnails, **Shift History**, and **CSV Export** (`/export.csv` + offline CSV).
- **Model Training Pipelines**:
  - Built-in synthetic conveyor generator for balanced dataset creation (300 labeled samples).
  - User image pipeline with automated augmentation (flips, contrast, luminance shifts, blur) for rapid transfer learning.

---

## System Architecture

```text
[ Industrial Belt / Camera / RTSP Feed ]
               │
               ▼
   [ ConveyorDetector (RT-DETR + OpenCV Fallback) ]
               │
               ├──────────────────────────┬──────────────────────────┐
               ▼                          ▼                          ▼
   [ MJPEG Stream (/stream) ]   [ SSE Telemetry (/events) ]   [ History & CSV (/history, /export.csv) ]
               │                          │                          │
               └──────────────────────────┴──────────────────────────┘
                                          ▼
                       [ Conveyor Sentinel Web Dashboard ]
                   (5-Point Checklist, HUD, Dark Theme & PWA)
```

---

## Installation

### 1. Prerequisites
- Python 3.10 or 3.11
- Webcam (or built-in camera)

### 2. Clone the Repository
```bash
git clone https://github.com/DhigveerrajuG/Autonomous-Industrial-Conveyor-Belt-Inspection-System.git
cd Autonomous-Industrial-Conveyor-Belt-Inspection-System
```

### 3. Install Dependencies
```bash
pip install -r requirements.txt
```
### 4. (Optional) Run with Docker

If you'd rather skip installing Python, OpenCV, and PyTorch manually, you can run the whole thing in a container:

```bash
docker compose up --build
```

Open your browser at: **`http://localhost:8000/`**

> **Note:** Live webcam capture isn't available inside the container on macOS/Windows (Docker doesn't have access to host camera devices). The app automatically falls back to a synthetic conveyor feed. For real webcam access, run natively per the steps above, or on Linux pass `--device=/dev/video0` to Docker.
---

## Quick Start

### Launch the Complete Dashboard & AI Server
Run the batch file:
```bat
run_live_sentinel_ai.bat
```
Or start via command line:
```bash
python yolo_sentinel_server.py
```
Open your browser at: **`http://localhost:8000/`**

### Standalone Webcam Detection
To inspect defects directly through an OpenCV window:
```bat
run_webcam_detection.bat
```

---

## Model Training

### Option A: Retrain with Synthetic Data
Generates 300 synthetic damaged belt images with labels, runs 35 epochs of RT-DETR transfer learning, and exports weights to `weights/rtdetr_best.pt`:
```bat
train_new_model.bat
```
Or run:
```bash
python train_perfect_conveyor_model.py
```

### Option B: Train with Custom Photos
1. Place your photos into the appropriate folders under `user_images/`:
   - `user_images/holes/`
   - `user_images/foreign_objects/`
   - `user_images/clean/`
2. Run the training script:
```bat
train_with_my_images.bat
```
Or run:
```bash
python train_from_user_images.py
```
The trained weights will automatically export to `weights/rtdetr_best.pt`.

### Option C: Export to ONNX for Offline Browser Inference
```bash
python export_onnx_model.py
```
This exports `weights/rtdetr_best.pt` (or `rtdetr-l.pt`) to `assets/models/best.onnx` for `onnxruntime-web` inference directly in the browser.

---

## HTTP API Endpoints

| Endpoint | Method | Content-Type | Description |
| :--- | :---: | :--- | :--- |
| `/` | `GET` | `text/html` | Serves the interactive Sentinel dashboard |
| `/telemetry` | `GET` | `application/json` | Real-time health score, detections, FPS, and dynamic params (`conf`, `min_mm`, `belt_width_mm`, `roi`, `cam`) |
| `/events` | `GET` | `text/event-stream` | Server-Sent Events stream pushing real-time telemetry updates |
| `/stream` | `GET` | `multipart/x-mixed-replace` | Real-time processed MJPEG video stream with HUD overlays |
| `/analyze` | `POST` | `application/json` | Runs RT-DETR/Optical CV inference on an uploaded base64 image |
| `/history` | `GET` | `application/json` | Returns persisted defect history entries |
| `/export.csv` | `GET` | `text/csv` | Downloads the logged defect history as a CSV shift report |
| `/snapshots/<file>` | `GET` | `image/jpeg` | Serves auto-captured defect thumbnails |

---

## Repository Structure

```text
├── weights/
│   ├── rtdetr_best.pt               # Fine-tuned RT-DETR defect detection weights
│   └── best.pt                      # Legacy checkpoint fallback
├── assets/
│   ├── css/dashboard.css            # Responsive & dark-theme stylesheet
│   └── js/
│       ├── belt-assets.js           # Extracted conveyor visual assets
│       ├── yolo-onnx.js             # In-browser RT-DETR / ONNX inference runner
│       └── dashboard.js             # Dashboard telemetry, simulation & CV logic
├── user_images/                     # Custom dataset directory
├── conveyor-sentinel-dashboard.html # Modular Sentinel monitoring dashboard
├── yolo_sentinel_server.py          # Multi-threaded HTTP, SSE & MJPEG AI server
├── export_onnx_model.py             # Exports RT-DETR weights to assets/models/best.onnx
├── train_perfect_conveyor_model.py  # Synthetic data generator & RT-DETR trainer
├── train_from_user_images.py        # Custom image augmentor & RT-DETR trainer
├── create_user_labels.py            # Ground-truth label builder
├── verify_annotations.py            # Annotation visual verification overlay tool
├── Dockerfile & docker-compose.yml  # One-command containerized deployment
├── manifest.json & sw.js            # PWA manifest and Network-First service worker
├── run_live_sentinel_ai.bat         # 1-click launcher for server & dashboard
├── run_webcam_detection.bat         # 1-click launcher for webcam RT-DETR detection
├── train_new_model.bat              # 1-click launcher for synthetic retraining
├── train_with_my_images.bat         # 1-click launcher for custom training
├── requirements.txt                 # Python package requirements
└── LICENSE                          # MIT License
```

---

## 🤝 Contributors & Acknowledgements

This project is built and maintained through the collaboration of human engineering and AI pair programming:

| Contributor | Role | Focus Areas |
| :--- | :--- | :--- |
| **[Dhigveerraju Gadde](https://github.com/DhigveerrajuG)** | 👤 Project Creator & Lead Developer | Project Architecture, YOLO Training, Server, Testing & Governance |
| **[Antigravity](https://deepmind.google/)** (Google DeepMind) | 🤖 AI Pair Programmer | Architecture, Real-Time Telemetry Pipeline, UI/UX & Documentation |

For full details, roles, and contribution guidelines, see [CONTRIBUTORS.md](CONTRIBUTORS.md).

---

## 🛡️ Community Standards & Governance

We are committed to maintaining a welcoming, secure, and robust open-source project. Please review our community governance documents:
- **[Code of Conduct](CODE_OF_CONDUCT.md)**: Standards of behavior and enforcement guidelines (Contributor Covenant v2.1).
- **[Contributing Guidelines](CONTRIBUTING.md)**: How to set up your environment, write features, and submit PRs.
- **[Security Policy](SECURITY.md)**: Supported versions and confidential security vulnerability reporting procedures.
- **[Support Guide](SUPPORT.md)**: Where and how to get help, search existing issues, or ask questions.

---

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
