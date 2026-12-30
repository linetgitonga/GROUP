"""
Optimize Campus Memories Gallery media into browser-friendly, lightweight assets.
Originals in img/Upload photos... are NEVER modified or deleted.

Outputs:
  img/gallery/full/<slug>.jpg       (images, max 1600px, progressive JPEG q80)
  img/gallery/thumbs/<slug>.jpg     (image & video posters, max 600px, JPEG q74)
  img/gallery/videos/<slug>.mp4     (videos, H.264/AAC yuv420p faststart, max 720p)
  img/optimized/hero-memories.jpg   (IMG_4914.JPG optimized for homepage carousel)
  data/gallery.json                 (manifest consumed by gallery.html)
"""

import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageOps
import pillow_heif
import imageio_ffmpeg

pillow_heif.register_heif_opener()

ROOT = Path(__file__).resolve().parent.parent
IMG_ROOT = ROOT / "img"
GALLERY_SRC = next(
    p for p in IMG_ROOT.iterdir() if p.is_dir() and p.name.startswith("Upload photos")
)
OUT_BASE = IMG_ROOT / "gallery"
OUT_FULL = OUT_BASE / "full"
OUT_THUMBS = OUT_BASE / "thumbs"
OUT_VIDEOS = OUT_BASE / "videos"
OUT_HERO = IMG_ROOT / "optimized" / "hero-memories.jpg"
MANIFEST_PATH = ROOT / "data" / "gallery.json"

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}
VIDEO_EXTS = {".mp4", ".mov"}
EXCLUDED_STEMS = {
    "20241228_145111",
    "VID_20221005_170710 - Manirakiza Bertrand",
    "VID_20221005_170710 - Manirakiza Bertrand(1)",
}

MAX_FULL_DIM = 1600
MAX_THUMB_DIM = 600
FULL_QUALITY = 80
THUMB_QUALITY = 74
HERO_MAX_WIDTH = 1920
HERO_QUALITY = 82

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def slugify(name: str) -> str:
    stem = Path(name).stem
    stem = re.sub(r"[^a-zA-Z0-9]+", "-", stem).strip("-").lower()
    if len(stem) > 48:
        stem = stem[:48].rstrip("-")
    return stem or "memory"


def parse_credit(filename: str) -> str:
    stem = Path(filename).stem
    if " - " in stem:
        candidate = stem.split(" - ")[-1].strip()
        # Filter out generic suffixes like "Copy" or phone numbers
        if candidate and candidate.lower() not in {"copy", "edit"} and len(candidate) <= 40:
            # Clean trailing (1) etc.
            candidate = re.sub(r"\s*\(\d+\)\s*$", "", candidate).strip()
            # Normalize known casing quirks
            if candidate.isupper() and len(candidate) > 3:
                candidate = candidate.title()
            return candidate
    return ""


def parse_year(filename: str) -> str:
    # Match YYYYMMDD or YYYY-MM-DD in filename
    m = re.search(r"(202[2-6])[-_]?(0[1-9]|1[0-2])[-_]?(0[1-9]|[12]\d|3[01])", filename)
    if m:
        return m.group(1)
    m2 = re.search(r"(?<!\d)(202[2-6])(?!\d)", filename)
    if m2:
        return m2.group(1)
    return ""


def parse_date(filename: str) -> str:
    m = re.search(r"(202[2-6])[-_]?(0[1-9]|1[0-2])[-_]?(0[1-9]|[12]\d|3[01])", filename)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    return ""


def make_title(filename: str, credit: str, is_video: bool) -> str:
    stem = Path(filename).stem
    if " - " in stem:
        left = " - ".join(stem.split(" - ")[:-1]).strip()
    else:
        left = stem
    # Friendly title for descriptive filenames
    cleaned = re.sub(r"[_-]+", " ", left).strip()
    is_camera_name = bool(
        re.match(
            r"^(img|vid|dsc|pxl|mg|snapchat|whatsapp|screenshot|mypic|file|filtered|videocapture|photo|\d{8}|[0-9a-f]{8}\b|\d+$)",
            cleaned,
            re.IGNORECASE,
        )
    )
    if not is_camera_name and len(cleaned) >= 3:
        return cleaned.title() if cleaned.islower() else cleaned
    date = parse_date(filename)
    kind = "Video Memory" if is_video else "Campus Moment"
    if credit and date:
        return f"{credit} ({date})"
    if credit:
        return f"{credit}"
    if date:
        return f"{kind} ({date})"
    return kind


def file_md5(path: Path) -> str:
    h = hashlib.md5()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def probe_video(src: Path) -> dict:
    res = subprocess.run(
        [FFMPEG, "-i", str(src)],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    txt = res.stderr
    dur_sec = 0.0
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", txt)
    if m:
        dur_sec = int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    w, h = 0, 0
    mv = re.search(r"Video:.*?(\d{2,5})x(\d{2,5})", txt)
    if mv:
        w, h = int(mv.group(1)), int(mv.group(2))
    has_audio = bool(re.search(r"Audio:", txt))
    return {"duration": dur_sec, "width": w, "height": h, "has_audio": has_audio}


def format_duration(sec: float) -> str:
    total = max(0, int(round(sec)))
    mins, s = divmod(total, 60)
    return f"{mins}:{s:02d}"


def process_image(src: Path, full_path: Path, thumb_path: Path) -> tuple[int, int]:
    with Image.open(src) as img:
        img = ImageOps.exif_transpose(img)
        if img.mode not in ("RGB", "L"):
            # Flatten alpha onto dark neutral background or white
            if img.mode in ("RGBA", "LA", "P"):
                rgba = img.convert("RGBA")
                bg = Image.new("RGB", rgba.size, (20, 20, 24))
                bg.paste(rgba, mask=rgba.split()[3])
                img = bg
            else:
                img = img.convert("RGB")
        elif img.mode == "L":
            img = img.convert("RGB")

        full = img.copy()
        full.thumbnail((MAX_FULL_DIM, MAX_FULL_DIM), Image.Resampling.LANCZOS)
        w, h = full.size
        if not full_path.exists() or full_path.stat().st_mtime < src.stat().st_mtime:
            full.save(full_path, "JPEG", quality=FULL_QUALITY, optimize=True, progressive=True)

        thumb = full.copy()
        thumb.thumbnail((MAX_THUMB_DIM, MAX_THUMB_DIM), Image.Resampling.LANCZOS)
        if not thumb_path.exists() or thumb_path.stat().st_mtime < src.stat().st_mtime:
            thumb.save(thumb_path, "JPEG", quality=THUMB_QUALITY, optimize=True, progressive=True)

        return w, h


def process_video(src: Path, vid_path: Path, thumb_path: Path) -> dict:
    info = probe_video(src)
    need_vid = not vid_path.exists() or vid_path.stat().st_size == 0 or vid_path.stat().st_mtime < src.stat().st_mtime

    if need_vid:
        tmp = vid_path.with_suffix(".tmp.mp4")
        if tmp.exists():
            tmp.unlink()
        # Scale down so largest bounding box fits within 960x960 (mobile-friendly ~480-720p), even dimensions
        vf = "scale='if(gte(iw,ih),min(960,iw),-2)':'if(gte(iw,ih),-2,min(960,ih))'"
        cmd = [
            FFMPEG, "-y", "-i", str(src),
            "-vf", vf,
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", "29",
            "-pix_fmt", "yuv420p",
            "-profile:v", "main",
            "-level", "3.1",
            "-movflags", "+faststart",
        ]
        if info["has_audio"]:
            cmd += ["-c:a", "aac", "-b:a", "80k", "-ac", "2"]
        else:
            cmd += ["-an"]
        cmd.append(str(tmp))
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
        if res.returncode != 0 or not tmp.exists() or tmp.stat().st_size == 0:
            if tmp.exists():
                tmp.unlink()
            raise RuntimeError(res.stderr[-400:])
        if vid_path.exists():
            vid_path.unlink()
        tmp.rename(vid_path)

    # Probe resulting video for accurate display dimensions & duration
    out_info = probe_video(vid_path)

    need_thumb = not thumb_path.exists() or thumb_path.stat().st_size == 0 or thumb_path.stat().st_mtime < vid_path.stat().st_mtime
    if need_thumb:
        seek = min(1.0, max(0.0, out_info["duration"] * 0.25))
        tmp_t = thumb_path.with_suffix(".tmp.jpg")
        cmd_t = [
            FFMPEG, "-y", "-ss", f"{seek:.2f}", "-i", str(vid_path),
            "-frames:v", "1",
            "-vf", f"scale='min({MAX_THUMB_DIM},iw)':-2",
            "-q:v", "5",
            str(tmp_t),
        ]
        subprocess.run(cmd_t, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if not tmp_t.exists() or tmp_t.stat().st_size == 0:
            # Fallback to frame 0
            cmd_t[3] = "0"
            subprocess.run(cmd_t, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if tmp_t.exists() and tmp_t.stat().st_size > 0:
            if thumb_path.exists():
                thumb_path.unlink()
            tmp_t.rename(thumb_path)

    return out_info


def optimize_hero():
    src = GALLERY_SRC / "IMG_4914.JPG"
    if not src.exists():
        print("WARN: IMG_4914.JPG not found for hero")
        return
    OUT_HERO.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(src) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        if img.width > HERO_MAX_WIDTH:
            new_h = int(round(img.height * (HERO_MAX_WIDTH / img.width)))
            img = img.resize((HERO_MAX_WIDTH, new_h), Image.Resampling.LANCZOS)
        img.save(OUT_HERO, "JPEG", quality=HERO_QUALITY, optimize=True, progressive=True)
    print(f"Hero image saved: {OUT_HERO.relative_to(ROOT)} ({img.width}x{img.height}, {OUT_HERO.stat().st_size // 1024} KB)")


def main():
    OUT_FULL.mkdir(parents=True, exist_ok=True)
    OUT_THUMBS.mkdir(parents=True, exist_ok=True)
    OUT_VIDEOS.mkdir(parents=True, exist_ok=True)
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)

    optimize_hero()

    src_files = sorted(
        [p for p in GALLERY_SRC.iterdir() if p.is_file()],
        key=lambda p: p.name.lower(),
    )

    seen_hashes = {}
    items = []
    skipped = []
    duplicates = []
    total_in = 0
    total_out_img = 0
    total_out_vid = 0
    used_slugs = set()

    for idx, src in enumerate(src_files, 1):
        if src.stem in EXCLUDED_STEMS:
            skipped.append((src.name, "excluded"))
            continue
        ext = src.suffix.lower()
        if ext not in IMAGE_EXTS and ext not in VIDEO_EXTS:
            skipped.append((src.name, f"unsupported ext {ext}"))
            continue

        total_in += src.stat().st_size
        md5 = file_md5(src)
        if md5 in seen_hashes:
            duplicates.append((src.name, seen_hashes[md5]))
            continue
        seen_hashes[md5] = src.name

        base_slug = slugify(src.name)
        slug = base_slug
        n = 2
        while slug in used_slugs:
            slug = f"{base_slug}-{n}"
            n += 1
        used_slugs.add(slug)

        credit = parse_credit(src.name)
        year = parse_year(src.name)
        date = parse_date(src.name)
        is_video = ext in VIDEO_EXTS
        title = make_title(src.name, credit, is_video)

        try:
            if not is_video:
                full_path = OUT_FULL / f"{slug}.jpg"
                thumb_path = OUT_THUMBS / f"{slug}.jpg"
                w, h = process_image(src, full_path, thumb_path)
                total_out_img += full_path.stat().st_size + thumb_path.stat().st_size
                items.append({
                    "id": slug,
                    "type": "image",
                    "src": f"img/gallery/full/{slug}.jpg",
                    "thumb": f"img/gallery/thumbs/{slug}.jpg",
                    "width": w,
                    "height": h,
                    "title": title,
                    "credit": credit,
                    "year": year,
                    "date": date,
                    "originalExt": ext.lstrip("."),
                    "featured": src.name.upper() == "IMG_4914.JPG",
                })
                if idx % 20 == 0 or ext in {".heic", ".heif"}:
                    print(f"[{idx}/{len(src_files)}] IMG OK {src.name} -> {slug}.jpg ({w}x{h})")
            else:
                vid_path = OUT_VIDEOS / f"{slug}.mp4"
                thumb_path = OUT_THUMBS / f"{slug}.jpg"
                out_info = process_video(src, vid_path, thumb_path)
                vs = vid_path.stat().st_size
                ts = thumb_path.stat().st_size if thumb_path.exists() else 0
                total_out_vid += vs + ts
                print(
                    f"[{idx}/{len(src_files)}] VID OK {src.name} "
                    f"({src.stat().st_size/1048576:.1f} MB -> {vs/1048576:.2f} MB, {format_duration(out_info['duration'])})"
                )
                items.append({
                    "id": slug,
                    "type": "video",
                    "src": f"img/gallery/videos/{slug}.mp4",
                    "thumb": f"img/gallery/thumbs/{slug}.jpg" if thumb_path.exists() else "",
                    "width": out_info["width"],
                    "height": out_info["height"],
                    "duration": format_duration(out_info["duration"]),
                    "title": title,
                    "credit": credit,
                    "year": year,
                    "date": date,
                    "originalExt": ext.lstrip("."),
                    "featured": False,
                })
        except Exception as exc:
            print(f"[{idx}/{len(src_files)}] FAIL {src.name}: {exc}")
            skipped.append((src.name, str(exc)[:120]))

    # Sort: featured first, then newest dated first, then undated alphabetically
    items.sort(key=lambda it: (
        0 if it.get("featured") else 1,
        0 if it.get("date") else 1,
        "" if not it.get("date") else "".join(chr(255 - ord(c)) for c in it["date"]),
        it["title"].lower(),
    ))

    with MANIFEST_PATH.open("w", encoding="utf-8") as f:
        json.dump(items, f, indent=2, ensure_ascii=False)

    print("\n=== SUMMARY ===")
    print(f"Source files: {len(src_files)}")
    print(f"Processed: {len(items)} ({sum(1 for i in items if i['type']=='image')} images, {sum(1 for i in items if i['type']=='video')} videos)")
    print(f"Duplicates skipped: {len(duplicates)}")
    for d in duplicates:
        print(f"  DUP: {d[0]} == {d[1]}")
    print(f"Skipped/failed: {len(skipped)}")
    for s in skipped:
        print(f"  SKIP: {s[0]} -> {s[1]}")
    print(f"Input size: {total_in/1048576:.1f} MB")
    print(f"Optimized images (full+thumb): {total_out_img/1048576:.1f} MB")
    print(f"Optimized videos (mp4+poster): {total_out_vid/1048576:.1f} MB")
    print(f"Total gallery output: {(total_out_img+total_out_vid)/1048576:.1f} MB")
    print(f"Manifest: {MANIFEST_PATH.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
