const MP_VERSION = '0.10.14';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export interface Landmark { x: number; y: number; z: number }

export interface FaceTracker {
  detect: (video: HTMLVideoElement, timestampMs: number) => Landmark[] | null;
}

interface MpFaceLandmarker {
  detectForVideo: (video: HTMLVideoElement, ts: number) => { faceLandmarks?: Landmark[][] };
}

interface MpVisionModule {
  FilesetResolver: { forVisionTasks: (path: string) => Promise<unknown> };
  FaceLandmarker: {
    createFromOptions: (fileset: unknown, options: Record<string, unknown>) => Promise<MpFaceLandmarker>;
  };
}

let trackerPromise: Promise<FaceTracker> | null = null;

async function create(delegate: 'GPU' | 'CPU'): Promise<FaceTracker> {
  const mod = (await import(/* @vite-ignore */ `${MP_BASE}/vision_bundle.mjs`)) as MpVisionModule;
  const fileset = await mod.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
  const landmarker = await mod.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO',
    numFaces: 1,
  });
  let lastTs = -1;
  return {
    detect(video, timestampMs) {
      if (video.readyState < 2 || !video.videoWidth) return null;
      const ts = Math.max(timestampMs, lastTs + 1);
      lastTs = ts;
      const res = landmarker.detectForVideo(video, ts);
      return res.faceLandmarks?.[0] ?? null;
    },
  };
}

export function loadFaceTracker(): Promise<FaceTracker> {
  if (!trackerPromise) {
    trackerPromise = create('GPU').catch(() => create('CPU'));
    trackerPromise.catch(() => { trackerPromise = null; });
  }
  return trackerPromise;
}
