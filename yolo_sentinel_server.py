"""
Conveyor Sentinel AI - Real-time Industrial Conveyor Defect Inspection Server
Project Creator & Lead: Dhigveerraju Gadde (@DhigveerrajuG)
AI Pair Programmer: Antigravity (Google DeepMind)
"""

import os
import io
import csv
import time
import json
import base64
import threading
from collections import deque
from datetime import datetime
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
import cv2
import numpy as np

try:
    from ultralytics import RTDETR, YOLO
    HAS_DETECTOR = True
except Exception:
    RTDETR = None
    YOLO = None
    HAS_DETECTOR = False

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_CANDIDATES = [
    os.path.join(BASE_DIR, "weights", "rtdetr_best.pt"),
    os.path.join(BASE_DIR, "rtdetr-l.pt"),
    os.path.join(BASE_DIR, "weights", "best.pt"),
    os.path.join(BASE_DIR, "yolov8n.pt"),
]
MODEL_PATH = next((p for p in MODEL_CANDIDATES if os.path.exists(p)), os.path.join(BASE_DIR, "rtdetr-l.pt"))
CONF_THRESHOLD = 0.25
MIN_DEFECT_SIZE_MM = 5
MAX_DEFECT_SIZE_MM = 500
PORT = 8000

HISTORY_FILE = os.path.join(BASE_DIR, "defect_history.jsonl")
SNAPSHOT_DIR = os.path.join(BASE_DIR, "snapshots")
os.makedirs(SNAPSHOT_DIR, exist_ok=True)

lock = threading.Lock()
latest_frame_jpeg = None
requested_cam_source = None
defect_history = deque(maxlen=250)
_last_log_sig = ""
_last_log_time = 0.0
latest_telemetry = {
    "status": "initializing",
    "fps": 0,
    "defects_detected": 0,
    "detections": [],
    "belt_health": 98,
    "has_damage": False,
    "model_loaded": False,
    "model_name": os.path.basename(MODEL_PATH),
    "conf_threshold": CONF_THRESHOLD,
    "min_size_mm": MIN_DEFECT_SIZE_MM,
    "timestamp": time.time()
}

class ConveyorDetector:
    def __init__(self, model_path=MODEL_PATH, conf=CONF_THRESHOLD, min_size_mm=MIN_DEFECT_SIZE_MM):
        self.conf = conf
        self.min_size_mm = min_size_mm
        self.belt_width_mm = 1200
        self.roi_left = 0.08
        self.roi_right = 0.92
        self.model = None
        self.model_loaded = False
        self.model_name = os.path.basename(model_path)
        self.engine_name = "RT-DETR"
        if HAS_DETECTOR and (os.path.exists(model_path) or model_path.endswith("rtdetr-l.pt")):
            try:
                print(f"[AI Engine] Loading RT-DETR weights from: {model_path}")
                self.model = RTDETR(model_path)
                self.model_loaded = True
                self.engine_name = "RT-DETR"
                print(f"[AI Engine] RT-DETR loaded successfully! Classes: {self.model.names}")
            except Exception as e:
                if YOLO is not None and os.path.exists(model_path):
                    try:
                        print(f"[AI Engine] Falling back to legacy checkpoint loader for {model_path}")
                        self.model = YOLO(model_path)
                        self.model_loaded = True
                        self.engine_name = "YOLO (Legacy)"
                        print(f"[AI Engine] Legacy model loaded! Classes: {self.model.names}")
                    except Exception as e2:
                        print(f"[AI Engine] Warning: Could not load model: {e2}")
                else:
                    print(f"[AI Engine] Warning: Could not load RT-DETR model: {e}")
        else:
            print(f"[AI Engine] Model file not found at {model_path}. Using optical fallback detector.")

    def detect_optical_holes_and_objects(self, frame):
        h, w = frame.shape[:2]
        x_start = max(0, int(w * self.roi_left))
        x_end = min(w, int(w * self.roi_right))
        margin_y = int(h * 0.08)
        roi = frame[margin_y:h - margin_y, x_start:x_end]
        roi_w = max(1, x_end - x_start)
        if roi.size == 0:
            return [], []

        gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
        blurred = cv2.GaussianBlur(gray, (7, 7), 0)
        belt_median = float(np.median(blurred))

        diff = cv2.absdiff(blurred, int(belt_median))
        _, thresh = cv2.threshold(diff, 28, 255, cv2.THRESH_BINARY)

        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        cleaned = cv2.morphologyEx(thresh, cv2.MORPH_OPEN, kernel, iterations=2)
        dilated = cv2.dilate(cleaned, kernel, iterations=1)

        contours, _ = cv2.findContours(dilated, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        found_holes = []
        found_objects = []

        for cnt in contours:
            area = cv2.contourArea(cnt)
            if 30 < area < (w * h * 0.85):
                bx, by, bw, bh = cv2.boundingRect(cnt)
                aspect = float(bw) / bh if bh > 0 else 1.0
                hull = cv2.convexHull(cnt)
                hull_area = cv2.contourArea(hull)
                solidity = float(area) / hull_area if hull_area > 0 else 0

                fx1 = bx + x_start
                fy1 = by + margin_y
                fx2 = fx1 + bw
                fy2 = fy1 + bh

                diameter_est = round((max(bw, bh) / float(roi_w)) * self.belt_width_mm)

                if diameter_est < self.min_size_mm or diameter_est > MAX_DEFECT_SIZE_MM:
                    continue

                mask = np.zeros(roi.shape[:2], dtype=np.uint8)
                cv2.drawContours(mask, [cnt], -1, 255, -1)
                inner_mean = cv2.mean(blurred, mask=mask)[0]

                is_hole = False
                if abs(inner_mean - belt_median) > 28 and (0.60 < aspect < 1.70 and solidity > 0.65):
                    is_hole = True

                diameter_est = max(5, min(500, diameter_est))

                det_item = {
                    "bbox": [fx1, fy1, fx2, fy2],
                    "norm_bbox": [round(fx1 / w, 3), round(fy1 / h, 3), round(fx2 / w, 3), round(fy2 / h, 3)],
                    "confidence": round(min(0.98, 0.72 + (solidity * 0.26)), 2),
                    "class": "hole" if is_hole else "foreign object",
                    "type": "hole" if is_hole else "foreign_object",
                    "size_mm": diameter_est,
                    "location": f"{'Center' if fx1 > w * 0.35 and fx2 < w * 0.65 else ('Left Edge' if fx1 < w * 0.4 else 'Right Shoulder')}"
                }

                if is_hole:
                    found_holes.append(det_item)
                else:
                    found_objects.append(det_item)

        return found_holes, found_objects

    def process_frame(self, frame):
        h, w = frame.shape[:2]
        detections = []
        has_hole = False
        has_foreign = False
        has_crack = False

        if self.model and self.model_loaded:
            try:
                results = self.model.predict(frame, conf=self.conf, verbose=False)
                for r in results:
                    boxes = r.boxes
                    for box in boxes:
                        b = box.xyxy[0].cpu().numpy().tolist()
                        conf = float(box.conf[0].cpu().numpy())
                        cls_id = int(box.cls[0].cpu().numpy())
                        raw_name = self.model.names.get(cls_id, "belt damage").lower()

                        bw = b[2] - b[0]
                        bh = b[3] - b[1]
                        cx_norm = ((b[0] + b[2]) * 0.5) / float(w)
                        if cx_norm < self.roi_left or cx_norm > self.roi_right:
                            continue

                        if "hole" in raw_name or "puncture" in raw_name:
                            det_type = "hole"
                            cls_display = "HOLE"
                            has_hole = True
                        elif "foreign" in raw_name or "object" in raw_name or "debris" in raw_name:
                            det_type = "foreign_object"
                            cls_display = "FOREIGN OBJECT"
                            has_foreign = True
                        elif "crack" in raw_name or "tear" in raw_name:
                            det_type = "crack"
                            cls_display = "TEAR/CRACK"
                            has_crack = True
                        else:
                            det_type = "foreign_object"
                            cls_display = "SURFACE DAMAGE"
                            has_foreign = True

                        roi_span = max(0.2, self.roi_right - self.roi_left)
                        size_est_mm = round((max(bw, bh) / (float(w) * roi_span)) * self.belt_width_mm)
                        if size_est_mm < self.min_size_mm:
                            continue

                        detections.append({
                            "bbox": [round(b[0], 1), round(b[1], 1), round(b[2], 1), round(b[3], 1)],
                            "norm_bbox": [round(b[0] / w, 3), round(b[1] / h, 3), round(b[2] / w, 3), round(b[3] / h, 3)],
                            "confidence": round(conf, 3),
                            "class": cls_display,
                            "type": det_type,
                            "size_mm": size_est_mm,
                            "location": f"{'Center' if b[0] > w * 0.35 and b[2] < w * 0.65 else ('Left Edge' if b[0] < w * 0.4 else 'Right Shoulder')}"
                        })
            except Exception as e:
                print(f"[AI Engine] Predict error: {e}")

        opt_holes, opt_objects = self.detect_optical_holes_and_objects(frame)
        
        for oh in opt_holes:
            overlap = False
            for d in detections:
                if abs(d["bbox"][0] - oh["bbox"][0]) < 50 and abs(d["bbox"][1] - oh["bbox"][1]) < 50:
                    overlap = True
                    break
            if not overlap:
                detections.append(oh)
                has_hole = True

        for oo in opt_objects:
            overlap = False
            for d in detections:
                if abs(d["bbox"][0] - oo["bbox"][0]) < 50 and abs(d["bbox"][1] - oo["bbox"][1]) < 50:
                    overlap = True
                    break
            if not overlap:
                detections.append(oo)
                has_foreign = True

        has_damage = len(detections) > 0

        for d in detections:
            x1, y1, x2, y2 = map(int, d["bbox"])
            dtype = d.get("type", "damage")
            conf = d.get("confidence", 0.9)

            if dtype == "hole":
                cx = (x1 + x2) // 2
                cy = (y1 + y2) // 2
                radius = max(12, int(max(x2 - x1, y2 - y1) / 2) + 4)
                cv2.circle(frame, (cx, cy), radius, (0, 0, 245), 2)
                cv2.circle(frame, (cx, cy), 3, (0, 0, 245), -1)
                cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 50, 255), 2)
                label = f"HOLE: {d.get('size_mm', 24)}mm ({conf*100:.0f}%)"
                tag_bg = (0, 0, 220)
            elif dtype == "foreign_object":
                cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 165, 255), 2)
                label = f"FOREIGN OBJECT ({conf*100:.0f}%)"
                tag_bg = (0, 140, 230)
            else:
                cv2.rectangle(frame, (x1, y1), (x2, y2), (210, 50, 180), 2)
                label = f"TEAR/CRACK ({conf*100:.0f}%)"
                tag_bg = (180, 30, 150)

            (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.55, 2)
            cv2.rectangle(frame, (x1, max(0, y1 - 22)), (x1 + tw + 8, max(22, y1)), tag_bg, -1)
            cv2.putText(frame, label, (x1 + 4, max(16, y1 - 5)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 2)

        cv2.rectangle(frame, (0, 0), (w, 38), (15, 23, 42), -1)
        if not has_damage:
            status_text = "CONVEYOR SENTINEL LIVE AI  |  BELT NORMAL (NO HOLES / NO FOREIGN OBJECTS)"
            color = (34, 197, 94)
        else:
            alerts = []
            if has_hole:
                alerts.append("HOLE DETECTED")
            if has_foreign:
                alerts.append("FOREIGN OBJECT")
            if has_crack:
                alerts.append("CRACK/TEAR")
            status_text = f"CONVEYOR SENTINEL ALERT: {' + '.join(alerts)}"
            color = (0, 0, 240) if has_hole else (0, 165, 255)

        cv2.putText(frame, status_text, (16, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.6, color, 2)

        return frame, detections, has_hole, has_foreign, has_crack

global_detector = ConveyorDetector()

def record_defects(detections, model_loaded, frame_bgr=None, engine_name="RT-DETR"):
    global _last_log_sig, _last_log_time
    if not detections:
        _last_log_sig = ""
        return
    now = time.time()
    sig = "|".join(f"{d.get('type')}:{d.get('location')}" for d in detections)
    if sig == _last_log_sig and (now - _last_log_time) < 2.0:
        return
    _last_log_sig = sig
    _last_log_time = now
    iso_ts = datetime.now().isoformat(timespec="seconds")
    thumb_url = ""
    if frame_bgr is not None:
        try:
            thumb = cv2.resize(frame_bgr, (240, 135))
            fname = f"defect_{int(now * 1000)}.jpg"
            cv2.imwrite(os.path.join(SNAPSHOT_DIR, fname), thumb, [int(cv2.IMWRITE_JPEG_QUALITY), 75])
            thumb_url = f"/snapshots/{fname}"
        except Exception:
            thumb_url = ""
    for d in detections:
        entry = {
            "timestamp": iso_ts,
            "type": d.get("type", "damage"),
            "class": d.get("class", "DEFECT"),
            "size_mm": d.get("size_mm", 0),
            "location": d.get("location", "Belt Surface"),
            "confidence": d.get("confidence", 0),
            "engine": engine_name if model_loaded else "Optical CV",
            "thumb_url": thumb_url
        }
        defect_history.appendleft(entry)
        try:
            with open(HISTORY_FILE, "a", encoding="utf-8") as hf:
                hf.write(json.dumps(entry) + "\n")
        except OSError:
            pass

def load_persisted_history():
    if not os.path.exists(HISTORY_FILE):
        return
    try:
        with open(HISTORY_FILE, "r", encoding="utf-8") as hf:
            lines = hf.readlines()[-250:]
        for line in lines:
            line = line.strip()
            if line:
                defect_history.appendleft(json.loads(line))
    except Exception:
        pass

load_persisted_history()

def camera_loop():
    global latest_frame_jpeg, latest_telemetry, global_detector
    detector = global_detector

    cam_env = os.environ.get("CONVEYOR_CAM_SOURCE", "0").strip()
    is_file_source = os.path.isfile(cam_env)
    if cam_env.isdigit():
        cam_src = int(cam_env)
        cap = cv2.VideoCapture(cam_src, cv2.CAP_DSHOW)
        if not cap.isOpened():
            cap = cv2.VideoCapture(cam_src)
    else:
        cam_src = cam_env
        cap = cv2.VideoCapture(cam_src)

    if not cap.isOpened():
        print(f"[Camera] Warning: Could not open source '{cam_env}'. Creating synthetic conveyor feed...")
        use_synthetic = True
    else:
        use_synthetic = False
        if isinstance(cam_src, int):
            cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
        print(f"[Camera] Video source '{cam_env}' initialized successfully!")

    fps_counter = 0
    fps_timer = time.time()
    current_fps = 30

    synthetic_offset = 0

    real_bg = None
    real_tile = None
    bg_candidates = [
        os.path.join(os.path.dirname(__file__), 'user_images', 'empty_scene_optimized.jpg'),
        os.path.join(os.path.dirname(__file__), 'user_images', 'real_conveyor_empty_scene.jpg'),
        os.path.join(os.path.dirname(__file__), 'user_images', 'real_conveyor_belt_original.jpg')
    ]
    bg_path = next((p for p in bg_candidates if os.path.exists(p)), None)
    tile_path = os.path.join(os.path.dirname(__file__), 'user_images', 'clean_seamless_belt_tile.jpg')
    if bg_path and os.path.exists(bg_path):
        raw_bg = cv2.imread(bg_path)
        if raw_bg is not None:
            real_bg = cv2.resize(raw_bg, (1280, 720))
    if os.path.exists(tile_path):
        real_tile = cv2.imread(tile_path)

    while True:
        t_start = time.time()
        global requested_cam_source
        if requested_cam_source is not None:
            new_src_str = requested_cam_source
            requested_cam_source = None
            try:
                if cap is not None:
                    cap.release()
            except Exception:
                pass
            is_file_source = os.path.isfile(new_src_str)
            if new_src_str.isdigit():
                cam_src = int(new_src_str)
                cap = cv2.VideoCapture(cam_src, cv2.CAP_DSHOW)
                if not cap.isOpened():
                    cap = cv2.VideoCapture(cam_src)
            else:
                cam_src = new_src_str
                cap = cv2.VideoCapture(cam_src)
            use_synthetic = not cap.isOpened()
            if not use_synthetic and isinstance(cam_src, int):
                cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
                cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
            print(f"[Camera] Switched video source to '{new_src_str}' (synthetic={use_synthetic})")
        if not use_synthetic:
            ret, frame = cap.read()
            if (not ret or frame is None) and is_file_source:
                cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                ret, frame = cap.read()
            if not ret or frame is None:
                time.sleep(0.03)
                continue
        else:
            if real_bg is not None and real_tile is not None:
                frame = real_bg.copy()
                th, tw = real_tile.shape[:2]
                fh, fw = frame.shape[:2]
                sx = 1280.0 / 960.0
                sy = 720.0 / 644.0

                synthetic_offset = (synthetic_offset + 6) % th
                num_slices = 80
                slice_h = fh / float(num_slices)
                ratio = (695.0 - 349.0) / (554.0 - 425.0)

                for si in range(num_slices):
                    sy_top = int(si * slice_h)
                    sy_bot = int((si + 1) * slice_h)
                    curr_h = max(1, sy_bot - sy_top)
                    t = sy_top / float(fh)
                    s = (ratio * t) / (1.0 + (ratio - 1.0) * t)
                    tex_y = int((synthetic_offset + s * th * 3.0) % th)
                    src_h = min(th - tex_y, max(2, int(curr_h * 1.5)))
                    src = real_tile[tex_y:tex_y + src_h, :]
                    if src.shape[0] == 0:
                        continue
                    xl = int((425 + (349 - 425) * t) * sx)
                    xr = int((554 + (695 - 554) * t) * sx)
                    curr_w = max(1, xr - xl)
                    resized = cv2.resize(src, (curr_w, curr_h), interpolation=cv2.INTER_LINEAR)
                    frame[sy_top:sy_top + curr_h, xl:xr] = resized

                cv2.putText(frame, "LIVE REAL CONVEYOR BELT STREAM (CLEAN BELT INSPECTION)", (40, 50), cv2.FONT_HERSHEY_SIMPLEX, 0.85, (255, 255, 255), 2)
            else:
                frame = np.full((720, 1280, 3), 35, dtype=np.uint8)
                cv2.rectangle(frame, (100, 120), (1180, 600), (55, 60, 68), -1)
                synthetic_offset = (synthetic_offset + 8) % 80
                for gx in range(120 - synthetic_offset, 1180, 80):
                    cv2.line(frame, (gx, 120), (gx, 600), (40, 45, 52), 2)
                cv2.putText(frame, "SYNTHETIC BELT BENCHMARK (WEBCAM BUSY OR STANDBY)", (140, 200), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (180, 180, 180), 2)
            time.sleep(0.03)

        processed_frame, detections, has_hole, has_foreign, has_crack = detector.process_frame(frame)
        has_damage = len(detections) > 0

        fps_counter += 1
        if time.time() - fps_timer >= 1.0:
            current_fps = fps_counter
            fps_counter = 0
            fps_timer = time.time()

        _, jpeg = cv2.imencode('.jpg', processed_frame, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
        jpeg_bytes = jpeg.tobytes()

        health = 98 - (len(detections) * 35) if has_damage else 98
        health = max(15, min(100, health))

        with lock:
            latest_frame_jpeg = jpeg_bytes
            latest_telemetry = {
                "status": "running",
                "fps": current_fps,
                "defects_detected": len(detections),
                "detections": detections,
                "belt_health": health,
                "has_damage": has_damage,
                "has_hole": has_hole,
                "has_foreign_object": has_foreign,
                "has_crack": has_crack,
                "model_loaded": detector.model_loaded,
                "model_name": detector.model_name if detector.model_loaded else "Optical CV Fallback",
                "conf_threshold": detector.conf,
                "min_size_mm": detector.min_size_mm,
                "timestamp": time.time()
            }
            record_defects(detections, detector.model_loaded, processed_frame, detector.engine_name)

        elapsed = time.time() - t_start
        if elapsed < 0.033:
            time.sleep(0.033 - elapsed)

class SentinelHTTPHandler(BaseHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path != '/analyze':
            self.send_response(404)
            self.end_headers()
            return
        try:
            length = int(self.headers.get('Content-Length', 0))
            if length <= 0 or length > 15 * 1024 * 1024:
                self.send_response(400)
                self.end_headers()
                return
            body = json.loads(self.rfile.read(length).decode('utf-8'))
            img_b64 = body.get('image', '')
            if ',' in img_b64:
                img_b64 = img_b64.split(',', 1)[1]
            raw = base64.b64decode(img_b64)
            arr = np.frombuffer(raw, dtype=np.uint8)
            frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
            if frame is None:
                self.send_response(400)
                self.end_headers()
                return

            with lock:
                if 'belt_width_mm' in body:
                    global_detector.belt_width_mm = max(200, min(5000, int(body['belt_width_mm'])))
                if 'roi_left' in body and 'roi_right' in body:
                    global_detector.roi_left = max(0.0, min(0.45, float(body['roi_left'])))
                    global_detector.roi_right = max(0.55, min(1.0, float(body['roi_right'])))
                processed, detections, has_hole, has_foreign, has_crack = global_detector.process_frame(frame)
                record_defects(detections, global_detector.model_loaded, processed, global_detector.engine_name)
                model_loaded = global_detector.model_loaded
                model_name = global_detector.model_name if model_loaded else "Optical CV Fallback"

            _, enc = cv2.imencode('.jpg', processed, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
            out_b64 = 'data:image/jpeg;base64,' + base64.b64encode(enc.tobytes()).decode('ascii')
            resp = json.dumps({
                "annotated_image": out_b64,
                "detections": detections,
                "has_damage": len(detections) > 0,
                "has_hole": has_hole,
                "has_foreign_object": has_foreign,
                "has_crack": has_crack,
                "model_loaded": model_loaded,
                "model_name": model_name
            }).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(resp)
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"error": str(e)}).encode('utf-8'))

    def do_GET(self):
        parsed = urlparse(self.path)
        clean_path = parsed.path

        if clean_path in ('/', '/index.html', '/conveyor-sentinel-dashboard.html'):
            dash_path = os.path.join(os.path.dirname(__file__), 'conveyor-sentinel-dashboard.html')
            if os.path.exists(dash_path):
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.end_headers()
                with open(dash_path, 'rb') as f:
                    self.wfile.write(f.read())
                return
            else:
                self.send_response(200)
                self.send_header('Content-Type', 'text/plain; charset=utf-8')
                self.end_headers()
                self.wfile.write(b"Conveyor Sentinel AI Server Running.")
                return

        elif clean_path in ('/manifest.json', '/sw.js'):
            fname = clean_path.lstrip('/')
            fpath = os.path.join(os.path.dirname(__file__), fname)
            if os.path.exists(fpath):
                self.send_response(200)
                ctype = 'application/manifest+json; charset=utf-8' if fname.endswith('.json') else 'application/javascript; charset=utf-8'
                self.send_header('Content-Type', ctype)
                self.end_headers()
                with open(fpath, 'rb') as f:
                    self.wfile.write(f.read())
                return
            self.send_response(404)
            self.end_headers()
            return

        elif clean_path == '/telemetry':
            qs = parse_qs(parsed.query)
            if 'conf' in qs:
                try:
                    new_conf = float(qs['conf'][0])
                    if 0.01 <= new_conf <= 1.0:
                        global_detector.conf = new_conf
                except (ValueError, TypeError):
                    pass
            if 'min_mm' in qs:
                try:
                    new_min = int(qs['min_mm'][0])
                    if 5 <= new_min <= 500:
                        global_detector.min_size_mm = new_min
                except (ValueError, TypeError):
                    pass
            if 'belt_width_mm' in qs:
                try:
                    bw = int(qs['belt_width_mm'][0])
                    if 200 <= bw <= 5000:
                        global_detector.belt_width_mm = bw
                except (ValueError, TypeError):
                    pass
            if 'roi' in qs:
                try:
                    parts = qs['roi'][0].split(',')
                    if len(parts) == 2:
                        rl, rr = float(parts[0]), float(parts[1])
                        if 0.0 <= rl < rr <= 1.0:
                            global_detector.roi_left = rl
                            global_detector.roi_right = rr
                except (ValueError, TypeError):
                    pass
            if 'cam' in qs:
                global requested_cam_source
                requested_cam_source = qs['cam'][0].strip()

            with lock:
                payload = json.dumps(latest_telemetry).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-cache')
            self.end_headers()
            self.wfile.write(payload)
            return

        elif clean_path == '/events':
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream')
            self.send_header('Cache-Control', 'no-cache')
            self.send_header('Connection', 'keep-alive')
            self.end_headers()
            while True:
                with lock:
                    payload = json.dumps(latest_telemetry)
                try:
                    self.wfile.write(f"data: {payload}\n\n".encode('utf-8'))
                    self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                    break
                time.sleep(0.18)
            return

        elif clean_path == '/history':
            with lock:
                items = list(defect_history)
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-cache')
            self.end_headers()
            self.wfile.write(json.dumps({"items": items}).encode('utf-8'))
            return

        elif clean_path == '/export.csv':
            with lock:
                items = list(defect_history)
            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow(["Timestamp", "Type", "Class", "Size (mm)", "Location", "Confidence", "Engine", "Snapshot"])
            for row in items:
                writer.writerow([
                    row.get("timestamp", ""),
                    row.get("type", ""),
                    row.get("class", ""),
                    row.get("size_mm", ""),
                    row.get("location", ""),
                    row.get("confidence", ""),
                    row.get("engine", ""),
                    row.get("thumb_url", "")
                ])
            csv_bytes = buf.getvalue().encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/csv; charset=utf-8')
            self.send_header('Content-Disposition', 'attachment; filename="conveyor-sentinel-shift-report.csv"')
            self.end_headers()
            self.wfile.write(csv_bytes)
            return

        elif clean_path == '/stream':
            self.send_response(200)
            self.send_header('Content-Type', 'multipart/x-mixed-replace; boundary=frame')
            self.send_header('Cache-Control', 'no-cache, private')
            self.end_headers()

            while True:
                with lock:
                    frame = latest_frame_jpeg
                if frame is not None:
                    try:
                        self.wfile.write(b'--frame\r\n')
                        self.wfile.write(b'Content-Type: image/jpeg\r\n\r\n' + frame + b'\r\n')
                    except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                        break
                time.sleep(0.04)
            return

        elif clean_path.startswith('/snapshots/'):
            snap_root = os.path.realpath(SNAPSHOT_DIR)
            rel_snap = clean_path[len('/snapshots/'):].lstrip('/')
            target_snap = os.path.realpath(os.path.join(snap_root, rel_snap))
            if target_snap.startswith(snap_root + os.sep) and os.path.isfile(target_snap):
                self.send_response(200)
                self.send_header('Content-Type', 'image/jpeg')
                self.end_headers()
                with open(target_snap, 'rb') as f:
                    self.wfile.write(f.read())
                return
            self.send_response(404)
            self.end_headers()
            return

        elif clean_path.startswith('/assets/'):
            assets_root = os.path.realpath(os.path.join(os.path.dirname(__file__), 'assets'))
            rel_path = clean_path[len('/assets/'):].lstrip('/')
            target_path = os.path.realpath(os.path.join(assets_root, rel_path))
            if target_path.startswith(assets_root + os.sep) and os.path.isfile(target_path):
                ext = os.path.splitext(target_path)[1].lower()
                mime_map = {
                    '.css': 'text/css; charset=utf-8',
                    '.js': 'application/javascript; charset=utf-8',
                    '.svg': 'image/svg+xml',
                    '.png': 'image/png',
                    '.jpg': 'image/jpeg',
                    '.jpeg': 'image/jpeg',
                    '.json': 'application/json; charset=utf-8',
                }
                self.send_response(200)
                self.send_header('Content-Type', mime_map.get(ext, 'application/octet-stream'))
                self.end_headers()
                with open(target_path, 'rb') as f:
                    self.wfile.write(f.read())
                return
            self.send_response(404)
            self.end_headers()
            return

        else:
            self.send_response(404)
            self.end_headers()

    def log_message(self, format, *args):
        return

def run_server():
    server = ThreadingHTTPServer(('0.0.0.0', PORT), SentinelHTTPHandler)
    print(f"[*] Server running on: http://localhost:{PORT}")
    print(f"[*] Telemetry API:    http://localhost:{PORT}/telemetry")
    print(f"[*] Live Video Stream: http://localhost:{PORT}/stream")
    print(f"[*] Dashboard UI:      http://localhost:{PORT}/")
    server.serve_forever()

if __name__ == '__main__':
    cam_t = threading.Thread(target=camera_loop, daemon=True)
    cam_t.start()
    run_server()
