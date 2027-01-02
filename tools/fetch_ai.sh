#!/bin/sh
# Prepara in vendor/ la rete (30 MB), lo scheletro (12 MB), i punti del volto (2,5 MB) e il motore che le esegue (12 MB). Serve python3 con `pip install onnx`.
# Depth Anything V2 Small e MoveNet Thunder e MediaPipe Face Mesh: Apache 2.0; ONNX Runtime: MIT; il modulo del corpo e' nostro (models/body-head.onnx).
set -e
cd "$(dirname "$0")/.."; mkdir -p vendor; T=$(mktemp -d)
curl -sfL https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.23.0.tgz | tar xz -C "$T"
cp "$T/package/dist/ort.wasm.min.mjs" "$T/package/dist/ort-wasm-simd-threaded.mjs" "$T/package/dist/ort-wasm-simd-threaded.wasm" vendor/
curl -sfL -o "$T/depth.onnx" https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_quantized.onnx
python3 tools/build_model.py "$T/depth.onnx"
curl -sfL -o "$T/pose.onnx" https://huggingface.co/Xenova/movenet-singlepose-thunder/resolve/38296077a99667cdad67af5096ce7eeb9b327453/onnx/model.onnx
python3 tools/build_pose.py "$T/pose.onnx"
curl -sfL -o "$T/face.onnx" https://huggingface.co/naklitechie/face-landmarks-onnx/resolve/575c33816c840c5b156398adb485e4f8d138adc2/face_landmarks.onnx
python3 tools/build_face.py mesh "$T/face.onnx"
rm -r "$T"; ls -l vendor
