import json
import math
import subprocess
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

SCRIPT_DIR = Path(__file__).resolve().parent
TRAILER_DIR = SCRIPT_DIR.parent
REPO_DIR = TRAILER_DIR.parent
KEYFRAMES_DIR = TRAILER_DIR / "keyframes"
AUDIO_DIR = TRAILER_DIR / "audio"
REPO_ASSETS = REPO_DIR / "docs" / "assets"

W, H = 1080, 1920
FPS = 30

# Fonts (Ubuntu/Debian defaults)
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_MONO_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"
FONT_MONO = "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf"

_font_cache = {}


def get_font(path: str, size: int):
    key = (path, size)
    if key not in _font_cache:
        _font_cache[key] = ImageFont.truetype(path, size)
    return _font_cache[key]


def load_cover_9x16(path: Path, scale_buffer: float = 1.25, focus_y: float = 0.5) -> Image.Image:
    """Load an image and resize/crop to a 9:16 oversampled buffer for smooth Ken Burns."""
    img = Image.open(path).convert("RGB")
    iw, ih = img.size
    target_w = int(round(W * scale_buffer))
    target_h = int(round(H * scale_buffer))
    scale = max(target_w / iw, target_h / ih)
    nw = int(round(iw * scale))
    nh = int(round(ih * scale))
    img = img.resize((nw, nh), Image.Resampling.LANCZOS)
    left = max(0, (nw - target_w) // 2)
    top = int(round(max(0, nh - target_h) * focus_y))
    return img.crop((left, top, left + target_w, top + target_h))


def load_portrait_9x16(path: Path, scale_buffer: float = 1.22) -> Image.Image:
    """Frame a square/4:3 Diary Room portrait cleanly into 9:16 vertical."""
    raw = Image.open(path).convert("RGB")
    iw, ih = raw.size
    tw = int(round(W * scale_buffer))
    th = int(round(H * scale_buffer))

    if iw / ih > 1.1:
        s_fit = (tw * 1.42) / iw
        nw, nh = int(round(iw * s_fit)), int(round(ih * s_fit))
        fg = raw.resize((nw, nh), Image.Resampling.LANCZOS)
        bg = raw.resize((tw, th), Image.Resampling.BICUBIC).filter(ImageFilter.GaussianBlur(radius=42))
        bg = ImageEnhance.Brightness(bg).enhance(0.32)
        px = (tw - nw) // 2
        py = int(th * 0.46) - nh // 2
        mask = Image.new("L", (nw, nh), 255)
        m_arr = np.array(mask, dtype=np.float32)
        fade = max(1, int(nh * 0.16))
        ramp = np.linspace(0.0, 255.0, fade)
        m_arr[:fade, :] = ramp[:, None]
        m_arr[-fade:, :] = ramp[::-1, None]
        mask = Image.fromarray(m_arr.astype(np.uint8), mode="L")
        bg.paste(fg, (px, py), mask)
        return bg
    else:
        scale = max(tw / iw, th / ih)
        nw, nh = int(round(iw * scale)), int(round(ih * scale))
        img = raw.resize((nw, nh), Image.Resampling.LANCZOS)
        left = (nw - tw) // 2
        top = int((nh - th) * 0.35)
        return img.crop((left, top, left + tw, top + th))


def ease_in_out(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def ease_out(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return 1.0 - (1.0 - t) ** 3


def ken_burns(buf: Image.Image, zoom: float, cx: float = 0.5, cy: float = 0.5) -> Image.Image:
    bw, bh = buf.size
    crop_w = bw / zoom
    crop_h = bh / zoom
    if crop_w / crop_h > W / H:
        crop_w = crop_h * (W / H)
    else:
        crop_h = crop_w * (H / W)
    max_x = max(0.0, bw - crop_w)
    max_y = max(0.0, bh - crop_h)
    x0 = max_x * max(0.0, min(1.0, cx))
    y0 = max_y * max(0.0, min(1.0, cy))
    return buf.crop((x0, y0, x0 + crop_w, y0 + crop_h)).resize((W, H), Image.Resampling.BILINEAR)


def build_vignette_overlay() -> Image.Image:
    arr = np.zeros((H, W, 4), dtype=np.uint8)
    y = np.linspace(0.0, 1.0, H)
    top_a = np.clip((0.22 - y) / 0.22, 0.0, 1.0) ** 1.6 * 185
    bot_a = np.clip((y - 0.70) / 0.30, 0.0, 1.0) ** 1.5 * 210
    alpha = np.clip(top_a + bot_a, 0, 225).astype(np.uint8)
    arr[:, :, 0] = 5
    arr[:, :, 1] = 10
    arr[:, :, 2] = 15
    arr[:, :, 3] = alpha[:, None]
    return Image.fromarray(arr, mode="RGBA")


def build_scanlines_overlay() -> Image.Image:
    arr = np.zeros((H, W, 4), dtype=np.uint8)
    arr[::4, :, 3] = 18
    return Image.fromarray(arr, mode="RGBA")


def apply_rgb_glitch(img: Image.Image, shift: int = 14, tint_red: float = 0.0) -> Image.Image:
    arr = np.array(img)
    out = arr.copy()
    if shift > 0:
        out[:, shift:, 0] = arr[:, :-shift, 0]
        out[:, :-shift, 2] = arr[:, shift:, 2]
        for sy, sh, dx in [(420, 48, shift * 2), (980, 34, -shift * 2), (1320, 56, shift)]:
            out[sy:sy + sh] = np.roll(out[sy:sy + sh], dx, axis=1)
    if tint_red > 0:
        out[:, :, 0] = np.clip(out[:, :, 0].astype(np.float32) * (1.0 + 0.35 * tint_red) + 28 * tint_red, 0, 255).astype(np.uint8)
        out[:, :, 1] = np.clip(out[:, :, 1].astype(np.float32) * (1.0 - 0.25 * tint_red), 0, 255).astype(np.uint8)
        out[:, :, 2] = np.clip(out[:, :, 2].astype(np.float32) * (1.0 - 0.25 * tint_red), 0, 255).astype(np.uint8)
    return Image.fromarray(out, mode="RGB")


def draw_rounded_box(draw: ImageDraw.ImageDraw, xy, radius, fill, outline=None, width=1):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)


def draw_broadcast_hud(
    frame: Image.Image,
    cam_label: str,
    day_num: int,
    t_sec: float,
    rec_color=(239, 68, 68),
    show_brackets: bool = True,
):
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    top_y = 180
    draw_rounded_box(d, (54, top_y, 650, top_y + 60), radius=10, fill=(8, 14, 22, 185), outline=(34, 211, 238, 95), width=2)

    pulse = 0.55 + 0.45 * math.sin(t_sec * 7.5)
    dot_a = int(255 * pulse)
    d.ellipse((74, top_y + 20, 94, top_y + 40), fill=(rec_color[0], rec_color[1], rec_color[2], dot_a))

    f_live = get_font(FONT_MONO_BOLD, 24)
    f_cam = get_font(FONT_MONO_BOLD, 22)
    d.text((104, top_y + 16), "LIVE", font=f_live, fill=(248, 113, 113, 255))
    d.line((178, top_y + 14, 178, top_y + 46), fill=(148, 163, 184, 110), width=2)
    d.text((194, top_y + 18), cam_label, font=f_cam, fill=(226, 232, 240, 245))

    draw_rounded_box(d, (774, top_y, 1026, top_y + 60), radius=10, fill=(8, 14, 22, 185), outline=(245, 158, 11, 130), width=2)
    d.text((796, top_y + 17), f"DAY {day_num:02d} / 90", font=f_live, fill=(251, 191, 36, 255))

    mm = int(t_sec // 60)
    ss = int(t_sec % 60)
    ff = int((t_sec - int(t_sec)) * FPS)
    tc = f"TC 00:{mm:02d}:{ss:02d}:{ff:02d}  //  EDEN-OS"
    f_tc = get_font(FONT_MONO, 18)
    d.text((712, top_y + 72), tc, font=f_tc, fill=(148, 163, 184, 180))

    if show_brackets:
        bc = (34, 211, 238, 105)
        L = 34
        bx0, bx1 = 54, W - 54
        by0, by1 = 274, 1495
        d.line((bx0, by0, bx0 + L, by0), fill=bc, width=2)
        d.line((bx0, by0, bx0, by0 + L), fill=bc, width=2)
        d.line((bx1 - L, by0, bx1, by0), fill=bc, width=2)
        d.line((bx1, by0, bx1, by0 + L), fill=bc, width=2)
        d.line((bx0, by1, bx0 + L, by1), fill=bc, width=2)
        d.line((bx0, by1 - L, bx0, by1), fill=bc, width=2)
        d.line((bx1 - L, by1, bx1, by1), fill=bc, width=2)
        d.line((bx1, by1 - L, bx1, by1), fill=bc, width=2)

    return Image.alpha_composite(frame.convert("RGBA"), ov).convert("RGB")


def draw_chyron(
    frame: Image.Image,
    tag: str,
    headline: str,
    accent=(34, 211, 238),
    slide_prog: float = 1.0,
    y_pos: int = 1368,
):
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    p = ease_out(slide_prog)
    dx = int((1.0 - p) * -140)
    alpha_scale = p

    x0, x1 = 68 + dx, W - 68 + dx
    y0, y1 = y_pos, y_pos + 112

    bg_a = int(205 * alpha_scale)
    bd_a = int(170 * alpha_scale)
    tx_a = int(250 * alpha_scale)

    draw_rounded_box(
        d, (x0, y0, x1, y1), radius=14,
        fill=(7, 12, 20, bg_a),
        outline=(accent[0], accent[1], accent[2], bd_a),
        width=2,
    )
    d.rounded_rectangle((x0 + 6, y0 + 10, x0 + 16, y1 - 10), radius=4, fill=(accent[0], accent[1], accent[2], tx_a))

    f_tag = get_font(FONT_MONO_BOLD, 22)
    f_head = get_font(FONT_BOLD, 30)
    d.text((x0 + 36, y0 + 18), tag, font=f_tag, fill=(accent[0], accent[1], accent[2], tx_a))
    d.text((x0 + 36, y0 + 54), headline, font=f_head, fill=(248, 250, 252, tx_a))

    return Image.alpha_composite(frame.convert("RGBA"), ov).convert("RGB")


def draw_ai_reticle(frame: Image.Image, prog: float):
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    p = ease_out(min(1.0, prog * 2.2))
    cx, cy = 540, 770
    r = int(235 - 30 * p)
    col = (34, 211, 238, int(220 * p))
    s = r
    L = 44
    for sx, sy in [(-1, -1), (1, -1), (-1, 1), (1, 1)]:
        px, py = cx + sx * s, cy + sy * s
        d.line((px, py, px - sx * L, py), fill=col, width=4)
        d.line((px, py, px, py - sy * L), fill=col, width=4)
    d.line((cx - 18, cy, cx + 18, cy), fill=(34, 211, 238, int(140 * p)), width=2)
    d.line((cx, cy - 18, cx, cy + 18), fill=(34, 211, 238, int(140 * p)), width=2)

    bx0, by0, bx1, by1 = 230, 1040, 850, 1142
    draw_rounded_box(d, (bx0, by0, bx1, by1), radius=10, fill=(6, 15, 24, int(205 * p)), outline=(34, 211, 238, int(200 * p)), width=2)
    f1 = get_font(FONT_MONO_BOLD, 24)
    f2 = get_font(FONT_MONO_BOLD, 26)
    d.text((bx0 + 28, by0 + 18), "AGENT: MAYA_VANCE  //  LLM-CORE", font=f1, fill=(34, 211, 238, int(255 * p)))
    d.text((bx0 + 28, by0 + 56), "BIOLOGICAL HUMAN:  FALSE", font=f2, fill=(248, 113, 113, int(255 * p)))
    return Image.alpha_composite(frame.convert("RGBA"), ov).convert("RGB")


def draw_alliance_graph(frame: Image.Image, prog: float):
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    p1 = ease_out(min(1.0, prog * 2.2))
    p2 = ease_out(max(0.0, (prog - 0.30) * 2.4))

    m_pt = (390, 1080)
    z_pt = (560, 1085)
    k_pt = (828, 920)

    ex = int(m_pt[0] + (z_pt[0] - m_pt[0]) * p1)
    ey = int(m_pt[1] + (z_pt[1] - m_pt[1]) * p1)
    d.line((m_pt[0], m_pt[1], ex, ey), fill=(16, 185, 129, int(235 * p1)), width=5)

    for pt in [m_pt, z_pt]:
        d.ellipse((pt[0] - 14, pt[1] - 14, pt[0] + 14, pt[1] + 14), outline=(52, 211, 153, int(240 * p1)), width=3)
        d.ellipse((pt[0] - 5, pt[1] - 5, pt[0] + 5, pt[1] + 5), fill=(52, 211, 153, int(255 * p1)))

    f_mono = get_font(FONT_MONO_BOLD, 22)
    draw_rounded_box(d, (180, 965, 650, 1020), radius=8, fill=(6, 22, 18, int(205 * p1)), outline=(16, 185, 129, int(220 * p1)), width=2)
    d.text((202, 980), "MAYA ↔ ZARA  //  TRUST +62", font=f_mono, fill=(52, 211, 153, int(255 * p1)))

    if p2 > 0.01:
        rx = int(z_pt[0] + (k_pt[0] - z_pt[0]) * p2)
        ry = int(z_pt[1] + (k_pt[1] - z_pt[1]) * p2)
        d.line((z_pt[0], z_pt[1], rx, ry), fill=(244, 63, 94, int(225 * p2)), width=4)
        d.ellipse((k_pt[0] - 16, k_pt[1] - 16, k_pt[0] + 16, k_pt[1] + 16), outline=(244, 63, 94, int(240 * p2)), width=3)
        draw_rounded_box(d, (600, 818, 995, 872), radius=8, fill=(28, 8, 14, int(205 * p2)), outline=(244, 63, 94, int(220 * p2)), width=2)
        d.text((622, 833), "RIVAL DETECTED  //  -36", font=f_mono, fill=(251, 113, 133, int(255 * p2)))

    return Image.alpha_composite(frame.convert("RGBA"), ov).convert("RGB")


def draw_betrayal_fracture(frame: Image.Image, prog: float):
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    p = ease_out(min(1.0, prog * 3.0))
    pts = [(465, 835), (510, 825), (535, 855), (565, 818), (615, 838)]
    d.line(pts, fill=(244, 63, 94, int(240 * p)), width=5)
    f_mono = get_font(FONT_MONO_BOLD, 24)
    draw_rounded_box(d, (255, 650, 825, 712), radius=10, fill=(32, 6, 12, int(215 * p)), outline=(244, 63, 94, int(240 * p)), width=2)
    d.text((285, 668), "ALLIANCE FRACTURED  //  TRUST -42", font=f_mono, fill=(251, 113, 133, int(255 * p)))
    return Image.alpha_composite(frame.convert("RGBA"), ov).convert("RGB")


def draw_live_chat_cascade(frame: Image.Image, prog: float):
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    messages = [
        ("@eden_live", "WATCHER-01 locked on — vote now!", (34, 211, 238)),
        ("@maya_stan", "Drop rations!! Camp is starving", (251, 191, 36)),
        ("VIP_DONOR", "Triggered $50 Blackout Storm!", (244, 63, 94)),
    ]
    f_user = get_font(FONT_MONO_BOLD, 22)
    f_msg = get_font(FONT_BOLD, 22)
    base_y = 1140
    for i, (user, msg, col) in enumerate(messages):
        t_in = prog * 1.5 - i * 0.28
        if t_in <= 0:
            continue
        p = ease_out(min(1.0, t_in * 2.5))
        y = base_y + i * 74 + int((1.0 - p) * 28)
        a = int(235 * p)
        draw_rounded_box(d, (68, y, 760, y + 60), radius=10, fill=(8, 14, 24, int(195 * p)), outline=(col[0], col[1], col[2], int(155 * p)), width=2)
        d.text((88, y + 17), user, font=f_user, fill=(col[0], col[1], col[2], a))
        d.text((262, y + 17), msg, font=f_msg, fill=(241, 245, 249, a))
    return Image.alpha_composite(frame.convert("RGBA"), ov).convert("RGB")


def draw_title_lockup(frame: Image.Image, prog: float, t_sec: float):
    arr = np.array(frame, dtype=np.float32)
    y = np.linspace(0.0, 1.0, H)
    darken = 1.0 - 0.52 * ease_out(min(1.0, prog * 1.8)) * np.exp(-((y - 0.42) / 0.34) ** 2)
    arr *= darken[:, None, None]
    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")

    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    rng = np.random.default_rng(42)
    for _ in range(32):
        ex = int(rng.uniform(120, W - 120) + math.sin(t_sec * rng.uniform(1.2, 2.8) + rng.uniform(0, 6)) * 22)
        speed = rng.uniform(70, 180)
        ey = int((rng.uniform(400, 1900) - prog * speed * 4.5) % 1600 + 180)
        er = int(rng.choice([2, 3, 4]))
        ea = int(rng.uniform(100, 220) * (1.0 - max(0.0, (prog - 0.82) / 0.18)))
        d.ellipse((ex - er, ey - er, ex + er, ey + er), fill=(251, 146, 60, ea))

    p1 = ease_out(min(1.0, prog * 2.4))
    p2 = ease_out(max(0.0, (prog - 0.18) * 2.4))
    p3 = ease_out(max(0.0, (prog - 0.38) * 2.4))

    def center_text(text, font, y_px, fill):
        bbox = d.textbbox((0, 0), text, font=font)
        tw = bbox[2] - bbox[0]
        d.text(((W - tw) // 2, y_px), text, font=font, fill=fill)

    f_eye = get_font(FONT_MONO_BOLD, 24)
    center_text("AUTONOMOUS AI REALITY SURVIVAL", f_eye, 520 + int((1 - p1) * 18), (34, 211, 238, int(245 * p1)))

    f_title = get_font(FONT_BOLD, 102)
    ty = 574 + int((1 - p1) * 22)
    center_text("PROJECT EDEN", f_title, ty + 6, (0, 0, 0, int(190 * p1)))
    center_text("PROJECT EDEN", f_title, ty, (248, 250, 252, int(255 * p1)))

    if p2 > 0.01:
        line_w = int(340 * p2)
        d.line((W // 2 - line_w, 718, W // 2 + line_w, 718), fill=(245, 158, 11, int(220 * p2)), width=3)
        f_sub = get_font(FONT_BOLD, 64)
        center_text("9 0   D A Y S", f_sub, 744 + int((1 - p2) * 14), (251, 191, 36, int(255 * p2)))

    if p3 > 0.01:
        py = 890 + int((1 - p3) * 16)
        draw_rounded_box(
            d, (215, py, 865, py + 78), radius=39,
            fill=(8, 18, 28, int(215 * p3)),
            outline=(34, 211, 238, int(235 * p3)),
            width=3,
        )
        f_cta = get_font(FONT_BOLD, 30)
        center_text("WATCH THE LIVE BROADCAST", f_cta, py + 21, (240, 249, 255, int(255 * p3)))

        f_url = get_font(FONT_MONO_BOLD, 26)
        center_text("ajay04p.github.io/project-eden-live", f_url, py + 104, (148, 163, 184, int(245 * p3)))

    res = Image.alpha_composite(out.convert("RGBA"), ov).convert("RGB")
    if prog > 0.84:
        fade = max(0.0, 1.0 - (prog - 0.84) / 0.16)
        res = ImageEnhance.Brightness(res).enhance(fade)
    return res


def main():
    tl_path = AUDIO_DIR / "vo_timeline.json"
    vo_wav = AUDIO_DIR / "vo_master.wav"
    with open(tl_path) as f:
        meta = json.load(f)

    total_dur = meta["total_duration"]
    shot_list = meta["shots"]
    total_frames = int(round(total_dur * FPS))

    print(f"Loading 9:16 assets for {total_dur:.2f}s ({total_frames} frames @ {FPS}fps)...")

    assets = {
        "compound": load_cover_9x16(KEYFRAMES_DIR / "shot01_compound_wide.jpg", 1.24),
        "firepit_drone": load_cover_9x16(KEYFRAMES_DIR / "shot03_firepit_drone.jpg", 1.24),
        "alliance": load_cover_9x16(KEYFRAMES_DIR / "shot04_secret_alliance.jpg", 1.22),
        "arena": load_cover_9x16(KEYFRAMES_DIR / "shot06_arena_vertical.jpg", 1.24),
        "betrayal": load_cover_9x16(KEYFRAMES_DIR / "shot07_predawn_betrayal.jpg", 1.22),
        "watcher": load_cover_9x16(KEYFRAMES_DIR / "shot08_watcher_drone.jpg", 1.24),
        "supply": load_cover_9x16(KEYFRAMES_DIR / "shot09_supply_drop.jpg", 1.24),
        "storm": load_cover_9x16(KEYFRAMES_DIR / "shot10_blackout_storm.jpg", 1.22),
        "leak": load_cover_9x16(KEYFRAMES_DIR / "shot11_leaked_confessional.jpg", 1.22),
        "embers": load_cover_9x16(KEYFRAMES_DIR / "shot12_elimination_embers.jpg", 1.22),
        "maya": load_portrait_9x16(REPO_ASSETS / "maya.jpg"),
        "marcus": load_portrait_9x16(REPO_ASSETS / "marcus.jpg"),
        "zara": load_portrait_9x16(REPO_ASSETS / "zara.jpg"),
        "devon": load_portrait_9x16(REPO_ASSETS / "devon.jpg"),
        "elena": load_portrait_9x16(REPO_ASSETS / "elena.jpg"),
        "kai": load_portrait_9x16(REPO_ASSETS / "kai.jpg"),
    }

    vignette = build_vignette_overlay()
    scanlines = build_scanlines_overlay()

    out_mp4 = REPO_DIR / "docs" / "project_eden_trailer_9x16.mp4"

    cmd = [
        "ffmpeg", "-y", "-v", "warning",
        "-f", "rawvideo",
        "-vcodec", "rawvideo",
        "-s", f"{W}x{H}",
        "-pix_fmt", "rgb24",
        "-r", str(FPS),
        "-i", "-",
        "-i", str(vo_wav),
        "-map", "0:v:0",
        "-map", "1:a:0",
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "17",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "192k",
        "-movflags", "+faststart",
        "-shortest",
        str(out_mp4),
    ]

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)

    def find_shot(t):
        for s in shot_list:
            if s["start"] <= t < s["end"]:
                return s
        return shot_list[-1]

    strobe_cast = ["marcus", "zara", "devon", "elena", "kai"]
    montage_cast = ["zara", "devon", "elena"]

    for fi in range(total_frames):
        t = fi / FPS
        s = find_shot(t)
        sid = s["shot_id"]
        prog = max(0.0, min(1.0, (t - s["start"]) / max(0.001, s["duration"])))

        if sid == "shot01":
            z = 1.0 + 0.16 * ease_in_out(prog)
            frame = ken_burns(assets["compound"], z, 0.5, 0.52 - 0.06 * prog)
            frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
            frame = Image.alpha_composite(frame.convert("RGBA"), scanlines).convert("RGB")
            frame = draw_broadcast_hud(frame, "CAM 01 · COMPOUND EDEN", 1, t)
            if t < 0.35:
                frame = ImageEnhance.Brightness(frame).enhance(t / 0.35)

        elif sid == "shot02":
            if prog < 0.52:
                idx = min(len(strobe_cast) - 1, int((prog / 0.52) * len(strobe_cast)))
                sub_p = ((prog / 0.52) * len(strobe_cast)) % 1.0
                cname = strobe_cast[idx]
                frame = ken_burns(assets[cname], 1.04 + 0.08 * sub_p, 0.5, 0.45)
                if sub_p < 0.16:
                    frame = ImageEnhance.Brightness(frame).enhance(1.32)
                frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
                frame = draw_broadcast_hud(frame, f"ID SCAN · {cname.upper()}", 1, t)
            else:
                sub_p = (prog - 0.52) / 0.48
                frame = ken_burns(assets["maya"], 1.04 + 0.10 * ease_out(sub_p), 0.5, 0.45)
                if sub_p < 0.22:
                    frame = apply_rgb_glitch(frame, shift=16)
                frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
                frame = Image.alpha_composite(frame.convert("RGBA"), scanlines).convert("RGB")
                frame = draw_ai_reticle(frame, sub_p)
                frame = draw_broadcast_hud(frame, "CAM 04 · AI DIAGNOSTIC", 1, t)

        elif sid == "shot03":
            z = 1.05 + 0.11 * ease_in_out(prog)
            cy = 0.25 + 0.35 * ease_in_out(prog)
            frame = ken_burns(assets["firepit_drone"], z, 0.5, cy)
            frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
            frame = Image.alpha_composite(frame.convert("RGBA"), scanlines).convert("RGB")
            frame = draw_broadcast_hud(frame, "CAM 05 · WATCHER-01 DRONE", 3, t)
            frame = draw_chyron(frame, "WATCHER-01 ON AIR", "6 AI CONTESTANTS · ZERO SCRIPT", (34, 211, 238), prog * 2.5)

        elif sid == "shot04":
            z = 1.02 + 0.10 * ease_in_out(prog)
            cx = 0.44 + 0.12 * ease_in_out(prog)
            frame = ken_burns(assets["alliance"], z, cx, 0.52)
            frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
            frame = draw_alliance_graph(frame, prog)
            frame = draw_broadcast_hud(frame, "CAM 02 · NORTH GLASS WALL", 14, t)
            frame = draw_chyron(frame, "SECRET ALLIANCE FORMED", "UNSCRIPTED SOCIAL-TRUST ENGINE", (16, 185, 129), prog * 2.5)

        elif sid == "shot05":
            if prog < 0.56:
                sp = prog / 0.56
                frame = ken_burns(assets["maya"], 1.03 + 0.09 * sp, 0.5, 0.46)
                frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
                frame = draw_broadcast_hud(frame, "CAM 04 · DIARY ROOM", 24, t)
                frame = draw_chyron(frame, "DIARY ROOM · CONFESSIONAL", "MAYA VANCE  //  STRATEGIST", (245, 158, 11), sp * 3.0)
            else:
                sp = (prog - 0.56) / 0.44
                frame = ken_burns(assets["kai"], 1.04 + 0.09 * sp, 0.5, 0.46)
                frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
                frame = draw_broadcast_hud(frame, "CAM 04 · DIARY ROOM", 24, t)
                frame = draw_chyron(frame, "DIARY ROOM · CONFESSIONAL", "KAI STERLING  //  LONE WOLF", (245, 158, 11), sp * 3.2)

        elif sid == "shot06":
            z = 1.01 + 0.15 * ease_out(prog)
            jitter_x = 0.5 + 0.008 * math.sin(t * 9.0)
            jitter_y = 0.54 + 0.006 * math.cos(t * 7.5)
            frame = ken_burns(assets["arena"], z, jitter_x, jitter_y)
            frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
            frame = draw_broadcast_hud(frame, "CAM 03 · CHALLENGE ARENA", 33, t)
            frame = draw_chyron(frame, "IMMUNITY CHALLENGE", "BATTLE FOR SAFETY & RATIONS", (34, 211, 238), prog * 3.0)

        elif sid == "shot07":
            z = 1.02 + 0.11 * ease_in_out(prog)
            frame = ken_burns(assets["betrayal"], z, 0.5, 0.48)
            if 0.55 <= prog < 0.72:
                frame = apply_rgb_glitch(frame, shift=14, tint_red=0.55)
            frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
            if prog >= 0.55:
                frame = draw_betrayal_fracture(frame, (prog - 0.55) / 0.45)
            frame = draw_broadcast_hud(frame, "CAM 02 · FIREPIT PRE-DAWN", 47, t)
            frame = draw_chyron(frame, "BETRAYAL ALERT", "MARCUS & ELENA TRUST COLLAPSE", (244, 63, 94), max(0.0, (prog - 0.35) * 3.0))

        elif sid == "shot08":
            z = 1.00 + 0.16 * ease_out(prog)
            frame = ken_burns(assets["watcher"], z, 0.5, 0.48)
            frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
            frame = Image.alpha_composite(frame.convert("RGBA"), scanlines).convert("RGB")
            frame = draw_live_chat_cascade(frame, prog)
            frame = draw_broadcast_hud(frame, "WATCHER-01 · AUDIENCE LINK", 54, t)

        elif sid == "shot09":
            z = 1.06 + 0.10 * prog
            cy = 0.28 + 0.36 * ease_in_out(prog)
            frame = ken_burns(assets["supply"], z, 0.5, cy)
            frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
            frame = draw_broadcast_hud(frame, "CAM 01 · TRACTOR BEAM", 61, t)
            frame = draw_chyron(frame, "AUDIENCE SUPPLY DROP  //  $25", "+4 EMERGENCY RATIONS DEPLOYED", (34, 211, 238), prog * 3.5)

        elif sid == "shot10":
            z = 1.02 + 0.10 * prog
            shake_x = 0.5 + (0.015 * math.sin(t * 42) if prog < 0.35 else 0.004 * math.sin(t * 14))
            frame = ken_burns(assets["storm"], z, shake_x, 0.48)
            if prog < 0.12 or (0.46 <= prog <= 0.54):
                frame = ImageEnhance.Brightness(frame).enhance(1.55)
            elif 0.12 <= prog < 0.20:
                frame = ImageEnhance.Brightness(frame).enhance(0.65)
            frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
            frame = draw_broadcast_hud(frame, "CAM 01 · POWER FAILURE", 68, t)
            frame = draw_chyron(frame, "BLACKOUT STORM  //  $50", "FLOODLIGHTS OFFLINE · MORALE -30%", (245, 158, 11), prog * 3.5)

        elif sid == "shot11":
            z = 1.02 + 0.12 * ease_out(prog)
            frame = ken_burns(assets["leak"], z, 0.5, 0.44)
            if prog < 0.18:
                frame = apply_rgb_glitch(frame, shift=18, tint_red=0.65)
            frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
            frame = Image.alpha_composite(frame.convert("RGBA"), scanlines).convert("RGB")
            frame = draw_broadcast_hud(frame, "OVERRIDE · BROADCAST LEAK", 74, t)
            frame = draw_chyron(frame, "SECRET ALLIANCE LEAKED  //  $100", "DIARY ROOM CLIP AIRED TO CAMP", (244, 63, 94), prog * 3.5)

        elif sid == "shot12":
            spin_day = min(90, max(1, int(1 + prog * 89)))
            if prog < 0.30:
                sp = prog / 0.30
                frame = ken_burns(assets["embers"], 1.04 + 0.12 * sp, 0.5, 0.62)
                frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
                frame = draw_broadcast_hud(frame, "ELIMINATION COUNCIL", spin_day, t)
                frame = draw_chyron(frame, "24/7 AUTONOMOUS BROADCAST", "LIVE ELIMINATION COUNCIL", (245, 158, 11), 1.0)
            elif prog < 0.68:
                sp = (prog - 0.30) / 0.38
                idx = min(2, int(sp * 3))
                sub_p = (sp * 3) % 1.0
                cname = montage_cast[idx]
                frame = ken_burns(assets[cname], 1.06 + 0.08 * sub_p, 0.5, 0.46)
                if sub_p < 0.15:
                    frame = ImageEnhance.Brightness(frame).enhance(1.28)
                frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
                frame = draw_broadcast_hud(frame, f"CAM 04 · {cname.upper()}", spin_day, t)
                frame = draw_chyron(frame, "ZERO ACTORS · ZERO SCRIPT", "REAL-TIME LLM AGENTS", (34, 211, 238), 1.0)
            else:
                sp = (prog - 0.68) / 0.32
                frame = ken_burns(assets["compound"], 1.18 - 0.16 * sp, 0.5, 0.50)
                if sp < 0.15:
                    frame = apply_rgb_glitch(frame, shift=12)
                frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
                frame = draw_broadcast_hud(frame, "CAM 01 · DAY 90 FINALE", 90, t)
                frame = draw_chyron(frame, "INFINITE DRAMA", "DIRECTED LIVE BY YOU", (244, 63, 94), 1.0)

        else:
            z = 1.06 - 0.05 * ease_out(prog)
            frame = ken_burns(assets["embers"], z, 0.5, 0.56)
            frame = Image.alpha_composite(frame.convert("RGBA"), vignette).convert("RGB")
            frame = draw_title_lockup(frame, prog, t)

        proc.stdin.write(frame.tobytes())

        if (fi + 1) % 150 == 0 or fi == total_frames - 1:
            print(f"Rendered {fi + 1}/{total_frames} frames ({(fi + 1) / total_frames * 100:.0f}%)", flush=True)

    proc.stdin.close()
    ret = proc.wait()
    if ret != 0:
        raise RuntimeError(f"ffmpeg exited with status {ret}")
    print(f"DONE! Saved video to: {out_mp4}")


if __name__ == "__main__":
    main()
