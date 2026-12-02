importScripts("/vendor/vision_bundle.js");
const { FilesetResolver, FaceLandmarker } = Vision;
let detector = null;
self.onmessage = async (event) => {
  const { type, bitmap, timestamp, generation } = event.data;
  try {
    if (type === "init") {
      if (!detector) {
        const files = await FilesetResolver.forVisionTasks("/vendor/wasm");
        detector = await FaceLandmarker.createFromOptions(files, {
          baseOptions: {
            modelAssetPath: "/assets/face_landmarker.task",
            delegate: "CPU",
          },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }
      const probe = new OffscreenCanvas(64, 64);
      const context = probe.getContext("2d");
      context.fillStyle = "#888";
      context.fillRect(0, 0, 64, 64);
      const blank = detector.detectForVideo(probe, 1);
      postMessage({
        type: "ready",
        probeFaces: blank.faceLandmarks.length,
        probe: "synthetic blank frame, no camera",
      });
    }
    if (type === "detect") {
      if (!detector) throw new Error("Face detector is not initialized");
      const started = performance.now();
      const result = detector.detectForVideo(bitmap, timestamp);
      postMessage({
        type: "result",
        result,
        timestamp,
        generation,
        computeMs: performance.now() - started,
      });
    }
    if (type === "close") {
      detector?.close();
      detector = null;
      self.close();
    }
  } catch (error) {
    postMessage({ type: "error", message: error.message, generation });
  } finally {
    bitmap?.close();
  }
};
