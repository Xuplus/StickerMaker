#!/usr/bin/env python3
"""Checks a sound sticker pair (.webp + .ogg) against WhatsApp's known format and limits.
Prints a JSON report. Usage: validate.py sticker.webp sound.ogg"""
import base64
import hashlib
import json
import struct
import subprocess
import sys

from PIL import Image

webp_path, ogg_path = sys.argv[1], sys.argv[2]
webp = open(webp_path, "rb").read()
ogg = open(ogg_path, "rb").read()
problems = []

# --- WebP container
if webp[:4] != b"RIFF" or webp[8:12] != b"WEBP":
    problems.append("not a RIFF/WEBP file")
if struct.unpack("<I", webp[4:8])[0] + 8 != len(webp):
    problems.append("RIFF size does not match file size")
chunks = []
i = 12
while i + 8 <= len(webp):
    fourcc = webp[i:i + 4].decode("latin1")
    size = struct.unpack("<I", webp[i + 4:i + 8])[0]
    chunks.append((fourcc, webp[i + 8:i + 8 + size]))
    i += 8 + size + (size & 1)
names = [c[0] for c in chunks]
if not names or names[0] != "VP8X":
    problems.append("first chunk is not VP8X")
flags = chunks[0][1][0] if chunks else 0
animated = bool(flags & 0x02)
if "EXIF" in names and not flags & 0x08:
    problems.append("EXIF chunk present but VP8X EXIF flag missing")
frames = [c for c in chunks if c[0] == "ANMF"]
durations = []
for _, d in frames:
    durations.append(d[12] | d[13] << 8 | d[14] << 16)
if animated and not frames:
    problems.append("animated flag without frames")
if any(x < 8 for x in durations):
    problems.append("frame shorter than 8 ms")
if len(webp) > 1_000_000:
    problems.append("sticker over 1,000,000 bytes")
w = (chunks[0][1][4] | chunks[0][1][5] << 8 | chunks[0][1][6] << 16) + 1 if chunks else 0
h = (chunks[0][1][7] | chunks[0][1][8] << 8 | chunks[0][1][9] << 16) + 1 if chunks else 0
if w != h:
    problems.append(f"not square ({w}x{h})")

# --- WhatsApp EXIF metadata (big-endian TIFF, tag 0x5741 with JSON)
meta = None
exif = next((c[1] for c in chunks if c[0] == "EXIF"), None)
if exif is None:
    problems.append("no EXIF metadata")
else:
    if exif[:4] != b"MM\x00\x2a":
        problems.append("EXIF is not big-endian TIFF")
    count = struct.unpack(">H", exif[8:10])[0]
    for k in range(count):
        e = exif[10 + 12 * k:22 + 12 * k]
        tag, typ, n, off = struct.unpack(">HHII", e)
        if tag == 0x5741:
            meta = json.loads(exif[off:off + n].decode("utf-8"))
    if meta is None:
        problems.append("EXIF has no 0x5741 tag")
sound_sha = base64.b64encode(hashlib.sha256(ogg).digest()).decode()
if meta is not None and meta.get("sound-sha256") != sound_sha:
    problems.append("sound-sha256 does not match the audio file")

# --- decodable by an independent decoder
try:
    im = Image.open(webp_path)
    pil_frames = getattr(im, "n_frames", 1)
    im.seek(pil_frames - 1)
    im.load()
except Exception as e:  # noqa: BLE001
    pil_frames = 0
    problems.append(f"Pillow cannot decode the WebP: {e}")

# --- audio
if ogg[:4] != b"OggS" or b"OpusHead" not in ogg[:200]:
    problems.append("audio is not Ogg/Opus")
if len(ogg) > 1_000_000:
    problems.append("audio over 1,000,000 bytes")
probe = json.loads(subprocess.run(
    ["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,channels,sample_rate:format=duration", "-of", "json", ogg_path],
    capture_output=True, text=True).stdout or "{}")
stream = (probe.get("streams") or [{}])[0]
if stream.get("codec_name") != "opus":
    problems.append(f"ffprobe codec is {stream.get('codec_name')}")
if stream.get("channels") != 1:
    problems.append(f"audio has {stream.get('channels')} channels (expected mono)")
ogg_dur = float(probe.get("format", {}).get("duration", 0))

print(json.dumps({
    "ok": not problems,
    "problems": problems,
    "webpBytes": len(webp),
    "side": w,
    "animated": animated,
    "frames": len(frames) or 1,
    "pillowFrames": pil_frames,
    "webpDuration": round(sum(durations) / 1000, 3) if durations else None,
    "meta": meta,
    "oggBytes": len(ogg),
    "oggDuration": round(ogg_dur, 3),
}))
