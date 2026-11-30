#!/bin/sh
# Downloads smart select's model (the same pinned files, checked against the same SHA-256 as the app) for
# the "smart" tests.
set -e
DIR="${SMART_DIR:-$(dirname "$0")/.cache/smart}"
REV=9c77c7bff7fd0f3079585fa17af7f730ddc531ed
mkdir -p "$DIR"
cd "$DIR"
while read -r sum f; do
  [ -s "$f" ] || curl -fsSL -o "$f" "https://huggingface.co/onnx-community/EdgeTAM-ONNX/resolve/$REV/onnx/$f"
  echo "$sum  $f" | sha256sum -c --quiet - || { rm -f "$f"; echo "Bad download: $f" >&2; exit 1; }
done <<LIST
d8f560849085892866a5c652a600cafbbd301e11c15ff0d89c81e15fe91264ac vision_encoder_fp16.onnx
6a6741eb00b3049939675569818b207953cb13113a80ca9580c9c714d8646b38 vision_encoder_fp16.onnx_data
f6c0e539017b05ff12cd5be869f2a125d946dee10f6e79b64a7466dfceafafb9 prompt_encoder_mask_decoder_fp16.onnx
bda4d98aef24b7589313f9771c8d2d6380716a256bf5c926326eaf5054097d5b prompt_encoder_mask_decoder_fp16.onnx_data
LIST
echo "Smart select model in $DIR"
