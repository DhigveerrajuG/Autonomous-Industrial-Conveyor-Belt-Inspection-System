/*
 * Conveyor Sentinel AI - In-Browser RT-DETR (and legacy YOLO) ONNX Inference Runner
 * Loads assets/models/best.onnx when available; falls back to Optical Grid CV otherwise.
 */
(function (global) {
    const MODEL_URL = 'assets/models/best.onnx';
    const INPUT_SIZE = 640;
    const CLASS_NAMES = ['hole', 'foreign_object', 'crack'];

    let session = null;
    let loadAttempted = false;
    let available = false;

    const prepCanvas = document.createElement('canvas');
    prepCanvas.width = INPUT_SIZE;
    prepCanvas.height = INPUT_SIZE;
    const prepCtx = prepCanvas.getContext('2d', { willReadFrequently: true });

    async function init() {
        if (loadAttempted) return available;
        loadAttempted = true;
        if (!global.ort || window.location.protocol === 'file:') {
            available = false;
            return false;
        }
        try {
            const head = await fetch(MODEL_URL, { method: 'HEAD' });
            if (!head.ok) {
                available = false;
                return false;
            }
            session = await global.ort.InferenceSession.create(MODEL_URL, {
                executionProviders: ['webgpu', 'wasm']
            });
            available = true;
            return true;
        } catch (_) {
            available = false;
            return false;
        }
    }

    function iou(a, b) {
        const x1 = Math.max(a.x1, b.x1);
        const y1 = Math.max(a.y1, b.y1);
        const x2 = Math.min(a.x2, b.x2);
        const y2 = Math.min(a.y2, b.y2);
        const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
        const areaA = Math.max(0, a.x2 - a.x1) * Math.max(0, a.y2 - a.y1);
        const areaB = Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);
        return inter / (areaA + areaB - inter + 1e-6);
    }

    async function detect(mediaEl, opts = {}) {
        const ok = await init();
        if (!ok || !session) return null;

        const confThresh = opts.conf ?? 0.25;
        const minSizeMm = opts.minSizeMm ?? 5;
        const beltWidthMm = opts.beltWidthMm ?? 1200;
        const roiLeft = opts.roiLeft ?? 0.0;
        const roiRight = opts.roiRight ?? 1.0;

        prepCtx.drawImage(mediaEl, 0, 0, INPUT_SIZE, INPUT_SIZE);
        const imgData = prepCtx.getImageData(0, 0, INPUT_SIZE, INPUT_SIZE).data;
        const floatData = new Float32Array(3 * INPUT_SIZE * INPUT_SIZE);
        const plane = INPUT_SIZE * INPUT_SIZE;
        for (let i = 0; i < plane; i++) {
            floatData[i] = imgData[i * 4] / 255.0;
            floatData[plane + i] = imgData[i * 4 + 1] / 255.0;
            floatData[2 * plane + i] = imgData[i * 4 + 2] / 255.0;
        }

        const inputName = session.inputNames[0];
        const tensor = new global.ort.Tensor('float32', floatData, [1, 3, INPUT_SIZE, INPUT_SIZE]);
        const outputs = await session.run({ [inputName]: tensor });
        const out = outputs[session.outputNames[0]];
        const data = out.data;
        const dims = out.dims;
        const candidates = [];

        // RT-DETR ONNX layout: [1, 300, 4 + numClasses] (normalized cx, cy, bw, bh; NMS-free)
        if (dims.length === 3 && dims[2] < dims[1]) {
            const numQueries = dims[1];
            const stride = dims[2];
            const numClasses = stride - 4;
            for (let i = 0; i < numQueries; i++) {
                const base = i * stride;
                let bestCls = 0;
                let bestScore = 0;
                for (let c = 0; c < numClasses; c++) {
                    const score = data[base + 4 + c];
                    if (score > bestScore) {
                        bestScore = score;
                        bestCls = c;
                    }
                }
                if (bestScore < confThresh) continue;
                const cx = data[base];
                const cy = data[base + 1];
                const bw = data[base + 2];
                const bh = data[base + 3];
                if (cx < roiLeft || cx > roiRight) continue;
                const roiSpan = Math.max(0.2, roiRight - roiLeft);
                const sizeMm = Math.round((Math.max(bw, bh) / roiSpan) * beltWidthMm);
                if (sizeMm < minSizeMm) continue;
                candidates.push({
                    x1: Math.max(0, cx - bw / 2),
                    y1: Math.max(0, cy - bh / 2),
                    x2: Math.min(1, cx + bw / 2),
                    y2: Math.min(1, cy + bh / 2),
                    cx,
                    cy,
                    score: bestScore,
                    clsId: bestCls,
                    type: CLASS_NAMES[bestCls] || 'foreign_object',
                    size_mm: sizeMm
                });
            }
            return candidates.map(k => ({
                norm_bbox: [Number(k.x1.toFixed(3)), Number(k.y1.toFixed(3)), Number(k.x2.toFixed(3)), Number(k.y2.toFixed(3))],
                confidence: Number(k.score.toFixed(3)),
                type: k.type,
                class: k.type.toUpperCase().replace('_', ' '),
                size_mm: k.size_mm,
                location: k.cx < 0.35 ? 'Left Edge' : (k.cx > 0.65 ? 'Right Shoulder' : 'Center Belt')
            }));
        }

        // Legacy YOLO ONNX layout: [1, 4 + numClasses, 8400]
        const numBoxes = dims[2];
        const numClasses = dims[1] - 4;

        for (let i = 0; i < numBoxes; i++) {
            let bestCls = 0;
            let bestScore = 0;
            for (let c = 0; c < numClasses; c++) {
                const score = data[(4 + c) * numBoxes + i];
                if (score > bestScore) {
                    bestScore = score;
                    bestCls = c;
                }
            }
            if (bestScore < confThresh) continue;

            const cx = data[0 * numBoxes + i] / INPUT_SIZE;
            const cy = data[1 * numBoxes + i] / INPUT_SIZE;
            const bw = data[2 * numBoxes + i] / INPUT_SIZE;
            const bh = data[3 * numBoxes + i] / INPUT_SIZE;
            if (cx < roiLeft || cx > roiRight) continue;

            const roiSpan = Math.max(0.2, roiRight - roiLeft);
            const sizeMm = Math.round((Math.max(bw, bh) / roiSpan) * beltWidthMm);
            if (sizeMm < minSizeMm) continue;

            candidates.push({
                x1: Math.max(0, cx - bw / 2),
                y1: Math.max(0, cy - bh / 2),
                x2: Math.min(1, cx + bw / 2),
                y2: Math.min(1, cy + bh / 2),
                cx,
                cy,
                score: bestScore,
                clsId: bestCls,
                type: CLASS_NAMES[bestCls] || 'foreign_object',
                size_mm: sizeMm
            });
        }

        candidates.sort((a, b) => b.score - a.score);
        const kept = [];
        for (const c of candidates) {
            if (kept.every(k => iou(k, c) < 0.45)) kept.push(c);
        }

        return kept.map(k => ({
            norm_bbox: [Number(k.x1.toFixed(3)), Number(k.y1.toFixed(3)), Number(k.x2.toFixed(3)), Number(k.y2.toFixed(3))],
            confidence: Number(k.score.toFixed(3)),
            type: k.type,
            class: k.type.toUpperCase().replace('_', ' '),
            size_mm: k.size_mm,
            location: k.cx < 0.35 ? 'Left Edge' : (k.cx > 0.65 ? 'Right Shoulder' : 'Center Belt')
        }));
    }

    global.SentinelONNX = {
        init,
        detect,
        isAvailable: () => available
    };
})(window);
