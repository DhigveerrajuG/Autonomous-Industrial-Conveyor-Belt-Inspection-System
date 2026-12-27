        let streamViewMode = 'gantry'; // 'gantry' | 'closeup'
        const realBeltBgImg = new Image();
        realBeltBgImg.src = REAL_BELT_BG_B64;
        const realBeltTileImg = new Image();
        realBeltTileImg.src = REAL_BELT_TILE_B64;

        const $ = id => document.getElementById(id);
        const API_BASE = (window.location.protocol && window.location.protocol.startsWith('http'))
            ? window.location.origin
            : 'http://localhost:8000';
        let chart = null, currentStream = null, activeSource = 'sim';
        let simAnimId = null, overlayAnimId = null, logicTimer = null, cvTimer = null;
        let yoloEventSource = null;
        let isRunning = true;
        let soundEnabled = false;
        let alarmAcknowledged = false;
        let audioCtx = null;

        const REQUIRED_MIN_THICKNESS = 12.0;
        const MIN_SAFE_TENSION = 190.0;
        const MAX_SAFE_TENSION = 290.0;

        let LOOP_LENGTH = 2400.0;
        let beltMeter = 100.0;
        let beltSpeed = 4.0;
        let panX = 0;
        let panY = 0;

        let activeFlaws = {
            hole: null,
            crack: null,
            break: null,
            lowThick: null,
            tension: null,
            foreign: null
        };

        let lastReportedDefectSignature = '';
        let healthSamples = [];

        let currentImageScale = 1.0;
        let currentSensitivity = 25;
        let currentMinSizeFilter = 5;
        let beltWidthMm = 1200;
        let roiLeft = 0.08;
        let roiRight = 0.92;
        let onnxBusy = false;

        const ICONS = {
            check: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>',
            warn: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
            alert: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>',
            soundOn: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>',
            soundOff: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>',
            moon: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>',
            sun: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>',
            hole: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="4"></circle></svg>',
            crack: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>',
            breakIcon: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.84 12.25l1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71"></path><path d="M5.17 11.75l-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71"></path></svg>',
            thickness: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 6H3"></path><path d="M21 18H3"></path><path d="M12 6v12"></path></svg>',
            tension: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"></path><path d="M5 7h14"></path><path d="M3 14l2-7 2 7a2 2 0 0 1-4 0Z"></path><path d="M17 14l2-7 2 7a2 2 0 0 1-4 0Z"></path></svg>',
            foreign: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>'
        };

        let videoAnalyzeTimer = null;

        function applyMediaTransform() {
            const transformStr = `translate(${panX}px, ${panY}px) scale(${currentImageScale})`;
            ['simCanvas', 'webcamVideo', 'yoloStreamImg', 'uploadedPhotoImg', 'uploadedVideo'].forEach(id => {
                if ($(id)) $(id).style.transform = transformStr;
            });
        }

        function updateImageScale(scaleVal) {
            currentImageScale = scaleVal;
            if (scaleVal <= 1.0) {
                panX = 0;
                panY = 0;
            }
            if ($('cameraArea')) $('cameraArea').classList.toggle('pannable', scaleVal > 1.0);
            $('lblImgScale').textContent = `${Math.round(scaleVal * 100)}% (${scaleVal.toFixed(1)}x)`;
            if ($('lblSummaryScale')) $('lblSummaryScale').textContent = `${scaleVal.toFixed(1)}x`;
            applyMediaTransform();
        }

        if ($('cameraArea')) {
            let isDragging = false, startX = 0, startY = 0;
            $('cameraArea').addEventListener('pointerdown', (e) => {
                if (currentImageScale <= 1.0) return;
                isDragging = true;
                startX = e.clientX - panX;
                startY = e.clientY - panY;
            });
            window.addEventListener('pointermove', (e) => {
                if (!isDragging) return;
                panX = Math.max(-320, Math.min(320, e.clientX - startX));
                panY = Math.max(-220, Math.min(220, e.clientY - startY));
                applyMediaTransform();
            });
            window.addEventListener('pointerup', () => { isDragging = false; });
            $('cameraArea').addEventListener('dblclick', () => {
                if (currentImageScale !== 1.0 && $('btnZoom10')) $('btnZoom10').click();
            });
        }

        function setModelStatus(label, stateClass) {
            const badge = $('modelStatusBadge');
            if (!badge) return;
            badge.textContent = label;
            badge.className = `mono-badge ${stateClass || ''}`.trim();
        }

        $('imgScaleSlider').oninput = (e) => {
            const val = parseFloat(e.target.value) / 100;
            updateImageScale(val);
            document.querySelectorAll('.btn-pill-sm').forEach(b => b.classList.remove('active'));
        };

        const zoomMap = { btnZoom05: 0.5, btnZoom10: 1.0, btnZoom15: 1.5, btnZoom20: 2.0, btnZoom30: 3.0 };
        Object.keys(zoomMap).forEach(btnId => {
            $(btnId).onclick = () => {
                document.querySelectorAll('.btn-pill-sm').forEach(b => b.classList.remove('active'));
                $(btnId).classList.add('active');
                const scaleVal = zoomMap[btnId];
                $('imgScaleSlider').value = scaleVal * 100;
                updateImageScale(scaleVal);
                toast(`Image scale set to ${scaleVal}x (${scaleVal * 100}%).`);
            };
        });

        if ($('btnResetZoom')) {
            $('btnResetZoom').onclick = () => {
                $('btnZoom10').click();
            };
        }

        if ($('toggleSettingsBtn')) {
            $('toggleSettingsBtn').onclick = () => {
                const drawer = $('scannerDrawer');
                const isHidden = drawer.classList.toggle('hidden');
                $('toggleSettingsBtn').setAttribute('aria-expanded', String(!isHidden));
            };
        }

        if ($('toggleSimDrawerBtn')) {
            $('toggleSimDrawerBtn').onclick = () => {
                const row = $('simScenariosRow');
                const isHidden = row.classList.toggle('hidden');
                $('toggleSimDrawerBtn').setAttribute('aria-expanded', String(!isHidden));
                $('toggleSimDrawerBtn').textContent = isHidden ? 'Show Scenarios' : 'Hide Scenarios';
            };
        }

        $('damageSensSlider').oninput = (e) => {
            currentSensitivity = parseInt(e.target.value);
            $('lblDamageSens').textContent = currentSensitivity <= 10 ? `High Recall (${currentSensitivity}% Conf)` : (currentSensitivity <= 35 ? `High Accuracy (${currentSensitivity}% Conf)` : `Ultra Precision (${currentSensitivity}% Conf)`);
            if ($('lblSummarySens')) $('lblSummarySens').textContent = `${currentSensitivity}%`;
            if (activeSource === 'yolo') {
                fetch(`${API_BASE}/telemetry?conf=${(currentSensitivity / 100).toFixed(2)}`).catch(() => {});
            } else if (activeSource === 'photo' && $('uploadedPhotoImg') && $('modelStatusBadge')?.textContent === 'Offline Photo CV') {
                runOfflineOpticalInspection($('uploadedPhotoImg'), 'Offline CV');
            }
        };

        $('defectSizeFilter').oninput = (e) => {
            currentMinSizeFilter = parseInt(e.target.value);
            $('lblSizeFilter').textContent = `${currentMinSizeFilter}mm - 500mm (${Math.round(currentMinSizeFilter/10)}cm - 50cm)`;
            if ($('lblSummarySize')) $('lblSummarySize').textContent = `${currentMinSizeFilter}mm`;
            if ($('lblActiveRange')) $('lblActiveRange').textContent = `Active Filter: ${currentMinSizeFilter}mm - 500mm`;
            if (activeSource === 'yolo') {
                fetch(`${API_BASE}/telemetry?min_mm=${currentMinSizeFilter}`).catch(() => {});
            } else if (activeSource === 'photo' && $('uploadedPhotoImg') && $('modelStatusBadge')?.textContent === 'Offline Photo CV') {
                runOfflineOpticalInspection($('uploadedPhotoImg'), 'Offline CV');
            }
        };

        if ($('cfgBeltName')) {
            $('cfgBeltName').oninput = (e) => {
                if ($('lblBeltName')) $('lblBeltName').textContent = e.target.value.trim() || 'Conveyor Line';
            };
        }
        if ($('cfgBeltLength')) {
            $('cfgBeltLength').onchange = (e) => {
                const v = Math.max(50, Math.min(20000, parseFloat(e.target.value) || 2400));
                LOOP_LENGTH = v;
                beltMeter = Math.min(beltMeter, LOOP_LENGTH);
            };
        }
        if ($('cfgBeltSpeed')) {
            $('cfgBeltSpeed').oninput = (e) => {
                const v = Math.max(0.5, Math.min(15, parseFloat(e.target.value) || 4.0));
                beltSpeed = v;
                if ($('lblBeltSpeed')) $('lblBeltSpeed').textContent = `${v.toFixed(1)} m/s`;
            };
        }

        function syncCalibrationToServer() {
            if (activeSource === 'yolo') {
                fetch(`${API_BASE}/telemetry?belt_width_mm=${beltWidthMm}&roi=${roiLeft.toFixed(2)},${roiRight.toFixed(2)}`).catch(() => {});
            } else if (activeSource === 'photo' && $('uploadedPhotoImg') && $('modelStatusBadge')?.textContent === 'Offline Photo CV') {
                runOfflineOpticalInspection($('uploadedPhotoImg'), 'Offline CV');
            }
        }

        if ($('cfgBeltWidthMm')) {
            $('cfgBeltWidthMm').oninput = (e) => {
                beltWidthMm = Math.max(300, Math.min(3200, parseInt(e.target.value) || 1200));
                syncCalibrationToServer();
            };
        }
        if ($('cfgRoiLeft')) {
            $('cfgRoiLeft').oninput = (e) => {
                const pct = Math.max(0, Math.min(45, parseInt(e.target.value) || 0));
                roiLeft = pct / 100;
                syncCalibrationToServer();
            };
        }
        if ($('cfgRoiRight')) {
            $('cfgRoiRight').oninput = (e) => {
                const pct = Math.max(55, Math.min(100, parseInt(e.target.value) || 100));
                roiRight = pct / 100;
                syncCalibrationToServer();
            };
        }
        if ($('stationSelect')) {
            $('stationSelect').onchange = (e) => {
                const camIdx = e.target.value;
                const label = e.target.options[e.target.selectedIndex].text;
                if (activeSource === 'yolo') {
                    fetch(`${API_BASE}/telemetry?cam=${encodeURIComponent(camIdx)}`).catch(() => {});
                }
                toast(`Active station set to ${label}`);
            };
        }

        function toast(msg) {
            $('toast').textContent = msg;
            $('toast').classList.add('show');
            clearTimeout(window.tt);
            window.tt = setTimeout(() => $('toast').classList.remove('show'), 2400);
        }

        function playAlarmSound() {
            if (!soundEnabled) return;
            try {
                if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
                if (audioCtx.state === 'suspended') audioCtx.resume();
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(860, audioCtx.currentTime);
                osc.frequency.exponentialRampToValueAtTime(380, audioCtx.currentTime + 0.22);
                gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.25);
                osc.connect(gain);
                gain.connect(audioCtx.destination);
                osc.start();
                osc.stop(audioCtx.currentTime + 0.26);
            } catch (e) {
                console.warn('Audio alarm error:', e);
            }
        }

        $('audioBtn').onclick = () => {
            soundEnabled = !soundEnabled;
            $('audioBtn').classList.toggle('active', soundEnabled);
            $('audioBtn').setAttribute('aria-pressed', String(soundEnabled));
            $('audioIcon').innerHTML = soundEnabled ? ICONS.soundOn : ICONS.soundOff;
            $('audioLabel').textContent = soundEnabled ? 'Sound: ON' : 'Sound: OFF';
            toast(soundEnabled ? 'Alarm sound armed.' : 'Alarm sound muted.');
            if (soundEnabled) playAlarmSound();
        };

        function applyTheme(theme) {
            const isDark = theme === 'dark';
            document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
            try { localStorage.setItem('cs_theme', theme); } catch (_) {}
            if ($('themeToggleBtn')) {
                $('themeToggleBtn').classList.toggle('active', isDark);
                $('themeToggleBtn').setAttribute('aria-pressed', String(isDark));
                $('themeIcon').innerHTML = isDark ? ICONS.sun : ICONS.moon;
                $('themeLabel').textContent = isDark ? 'Light Mode' : 'Dark Mode';
            }
            if (chart) {
                chart.options.scales.y.grid.color = isDark ? 'rgba(148, 163, 184, 0.14)' : '#f1f5f9';
                chart.update('none');
            }
        }

        if ($('themeToggleBtn')) {
            $('themeToggleBtn').onclick = () => {
                const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
                applyTheme(next);
                toast(`Switched to ${next === 'dark' ? 'Control-Room Dark' : 'Light'} Theme.`);
            };
        }

        if (window.Chart) {
            chart = new Chart($('healthChart'), {
                type: 'line',
                data: {
                    labels: [],
                    datasets: [{
                        data: [],
                        borderColor: '#10b981',
                        borderWidth: 3,
                        fill: true,
                        backgroundColor: 'rgba(16, 185, 129, 0.08)',
                        tension: 0.35,
                        pointRadius: 0
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: { duration: 120 },
                    plugins: { legend: { display: false } },
                    scales: {
                        x: { grid: { display: false }, ticks: { font: { family: 'DM Mono', size: 10 }, color: '#94a3b8', maxTicksLimit: 6 } },
                        y: { min: 0, max: 100, border: { display: false }, grid: { color: '#f1f5f9' }, ticks: { font: { family: 'DM Mono', size: 10 }, color: '#94a3b8', stepSize: 25 } }
                    }
                }
            });
        }

        async function initWebcamList() {
            if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
            try {
                const devices = await navigator.mediaDevices.enumerateDevices();
                const videoDevices = devices.filter(d => d.kind === 'videoinput');
                let html = '';
                videoDevices.forEach((v, i) => {
                    const label = v.label || `Camera ${i + 1} (${i === 0 ? 'Integrated' : 'USB'})`;
                    html += `<option value="${v.deviceId}">${label}</option>`;
                });
                $('cameraSelect').innerHTML = html || '<option value="">No camera detected</option>';
            } catch (e) {
                console.warn('Webcam list error:', e);
            }
        }

        async function startWebcam(deviceId) {
            stopAllFeeds();
            $('cameraEmpty').classList.add('hidden');
            $('cameraToggleBtn').textContent = 'Pause Camera';
            $('cameraToggleBtn').classList.remove('primary');

            const constraints = {
                video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
                audio: false
            };

            try {
                currentStream = await navigator.mediaDevices.getUserMedia(constraints);
                const video = $('webcamVideo');
                video.srcObject = currentStream;
                await video.play();
                video.style.display = 'block';
                $('simCanvas').style.display = 'none';
                $('patrolBar').style.display = 'none';
                initWebcamList();
                startAiOverlay();
                startWebcamAnalysis();
                toast('Webcam active. Real-time vision scanning full frame.');
            } catch (err) {
                console.warn('Camera error:', err);
                $('cameraEmpty').classList.remove('hidden');
                $('webcamVideo').style.display = 'none';
                toast('Could not access webcam. Please allow camera permission.');
            }
        }

        const cvCanvas = document.createElement('canvas');
        cvCanvas.width = 160;
        cvCanvas.height = 120;
        const cvCtx = cvCanvas.getContext('2d', { willReadFrequently: true });

        function runOfflineOpticalInspection(mediaEl, sourceTag = 'Offline CV') {
            if (window.SentinelONNX && !onnxBusy) {
                onnxBusy = true;
                window.SentinelONNX.detect(mediaEl, {
                    conf: currentSensitivity / 100,
                    minSizeMm: currentMinSizeFilter,
                    beltWidthMm,
                    roiLeft,
                    roiRight
                }).then((dets) => {
                    onnxBusy = false;
                    if (dets !== null) {
                        setModelStatus('ONNX: best.onnx', 'ok');
                        applyTelemetryPayload({ detections: dets, has_damage: dets.length > 0 });
                    }
                }).catch(() => { onnxBusy = false; });
                if (window.SentinelONNX.isAvailable()) return;
            }
            try {
                cvCtx.drawImage(mediaEl, 0, 0, 160, 120);
                const frame = cvCtx.getImageData(0, 0, 160, 120);
                const d = frame.data;

                // Compute luminance buffer (160x120)
                const lumBuf = new Float32Array(160 * 120);
                let totalLum = 0;
                let sampleCount = 0;
                for (let y = 0; y < 120; y++) {
                    for (let x = 0; x < 160; x++) {
                        const i = (y * 160 + x) * 4;
                        const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
                        lumBuf[y * 160 + x] = l;
                        if (x >= 16 && x < 144 && y >= 10 && y < 110) {
                            totalLum += l;
                            sampleCount++;
                        }
                    }
                }
                const avgLum = totalLum / (sampleCount || 1);

                // Sensitivity slider (5..80): lower conf = higher recall = lower contrast/edge threshold
                const lumThresh = Math.max(14, Math.min(40, 12 + currentSensitivity * 0.35));
                const edgeThresh = Math.max(18, Math.min(50, 16 + currentSensitivity * 0.42));

                // 8x6 grid of 20x20 cells restricted to [roiLeft, roiRight]
                const cols = 8, rows = 6, cellW = 20, cellH = 20;
                const minCol = Math.floor(roiLeft * cols);
                const maxCol = Math.ceil(roiRight * cols);
                const roiSpan = Math.max(0.2, roiRight - roiLeft);
                const widthScale = beltWidthMm / 1200;
                let bestVoid = null, bestEdge = null, bestBright = null;
                let damagedCells = 0;

                for (let gy = 0; gy < rows; gy++) {
                    for (let gx = minCol; gx < maxCol; gx++) {
                        let darkAnom = 0, brightAnom = 0, highEdge = 0;
                        const x0 = gx * cellW, y0 = gy * cellH;
                        for (let y = y0 + 1; y < y0 + cellH - 1; y++) {
                            for (let x = x0 + 1; x < x0 + cellW - 1; x++) {
                                const c = lumBuf[y * 160 + x];
                                const diff = c - avgLum;
                                if (diff < -lumThresh) darkAnom++;
                                else if (diff > lumThresh) brightAnom++;

                                const gxVal = Math.abs(lumBuf[y * 160 + (x + 1)] - lumBuf[y * 160 + (x - 1)]);
                                const gyVal = Math.abs(lumBuf[(y + 1) * 160 + x] - lumBuf[(y - 1) * 160 + x]);
                                if (gxVal + gyVal > edgeThresh) highEdge++;
                            }
                        }
                        const cellPixels = (cellW - 2) * (cellH - 2);
                        const voidRatio = darkAnom / cellPixels;
                        const brightRatio = brightAnom / cellPixels;
                        const edgeRatio = highEdge / cellPixels;

                        if (voidRatio > 0.22 || edgeRatio > 0.24 || brightRatio > 0.25) {
                            damagedCells++;
                        }

                        const nx = (x0 + cellW * 0.5) / 160;
                        const ny = (y0 + cellH * 0.5) / 120;
                        if (voidRatio > 0.24 && (!bestVoid || voidRatio > bestVoid.score)) {
                            bestVoid = { score: voidRatio, nx, ny, estMm: Math.round(((28 + voidRatio * 95) / roiSpan) * widthScale) };
                        }
                        if (edgeRatio > 0.22 && (!bestEdge || edgeRatio > bestEdge.score)) {
                            bestEdge = { score: edgeRatio, nx, ny, estMm: Math.round(((14 + edgeRatio * 65) / roiSpan) * widthScale) };
                        }
                        if (brightRatio > 0.26 && (!bestBright || brightRatio > bestBright.score)) {
                            bestBright = { score: brightRatio, nx, ny, estMm: Math.round(((25 + brightRatio * 80) / roiSpan) * widthScale) };
                        }
                    }
                }

                const zoneLabel = (nx, ny) => {
                    if (nx < 0.35) return 'Left Edge';
                    if (nx > 0.65) return 'Right Shoulder';
                    if (ny < 0.35) return 'Upper Belt';
                    if (ny > 0.65) return 'Lower Belt';
                    return 'Center Belt';
                };

                if (bestVoid && bestVoid.estMm >= currentMinSizeFilter) {
                    activeFlaws.hole = {
                        normX: bestVoid.nx,
                        normY: bestVoid.ny,
                        size: bestVoid.estMm,
                        location: `${zoneLabel(bestVoid.nx, bestVoid.ny)} (${sourceTag})`
                    };
                } else {
                    activeFlaws.hole = null;
                }

                if (damagedCells >= 12 || (bestEdge && bestEdge.estMm >= currentMinSizeFilter)) {
                    const ex = bestEdge ? bestEdge.nx : 0.5;
                    const ey = bestEdge ? bestEdge.ny : 0.5;
                    const isWidespread = damagedCells >= 12;
                    activeFlaws.crack = {
                        normX: ex,
                        normY: ey,
                        length: isWidespread ? Math.max(35, Math.round(damagedCells * 3.2)) : bestEdge.estMm,
                        count: Math.max(1, Math.round(damagedCells / 3)),
                        location: isWidespread
                            ? `Full-Width Surface Wear (${Math.round((damagedCells / (cols * rows)) * 100)}% degraded · ${sourceTag})`
                            : `${zoneLabel(ex, ey)} (${sourceTag})`
                    };
                } else {
                    activeFlaws.crack = null;
                }

                if (bestBright && bestBright.estMm >= currentMinSizeFilter && !bestVoid) {
                    activeFlaws.foreign = {
                        normX: bestBright.nx,
                        normY: bestBright.ny,
                        location: zoneLabel(bestBright.nx, bestBright.ny),
                        desc: `Surface Anomaly / Debris (${sourceTag})`
                    };
                } else {
                    activeFlaws.foreign = null;
                }

                activeFlaws.break = null;
                activeFlaws.lowThick = null;
                activeFlaws.tension = null;
                updateLogic();
            } catch (e) {
                console.warn('Offline CV inspection error:', e);
            }
        }

        function startWebcamAnalysis() {
            if (cvTimer) clearInterval(cvTimer);
            cvTimer = setInterval(() => {
                if (activeSource !== 'webcam' || !currentStream || !isRunning) return;
                const video = $('webcamVideo');
                if (video.readyState < 2) return;
                runOfflineOpticalInspection(video, 'Webcam CV');
            }, 140);
        }

        let yoloPollTimer = null;

        function stopAllFeeds() {
            if ($('streamViewBtn') && activeSource !== 'sim') $('streamViewBtn').style.display = 'none';
            if (cvTimer) { clearInterval(cvTimer); cvTimer = null; }
            if (yoloPollTimer) { clearInterval(yoloPollTimer); yoloPollTimer = null; }
            if (videoAnalyzeTimer) { clearInterval(videoAnalyzeTimer); videoAnalyzeTimer = null; }
            if (yoloEventSource) { yoloEventSource.close(); yoloEventSource = null; }
            if ($('btnChooseMedia')) $('btnChooseMedia').style.display = 'none';
            if ($('patrolBar')) $('patrolBar').classList.remove('hidden');
            if (currentStream) {
                currentStream.getTracks().forEach(t => t.stop());
                currentStream = null;
            }
            const v = $('webcamVideo');
            v.pause();
            v.srcObject = null;
            v.style.display = 'none';

            const yImg = $('yoloStreamImg');
            yImg.src = '';
            yImg.style.display = 'none';
            if ($('uploadedPhotoImg')) {
                $('uploadedPhotoImg').src = '';
                $('uploadedPhotoImg').style.display = 'none';
            }
            if ($('uploadedVideo')) {
                $('uploadedVideo').pause();
                $('uploadedVideo').src = '';
                $('uploadedVideo').style.display = 'none';
            }
            $('yoloEmpty').classList.add('hidden');
            $('cameraEmpty').classList.add('hidden');

            if (simAnimId) {
                cancelAnimationFrame(simAnimId);
                simAnimId = null;
            }
            $('simCanvas').style.display = 'none';
            if ($('demoBanner')) $('demoBanner').classList.add('hidden');
            $('cameraToggleBtn').textContent = 'Start Feed';
            $('cameraToggleBtn').classList.add('primary');
        }

        let offset = 0;

        function drawRealisticForeignObject(ctx, x, y, r, perspectiveY = 0.72) {
            ctx.save();
            // Deep contact occlusion shadow on belt
            ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
            ctx.beginPath();
            ctx.ellipse(x + r * 0.18, y + r * 0.34, r * 1.28, r * 0.56 * perspectiveY, 0.18, 0, Math.PI * 2);
            ctx.fill();

            // Irregular faceted tramp-iron / mining ore chunk silhouette
            const rockOffsets = [1.05, 0.88, 1.12, 0.94, 0.82, 1.08, 0.91, 1.15, 0.86, 0.98];
            const pts = [];
            for (let i = 0; i < rockOffsets.length; i++) {
                const ang = (i / rockOffsets.length) * Math.PI * 2 + 0.25;
                const rad = r * rockOffsets[i];
                pts.push([x + Math.cos(ang) * rad, y + Math.sin(ang) * rad * perspectiveY]);
            }

            const bodyGrad = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
            bodyGrad.addColorStop(0, '#64748b');
            bodyGrad.addColorStop(0.45, '#475569');
            bodyGrad.addColorStop(0.75, '#78350f');
            bodyGrad.addColorStop(1, '#1e293b');

            ctx.fillStyle = bodyGrad;
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
            ctx.closePath();
            ctx.fill();

            // Metallic / mineral ridge bevel highlight
            ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
            ctx.lineWidth = Math.max(1, r * 0.08);
            ctx.beginPath();
            ctx.moveTo(pts[1][0], pts[1][1]);
            ctx.lineTo(x - r * 0.15, y - r * 0.18 * perspectiveY);
            ctx.lineTo(pts[6][0], pts[6][1]);
            ctx.stroke();

            // Embedded bolt / rust pit detail
            ctx.fillStyle = 'rgba(120, 53, 15, 0.65)';
            ctx.beginPath();
            ctx.ellipse(x + r * 0.25, y + r * 0.05, r * 0.26, r * 0.18 * perspectiveY, -0.3, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
            ctx.lineWidth = Math.max(1, r * 0.06);
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
            ctx.closePath();
            ctx.stroke();
            ctx.restore();
        }

        function drawRealisticHole(ctx, x, y, r, perspectiveY = 0.72) {
            ctx.save();
            const tearJitter = [1.18, 0.92, 1.24, 0.96, 1.12, 0.88, 1.22, 0.94, 1.15, 0.9, 1.2, 0.98];

            // 1. Delaminated outer rubber flap / abrasion ring
            ctx.fillStyle = '#27303f';
            ctx.beginPath();
            for (let i = 0; i < tearJitter.length; i++) {
                const a = (i / tearJitter.length) * Math.PI * 2;
                const rx = x + Math.cos(a) * r * 1.32 * tearJitter[i];
                const ry = y + Math.sin(a) * r * 1.22 * tearJitter[i] * perspectiveY;
                if (i === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
            }
            ctx.closePath();
            ctx.fill();

            // 2. Exposed carcass ply & steel-cord rim
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
            ctx.lineWidth = Math.max(1.2, r * 0.1);
            ctx.stroke();

            // 3. Frayed steel cord strands protruding into the tear
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = Math.max(1, r * 0.07);
            for (let i = 0; i < 12; i++) {
                const a = (i / 12) * Math.PI * 2 + 0.15;
                const outer = r * (1.08 + (i % 3) * 0.08);
                const inner = r * (0.58 + (i % 2) * 0.14);
                ctx.beginPath();
                ctx.moveTo(x + Math.cos(a) * outer, y + Math.sin(a) * outer * perspectiveY);
                ctx.lineTo(x + Math.cos(a + 0.12) * inner, y + Math.sin(a + 0.12) * inner * perspectiveY);
                ctx.stroke();
            }

            // 4. Deep through-belt void (dark under-belt cavity)
            const voidGrad = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
            voidGrad.addColorStop(0, '#020408');
            voidGrad.addColorStop(0.75, '#070b12');
            voidGrad.addColorStop(1, '#111827');
            ctx.fillStyle = voidGrad;
            ctx.beginPath();
            for (let i = 0; i < tearJitter.length; i++) {
                const a = (i / tearJitter.length) * Math.PI * 2;
                const rx = x + Math.cos(a) * r * 0.92 * tearJitter[i];
                const ry = y + Math.sin(a) * r * 0.86 * tearJitter[i] * perspectiveY;
                if (i === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
            }
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }

        function drawRealisticCrack(ctx, x, y, len, scale = 1) {
            ctx.save();
            // Subtle worn-rubber edge highlight along split lip
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
            ctx.lineWidth = Math.max(2, 4.2 * scale);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(x - len * 0.6, y - 3 * scale);
            ctx.lineTo(x - len * 0.2, y + 4 * scale);
            ctx.lineTo(x + len * 0.15, y - 2 * scale);
            ctx.lineTo(x + len * 0.55, y + 3 * scale);
            ctx.stroke();

            // Deep dark jagged rubber fissure
            ctx.strokeStyle = '#05080f';
            ctx.lineWidth = Math.max(1.6, 2.8 * scale);
            ctx.stroke();

            // Secondary branching micro-cracks
            ctx.lineWidth = Math.max(1, 1.4 * scale);
            ctx.beginPath();
            ctx.moveTo(x - len * 0.2, y + 4 * scale);
            ctx.lineTo(x - len * 0.35, y + 11 * scale);
            ctx.moveTo(x + len * 0.15, y - 2 * scale);
            ctx.lineTo(x + len * 0.32, y - 10 * scale);
            ctx.stroke();
            ctx.restore();
        }

        function drawRealisticSpliceBreak(ctx, xl, xr, y, scale = 1) {
            ctx.save();
            const span = xr - xl;
            const gapH = Math.max(6, 11 * scale);
            // Dark physical separation gap between ruptured belt ends
            ctx.fillStyle = '#04060b';
            ctx.beginPath();
            for (let i = 0; i <= 12; i++) {
                const px = xl + (i / 12) * span;
                const py = y - gapH * 0.5 + ((i % 2 === 0) ? -2 : 2) * scale;
                if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            for (let i = 12; i >= 0; i--) {
                const px = xl + (i / 12) * span;
                const py = y + gapH * 0.5 + ((i % 2 === 0) ? 2 : -2) * scale;
                ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fill();

            // Exposed snapped steel-cord wires & mechanical splice teeth across the gap
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = Math.max(1, 1.4 * scale);
            for (let i = 1; i < 16; i++) {
                const wx = xl + (i / 16) * span;
                ctx.beginPath();
                ctx.moveTo(wx, y - gapH * 0.65);
                ctx.lineTo(wx + ((i % 3) - 1) * 2 * scale, y + gapH * 0.65);
                ctx.stroke();
            }

            // Torn rubber edge highlight
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
            ctx.lineWidth = Math.max(1, 1.5 * scale);
            ctx.beginPath();
            ctx.moveTo(xl, y - gapH * 0.55); ctx.lineTo(xr, y - gapH * 0.55);
            ctx.moveTo(xl, y + gapH * 0.55); ctx.lineTo(xr, y + gapH * 0.55);
            ctx.stroke();
            ctx.restore();
        }

        function drawRealisticTensionEffect(ctx, mode, x0, x1, yTop, yBot, beltMeterVal) {
            ctx.save();
            if (mode === 'high') {
                // Over-tension: taut longitudinal cord stress lines + pinched edge strain
                ctx.strokeStyle = 'rgba(248, 113, 113, 0.24)';
                ctx.lineWidth = 1.5;
                for (let f = 0.18; f <= 0.82; f += 0.16) {
                    const lx = x0 + (x1 - x0) * f;
                    ctx.beginPath();
                    ctx.moveTo(lx, yTop);
                    ctx.lineTo(lx, yBot);
                    ctx.stroke();
                }
            } else if (mode === 'low') {
                // Low/slack tension: visible transverse catenary sag ripples moving with belt
                ctx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
                ctx.lineWidth = 3;
                const phase = (beltMeterVal * 0.4) % 1;
                for (let i = 0; i < 6; i++) {
                    const ry = yTop + ((i + phase) / 6) * (yBot - yTop);
                    ctx.beginPath();
                    ctx.moveTo(x0, ry);
                    ctx.quadraticCurveTo((x0 + x1) * 0.5, ry + 10, x1, ry);
                    ctx.stroke();
                }
            }
            ctx.restore();
        }

        function startSimulation() {
            stopAllFeeds();
            setModelStatus('DEMO · Synthetic', 'warn');
            if ($('demoBanner')) $('demoBanner').classList.remove('hidden');
            $('cameraEmpty').classList.add('hidden');
            $('simCanvas').style.display = 'block';
            $('patrolBar').style.display = 'flex';
            if ($('streamViewBtn')) $('streamViewBtn').style.display = 'inline-flex';
            $('cameraToggleBtn').textContent = 'Pause Belt';
            $('cameraToggleBtn').classList.remove('primary');

            const canvas = $('simCanvas');
            const ctx = canvas.getContext('2d');

            let lastFrameTime = performance.now();

            function drawSim(now) {
                const dt = Math.min(0.1, (now - lastFrameTime) / 1000);
                lastFrameTime = now;

                if (isRunning) {
                    const rect = canvas.getBoundingClientRect();
                    if (canvas.width !== rect.width || canvas.height !== rect.height) {
                        canvas.width = rect.width || 800;
                        canvas.height = rect.height || 420;
                    }
                    const w = canvas.width, h = canvas.height;

                    beltMeter = (beltMeter + beltSpeed * dt) % LOOP_LENGTH;
                    offset += beltSpeed * 35 * dt;

                    if (streamViewMode === 'gantry') {
                        // -------------------------------------------------------------
                        // MODE 1: REAL INDUSTRIAL GANTRY (EMPTY SCENE - NO PEOPLE)
                        // -------------------------------------------------------------
                        // Scene dimensions: 960 x 644
                        const bgW = realBeltBgImg.naturalWidth || 960;
                        const bgH = realBeltBgImg.naturalHeight || 644;
                        const scale = Math.max(w / bgW, h / bgH);
                        const drawW = bgW * scale;
                        const drawH = bgH * scale;
                        const ox = (w - drawW) / 2;
                        const oy = (h - drawH) / 2;

                        // 1. Draw empty industrial plant background scene (empty catwalks & structure)
                        if (realBeltBgImg.complete && realBeltBgImg.naturalWidth > 0) {
                            ctx.drawImage(realBeltBgImg, ox, oy, drawW, drawH);
                        } else {
                            ctx.fillStyle = '#0f172a';
                            ctx.fillRect(0, 0, w, h);
                        }

                        // Perspective trapezoid in 960x644 coordinate space:
                        // Top: xL=425, xR=554 at y=0
                        // Bottom: xL=349, xR=695 at y=644
                        const xTL = ox + 425 * scale;
                        const xTR = ox + 554 * scale;
                        const xBR = ox + 695 * scale;
                        const xBL = ox + 349 * scale;
                        const yTop = oy;
                        const yBottom = oy + 644 * scale;
                        const beltHeight = yBottom - yTop;

                        // 2. Clip to belt channel
                        ctx.save();
                        ctx.beginPath();
                        ctx.moveTo(xTL, yTop);
                        ctx.lineTo(xTR, yTop);
                        ctx.lineTo(xBR, yBottom);
                        ctx.lineTo(xBL, yBottom);
                        ctx.closePath();
                        ctx.clip();

                        // 3. Render continuously looping CLEAN rubber belt (no ore clutter)
                        const numSlices = 100;
                        const sliceH = beltHeight / numSlices;
                        const ratio = (695 - 349) / (554 - 425); // 2.682
                        const th = realBeltTileImg.naturalHeight || 370;
                        const tw = realBeltTileImg.naturalWidth || 200;

                        const GANTRY_SPAN_M = 32.0;
                        if (realBeltTileImg.complete && tw > 0) {
                            for (let i = 0; i < numSlices; i++) {
                                const y = yTop + i * sliceH;
                                const currH = sliceH + 0.6;
                                const t = i / numSlices;
                                const s = (ratio * t) / (1.0 + (ratio - 1.0) * t);
                                const texY = ((((beltMeter / GANTRY_SPAN_M) + s) * th * 3.2) % th + th) % th;
                                const srcH = Math.min(th - texY, Math.max(3, Math.round(sliceH * 1.6)));

                                const xl = ox + (425 + (349 - 425) * t) * scale;
                                const xr = ox + (554 + (695 - 554) * t) * scale;
                                const currW = xr - xl;

                                ctx.drawImage(realBeltTileImg, 0, texY, tw, srcH, xl, y, currW, currH);
                            }
                        }

                        // Belt trough 3D curved lighting gradient
                        const troughGrad = ctx.createLinearGradient(ox + 349 * scale, 0, ox + 695 * scale, 0);
                        troughGrad.addColorStop(0, 'rgba(15, 23, 42, 0.32)');
                        troughGrad.addColorStop(0.18, 'rgba(15, 23, 42, 0.04)');
                        troughGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.02)');
                        troughGrad.addColorStop(0.85, 'rgba(15, 23, 42, 0.20)');
                        troughGrad.addColorStop(1, 'rgba(15, 23, 42, 0.52)');
                        ctx.fillStyle = troughGrad;
                        ctx.fillRect(ox + 300 * scale, yTop, 450 * scale, beltHeight);

                        // 4. Inspection Defect Scenarios (on Clean Belt)
                        if (beltMeter >= 2180 && beltMeter <= 2280) {
                            drawRealisticTensionEffect(ctx, 'high', ox + 349 * scale, ox + 695 * scale, yTop, yBottom, beltMeter);
                        } else if (beltMeter >= 2290 && beltMeter <= 2390) {
                            drawRealisticTensionEffect(ctx, 'low', ox + 349 * scale, ox + 695 * scale, yTop, yBottom, beltMeter);
                        }

                        if (beltMeter >= 580 && beltMeter <= 750) {
                            const progress = 1.0 - (((beltMeter - 580) / GANTRY_SPAN_M) % 1.0);
                            const t = progress / (ratio - (ratio - 1.0) * progress);
                            const objY = yTop + t * beltHeight;
                            const xl = ox + (425 + (349 - 425) * t) * scale;
                            const xr = ox + (554 + (695 - 554) * t) * scale;
                            const objX = xl + 0.48 * (xr - xl);
                            const objR = (13 + 19 * t) * scale;

                            drawRealisticForeignObject(ctx, objX, objY, objR, 0.72);

                            activeFlaws.foreign = {
                                x: objX,
                                y: objY,
                                size: 72,
                                desc: 'Tramp-Iron / Metallic Ore Chunk (72mm)',
                                location: 'Center Belt (Offset: 480mm)'
                            };
                        } else {
                            activeFlaws.foreign = null;
                        }

                        // Hole defect (350-520m, 2020-2160m)
                        if ((beltMeter >= 350 && beltMeter <= 520) || (beltMeter >= 2020 && beltMeter <= 2160)) {
                            const segStart = (beltMeter >= 2020) ? 2020 : 350;
                            const progress = 1.0 - (((beltMeter - segStart) / GANTRY_SPAN_M) % 1.0);
                            const t = progress / (ratio - (ratio - 1.0) * progress);

                            const holeY = yTop + t * beltHeight;
                            const xl = ox + (425 + (349 - 425) * t) * scale;
                            const xr = ox + (554 + (695 - 554) * t) * scale;
                            const holeX = xl + 0.28 * (xr - xl);
                            const holeR = (10 + 18 * t) * scale;

                            drawRealisticHole(ctx, holeX, holeY, holeR, 0.72);

                            activeFlaws.hole = {
                                x: holeX,
                                y: holeY,
                                size: 38,
                                location: 'Left Edge (Offset: 120mm)'
                            };
                        } else {
                            activeFlaws.hole = null;
                        }

                        // Crack defect (850-1020m, 2020-2160m)
                        if ((beltMeter >= 850 && beltMeter <= 1020) || (beltMeter >= 2020 && beltMeter <= 2160)) {
                            const segStart = (beltMeter >= 2020) ? 2020 : 850;
                            const progress = 1.0 - (((beltMeter - segStart) / GANTRY_SPAN_M) % 1.0);
                            const t = progress / (ratio - (ratio - 1.0) * progress);

                            const crackY = yTop + t * beltHeight;
                            const xl = ox + (425 + (349 - 425) * t) * scale;
                            const xr = ox + (554 + (695 - 554) * t) * scale;
                            const crackX = xl + 0.72 * (xr - xl);
                            const crackLen = (16 + 34 * t) * scale;

                            drawRealisticCrack(ctx, crackX, crackY, crackLen, scale * (0.65 + 0.45 * t));

                            activeFlaws.crack = {
                                x: crackX,
                                y: crackY,
                                length: 14,
                                count: 2,
                                location: 'Right Shoulder (Offset: 840mm)'
                            };
                        } else {
                            activeFlaws.crack = null;
                        }

                        // Low thickness wear groove (1350-1550m)
                        if (beltMeter >= 1350 && beltMeter <= 1550) {
                            ctx.save();
                            ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
                            ctx.beginPath();
                            for (let st = 0; st <= 1; st += 0.05) {
                                const y = yTop + st * beltHeight;
                                const xl = ox + (425 + (349 - 425) * st) * scale;
                                const xr = ox + (554 + (695 - 554) * st) * scale;
                                const wL = xl + 0.36 * (xr - xl);
                                if (st === 0) ctx.moveTo(wL, y); else ctx.lineTo(wL, y);
                            }
                            for (let st = 1; st >= 0; st -= 0.05) {
                                const y = yTop + st * beltHeight;
                                const xl = ox + (425 + (349 - 425) * st) * scale;
                                const xr = ox + (554 + (695 - 554) * st) * scale;
                                const wR = xl + 0.64 * (xr - xl);
                                ctx.lineTo(wR, y);
                            }
                            ctx.closePath();
                            ctx.fill();

                            // Exposed steel cord striations
                            ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
                            ctx.lineWidth = 1.2;
                            for (let st = 0.05; st < 0.98; st += 0.04) {
                                const y = yTop + st * beltHeight;
                                const xl = ox + (425 + (349 - 425) * st) * scale;
                                const xr = ox + (554 + (695 - 554) * st) * scale;
                                ctx.beginPath();
                                ctx.moveTo(xl + 0.38 * (xr - xl), y);
                                ctx.lineTo(xl + 0.62 * (xr - xl), y);
                                ctx.stroke();
                            }
                            ctx.restore();

                            activeFlaws.lowThick = {
                                x: ox + 500 * scale,
                                y: yTop + beltHeight * 0.55,
                                value: 8.2,
                                location: 'Center Trough (Wear Zone #2)'
                            };
                        } else {
                            activeFlaws.lowThick = null;
                        }

                        // Splice break or normal seam (1850-2020m)
                        if (beltMeter >= 1850 && beltMeter <= 2020) {
                            const progress = 1.0 - (((beltMeter - 1850) / GANTRY_SPAN_M) % 1.0);
                            const t = progress / (ratio - (ratio - 1.0) * progress);
                            const breakY = yTop + t * beltHeight;
                            const xl = ox + (425 + (349 - 425) * t) * scale;
                            const xr = ox + (554 + (695 - 554) * t) * scale;

                            drawRealisticSpliceBreak(ctx, xl, xr, breakY, scale * (0.55 + 0.55 * t));

                            activeFlaws.break = {
                                x: (xl + xr) / 2,
                                y: breakY,
                                gap: 7.4,
                                location: 'Splice Joint #4 (Transversal)'
                            };
                        } else {
                            const spliceProgress = 1.0 - (((beltMeter / GANTRY_SPAN_M) % 1.0 + 1.0) % 1.0);
                            const t = spliceProgress / (ratio - (ratio - 1.0) * spliceProgress);
                            const spliceY = yTop + t * beltHeight;
                            const xl = ox + (425 + (349 - 425) * t) * scale;
                            const xr = ox + (554 + (695 - 554) * t) * scale;

                            ctx.save();
                            ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
                            ctx.lineWidth = Math.max(1.5, 2.6 * scale * (0.45 + 0.55 * t));
                            ctx.setLineDash([14 * scale, 7 * scale]);
                            ctx.beginPath();
                            ctx.moveTo(xl + 4 * scale, spliceY - 5 * scale);
                            ctx.lineTo(xr - 4 * scale, spliceY + 5 * scale);
                            ctx.stroke();
                            ctx.restore();
                            activeFlaws.break = null;
                        }

                        ctx.restore(); // end clip

                        // Cyan laser scanner line across belt
                        const scanT = 0.60;
                        const scanY = yTop + scanT * beltHeight;
                        const scanXL = ox + (425 + (349 - 425) * scanT) * scale;
                        const scanXR = ox + (554 + (695 - 554) * scanT) * scale;

                        ctx.save();
                        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
                        ctx.lineWidth = 2;
                        ctx.shadowColor = '#06b6d4';
                        ctx.shadowBlur = 10;
                        ctx.beginPath();
                        ctx.moveTo(scanXL - 8, scanY);
                        ctx.lineTo(scanXR + 8, scanY);
                        ctx.stroke();

                        ctx.fillStyle = '#38bdf8';
                        ctx.beginPath();
                        ctx.arc(scanXL - 8, scanY, 3.5, 0, Math.PI * 2);
                        ctx.arc(scanXR + 8, scanY, 3.5, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.restore();

                    } else {
                        // -------------------------------------------------------------
                        // MODE 2: REAL SURFACE CLOSE-UP (MACRO SCANNER)
                        // -------------------------------------------------------------
                        const tw = realBeltTileImg.naturalWidth || 200;
                        const th = realBeltTileImg.naturalHeight || 370;

                        const CLOSEUP_SPAN_M = 12.0;
                        if (realBeltTileImg.complete && tw > 0) {
                            const scaleX = w / tw;
                            const tileH = th * scaleX;
                            const scrollY = ((beltMeter / CLOSEUP_SPAN_M) * h) % tileH;
                            for (let y = -scrollY; y < h + tileH; y += tileH) {
                                ctx.drawImage(realBeltTileImg, 0, y, w, tileH);
                            }
                        } else {
                            ctx.fillStyle = '#334155';
                            ctx.fillRect(0, 0, w, h);
                        }

                        // Longitudinal steel cord lines
                        ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
                        ctx.lineWidth = 1.5;
                        for (let x = 30; x < w; x += 32) {
                            ctx.beginPath();
                            ctx.moveTo(x, 0); ctx.lineTo(x, h);
                            ctx.stroke();
                        }

                        if (beltMeter >= 2180 && beltMeter <= 2280) {
                            drawRealisticTensionEffect(ctx, 'high', 20, w - 20, 0, h, beltMeter);
                        } else if (beltMeter >= 2290 && beltMeter <= 2390) {
                            drawRealisticTensionEffect(ctx, 'low', 20, w - 20, 0, h, beltMeter);
                        }

                        // Foreign object in close up mode (580-750m)
                        if (beltMeter >= 580 && beltMeter <= 750) {
                            const frac = 1.0 - (((beltMeter - 580) / CLOSEUP_SPAN_M) % 1.0);
                            const objY = frac * h;
                            const objX = w * 0.5;

                            drawRealisticForeignObject(ctx, objX, objY, 28, 0.88);

                            activeFlaws.foreign = {
                                x: objX,
                                y: objY,
                                size: 72,
                                desc: 'Tramp-Iron / Metallic Ore Chunk (72mm)',
                                location: 'Center Belt (Offset: 480mm)'
                            };
                        } else {
                            activeFlaws.foreign = null;
                        }

                        // Close-up defects
                        if ((beltMeter >= 350 && beltMeter <= 520) || (beltMeter >= 2020 && beltMeter <= 2160)) {
                            const segStart = (beltMeter >= 2020) ? 2020 : 350;
                            const frac = 1.0 - (((beltMeter - segStart) / CLOSEUP_SPAN_M) % 1.0);
                            const holeY = frac * h;
                            const holeX = w * 0.25;

                            drawRealisticHole(ctx, holeX, holeY, 28, 0.92);

                            activeFlaws.hole = {
                                x: holeX,
                                y: holeY,
                                size: 38,
                                location: 'Left Edge (Offset: 120mm)'
                            };
                        } else {
                            activeFlaws.hole = null;
                        }

                        if ((beltMeter >= 850 && beltMeter <= 1020) || (beltMeter >= 2020 && beltMeter <= 2160)) {
                            const segStart = (beltMeter >= 2020) ? 2020 : 850;
                            const frac = 1.0 - (((beltMeter - segStart) / CLOSEUP_SPAN_M) % 1.0);
                            const crackY = frac * h;
                            const crackX = w * 0.72;

                            drawRealisticCrack(ctx, crackX + 25, crackY, 56, 1.35);

                            activeFlaws.crack = {
                                x: crackX + 25,
                                y: crackY,
                                length: 14,
                                count: 2,
                                location: 'Right Shoulder (Offset: 840mm)'
                            };
                        } else {
                            activeFlaws.crack = null;
                        }

                        if (beltMeter >= 1350 && beltMeter <= 1550) {
                            ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
                            ctx.fillRect(w * 0.35, 0, w * 0.30, h);
                            activeFlaws.lowThick = {
                                x: w * 0.5,
                                y: h * 0.5,
                                value: 8.2,
                                location: 'Center Trough (Wear Zone #2)'
                            };
                        } else {
                            activeFlaws.lowThick = null;
                        }

                        if (beltMeter >= 1850 && beltMeter <= 2020) {
                            const frac = 1.0 - (((beltMeter - 1850) / CLOSEUP_SPAN_M) % 1.0);
                            const breakY = frac * h;
                            drawRealisticSpliceBreak(ctx, 40, w - 40, breakY, 1.35);

                            activeFlaws.break = {
                                x: w * 0.5,
                                y: breakY,
                                gap: 7.4,
                                location: 'Splice Joint #4 (Transversal)'
                            };
                        } else {
                            activeFlaws.break = null;
                        }

                        ctx.save();
                        ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
                        ctx.lineWidth = 2;
                        ctx.beginPath();
                        ctx.moveTo(0, h * 0.5); ctx.lineTo(w, h * 0.5);
                        ctx.stroke();
                        ctx.restore();
                    }

                    // Tension state logic
                    if (beltMeter >= 2180 && beltMeter <= 2280) {
                        activeFlaws.tension = {
                            value: 314.2,
                            type: 'high',
                            location: 'Take-Up Carriage (Peak Ore Surcharge)'
                        };
                    } else if (beltMeter >= 2290 && beltMeter <= 2390) {
                        activeFlaws.tension = {
                            value: 164.8,
                            type: 'low',
                            location: 'Drive Pulley Take-Up (Trolley Slip)'
                        };
                    } else if (activeFlaws.break) {
                        activeFlaws.tension = {
                            value: 118.4,
                            type: 'low',
                            location: 'Ruptured Splice (Tension Lost)'
                        };
                    } else {
                        activeFlaws.tension = null;
                    }

                    const pct = (beltMeter / LOOP_LENGTH) * 100;
                    $('trackFill').style.width = `${pct}%`;
                    $('lblBeltMeters').textContent = `${beltMeter.toFixed(1)} m / ${LOOP_LENGTH.toFixed(1)} m`;

                    let sectionLabel = '[🟢 Normal Clean Belt - All Checks Pass]';
                    let sectionColor = 'var(--green)';
                    if (activeFlaws.hole && activeFlaws.crack) {
                        sectionLabel = '[🚨 Multi-Defect Surge: Hole + Cracks]'; sectionColor = 'var(--red)';
                    } else if (activeFlaws.foreign) {
                        sectionLabel = '[🚨 FOREIGN OBJECT DETECTED ON CLEANED BELT: 72mm Debris]'; sectionColor = 'var(--amber)';
                    } else if (activeFlaws.hole) {
                        sectionLabel = '[🚨 Puncture Hole at Left Edge]'; sectionColor = 'var(--red)';
                    } else if (activeFlaws.crack) {
                        sectionLabel = '[⚠️ Surface Cracks at Right Shoulder]'; sectionColor = 'var(--amber)';
                    } else if (activeFlaws.lowThick) {
                        sectionLabel = '[🚨 Low Thickness in Center Trough]'; sectionColor = 'var(--red)';
                    } else if (activeFlaws.break) {
                        sectionLabel = '[🚨 Splice Joint Break & Tension Collapse]'; sectionColor = 'var(--red)';
                    } else if (activeFlaws.tension && activeFlaws.tension.type === 'high') {
                        sectionLabel = '[🚨 Over-Tension Hazard: 314 kN]'; sectionColor = 'var(--red)';
                    } else if (activeFlaws.tension && activeFlaws.tension.type === 'low') {
                        sectionLabel = '[🚨 Low Tension Slack: 165 kN]'; sectionColor = 'var(--red)';
                    }
                    $('lblBeltSection').textContent = sectionLabel;
                    $('lblBeltSection').style.color = sectionColor;
                }

                simAnimId = requestAnimationFrame(drawSim);
            }

            simAnimId = requestAnimationFrame(drawSim);
            startAiOverlay();
        }

        function startAiOverlay() {
            if (overlayAnimId) cancelAnimationFrame(overlayAnimId);
            const canvas = $('aiCanvas');
            const ctx = canvas.getContext('2d');

            function drawOverlay() {
                const rect = canvas.getBoundingClientRect();
                if (canvas.width !== rect.width || canvas.height !== rect.height) {
                    canvas.width = rect.width;
                    canvas.height = rect.height;
                }
                const w = canvas.width, h = canvas.height;
                ctx.clearRect(0, 0, w, h);

                const hasHole = !!activeFlaws.hole;
                const hasCrack = !!activeFlaws.crack;
                const hasBreak = !!activeFlaws.break;
                const hasLowThick = !!activeFlaws.lowThick;
                const hasTensionAnomaly = !!activeFlaws.tension;
                const hasForeign = !!activeFlaws.foreign;

                const anyDefect = hasHole || hasCrack || hasBreak || hasLowThick || hasTensionAnomaly || hasForeign;
                const isCritical = hasHole || hasBreak || hasLowThick || hasTensionAnomaly;

                const boxX = 24, boxY = 24, boxW = w - 110, boxH = h - 48;
                ctx.strokeStyle = isCritical ? 'rgba(239, 68, 68, 0.85)' : (anyDefect ? 'rgba(245, 158, 11, 0.85)' : 'rgba(16, 185, 129, 0.55)');
                ctx.lineWidth = 2;

                const c = 20;
                ctx.beginPath();
                ctx.moveTo(boxX, boxY + c); ctx.lineTo(boxX, boxY); ctx.lineTo(boxX + c, boxY);
                ctx.moveTo(boxX + boxW - c, boxY); ctx.lineTo(boxX + boxW, boxY); ctx.lineTo(boxX + boxW, boxY + c);
                ctx.moveTo(boxX, boxY + boxH - c); ctx.lineTo(boxX, boxY + boxH); ctx.lineTo(boxX + c, boxY + boxH);
                ctx.moveTo(boxX + boxW - c, boxY + boxH); ctx.lineTo(boxX + boxW, boxY + boxH); ctx.lineTo(boxX + boxW, boxY + boxH - c);
                ctx.stroke();

                let tagText = '✅ AI SCANNER: NORMAL BELT SURFACE · ALL 5 CHECKS CLEAR';
                if (anyDefect) {
                    let labels = [];
                    if (hasHole) labels.push(`🕳️ HOLE [${activeFlaws.hole.location.split(' ')[0]}]`);
                    if (hasForeign) labels.push(`📦 FOREIGN OBJECT`);
                    if (hasCrack) labels.push(`⚡ CRACK [${activeFlaws.crack.location.split(' ')[0]}]`);
                    if (hasBreak) labels.push(`💥 BREAK [SPLICE]`);
                    if (hasLowThick) labels.push(`📏 THICKNESS 8.2mm (<12mm)`);
                    if (hasTensionAnomaly) labels.push(`⚖️ TENSION ${activeFlaws.tension.value}kN`);
                    tagText = `🚨 DETECTED: ${labels.join('  |  ')}`;
                }

                ctx.fillStyle = isCritical ? '#ef4444' : (anyDefect ? '#f59e0b' : '#10b981');
                ctx.font = '700 11px Manrope, sans-serif';
                const txtW = ctx.measureText(tagText).width;
                ctx.fillRect(boxX, boxY - 20, txtW + 16, 20);

                ctx.fillStyle = '#ffffff';
                ctx.fillText(tagText, boxX + 8, boxY - 6);

                if (hasHole && (activeFlaws.hole.x !== undefined || activeFlaws.hole.normX !== undefined)) {
                    let hX = activeFlaws.hole.x !== undefined ? activeFlaws.hole.x : activeFlaws.hole.normX * w;
                    let hY = activeFlaws.hole.y !== undefined ? activeFlaws.hole.y : activeFlaws.hole.normY * h;
                    let sz = Math.max(26, activeFlaws.hole.size || 40);

                    ctx.strokeStyle = '#ef4444';
                    ctx.lineWidth = 3;
                    ctx.beginPath();
                    ctx.arc(hX, hY, sz / 2 + 8, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.strokeRect(hX - sz / 2 - 4, hY - sz / 2 - 4, sz + 8, sz + 8);

                    ctx.fillStyle = '#ef4444';
                    ctx.fillRect(hX - 50, hY - sz / 2 - 26, 170, 20);
                    ctx.fillStyle = '#ffffff';
                    ctx.font = '700 10px DM Mono, monospace';
                    ctx.fillText(`🕳️ HOLE: Ø${activeFlaws.hole.size || 35}mm`, hX - 45, hY - sz / 2 - 12);
                }

                if (hasForeign) {
                    let fX = activeFlaws.foreign.x !== undefined ? activeFlaws.foreign.x : (activeFlaws.foreign.normX ? activeFlaws.foreign.normX * w : w * 0.5);
                    let fY = activeFlaws.foreign.y !== undefined ? activeFlaws.foreign.y : (activeFlaws.foreign.normY ? activeFlaws.foreign.normY * h : h * 0.5);

                    ctx.strokeStyle = '#f59e0b';
                    ctx.lineWidth = 2.5;
                    ctx.strokeRect(fX - 45, fY - 35, 90, 70);
                    ctx.fillStyle = '#f59e0b';
                    ctx.fillRect(fX - 45, fY - 55, 175, 20);
                    ctx.fillStyle = '#ffffff';
                    ctx.font = '700 9.5px DM Mono, monospace';
                    ctx.fillText(`📦 FOREIGN OBJECT (DEBRIS)`, fX - 40, fY - 41);
                }

                if (hasCrack) {
                    let cX = activeFlaws.crack.x !== undefined ? activeFlaws.crack.x : activeFlaws.crack.normX * w;
                    let cY = activeFlaws.crack.y !== undefined ? activeFlaws.crack.y : activeFlaws.crack.normY * h;

                    ctx.strokeStyle = '#f59e0b';
                    ctx.lineWidth = 2.5;
                    ctx.strokeRect(cX - 50, cY - 25, 100, 50);

                    ctx.fillStyle = '#f59e0b';
                    ctx.fillRect(cX - 50, cY - 44, 142, 18);
                    ctx.fillStyle = '#1e293b';
                    ctx.font = '700 9.5px DM Mono, monospace';
                    ctx.fillText(`⚡ CRACK: ${activeFlaws.crack.location}`, cX - 46, cY - 31);
                }

                if (hasBreak) {
                    let bX = activeFlaws.break.x !== undefined ? activeFlaws.break.x : w * 0.44;
                    ctx.strokeStyle = '#ef4444';
                    ctx.lineWidth = 2.5;
                    ctx.strokeRect(bX - 30, 36, 60, h - 72);

                    ctx.fillStyle = '#ef4444';
                    ctx.fillRect(bX - 30, 18, 140, 18);
                    ctx.fillStyle = '#ffffff';
                    ctx.font = '700 9.5px DM Mono, monospace';
                    ctx.fillText(`💥 BREAK: SPLICE GAP 7.4mm`, bX - 26, 31);
                }

                const gaugeH = h - 72;
                const gaugeY = 36;

                const thickX = w - 42;
                ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
                ctx.fillRect(thickX, gaugeY, 32, gaugeH);
                ctx.strokeStyle = hasLowThick ? '#ef4444' : '#64748b';
                ctx.lineWidth = 1;
                ctx.strokeRect(thickX, gaugeY, 32, gaugeH);

                const curThick = hasLowThick ? activeFlaws.lowThick.value : 16.5;
                const thickFillH = (curThick / 20.0) * gaugeH;
                ctx.fillStyle = curThick < REQUIRED_MIN_THICKNESS ? '#ef4444' : '#10b981';
                ctx.fillRect(thickX + 2, gaugeY + gaugeH - thickFillH, 28, thickFillH);

                const reqY = gaugeY + gaugeH - (REQUIRED_MIN_THICKNESS / 20.0) * gaugeH;
                ctx.strokeStyle = '#f59e0b';
                ctx.lineWidth = 2;
                ctx.setLineDash([3, 2]);
                ctx.beginPath();
                ctx.moveTo(thickX - 3, reqY);
                ctx.lineTo(thickX + 35, reqY);
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.fillStyle = '#ffffff';
                ctx.font = '700 7.5px DM Mono, monospace';
                ctx.fillText('THICK', thickX + 3, gaugeY + 11);
                ctx.fillText(`${curThick}mm`, thickX + 2, gaugeY + 22);
                ctx.fillStyle = '#fde68a';
                ctx.fillText('12mm', thickX + 2, reqY - 3);

                const tenX = w - 82;
                ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
                ctx.fillRect(tenX, gaugeY, 34, gaugeH);
                ctx.strokeStyle = hasTensionAnomaly ? '#ef4444' : '#64748b';
                ctx.lineWidth = 1;
                ctx.strokeRect(tenX, gaugeY, 34, gaugeH);

                let curTension = 245.2;
                if (hasTensionAnomaly) curTension = activeFlaws.tension.value;
                else if (hasBreak) curTension = 118.4;

                const isTensionBad = curTension < MIN_SAFE_TENSION || curTension > MAX_SAFE_TENSION;
                const tenFillH = Math.min(gaugeH, (curTension / 400.0) * gaugeH);
                ctx.fillStyle = isTensionBad ? '#ef4444' : '#38bdf8';
                ctx.fillRect(tenX + 2, gaugeY + gaugeH - tenFillH, 30, tenFillH);

                const minTenY = gaugeY + gaugeH - (MIN_SAFE_TENSION / 400.0) * gaugeH;
                const maxTenY = gaugeY + gaugeH - (MAX_SAFE_TENSION / 400.0) * gaugeH;

                ctx.strokeStyle = '#f59e0b';
                ctx.lineWidth = 1.5;
                ctx.setLineDash([2, 2]);
                ctx.beginPath();
                ctx.moveTo(tenX - 2, minTenY); ctx.lineTo(tenX + 36, minTenY);
                ctx.moveTo(tenX - 2, maxTenY); ctx.lineTo(tenX + 36, maxTenY);
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.fillStyle = '#ffffff';
                ctx.font = '700 7.5px DM Mono, monospace';
                ctx.fillText('TENSN', tenX + 3, gaugeY + 11);
                ctx.fillText(`${curTension.toFixed(0)}kN`, tenX + 2, gaugeY + 22);
                ctx.fillStyle = '#fde68a';
                ctx.fillText('190', tenX + 2, minTenY + 9);
                ctx.fillText('290', tenX + 2, maxTenY - 2);

                if (activeSource !== 'sim') {
                    const rx1 = Math.round(roiLeft * w);
                    const rx2 = Math.round(roiRight * w);
                    ctx.save();
                    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
                    ctx.lineWidth = 1.5;
                    ctx.setLineDash([6, 4]);
                    ctx.beginPath();
                    ctx.moveTo(rx1, 34); ctx.lineTo(rx1, h);
                    ctx.moveTo(rx2, 34); ctx.lineTo(rx2, h);
                    ctx.stroke();
                    ctx.restore();
                }

                overlayAnimId = requestAnimationFrame(drawOverlay);
            }
            overlayAnimId = requestAnimationFrame(drawOverlay);
        }

        function updateLogic() {
            if (!isRunning && activeSource !== 'photo') return;

            const isOpticalOnly = activeSource !== 'sim';
            const hasHole = !!activeFlaws.hole;
            const hasCrack = !!activeFlaws.crack;
            const hasBreak = !isOpticalOnly && !!activeFlaws.break;
            const hasLowThick = !isOpticalOnly && !!activeFlaws.lowThick;
            const hasTensionAnomaly = !isOpticalOnly && !!activeFlaws.tension;
            const hasForeign = !!activeFlaws.foreign;

            let tension = 0;
            if (!isOpticalOnly) {
                tension = Number((245.0 + Math.random() * 2.2 - 1.1).toFixed(1));
                if (hasTensionAnomaly) {
                    tension = activeFlaws.tension.value;
                } else if (hasBreak) {
                    tension = Number((118.0 + Math.random() * 1.5).toFixed(1));
                }
            }

            const isTensionLow = !isOpticalOnly && tension < MIN_SAFE_TENSION;
            const isTensionHigh = !isOpticalOnly && tension > MAX_SAFE_TENSION;
            const isTensionFault = isTensionLow || isTensionHigh;

            const anyDefect = hasHole || hasCrack || hasBreak || hasLowThick || isTensionFault || hasForeign;
            const isCritical = hasHole || hasBreak || hasLowThick || isTensionFault;

            let penalty = 0;
            if (hasHole) penalty += 38;
            if (hasBreak) penalty += 46;
            if (hasLowThick) penalty += 30;
            if (hasCrack) penalty += 16;
            if (hasForeign) penalty += 20;
            if (isTensionLow) penalty += 28;
            if (isTensionHigh) penalty += 32;

            let health = Math.max(12, Math.round(96 - penalty + (isOpticalOnly ? 0 : (Math.random() * 2 - 1))));
            let thickness = isOpticalOnly ? 0 : (hasLowThick ? activeFlaws.lowThick.value : Number((16.4 + Math.random() * 0.3).toFixed(1)));
            let vib = isOpticalOnly ? 0 : Number((3.1 + (hasBreak ? 5.2 : (hasHole ? 3.0 : 0)) + (isTensionHigh ? 2.4 : 0) + Math.random() * 0.2).toFixed(1));
            let temp = isOpticalOnly ? 0 : Math.round(52 + (hasBreak ? 12 : (hasLowThick ? 6 : 0)) + (isTensionLow ? 8 : 0) + Math.random() * 2);

            let verdictHeading = 'FINAL AI OUTPUT: BELT HEALTHY & FIT FOR RUNNING';
            let verdictDesc = isOpticalOnly
                ? 'Optical camera inspection active. Zero holes, cracks, or foreign objects detected. (Tension & thickness sensors not connected in optical-only mode.)'
                : `Operating tension (${tension} kN) in safe 200-280 kN envelope. Thickness (${thickness} mm) above 12.0 mm limit. Full belt width inspected. Zero active flaws detected. Safe to operate.`;
            let verdictLocationText = '';
            let verdictIcon = ICONS.check;
            let verdictClass = '';

            let activeReportList = [];

            if (!anyDefect) {
                verdictHeading = 'FINAL AI OUTPUT: BELT HEALTHY & FIT FOR RUNNING';
                verdictDesc = isOpticalOnly
                    ? 'Optical camera inspection active. Zero holes, cracks, or foreign objects detected.'
                    : `Operating tension (${tension} kN) in safe 200-280 kN envelope. Thickness (${thickness} mm) exceeds 12.0 mm limit. Full belt width inspected. Zero active flaws detected.`;
                verdictClass = '';
                verdictIcon = ICONS.check;
                $('verdictLocation').style.display = 'none';
                alarmAcknowledged = false;
                if ($('ackAlarmBtn')) $('ackAlarmBtn').classList.add('hidden');
            } else {
                if (hasHole) activeReportList.push(`HOLE / PUNCTURE DETECTED at ${activeFlaws.hole.location} (Ø${activeFlaws.hole.size || 35}mm)`);
                if (hasForeign) activeReportList.push(`FOREIGN OBJECT DETECTED (${activeFlaws.foreign.desc || 'Debris on Belt'})`);
                if (hasCrack) activeReportList.push(`CRACK DETECTED at ${activeFlaws.crack.location} (${activeFlaws.crack.length}mm)`);
                if (hasBreak) activeReportList.push(`BREAK DETECTED at ${activeFlaws.break.location} (${activeFlaws.break.gap}mm gap)`);
                if (hasLowThick) activeReportList.push(`LOW THICKNESS DETECTED in ${activeFlaws.lowThick.location} (${thickness}mm < 12mm)`);
                if (isTensionLow) activeReportList.push(`LOW TENSION ALARM (${tension} kN < 190 kN)`);
                if (isTensionHigh) activeReportList.push(`OVER-TENSION ALARM (${tension} kN > 290 kN)`);

                verdictIcon = isCritical ? ICONS.alert : ICONS.warn;
                verdictClass = isCritical ? 'danger' : 'warn';

                if (activeReportList.length === 1) {
                    verdictHeading = `FINAL AI OUTPUT: ${activeReportList[0]}`;
                    if (isTensionLow) {
                        verdictDesc = `Operating tension (${tension} kN) dropped below safe 190.0 kN limit. Drive pulley slippage and heavy belt sag hazard. Inspect take-up counterweight and winch carriage.`;
                        verdictLocationText = `Take-up Tension Trolley · Belt Pos: ${beltMeter.toFixed(1)}m`;
                    } else if (isTensionHigh) {
                        verdictDesc = `Operating tension (${tension} kN) exceeds 290.0 kN maximum safe limit. Critical tension stress on steel cords. Extreme risk of belt snap under ore surcharge.`;
                        verdictLocationText = `Drive Pulley & Take-up System · Belt Pos: ${beltMeter.toFixed(1)}m`;
                    } else if (hasHole) {
                        verdictDesc = `Through-belt puncture/hole verified at ${activeFlaws.hole.location}. Risk of ore spill, roller damage, and longitudinal tear propagation. Immediate vulcanized patching required.`;
                        verdictLocationText = `${activeFlaws.hole.location} · Belt Pos: ${beltMeter.toFixed(1)}m`;
                    } else if (hasForeign) {
                        verdictDesc = `Extraneous foreign object/matter detected resting on conveyor belt surface (${activeFlaws.foreign.desc}). Risk of chute jam or belt gouging. Remove object immediately.`;
                        verdictLocationText = `${activeFlaws.foreign.location} · Belt Pos: ${beltMeter.toFixed(1)}m`;
                    } else if (hasCrack) {
                        verdictDesc = `Surface fissures identified at ${activeFlaws.crack.location}. Apply cold-cure rubber sealant to prevent moisture and ore grit penetrating steel cords.`;
                        verdictLocationText = `${activeFlaws.crack.location} · Belt Pos: ${beltMeter.toFixed(1)}m`;
                    } else if (hasBreak) {
                        verdictDesc = `Splice joint rupture and cord separation detected at ${activeFlaws.break.location}. Simultaneous tension drop to ${tension} kN. Immediate conveyor shutdown recommended.`;
                        verdictLocationText = `${activeFlaws.break.location} · Belt Pos: ${beltMeter.toFixed(1)}m`;
                    } else if (hasLowThick) {
                        verdictDesc = `Rubber cover eroded to ${thickness} mm (Below 12.0 mm threshold). Danger of exposing tension cords. Schedule belt re-topping.`;
                        verdictLocationText = `${activeFlaws.lowThick.location} · Belt Pos: ${beltMeter.toFixed(1)}m`;
                    }
                } else {
                    verdictHeading = `FINAL AI OUTPUT: SIMULTANEOUS DEFECTS (${activeReportList.length} FLAWS DETECTED)`;
                    verdictDesc = `Multiple anomalies occurring simultaneously: ${activeReportList.join(' AND ')}. Immediate maintenance intervention required.`;
                    verdictLocationText = `Multiple Belt Zones · Belt Pos: ${beltMeter.toFixed(1)}m`;
                }

                $('verdictLocation').style.display = 'inline-flex';
                $('verdictLocText').textContent = verdictLocationText;
                if ($('ackAlarmBtn')) {
                    $('ackAlarmBtn').classList.toggle('hidden', alarmAcknowledged);
                }

                if (!alarmAcknowledged) playAlarmSound();
            }

            $('healthPercent').textContent = `${health}%`;
            $('healthCircle').style.setProperty('--health-percent', `${health}%`);
            const circleColor = health >= 75 ? 'var(--green)' : (health >= 45 ? 'var(--amber)' : 'var(--red)');
            $('healthCircle').style.background = `conic-gradient(${circleColor} ${health}%, var(--track-bg) 0)`;

            $('overallText').textContent = anyDefect ? (isCritical ? `ALARM: ${activeReportList[0]}` : 'WARNING: SURFACE CRACK DETECTED') : 'CONVEYOR NORMAL · ALL 5 CHECKS PASS';
            $('overallBadge').className = `status-badge ${anyDefect ? (isCritical ? 'danger' : 'warn') : ''}`;

            $('healthTitle').textContent = anyDefect ? (isCritical ? 'Defects / Tension Anomalies Detected' : 'Surface Wear Detected') : 'Belt is in Good Condition';
            $('healthDesc').textContent = anyDefect ? `AI scanner actively tracks: ${activeReportList.join(' · ')}.` : 'Conveyor belt running normally. Tension, thickness, and cord matrix within standard operating limits.';

            $('verdictHeading').textContent = verdictHeading;
            $('verdictDesc').textContent = verdictDesc;
            $('verdictIcon').innerHTML = verdictIcon;
            $('verdictBox').className = `verdict-box ${verdictClass}`;

            if (isOpticalOnly) {
                $('valTension').textContent = 'N/A';
                $('badgeTension').textContent = 'NO SENSOR';
                $('badgeTension').className = 'check-badge na';
                $('rowTension').className = 'check-row';

                $('valThickness').textContent = 'N/A';
                $('badgeThickness').textContent = 'NO SENSOR';
                $('badgeThickness').className = 'check-badge na';
                $('rowThickness').className = 'check-row';

                $('valBreaks').textContent = 'Optical Only';
                $('badgeBreaks').textContent = 'N/A';
                $('badgeBreaks').className = 'check-badge na';
                $('rowBreaks').className = 'check-row';

                $('lblTenBalance').textContent = 'N/A (No Sensor)';
                $('lblTakeUp').textContent = 'N/A (No Sensor)';
                $('lblVib').textContent = 'N/A';
                $('lblTemp').textContent = 'N/A';
            } else {
                $('valTension').textContent = `${tension} kN`;
                let tensionBadge = 'PASS (200-280 kN)';
                let tensionClass = '';
                if (isTensionLow) {
                    tensionBadge = 'FAIL (<190 kN)';
                    tensionClass = 'failed';
                } else if (isTensionHigh) {
                    tensionBadge = 'FAIL (>290 kN)';
                    tensionClass = 'failed';
                }
                $('badgeTension').textContent = tensionBadge;
                $('badgeTension').className = `check-badge ${isTensionFault ? 'fail' : ''}`;
                $('rowTension').className = `check-row ${tensionClass}`;

                $('valThickness').textContent = `${thickness} mm`;
                $('badgeThickness').textContent = hasLowThick ? 'FAIL (<12mm)' : 'PASS (≥12mm)';
                $('badgeThickness').className = `check-badge ${hasLowThick ? 'fail' : ''}`;
                $('rowThickness').className = `check-row ${hasLowThick ? 'failed' : ''}`;

                $('valBreaks').textContent = hasBreak ? `${activeFlaws.break.gap}mm Gap at Splice` : '100% Intact';
                $('badgeBreaks').textContent = hasBreak ? 'FAIL (Break)' : 'PASS (Aligned)';
                $('badgeBreaks').className = `check-badge ${hasBreak ? 'fail' : ''}`;
                $('rowBreaks').className = `check-row ${hasBreak ? 'failed' : ''}`;

                const diffTen = isTensionFault ? (isTensionHigh ? '56% L / 44% R' : '42% L / 58% R') : '50% L / 50% R';
                $('lblTenBalance').textContent = diffTen;
                $('lblTakeUp').textContent = isTensionLow ? '3.8 m (Over-extended)' : (isTensionHigh ? '1.2 m (Retracted)' : '2.4 m Travel');
                $('lblVib').textContent = `${vib} mm/s`;
                $('lblTemp').textContent = `${temp} °C`;
            }

            $('valCracks').textContent = hasCrack ? `${activeFlaws.crack.length}mm at ${activeFlaws.crack.location.split(' ')[0]}` : '0 Cracks';
            $('badgeCracks').textContent = hasCrack ? 'WARN (Cracks)' : 'PASS (Clean)';
            $('badgeCracks').className = `check-badge ${hasCrack ? 'warn' : ''}`;
            $('rowCracks').className = `check-row ${hasCrack ? 'warning' : ''}`;

            $('valHoles').textContent = hasHole ? `Ø${activeFlaws.hole.size}mm at ${activeFlaws.hole.location.split(' ')[0]}` : '0 Holes';
            $('badgeHoles').textContent = hasHole ? 'FAIL (Hole)' : 'PASS (Zero Holes)';
            $('badgeHoles').className = `check-badge ${hasHole ? 'fail' : ''}`;
            $('rowHoles').className = `check-row ${hasHole ? 'failed' : ''}`;

            const findingsList = [];
            if (hasHole && (activeFlaws.hole.size || 35) >= currentMinSizeFilter) {
                findingsList.push({
                    id: 'FLAW-HL-01',
                    icon: ICONS.hole,
                    name: 'Puncture Hole',
                    cat: 'Through Void',
                    size: `${activeFlaws.hole.size || 38} mm`,
                    loc: activeFlaws.hole.location || 'Left Edge',
                    nx: activeFlaws.hole.normX ?? 0.25,
                    ny: activeFlaws.hole.normY ?? 0.3,
                    box: `[${Math.round((activeFlaws.hole.normX||0.25)*100)}%, ${Math.round((activeFlaws.hole.normY||0.3)*100)}%, ${Math.round((activeFlaws.hole.normX||0.25)*100+5)}%, ${Math.round((activeFlaws.hole.normY||0.3)*100+5)}%]`,
                    conf: `${Math.round(88 + Math.random()*8)}%`,
                    status: '<span class="check-badge fail">CRITICAL</span>'
                });
            }
            if (hasForeign) {
                findingsList.push({
                    id: 'FLAW-FO-02',
                    icon: ICONS.foreign,
                    name: 'Foreign Object',
                    cat: 'Debris / Scrap',
                    size: '45 mm',
                    loc: activeFlaws.foreign.location || 'Center Belt',
                    nx: activeFlaws.foreign.normX ?? 0.43,
                    ny: activeFlaws.foreign.normY ?? 0.48,
                    box: `[38%, 42%, 48%, 54%]`,
                    conf: `${Math.round(85 + Math.random()*10)}%`,
                    status: '<span class="check-badge warn">WARNING</span>'
                });
            }
            if (hasCrack && (activeFlaws.crack.length || 14) >= currentMinSizeFilter) {
                findingsList.push({
                    id: 'FLAW-CR-03',
                    icon: ICONS.crack,
                    name: 'Surface Crack',
                    cat: 'Fissure / Tear',
                    size: `${activeFlaws.crack.length || 14} mm`,
                    loc: activeFlaws.crack.location || 'Right Shoulder',
                    nx: activeFlaws.crack.normX ?? 0.72,
                    ny: activeFlaws.crack.normY ?? 0.74,
                    box: `[65%, 72%, 78%, 76%]`,
                    conf: `${Math.round(80 + Math.random()*12)}%`,
                    status: '<span class="check-badge warn">WARNING</span>'
                });
            }
            if (hasBreak) {
                findingsList.push({
                    id: 'FLAW-BR-04',
                    icon: ICONS.breakIcon,
                    name: 'Splice Joint Break',
                    cat: 'Structural Rupture',
                    size: `${activeFlaws.break.gap || 7.4} mm Gap`,
                    loc: activeFlaws.break.location || 'Splice #4',
                    nx: 0.5,
                    ny: 0.5,
                    box: `[0%, 45%, 100%, 55%]`,
                    conf: '98%',
                    status: '<span class="check-badge fail">CRITICAL</span>'
                });
            }
            if (hasLowThick) {
                findingsList.push({
                    id: 'FLAW-TH-05',
                    icon: ICONS.thickness,
                    name: 'Low Cover Thickness',
                    cat: 'Cover Wear',
                    size: `${thickness} mm (<12mm)`,
                    loc: activeFlaws.lowThick.location || 'Center Trough',
                    nx: 0.5,
                    ny: 0.5,
                    box: `[15%, 35%, 85%, 65%]`,
                    conf: '94%',
                    status: '<span class="check-badge fail">CRITICAL</span>'
                });
            }

            $('lblActiveFindingCount').textContent = `${findingsList.length} Active Flaw${findingsList.length === 1 ? '' : 's'}`;
            if (findingsList.length === 0) {
                $('findingsTableBody').innerHTML = `
                    <tr>
                        <td colspan="7" class="findings-empty-cell">
                            No active damage findings in current inspection segment. Belt operating cleanly.
                        </td>
                    </tr>`;
            } else {
                $('findingsTableBody').innerHTML = findingsList.map(f => `
                    <tr class="clickable-row" data-nx="${f.nx}" data-ny="${f.ny}" title="Click to zoom and center on this defect">
                        <td data-label="Defect ID"><strong>${f.icon} ${f.id}</strong></td>
                        <td data-label="Category">${f.name}</td>
                        <td data-label="Est. Size"><strong>${f.size}</strong></td>
                        <td data-label="Location">${f.loc}</td>
                        <td data-label="Bounding Box"><code>${f.box}</code></td>
                        <td data-label="Confidence"><strong>${f.conf}</strong></td>
                        <td data-label="Status">${f.status}</td>
                    </tr>`).join('');
                $('findingsTableBody').querySelectorAll('tr.clickable-row').forEach(row => {
                    row.onclick = () => {
                        const nx = parseFloat(row.dataset.nx || '0.5');
                        const ny = parseFloat(row.dataset.ny || '0.5');
                        const area = $('cameraArea');
                        const rect = area ? area.getBoundingClientRect() : { width: 800, height: 450 };
                        const targetScale = 2.0;
                        panX = Math.round((0.5 - nx) * rect.width * 0.85);
                        panY = Math.round((0.5 - ny) * rect.height * 0.85);
                        if ($('imgScaleSlider')) $('imgScaleSlider').value = targetScale * 100;
                        document.querySelectorAll('.btn-pill-sm').forEach(b => b.classList.remove('active'));
                        if ($('btnZoom20')) $('btnZoom20').classList.add('active');
                        updateImageScale(targetScale);
                        toast('Zoomed to defect zone (double-click feed to reset).');
                    };
                });
            }

            const currentSignature = anyDefect ? activeReportList.join('|') : 'CLEAR';
            if (currentSignature !== lastReportedDefectSignature) {
                lastReportedDefectSignature = currentSignature;
                pushAlertItem(anyDefect, hasHole, hasCrack, hasBreak, hasLowThick, isTensionFault, tension, thickness);
            }

            if (activeSource !== 'photo') {
                const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                healthSamples.push({ t: timeStr, v: health });
                if (healthSamples.length > 28) healthSamples.shift();

                if (chart) {
                    chart.data.labels = healthSamples.map(s => s.t);
                    chart.data.datasets[0].data = healthSamples.map(s => s.v);
                    chart.data.datasets[0].borderColor = health >= 75 ? '#10b981' : (health >= 45 ? '#f59e0b' : '#ef4444');
                    chart.data.datasets[0].backgroundColor = health >= 75 ? 'rgba(16, 185, 129, 0.08)' : (health >= 45 ? 'rgba(245, 158, 11, 0.08)' : 'rgba(239, 68, 68, 0.08)');
                    chart.update();
                }
            }
        }

        let alertHistory = [];
        const thumbCanvas = document.createElement('canvas');
        thumbCanvas.width = 160;
        thumbCanvas.height = 90;
        const thumbCtx = thumbCanvas.getContext('2d');

        function captureDefectThumbnail() {
            try {
                let src = null;
                if (activeSource === 'sim') src = $('simCanvas');
                else if (activeSource === 'webcam' && currentStream) src = $('webcamVideo');
                else if (activeSource === 'yolo') src = $('yoloStreamImg');
                else if (activeSource === 'photo') src = $('uploadedPhotoImg');
                else if (activeSource === 'video') src = $('uploadedVideo');
                if (!src) return '';
                thumbCtx.drawImage(src, 0, 0, 160, 90);
                return thumbCanvas.toDataURL('image/jpeg', 0.72);
            } catch (_) {
                return '';
            }
        }

        function renderAlertHistory() {
            $('alertCountBadge').textContent = alertHistory.length;
            $('alertsList').innerHTML = alertHistory.map(a => `
        <div class="alert-card ${a.class}">
          <div class="alert-icon-box">${a.icon}</div>
          <div class="alert-info">
            <h4>${a.title}</h4>
            <p>${a.desc}</p>
          </div>
          ${a.thumb ? `<img class="alert-thumb" src="${a.thumb}" alt="Defect snapshot">` : ''}
        </div>
      `).join('');
        }

        function pushAlertItem(anyDefect, hasHole, hasCrack, hasBreak, hasLowThick, isTensionFault, tension, thickness) {
            const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            let newAlert = null;

            if (!anyDefect) {
                newAlert = {
                    icon: ICONS.check,
                    title: `Normal Belt Segment (${beltMeter.toFixed(0)}m)`,
                    desc: `All 5 checks normal. Tension (${tension}kN) & thickness (${thickness}mm) in envelope. 0 cracks, 0 breaks, 0 holes. [${timeStr}]`,
                    class: '',
                    thumb: ''
                };
            } else {
                let titles = [];
                if (hasHole) titles.push(`Hole Detected (Ø${activeFlaws.hole.size}mm)`);
                if (hasCrack) titles.push(`Cracks Detected at ${activeFlaws.crack.location}`);
                if (hasBreak) titles.push(`Splice Break (${activeFlaws.break.gap}mm Gap)`);
                if (hasLowThick) titles.push(`Low Thickness (${thickness}mm < 12mm)`);
                if (isTensionFault) titles.push(tension < MIN_SAFE_TENSION ? `Low Tension (${tension}kN)` : `Over-Tension (${tension}kN)`);

                newAlert = {
                    icon: isTensionFault ? ICONS.tension : (hasHole ? ICONS.hole : (hasBreak ? ICONS.breakIcon : (hasLowThick ? ICONS.thickness : ICONS.crack))),
                    title: `${titles.join(' + ')} [${timeStr}]`,
                    desc: `Identified at Belt Position: ${beltMeter.toFixed(1)}m. Tension: ${tension} kN | Thickness: ${thickness} mm.`,
                    class: (hasHole || hasBreak || hasLowThick || isTensionFault) ? 'critical' : 'warning',
                    thumb: captureDefectThumbnail()
                };
            }

            alertHistory.unshift(newAlert);
            if (alertHistory.length > 8) alertHistory.pop();
            renderAlertHistory();
        }

        function setJumpActive(btnId) {
            document.querySelectorAll('.btn-pill').forEach(b => b.classList.remove('active'));
            $(btnId).classList.add('active');
        }

        $('btnJumpNormal').onclick = () => {
            beltMeter = 100.0;
            activeFlaws.foreign = null;
            setJumpActive('btnJumpNormal');
            toast('Jumped to Normal Clean Belt Segment (Cleaned surface, zero defects).');
            updateLogic();
        };

        if ($('btnJumpForeign')) {
            $('btnJumpForeign').onclick = () => {
                beltMeter = 635.0;
                setJumpActive('btnJumpForeign');
                toast('Jumped to Foreign Object Detected on Cleaned Belt (72mm Debris/Bolt).');
                updateLogic();
            };
        }

        $('btnJumpHole').onclick = () => {
            beltMeter = 420.0;
            setJumpActive('btnJumpHole');
            toast('Jumped to Massive Puncture Hole Segment (Ø50cm / 500mm Void).');
            updateLogic();
        };

        $('btnJumpCrack').onclick = () => {
            beltMeter = 930.0;
            setJumpActive('btnJumpCrack');
            toast('Jumped to Surface Cracks Segment (Right Shoulder).');
            updateLogic();
        };

        $('btnJumpThick').onclick = () => {
            beltMeter = 1450.0;
            setJumpActive('btnJumpThick');
            toast('Jumped to Low Thickness Segment (Center Trough, 8.2mm).');
            updateLogic();
        };

        $('btnJumpBreak').onclick = () => {
            beltMeter = 1940.0;
            setJumpActive('btnJumpBreak');
            toast('Jumped to Splice Joint Break & Tension Collapse.');
            updateLogic();
        };

        $('btnJumpOverTension').onclick = () => {
            beltMeter = 2220.0;
            setJumpActive('btnJumpOverTension');
            toast('Jumped to Over-Tension Segment (314 kN > 290 kN limit).');
            updateLogic();
        };

        $('btnJumpLowTension').onclick = () => {
            beltMeter = 2330.0;
            setJumpActive('btnJumpLowTension');
            toast('Jumped to Slack Low-Tension Segment (165 kN < 190 kN limit).');
            updateLogic();
        };

        $('btnJumpMulti').onclick = () => {
            beltMeter = 2080.0;
            setJumpActive('btnJumpMulti');
            toast('Jumped to Simultaneous Multi-Defect Surge (Hole + Cracks together!).');
            updateLogic();
        };

        function applyTelemetryPayload(data) {
            if ($('fpsBadge') && data.fps !== undefined) $('fpsBadge').textContent = `${data.fps} FPS`;
            if (data.model_loaded !== undefined) {
                setModelStatus(
                    data.model_loaded ? `RT-DETR: ${data.model_name || 'rtdetr-l.pt'}` : 'Optical CV Fallback',
                    data.model_loaded ? 'ok' : 'warn'
                );
            }

            const filtered = (data.detections || []).filter(d => (d.size_mm || 0) >= currentMinSizeFilter);
            if (filtered.length > 0) {
                const holeDet = filtered.find(d => d.type === 'hole' || ((d.class || '').toLowerCase().includes('hole')));
                if (holeDet && holeDet.norm_bbox) {
                    const confPct = Math.round((holeDet.confidence || 0.9) * 100);
                    activeFlaws.hole = {
                        normX: (holeDet.norm_bbox[0] + holeDet.norm_bbox[2]) / 2,
                        normY: (holeDet.norm_bbox[1] + holeDet.norm_bbox[3]) / 2,
                        size: holeDet.size_mm || 50,
                        location: `${holeDet.location || 'Belt Surface'} (${confPct}% conf)`
                    };
                } else {
                    activeFlaws.hole = null;
                }

                const foreignDet = filtered.find(d => d.type === 'foreign_object' || ((d.class || '').toLowerCase().includes('foreign')));
                if (foreignDet) {
                    const confPct = Math.round((foreignDet.confidence || 0.88) * 100);
                    activeFlaws.foreign = {
                        location: foreignDet.location || 'Belt Surface',
                        desc: `Foreign Matter/Debris (${confPct}%)`,
                        normX: foreignDet.norm_bbox ? (foreignDet.norm_bbox[0] + foreignDet.norm_bbox[2]) / 2 : 0.5,
                        normY: foreignDet.norm_bbox ? (foreignDet.norm_bbox[1] + foreignDet.norm_bbox[3]) / 2 : 0.5
                    };
                } else {
                    activeFlaws.foreign = null;
                }

                const crackDet = filtered.find(d => d.type === 'crack' || ((d.class || '').toLowerCase().includes('crack')) || ((d.class || '').toLowerCase().includes('tear')));
                if (crackDet) {
                    const confPct = Math.round((crackDet.confidence || 0.85) * 100);
                    activeFlaws.crack = {
                        location: `${crackDet.location || 'Belt Surface'} (${confPct}%)`,
                        length: crackDet.size_mm || 24,
                        count: 1
                    };
                } else {
                    activeFlaws.crack = null;
                }
            } else {
                activeFlaws.hole = null;
                activeFlaws.crack = null;
                activeFlaws.foreign = null;
            }
            updateLogic();
        }

        function startYoloPolling() {
            if (yoloPollTimer) clearInterval(yoloPollTimer);
            yoloPollTimer = setInterval(() => {
                if (activeSource !== 'yolo' || !isRunning) return;
                fetch(`${API_BASE}/telemetry`)
                    .then(r => r.json())
                    .then(data => {
                        $('yoloEmpty').classList.add('hidden');
                        $('yoloStreamImg').style.display = 'block';
                        applyTelemetryPayload(data);
                    })
                    .catch(() => {
                        setModelStatus('Server Offline', 'offline');
                    });
            }, 180);
        }

        function startYoloFeed() {
            stopAllFeeds();
            activeSource = 'yolo';
            const img = $('yoloStreamImg');
            const emptyNotice = $('yoloEmpty');
            setModelStatus('Connecting...', 'warn');

            fetch(`${API_BASE}/telemetry?conf=${(currentSensitivity / 100).toFixed(2)}&min_mm=${currentMinSizeFilter}`)
                .then(r => r.json())
                .then(data => {
                    emptyNotice.classList.add('hidden');
                    img.style.display = 'block';
                    img.src = `${API_BASE}/stream?t=${Date.now()}`;
                    $('cameraToggleBtn').textContent = 'Pause AI';
                    $('cameraToggleBtn').classList.remove('primary');
                    applyTelemetryPayload(data);
                    toast('Connected to RT-DETR AI Model engine!');

                    if (window.EventSource) {
                        yoloEventSource = new EventSource(`${API_BASE}/events`);
                        yoloEventSource.onmessage = (evt) => {
                            if (activeSource !== 'yolo' || !isRunning) return;
                            try {
                                applyTelemetryPayload(JSON.parse(evt.data));
                            } catch (_) {}
                        };
                        yoloEventSource.onerror = () => {
                            if (yoloEventSource) { yoloEventSource.close(); yoloEventSource = null; }
                            startYoloPolling();
                        };
                    } else {
                        startYoloPolling();
                    }
                })
                .catch(() => {
                    img.style.display = 'none';
                    emptyNotice.classList.remove('hidden');
                    setModelStatus('Server Offline', 'offline');
                    toast('Could not reach RT-DETR AI server. Run run_live_sentinel_ai.bat');
                });
        }

        if ($('streamViewBtn')) {
            $('streamViewBtn').onclick = () => {
                streamViewMode = (streamViewMode === 'gantry') ? 'closeup' : 'gantry';
                $('streamViewBtn').textContent = (streamViewMode === 'gantry') ? 'Demo: Gantry View' : 'Demo: Close-Up View';
                toast(`Switched to Demo ${streamViewMode === 'gantry' ? 'Industrial Gantry' : 'Surface Close-Up'} Simulation.`);
            };
        }

        function setSimDrawerVisible(visible) {
            if ($('simDrawerHeader')) $('simDrawerHeader').classList.toggle('hidden', !visible);
            if (!visible && $('simScenariosRow')) $('simScenariosRow').classList.add('hidden');
        }

        function setActiveTab(activeId) {
            ['tabSim', 'tabWebcam', 'tabYolo', 'tabUpload'].forEach(id => {
                if (!$(id)) return;
                const isActive = id === activeId;
                $(id).classList.toggle('active', isActive);
                $(id).setAttribute('aria-selected', String(isActive));
            });
        }

        if ($('tabFindingsActive') && $('tabFindingsHistory')) {
            $('tabFindingsActive').onclick = () => {
                $('tabFindingsActive').classList.add('active');
                $('tabFindingsActive').setAttribute('aria-selected', 'true');
                $('tabFindingsHistory').classList.remove('active');
                $('tabFindingsHistory').setAttribute('aria-selected', 'false');
                $('panelActiveFlaws').classList.remove('hidden');
                $('panelShiftHistory').classList.add('hidden');
            };
            $('tabFindingsHistory').onclick = () => {
                $('tabFindingsHistory').classList.add('active');
                $('tabFindingsHistory').setAttribute('aria-selected', 'true');
                $('tabFindingsActive').classList.remove('active');
                $('tabFindingsActive').setAttribute('aria-selected', 'false');
                $('panelShiftHistory').classList.remove('hidden');
                $('panelActiveFlaws').classList.add('hidden');
            };
        }

        $('tabSim').onclick = () => {
            stopAllFeeds();
            activeSource = 'sim';
            setActiveTab('tabSim');
            setSimDrawerVisible(true);
            $('cameraSelect').style.display = 'none';
            if ($('streamViewBtn')) $('streamViewBtn').style.display = 'inline-flex';
            $('simCanvas').style.display = 'block';
            startSimulation();
            toast('Switched to Demo Simulation (synthetic belt & sensors).');
        };

        $('tabWebcam').onclick = () => {
            stopAllFeeds();
            if ($('streamViewBtn')) $('streamViewBtn').style.display = 'none';
            activeSource = 'webcam';
            setActiveTab('tabWebcam');
            setSimDrawerVisible(false);
            setModelStatus('Browser CV', 'warn');
            $('cameraSelect').style.display = 'block';
            startWebcam($('cameraSelect').value);
            toast('Switched to Webcam Feed.');
        };

        if ($('ackAlarmBtn')) {
            $('ackAlarmBtn').onclick = () => {
                alarmAcknowledged = true;
                $('ackAlarmBtn').classList.add('hidden');
                toast('Alarm acknowledged and muted for current fault.');
            };
        }

        if ($('tabUpload') && $('photoUploadInput')) {
            $('tabUpload').onclick = () => {
                setActiveTab('tabUpload');
                setSimDrawerVisible(false);
                if ($('btnChooseMedia')) $('btnChooseMedia').style.display = 'inline-flex';
                $('photoUploadInput').click();
            };
            if ($('btnChooseMedia')) {
                $('btnChooseMedia').onclick = () => $('photoUploadInput').click();
            }
            $('photoUploadInput').onchange = (e) => {
                const file = e.target.files && e.target.files[0];
                if (!file) return;
                const isVideo = file.type.startsWith('video/');
                stopAllFeeds();
                setActiveTab('tabUpload');
                setSimDrawerVisible(false);
                if ($('streamViewBtn')) $('streamViewBtn').style.display = 'none';
                if ($('btnChooseMedia')) $('btnChooseMedia').style.display = 'inline-flex';
                if ($('patrolBar')) $('patrolBar').classList.add('hidden');

                if (isVideo) {
                    activeSource = 'video';
                    const vid = $('uploadedVideo');
                    vid.src = URL.createObjectURL(file);
                    vid.style.display = 'block';
                    vid.play().catch(() => {});
                    setModelStatus('Video Inspection', 'warn');
                    const sampleCanvas = document.createElement('canvas');
                    sampleCanvas.width = 640;
                    sampleCanvas.height = 360;
                    const sCtx = sampleCanvas.getContext('2d');
                    videoAnalyzeTimer = setInterval(() => {
                        if (activeSource !== 'video' || vid.paused || vid.ended) return;
                        sCtx.drawImage(vid, 0, 0, sampleCanvas.width, sampleCanvas.height);
                        const frameUrl = sampleCanvas.toDataURL('image/jpeg', 0.75);
                        fetch(`${API_BASE}/analyze`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ image: frameUrl })
                        })
                            .then(r => r.json())
                            .then(res => applyTelemetryPayload(res))
                            .catch(() => {
                                setModelStatus('Offline Video CV', 'warn');
                                runOfflineOpticalInspection(vid, 'Offline CV');
                            });
                    }, 550);
                    startAiOverlay();
                    toast(`Loaded test video: ${file.name}`);
                } else {
                    const reader = new FileReader();
                    reader.onload = () => {
                        const dataUrl = reader.result;
                        activeSource = 'photo';
                        const pImg = $('uploadedPhotoImg');
                        pImg.src = dataUrl;
                        pImg.style.display = 'block';
                        setModelStatus('Analyzing Photo...', 'warn');

                        fetch(`${API_BASE}/analyze`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ image: dataUrl })
                        })
                            .then(r => r.json())
                            .then(res => {
                                if (res.annotated_image) pImg.src = res.annotated_image;
                                applyTelemetryPayload(res);
                                toast(`Photo analyzed via ${res.model_name || 'AI Server'}.`);
                            })
                            .catch(() => {
                                setModelStatus('Offline Photo CV', 'warn');
                                const runLocal = () => {
                                    startAiOverlay();
                                    runOfflineOpticalInspection(pImg, 'Offline CV');
                                };
                                if (pImg.complete && pImg.naturalWidth > 0) runLocal();
                                else pImg.onload = runLocal;
                                toast('AI server offline — running browser optical CV on photo.');
                            });
                    };
                    reader.readAsDataURL(file);
                }
                e.target.value = '';
            };
        }

        // Load persisted server history if backend is reachable
        fetch(`${API_BASE}/history`)
            .then(r => r.json())
            .then(data => {
                if (!data.items || !data.items.length) return;
                data.items.slice(0, 8).reverse().forEach(item => {
                    alertHistory.unshift({
                        icon: item.type === 'hole' ? ICONS.hole : (item.type === 'crack' ? ICONS.crack : ICONS.foreign),
                        title: `${item.class || 'DEFECT'} (${item.size_mm || 0}mm) [${(item.timestamp || '').split('T')[1] || item.timestamp}]`,
                        desc: `Location: ${item.location || 'Belt Surface'} · Engine: ${item.engine || 'YOLO'} (${Math.round((item.confidence || 0.9) * 100)}%)`,
                        class: item.type === 'hole' ? 'critical' : 'warning',
                        thumb: item.thumb_url ? `${API_BASE}${item.thumb_url}` : ''
                    });
                });
                if (alertHistory.length > 8) alertHistory.length = 8;
                renderAlertHistory();
            })
            .catch(() => {});

        if ('serviceWorker' in navigator && window.location.protocol && window.location.protocol.startsWith('http')) {
            navigator.serviceWorker.register('./sw.js').catch(() => {});
        }

        if ($('btnExportCsv')) {
            $('btnExportCsv').onclick = () => {
                if (activeSource === 'yolo') {
                    window.open(`${API_BASE}/export.csv`, '_blank');
                    toast('Downloading server shift defect report (CSV)...');
                    return;
                }
                const rows = [['Title', 'Details', 'Severity']];
                alertHistory.forEach(a => rows.push([a.title, a.desc, a.class || 'normal']));
                const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `conveyor-sentinel-log-${Date.now()}.csv`;
                a.click();
                toast('Exported shift alert log as CSV.');
            };
        }

        $('tabYolo').onclick = () => {
            if ($('streamViewBtn')) $('streamViewBtn').style.display = 'none';
            setActiveTab('tabYolo');
            setSimDrawerVisible(false);
            $('cameraSelect').style.display = 'none';
            startYoloFeed();
        };

        $('retryYoloBtn').onclick = () => {
            startYoloFeed();
        };

        $('cameraSelect').onchange = e => {
            if (activeSource === 'webcam') startWebcam(e.target.value);
        };

        $('startCamBtn').onclick = () => {
            $('tabWebcam').click();
        };

        $('cameraToggleBtn').onclick = () => {
            isRunning = !isRunning;
            if (activeSource === 'sim') {
                $('cameraToggleBtn').textContent = isRunning ? 'Pause Belt' : 'Resume Belt';
            } else if (activeSource === 'yolo') {
                $('cameraToggleBtn').textContent = isRunning ? 'Pause AI' : 'Resume AI';
            } else {
                $('cameraToggleBtn').textContent = isRunning ? 'Pause Camera' : 'Resume Camera';
            }
            $('cameraToggleBtn').classList.toggle('primary', !isRunning);
            toast(isRunning ? 'Stream running.' : 'Stream paused.');
        };

        $('snapshotBtn').onclick = () => {
            const canvas = document.createElement('canvas');
            let w = 1280, h = 720;
            const ctx = canvas.getContext('2d');

            if (activeSource === 'webcam' && currentStream) {
                const v = $('webcamVideo');
                w = v.videoWidth || 1280; h = v.videoHeight || 720;
                canvas.width = w; canvas.height = h;
                ctx.drawImage(v, 0, 0, w, h);
            } else if (activeSource === 'yolo') {
                const yImg = $('yoloStreamImg');
                w = yImg.naturalWidth || 1280; h = yImg.naturalHeight || 720;
                canvas.width = w; canvas.height = h;
                try {
                    ctx.drawImage(yImg, 0, 0, w, h);
                } catch(e) {
                    const simC = $('simCanvas');
                    ctx.drawImage(simC, 0, 0);
                }
            } else {
                const simC = $('simCanvas');
                w = simC.width; h = simC.height;
                canvas.width = w; canvas.height = h;
                ctx.drawImage(simC, 0, 0);
            }

            ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
            ctx.fillRect(16, h - 76, 680, 60);
            ctx.fillStyle = '#ffffff';
            ctx.font = '700 13px Manrope, sans-serif';
            ctx.fillText(`CONVEYOR SENTINEL · 5-POINT SCAN · ${new Date().toLocaleTimeString()} · BELT: ${beltMeter.toFixed(1)}m`, 28, h - 52);
            ctx.fillStyle = '#38bdf8';
            ctx.font = '500 11px Manrope, sans-serif';
            ctx.fillText(`TENSION: ${$('valTension').textContent} | THICKNESS: ${$('valThickness').textContent} | CRACKS: ${$('valCracks').textContent} | BREAKS: ${$('valBreaks').textContent} | HOLES: ${$('valHoles').textContent}`, 28, h - 34);
            ctx.fillStyle = '#fde68a';
            ctx.font = '700 10.5px Manrope, sans-serif';
            ctx.fillText(`VERDICT: ${$('verdictHeading').textContent}`, 28, h - 16);

            const a = document.createElement('a');
            a.href = canvas.toDataURL('image/png');
            a.download = `conveyor-5point-scan-${Date.now()}.png`;
            a.click();
            toast('Diagnostic photo saved as PNG.');
        };

        try {
            const savedTheme = localStorage.getItem('cs_theme');
            if (savedTheme === 'dark' || savedTheme === 'light') {
                applyTheme(savedTheme);
            } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
                applyTheme('dark');
            }
        } catch (_) {}

        document.addEventListener('keydown', (e) => {
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
            if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
            if (e.code === 'Space') {
                e.preventDefault();
                $('cameraToggleBtn').click();
            } else if (e.key === 's' || e.key === 'S') {
                e.preventDefault();
                $('snapshotBtn').click();
            } else if (e.key === 't' || e.key === 'T') {
                e.preventDefault();
                if ($('themeToggleBtn')) $('themeToggleBtn').click();
            }
        });

        startSimulation();
        updateLogic();
        logicTimer = setInterval(updateLogic, 1000);

        window.addEventListener('beforeunload', () => {
            stopAllFeeds();
            if (logicTimer) clearInterval(logicTimer);
        });
