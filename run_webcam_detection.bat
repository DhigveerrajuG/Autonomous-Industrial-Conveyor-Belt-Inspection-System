@echo off
cd /d "%~dp0"
title Conveyor Sentinel RT-DETR Webcam Detection
where python >nul 2>&1 && python -m ultralytics predict model="rtdetr-l.pt" source=0 conf=0.25 show=True || "%LocalAppData%\Programs\Python\Python311\python.exe" -m ultralytics predict model="rtdetr-l.pt" source=0 conf=0.25 show=True
pause
