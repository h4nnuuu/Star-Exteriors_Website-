#!/usr/bin/env python3
"""Prepare WebP frame sequences, service assets, and asset manifest for Star Exteriors."""

from __future__ import annotations

import json
import re
from pathlib import Path
from PIL import Image, ImageChops, ImageStat

ROOT = Path(__file__).resolve().parent.parent

DESKTOP_MAX_W = 1600
DESKTOP_QUALITY = 78
MOBILE_MAX_W = 960
MOBILE_QUALITY = 72
BOUNDARY_DIFF_THRESHOLD = 2.0  # Mean absolute pixel difference (0..255)


def natural_key(path: Path) -> list[int | str]:
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r"(\d+)", path.name)]


def list_frames(folder: Path) -> list[Path]:
    exts = {".jpg", ".jpeg", ".png", ".webp"}
    files = [p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in exts]
    return sorted(files, key=natural_key)


def mean_frame_diff(path_a: Path, path_b: Path) -> float:
    with Image.open(path_a) as img_a, Image.open(path_b) as img_b:
        thumb_a = img_a.convert("RGB").resize((160, 90), Image.Resampling.BILINEAR)
        thumb_b = img_b.convert("RGB").resize((160, 90), Image.Resampling.BILINEAR)
        diff = ImageChops.difference(thumb_a, thumb_b)
        stat = ImageStat.Stat(diff)
        return sum(stat.mean) / len(stat.mean)


def join_and_dedup_clips(clip_dirs: list[Path]) -> tuple[list[Path], int]:
    joined: list[Path] = []
    removed = 0
    for idx, clip_dir in enumerate(clip_dirs):
        frames = list_frames(clip_dir)
        if not frames:
            continue
        if idx > 0 and joined:
            # Trim up to 5 near-duplicate boundary frames at the seam
            trim = 0
            while trim < min(5, len(frames)):
                diff = mean_frame_diff(joined[-1], frames[trim])
                if diff <= BOUNDARY_DIFF_THRESHOLD:
                    trim += 1
                    removed += 1
                else:
                    break
            frames = frames[trim:]
        joined.extend(frames)
    return joined, removed


def resize_and_save_webp(src: Path, dst: Path, max_w: int, quality: int) -> tuple[int, int]:
    with Image.open(src) as img:
        rgb = img.convert("RGB")
        w, h = rgb.size
        if w > max_w:
            new_h = round(h * (max_w / w))
            # Ensure even dimensions
            new_h -= new_h % 2
            rgb = rgb.resize((max_w, new_h), Image.Resampling.LANCZOS)
        dst.parent.mkdir(parents=True, exist_ok=True)
        rgb.save(dst, "WEBP", quality=quality, method=4)
        return rgb.size


def folder_size_bytes(folder: Path) -> int:
    return sum(f.stat().st_size for f in folder.rglob("*") if f.is_file())


def process_sequence(name: str, src_frames: list[Path], out_desktop: Path, out_mobile: Path) -> dict:
    # Clean existing generated frames
    for out_dir in (out_desktop, out_mobile):
        out_dir.mkdir(parents=True, exist_ok=True)
        for old in out_dir.glob("frame_*.webp"):
            old.unlink()

    desktop_dims = (0, 0)
    mobile_dims = (0, 0)
    for i, src in enumerate(src_frames, start=1):
        fname = f"frame_{i:04d}.webp"
        desktop_dims = resize_and_save_webp(src, out_desktop / fname, DESKTOP_MAX_W, DESKTOP_QUALITY)
        mobile_dims = resize_and_save_webp(src, out_mobile / fname, MOBILE_MAX_W, MOBILE_QUALITY)

    d_bytes = folder_size_bytes(out_desktop)
    m_bytes = folder_size_bytes(out_mobile)
    return {
        "name": name,
        "count": len(src_frames),
        "desktop": {
            "path": out_desktop.relative_to(ROOT).as_posix() + "/",
            "width": desktop_dims[0],
            "height": desktop_dims[1],
            "poster": (out_desktop / "frame_0001.webp").relative_to(ROOT).as_posix(),
            "sizeBytes": d_bytes,
            "sizeMB": round(d_bytes / (1024 * 1024), 2),
        },
        "mobile": {
            "path": out_mobile.relative_to(ROOT).as_posix() + "/",
            "width": mobile_dims[0],
            "height": mobile_dims[1],
            "poster": (out_mobile / "frame_0001.webp").relative_to(ROOT).as_posix(),
            "sizeBytes": m_bytes,
            "sizeMB": round(m_bytes / (1024 * 1024), 2),
        },
    }


def process_services() -> dict:
    mapping = {
        "elevations": ROOT / "Elevations.webp.png",
        "fixed-windows": ROOT / "fixed windows.png",
        "partitions": ROOT / "partitions.webp.png",
        "cladding": ROOT / "cladding.webp.webp",
        "doors-railings": ROOT / "doors-railings.webp.webp",
    }
    out_dir = ROOT / "assets" / "services"
    out_dir.mkdir(parents=True, exist_ok=True)
    result = {}
    for slug, src in mapping.items():
        if not src.exists():
            continue
        dst = out_dir / f"{slug}.webp"
        w, h = resize_and_save_webp(src, dst, 1400, 82)
        result[slug] = {
            "path": dst.relative_to(ROOT).as_posix(),
            "width": w,
            "height": h,
            "sizeKB": round(dst.stat().st_size / 1024, 1),
        }
    return result


def main() -> None:
    hero_clips = [
        ROOT / "clip1frames.zip",
        ROOT / "clip2frames.zip",
        ROOT / "clip3 frames.zip",
    ]
    hero_frames, hero_deduped = join_and_dedup_clips(hero_clips)

    glass_frames = list_frames(ROOT / "clip4frames.zip")
    glass_frames.reverse()  # Reconstruct: suspended fragments -> intact glass

    dismantle_frames = list_frames(ROOT / "clip5frames.zip")  # Assembled -> exploded

    manifest = {
        "sequences": {
            "hero": process_sequence(
                "hero",
                hero_frames,
                ROOT / "assets" / "frames" / "hero",
                ROOT / "assets" / "frames" / "hero-mobile",
            ),
            "glass": process_sequence(
                "glass",
                glass_frames,
                ROOT / "assets" / "frames" / "glass",
                ROOT / "assets" / "frames" / "glass-mobile",
            ),
            "dismantle": process_sequence(
                "dismantle",
                dismantle_frames,
                ROOT / "assets" / "frames" / "dismantle",
                ROOT / "assets" / "frames" / "dismantle-mobile",
            ),
        },
        "heroBoundaryFramesDeduped": hero_deduped,
        "services": process_services(),
    }

    (ROOT / "assets" / "projects").mkdir(parents=True, exist_ok=True)
    manifest_path = ROOT / "assets" / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
