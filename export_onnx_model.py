"""
Export trained YOLOv8 weights (weights/best.pt) to ONNX (assets/models/best.onnx)
for offline in-browser inference via onnxruntime-web.
"""

import os
import shutil
from ultralytics import YOLO

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PT_PATH = os.path.join(BASE_DIR, "weights", "best.pt")
if not os.path.exists(PT_PATH):
    PT_PATH = os.path.join(BASE_DIR, "yolov8n.pt")

OUT_DIR = os.path.join(BASE_DIR, "assets", "models")
OUT_PATH = os.path.join(OUT_DIR, "best.onnx")

def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    print(f"[Export] Loading model: {PT_PATH}")
    model = YOLO(PT_PATH)
    exported = model.export(format="onnx", imgsz=640, opset=12, simplify=True)
    if exported and os.path.exists(exported):
        shutil.move(exported, OUT_PATH)
        print(f"[Export] Saved browser-ready ONNX model to: {OUT_PATH}")
    else:
        print("[Export] Warning: Export did not produce an output file.")

if __name__ == "__main__":
    main()
