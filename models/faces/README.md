# Face models for the quiet trial

Used on the server only, by `lib/face-server.ts` (see `lib/face-model.ts`). Nothing here is sent to the browser.

| File | What it does | From | Licence |
|---|---|---|---|
| `yunet-2023mar.onnx` | Finds faces and five points (eyes, nose, mouth corners) | OpenCV Zoo, `face_detection_yunet_2023mar.onnx` (huggingface.co/opencv/face_detection_yunet) | MIT |
| `facenet512-vggface2.onnx` | Turns a face into 512 numbers | FaceNet InceptionResnetV1 trained on VGGFace2 (github.com/davidsandberg/facenet), weights `20180402-114759-vggface2.pt` from github.com/timesler/facenet-pytorch release v2.2.9, exported to ONNX (opset 17, 160×160 input, output made to length 1) | MIT |

SHA-256:
- `yunet-2023mar.onnx`: 8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4
- `facenet512-vggface2.onnx`: 783b0f5405ce99a1a92e699b69c70904c4f44d22fa91552eecc42b0375d5e3b7
- the weights it came from (`20180402-114759-vggface2.pt`): 281cebca8662831adb987a874bdcb36e73f5b1c6dc5ee5878f305e985625d99b

The terms of the VGGFace2 photo set itself are no longer stated by its makers; the same uncertainty holds for most face models, the browser model (face-api) included.
