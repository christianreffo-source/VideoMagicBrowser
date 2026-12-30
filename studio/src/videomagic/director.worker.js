// VideoMagic — finds people, their hands and feet, and scene changes.
import { PoseLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url";
import { poseSubject } from "../lib/poseSubjects.js";

const LIMBS = [15, 16, 27, 28]; // wrists, then ankles
const WIDTH = 32, HEIGHT = 18;
const meter = new OffscreenCanvas(WIDTH, HEIGHT).getContext("2d", { willReadFrequently: true });
let detector;
let previous;

/** Mean change per color channel since the last frame, 0–255. */
function frameChange(image) {
  meter.drawImage(image, 0, 0, WIDTH, HEIGHT);
  const current = meter.getImageData(0, 0, WIDTH, HEIGHT).data;
  let delta = 0;
  if (previous) for (let i = 0; i < current.length; i += 1) if (i % 4 !== 3) delta += Math.abs(current[i] - previous[i]);
  previous = current;
  return delta / (WIDTH * HEIGHT * 3);
}

self.onmessage = async ({ data: image }) => {
  try {
    detector ??= await PoseLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
      baseOptions: { modelAssetPath: "/assets/effects/models/smart-frame/pose_landmarker_lite-v1.task", delegate: "CPU" },
      runningMode: "IMAGE", numPoses: 3, minPoseDetectionConfidence: 0.45, minPosePresenceConfidence: 0.45, outputSegmentationMasks: false,
    });
    const change = frameChange(image);
    const people = detector.detect(image).landmarks.flatMap((points) => {
      const subject = poseSubject(points, image.width / image.height);
      if (!subject) return [];
      const visible = (point) => point && (point.visibility ?? 1) >= 0.5 && point.x > -0.05 && point.x < 1.05 && point.y > -0.05 && point.y < 1.05;
      return [{ ...subject, limbs: LIMBS.map((index) => (visible(points[index]) ? { x: points[index].x, y: points[index].y } : null)),
        anchor: { x: (points[11].x + points[12].x) / 2, y: (points[11].y + points[12].y) / 2 } }];
    });
    self.postMessage({ people, change });
  } catch (error) {
    self.postMessage({ error: error?.message || "POSE_FAILED" });
  } finally {
    image.close();
  }
};
