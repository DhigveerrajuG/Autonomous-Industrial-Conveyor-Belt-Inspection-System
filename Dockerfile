FROM python:3.11-slim

# Print logs immediately instead of buffering them
ENV PYTHONUNBUFFERED=1

# OpenCV needs these system libraries or it will fail to import
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Avoid the "config directory not writable" warning on startup
RUN mkdir -p /root/.config/Ultralytics

# Install Python dependencies first so this layer is cached
# and doesn't reinstall on every code change
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Now copy the rest of the project (code, weights, etc.)
COPY . .

EXPOSE 8000

CMD ["python", "yolo_sentinel_server.py"]