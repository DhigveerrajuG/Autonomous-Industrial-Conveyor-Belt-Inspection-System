import os
import cv2
import numpy as np

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
USER_IMAGES_DIR = os.path.join(BASE_DIR, "user_images")
HOLES_DIR = os.path.join(USER_IMAGES_DIR, "holes")
FOREIGN_DIR = os.path.join(USER_IMAGES_DIR, "foreign_objects")
CRACKS_DIR = os.path.join(USER_IMAGES_DIR, "cracks")
CLEAN_DIR = os.path.join(USER_IMAGES_DIR, "clean")
VERIFY_DIR = os.path.join(BASE_DIR, "verified_user_annotations")

for d in [HOLES_DIR, FOREIGN_DIR, CRACKS_DIR, CLEAN_DIR, VERIFY_DIR]:
    os.makedirs(d, exist_ok=True)

UPLOAD_DIR = r"C:\Users\dheer\.gemini\antigravity-ide\brain\dc15d9ff-9068-440a-acd7-dfee71544f54\.user_uploaded"

def inpaint_annotation_overlay(img):
    """Removes colored bounding box lines and labels using Telea inpainting."""
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    # Bright saturated colors used for bounding box lines and tags
    m_orange = cv2.inRange(hsv, (5, 100, 100), (25, 255, 255))
    m_red1 = cv2.inRange(hsv, (0, 100, 100), (5, 255, 255))
    m_red2 = cv2.inRange(hsv, (170, 100, 100), (180, 255, 255))
    m_green = cv2.inRange(hsv, (35, 90, 80), (85, 255, 255))
    m_blue = cv2.inRange(hsv, (100, 100, 90), (135, 255, 255))
    m_cyan = cv2.inRange(hsv, (85, 90, 80), (105, 255, 255))
    m_yellow = cv2.inRange(hsv, (20, 120, 120), (35, 255, 255))
    
    # White/near-white label text backgrounds (if high contrast)
    m_white_text = cv2.inRange(img, (220, 220, 220), (255, 255, 255))
    # Peach label tags
    m_peach = cv2.inRange(img, (10, 80, 200), (100, 180, 255))

    mask = m_orange | m_red1 | m_red2 | m_green | m_blue | m_cyan | m_yellow | m_peach
    
    # Only inpaint if mask has reasonable number of pixels (< 15% of image area)
    total_px = img.shape[0] * img.shape[1]
    mask_px = cv2.countNonZero(mask)
    if 0 < mask_px < (total_px * 0.20):
        # Dilate slightly to cover line anti-aliasing
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
        dilated = cv2.dilate(mask, kernel, iterations=1)
        inpainted = cv2.inpaint(img, dilated, 3, cv2.INPAINT_TELEA)
        return inpainted
    return img

def save_sample(folder, name, img, boxes):
    """
    Saves image, YOLO .txt label, and verification preview.
    boxes is list of (cls_id, cx, cy, w, h) normalized to [0, 1].
    """
    h, w = img.shape[:2]
    img_path = os.path.join(folder, f"{name}.jpg")
    txt_path = os.path.join(folder, f"{name}.txt")
    
    cv2.imwrite(img_path, img)
    with open(txt_path, "w", encoding="utf-8") as f:
        for cls_id, cx, cy, bw, bh in boxes:
            f.write(f"{cls_id} {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}\n")
            
    # Save verification overlay
    preview = img.copy()
    class_names = {0: "HOLE", 1: "FOREIGN OBJECT", 2: "CRACK/TEAR"}
    colors = {0: (0, 165, 255), 1: (0, 255, 0), 2: (0, 0, 255)}
    for cls_id, cx, cy, bw, bh in boxes:
        x1 = int((cx - bw / 2) * w)
        y1 = int((cy - bh / 2) * h)
        x2 = int((cx + bw / 2) * w)
        y2 = int((cy + bh / 2) * h)
        color = colors.get(cls_id, (0, 255, 255))
        cname = class_names.get(cls_id, "DEFECT")
        cv2.rectangle(preview, (x1, y1), (x2, y2), color, 2)
        cv2.putText(preview, cname, (x1, max(18, y1 - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, color, 2)
        
    ver_path = os.path.join(VERIFY_DIR, f"annotated_{name}.jpg")
    cv2.imwrite(ver_path, preview)
    print(f"Saved: {name} ({len(boxes)} boxes) -> {folder}")

def process_img4_8grid():
    """media_1790599365176.png: 8 panels (2 rows x 4 cols) of tear/scratch/crack."""
    src = os.path.join(UPLOAD_DIR, "media_1790599365176.png")
    if not os.path.exists(src):
        return
    img = cv2.imread(src)
    
    # 8 panels
    # Row 0: y: 0 to 255
    # Row 1: y: 258 to 515
    # Cols: 0: 0..255, 1: 258..510, 2: 513..764, 3: 767..1024
    
    # 1. Row 0, Col 0: Longitudinal tear
    p1 = img[0:255, 0:255]
    p1_clean = inpaint_annotation_overlay(p1)
    # tear box: centered around x=135, y=130, w=24, h=225
    b1 = [(2, 135 / 255.0, 130 / 255.0, 24 / 255.0, 225 / 255.0)]
    save_sample(CRACKS_DIR, "conveyor_tear_longitudinal_fine", p1_clean, b1)
    
    # 2. Row 0, Col 1: Surface scratches
    p2 = img[0:255, 258:510]
    p2_clean = inpaint_annotation_overlay(p2)
    pw2 = p2.shape[1]
    b2 = [
        (2, 85 / pw2, 75 / 255.0, 80 / pw2, 60 / 255.0),
        (2, 215 / pw2, 55 / 255.0, 45 / pw2, 45 / 255.0)
    ]
    save_sample(CRACKS_DIR, "conveyor_scratch_scuff_group", p2_clean, b2)
    
    # 3. Row 0, Col 2: Edge crack / chunk tear
    p3 = img[0:255, 513:764]
    p3_clean = inpaint_annotation_overlay(p3)
    pw3 = p3.shape[1]
    b3 = [(2, 185 / pw3, 140 / 255.0, 75 / pw3, 160 / 255.0)]
    save_sample(CRACKS_DIR, "conveyor_edge_crack_flaking", p3_clean, b3)
    
    # 4. Row 0, Col 3: Surface scratch patch
    p4 = img[0:255, 767:1024]
    p4_clean = inpaint_annotation_overlay(p4)
    pw4 = p4.shape[1]
    b4 = [(2, 165 / pw4, 150 / 255.0, 115 / pw4, 75 / 255.0)]
    save_sample(CRACKS_DIR, "conveyor_scratch_rough_patch", p4_clean, b4)
    
    # 5. Row 1, Col 0: Deep belt crack / gouge
    p5 = img[258:515, 0:255]
    p5_clean = inpaint_annotation_overlay(p5)
    b5 = [(2, 195 / 255.0, 135 / 257.0, 95 / 255.0, 230 / 257.0)]
    save_sample(CRACKS_DIR, "conveyor_deep_rubber_gouge", p5_clean, b5)
    
    # 6. Row 1, Col 1: Clean vertical tear
    p6 = img[258:515, 258:510]
    p6_clean = inpaint_annotation_overlay(p6)
    pw6 = p6.shape[1]
    b6 = [(2, 108 / pw6, 128 / 257.0, 20 / pw6, 245 / 257.0)]
    save_sample(CRACKS_DIR, "conveyor_longitudinal_slit_tear", p6_clean, b6)
    
    # 7. Row 1, Col 2: Multiple tears & scratch
    p7 = img[258:515, 513:764]
    p7_clean = inpaint_annotation_overlay(p7)
    pw7 = p7.shape[1]
    b7 = [
        (2, 45 / pw7, 85 / 257.0, 18 / pw7, 150 / 257.0),
        (2, 125 / pw7, 80 / 257.0, 18 / pw7, 140 / 257.0),
        (2, 105 / pw7, 215 / 257.0, 18 / pw7, 75 / 257.0),
        (2, 190 / pw7, 205 / 257.0, 85 / pw7, 60 / 257.0)
    ]
    save_sample(CRACKS_DIR, "conveyor_multi_tear_scratches", p7_clean, b7)
    
    # 8. Row 1, Col 3: Multiple cracks / holes
    p8 = img[258:515, 767:1024]
    p8_clean = inpaint_annotation_overlay(p8)
    pw8 = p8.shape[1]
    b8 = [
        (2, 65 / pw8, 50 / 257.0, 45 / pw8, 55 / 257.0),
        (2, 160 / pw8, 55 / 257.0, 48 / pw8, 75 / 257.0),
        (2, 65 / pw8, 205 / 257.0, 45 / pw8, 75 / 257.0)
    ]
    save_sample(CRACKS_DIR, "conveyor_multiple_cracks_cluster", p8_clean, b8)
    
    # Extract clean rubber background patch from undamaged area of panel 4
    clean_patch = p4_clean[20:100, 20:120]
    cv2.imwrite(os.path.join(CLEAN_DIR, "clean_belt_rubber_panel.jpg"), clean_patch)

def process_img0_4surveillance():
    """media_1790599349219.png: 4 industrial surveillance camera views."""
    src = os.path.join(UPLOAD_DIR, "media_1790599349219.png")
    if not os.path.exists(src):
        return
    img = cv2.imread(src)
    
    # Panel 1: Top-Left (0..411, 0..411) -> Concrete Block & Red Pipe Wrench (Foreign Objects)
    p1 = img[0:411, 0:411]
    p1_clean = inpaint_annotation_overlay(p1)
    # block at x=205..265, y=70..150
    # pipe wrench at x=120..315, y=160..395
    b1 = [
        (1, 235 / 411.0, 110 / 411.0, 60 / 411.0, 80 / 411.0),
        (1, 218 / 411.0, 278 / 411.0, 195 / 411.0, 235 / 411.0)
    ]
    save_sample(FOREIGN_DIR, "conveyor_foreign_wrench_and_block", p1_clean, b1)
    
    # Panel 2: Top-Right (0..411, 428..828) -> 3 Longitudinal Cracks
    p2 = img[0:411, 428:828]
    p2_clean = inpaint_annotation_overlay(p2)
    pw2 = p2.shape[1]
    b2 = [
        (2, 135 / pw2, 230 / 411.0, 25 / pw2, 140 / 411.0),
        (2, 235 / pw2, 200 / 411.0, 22 / pw2, 160 / 411.0),
        (2, 295 / pw2, 200 / 411.0, 50 / pw2, 190 / 411.0)
    ]
    save_sample(CRACKS_DIR, "conveyor_three_longitudinal_cracks", p2_clean, b2)
    
    # Panel 3: Bottom-Left (424..835, 0..411) -> Metal Pipes, Rock blocks on coal
    p3 = img[424:835, 0:411]
    p3_clean = inpaint_annotation_overlay(p3)
    ph3, pw3 = p3.shape[:2]
    b3 = [
        (1, 180 / pw3, 195 / ph3, 140 / pw3, 370 / ph3),
        (1, 175 / pw3, 270 / ph3, 30 / pw3, 50 / ph3),
        (1, 268 / pw3, 175 / ph3, 15 / pw3, 35 / ph3),
        (1, 272 / pw3, 290 / ph3, 15 / pw3, 35 / ph3),
        (1, 236 / pw3, 385 / ph3, 15 / pw3, 25 / ph3)
    ]
    save_sample(FOREIGN_DIR, "conveyor_bulk_metal_pipes_and_blocks", p3_clean, b3)
    
    # Panel 4: Bottom-Right (424..835, 428..828) -> Puncture Hole Cluster & Long Crack
    p4 = img[424:835, 428:828]
    p4_clean = inpaint_annotation_overlay(p4)
    ph4, pw4 = p4.shape[:2]
    b4 = [
        (0, 160 / pw4, 150 / ph4, 70 / pw4, 45 / ph4),
        (2, 160 / pw4, 210 / ph4, 20 / pw4, 140 / ph4),
        (2, 295 / pw4, 185 / ph4, 60 / pw4, 245 / ph4)
    ]
    save_sample(HOLES_DIR, "conveyor_hole_cluster_and_cracks", p4_clean, b4)

def process_img1_failures():
    """media_1790599365170.jpg: (b) Flap tear, (c) Breakdown hole, (d) Longitudinal cut."""
    src = os.path.join(UPLOAD_DIR, "media_1790599365170.jpg")
    if not os.path.exists(src):
        return
    img = cv2.imread(src)
    
    # (b) Flap tear: x: 120..233, y: 0..200
    pb = img[0:200, 120:233]
    pb_clean = inpaint_annotation_overlay(pb)
    bb = [(2, 57 / 113.0, 100 / 200.0, 85 / 113.0, 150 / 200.0)]
    save_sample(CRACKS_DIR, "conveyor_severe_edge_flap_tear", pb_clean, bb)
    
    # (c) Breakdown puncture hole: x: 240..353, y: 0..200
    pc = img[0:200, 240:353]
    pc_clean = inpaint_annotation_overlay(pc)
    bc = [(0, 56 / 113.0, 110 / 200.0, 55 / 113.0, 140 / 200.0)]
    save_sample(HOLES_DIR, "conveyor_deep_puncture_breakdown", pc_clean, bc)
    
    # (d) Long cut: x: 360..473, y: 0..200
    pd = img[0:200, 360:473]
    pd_clean = inpaint_annotation_overlay(pd)
    bd = [(2, 56 / 113.0, 100 / 200.0, 35 / 113.0, 190 / 200.0)]
    save_sample(CRACKS_DIR, "conveyor_longitudinal_cut_channel", pd_clean, bd)

def process_img3_defects():
    """media_1790599365175.png: Scratches, horizontal tear with cord exposure, worn surface."""
    src = os.path.join(UPLOAD_DIR, "media_1790599365175.png")
    if not os.path.exists(src):
        return
    img = cv2.imread(src)
    
    # Use row b (bottom half: y: 280..535)
    # Panel 1: Scratch 1 (x: 0..250)
    p1 = img[280:535, 0:250]
    p1_clean = inpaint_annotation_overlay(p1)
    b1 = [(2, 125 / 250.0, 85 / 255.0, 175 / 250.0, 45 / 255.0)]
    save_sample(CRACKS_DIR, "conveyor_fine_scratch_line", p1_clean, b1)
    
    # Panel 2: Scratch 2 (x: 255..505)
    p2 = img[280:535, 255:505]
    p2_clean = inpaint_annotation_overlay(p2)
    b2 = [
        (2, 125 / 250.0, 95 / 255.0, 205 / 250.0, 45 / 255.0),
        (2, 125 / 250.0, 220 / 255.0, 180 / 250.0, 35 / 255.0)
    ]
    save_sample(CRACKS_DIR, "conveyor_dual_scratch_tracks", p2_clean, b2)
    
    # Panel 3: Horizontal tear with cord fray (x: 515..755)
    p3 = img[280:535, 515:755]
    p3_clean = inpaint_annotation_overlay(p3)
    b3 = [(2, 120 / 240.0, 110 / 255.0, 190 / 240.0, 50 / 255.0)]
    save_sample(CRACKS_DIR, "conveyor_horizontal_tear_cord_fray", p3_clean, b3)
    
    # Panel 4: Severe surface worn patches (x: 765..1020)
    p4 = img[280:535, 765:1020]
    p4_clean = inpaint_annotation_overlay(p4)
    pw4 = p4.shape[1]
    b4 = [
        (2, 105 / pw4, 115 / 255.0, 85 / pw4, 60 / 255.0),
        (2, 205 / pw4, 115 / 255.0, 85 / pw4, 55 / 255.0)
    ]
    save_sample(CRACKS_DIR, "conveyor_severe_surface_worn_patches", p4_clean, b4)

if __name__ == "__main__":
    print("=== Extracting and Annotating Defects from User Images ===")
    process_img4_8grid()
    process_img0_4surveillance()
    process_img1_failures()
    process_img3_defects()
    print("=== Extraction & Inpainting Complete! ===")
