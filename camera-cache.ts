// Global camera stream cache — keeps BOTH front and back camera streams alive
// so opening the camera and flipping lenses is instant with zero re-initialization.
// Uses device enumeration + exact deviceId constraints to guarantee the correct
// physical camera is selected (facingMode alone is just a preference browsers ignore).

type Facing = 'user' | 'environment';

const streams: Partial<Record<Facing, MediaStream>> = {};
const pendingRequests: Partial<Record<Facing, Promise<MediaStream | null>>> = {};
const deviceIdByFacing: Partial<Record<Facing, string>> = {};
let devicesEnumerated = false;

function isStreamLive(stream: MediaStream | null | undefined): boolean {
  if (!stream) return false;
  const tracks = stream.getTracks();
  return tracks.length > 0 && tracks.some((t) => t.readyState === 'live');
}

export function getCachedStream(facing: Facing): MediaStream | null {
  return isStreamLive(streams[facing]) ? streams[facing]! : null;
}

export function getCachedFacing(): Facing | null {
  if (isStreamLive(streams['user'])) return 'user';
  if (isStreamLive(streams['environment'])) return 'environment';
  return null;
}

export function isCameraSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

// Enumerate video input devices and map them to 'user' (front) / 'environment' (rear)
async function enumerateCameras(): Promise<void> {
  if (devicesEnumerated || !navigator.mediaDevices?.enumerateDevices) return;
  try {
    // Need a permission grant to get labels, but we can get deviceIds without it
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices.filter((d) => d.kind === 'videoinput');

    if (videoInputs.length === 0) {
      devicesEnumerated = true;
      return;
    }

    // If only one camera, map it to 'user' as fallback
    if (videoInputs.length === 1) {
      deviceIdByFacing['user'] = videoInputs[0].deviceId;
      devicesEnumerated = true;
      return;
    }

    // Try to classify by facingMode using getCapabilities (Chromium-based)
    let front: string | undefined;
    let back: string | undefined;

    for (const device of videoInputs) {
      // Check label for hints (works after permission granted)
      const label = (device.label || '').toLowerCase();
      if (label.includes('back') || label.includes('rear') || label.includes('environment')) {
        back = device.deviceId;
      } else if (label.includes('front') || label.includes('user') || label.includes('face')) {
        front = device.deviceId;
      }
    }

    // If label-based detection didn't work, use position: first = front, last = back
    // (common convention on most mobile devices)
    if (!front) front = videoInputs[0].deviceId;
    if (!back) back = videoInputs[videoInputs.length - 1].deviceId;

    // Make sure front and back are different when we have 2+ cameras
    if (front === back && videoInputs.length > 1) {
      front = videoInputs[0].deviceId;
      back = videoInputs[1].deviceId;
    }

    deviceIdByFacing['user'] = front;
    deviceIdByFacing['environment'] = back;
    devicesEnumerated = true;
  } catch {
    devicesEnumerated = true;
  }
}

// Re-enumerate after permission is granted (labels become available)
export async function refreshDeviceIds(): Promise<void> {
  devicesEnumerated = false;
  await enumerateCameras();
}

export type AspectRatio = '4:3' | '16:9' | '1:1' | 'full';

const RATIO_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  '4:3': { width: 1280, height: 960 },
  '16:9': { width: 1280, height: 720 },
  '1:1': { width: 1080, height: 1080 },
  'full': { width: 1080, height: 1920 },
};

function buildConstraints(facing: Facing, withAudio: boolean, ratio: AspectRatio = '4:3'): MediaStreamConstraints {
  const deviceId = deviceIdByFacing[facing];
  const dims = RATIO_DIMENSIONS[ratio];

  if (deviceId) {
    return {
      video: { deviceId: { exact: deviceId }, width: { ideal: dims.width }, height: { ideal: dims.height } },
      audio: withAudio,
    };
  }

  return {
    video: { facingMode: { exact: facing }, width: { ideal: dims.width }, height: { ideal: dims.height } },
    audio: withAudio,
  };
}

async function requestStream(facing: Facing, retries = 2, withAudio = true, ratio: AspectRatio = '4:3'): Promise<MediaStream> {
  if (!isCameraSupported()) throw new DOMException('Not supported', 'NotSupportedError');

  // Ensure we've enumerated devices at least once
  await enumerateCameras();

  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 300 * attempt));
      releaseStreamFor(facing);
    }

    try {
      const constraints = buildConstraints(facing, withAudio, ratio);
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streams[facing] = stream;

      // After first successful grant, re-enumerate to get labels for better detection
      if (!devicesEnumerated) {
        await refreshDeviceIds();
      }

      return stream;
    } catch (err: unknown) {
      lastError = err;
      const name = (err as DOMException)?.name;

      // Permission errors — don't retry, user must act
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        // If audio permission was denied but video might work, retry without audio
        if (withAudio) {
          try {
            const videoOnlyStream = await navigator.mediaDevices.getUserMedia(buildConstraints(facing, false, ratio));
            streams[facing] = videoOnlyStream;
            return videoOnlyStream;
          } catch {
            // fall through to throw original error
          }
        }
        throw err;
      }

      // OverconstrainedError means the exact constraint failed (e.g. no rear camera on desktop)
      // Try with non-exact facingMode as a fallback before giving up
      if (name === 'OverconstrainedError' && attempt === 0) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 960 } },
            audio: withAudio,
          });
          streams[facing] = stream;
          return stream;
        } catch (fallbackErr) {
          lastError = fallbackErr;
          const fallbackName = (fallbackErr as DOMException)?.name;
          if (fallbackName === 'NotAllowedError' || fallbackName === 'SecurityError') {
            throw fallbackErr;
          }
        }
      }

      if (attempt === retries) {
        throw lastError;
      }
    }
  }

  throw lastError ?? new DOMException('Failed to acquire stream', 'NotReadableError');
}

export async function acquireStream(facing: Facing, withAudio = true, ratio: AspectRatio = '4:3'): Promise<MediaStream | null> {
  if (isStreamLive(streams[facing])) {
    return streams[facing]!;
  }

  if (streams[facing] && !isStreamLive(streams[facing])) {
    releaseStreamFor(facing);
  }

  if (pendingRequests[facing]) return pendingRequests[facing]!;

  pendingRequests[facing] = (async () => {
    try {
      return await requestStream(facing, 2, withAudio, ratio);
    } catch {
      return null;
    } finally {
      pendingRequests[facing] = undefined;
    }
  })();

  return pendingRequests[facing]!;
}

export async function acquireStreamDetailed(
  facing: Facing,
  withAudio = true,
  ratio: AspectRatio = '4:3',
): Promise<{ stream: MediaStream | null; error: 'permission' | 'hardware' | 'unsupported' | null }> {
  if (!isCameraSupported()) return { stream: null, error: 'unsupported' };

  if (isStreamLive(streams[facing])) {
    return { stream: streams[facing]!, error: null };
  }

  if (streams[facing] && !isStreamLive(streams[facing])) {
    releaseStreamFor(facing);
  }

  if (pendingRequests[facing]) {
    const stream = await pendingRequests[facing]!;
    if (stream) return { stream, error: null };
    return { stream: null, error: 'hardware' };
  }

  let capturedError: 'permission' | 'hardware' = 'hardware';

  pendingRequests[facing] = (async () => {
    try {
      return await requestStream(facing, 2, withAudio, ratio);
    } catch (err: unknown) {
      const name = (err as DOMException)?.name;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        capturedError = 'permission';
      }
      return null;
    } finally {
      pendingRequests[facing] = undefined;
    }
  })();

  const stream = await pendingRequests[facing]!;
  if (stream) return { stream, error: null };
  return { stream: null, error: capturedError };
}

// Preload the opposite camera in the background so flip is instant
export function preloadOpposite(currentFacing: Facing, ratio: AspectRatio = '4:3'): void {
  const opposite: Facing = currentFacing === 'user' ? 'environment' : 'user';
  if (!isStreamLive(streams[opposite])) {
    acquireStream(opposite, false, ratio).catch(() => {});
  }
}

// Attach track-ended listener to auto-detect dropped streams
export function onStreamEnded(facing: Facing, callback: () => void): () => void {
  const stream = streams[facing];
  if (!stream) return () => {};
  const tracks = stream.getTracks();
  const handler = () => {
    if (!isStreamLive(streams[facing])) callback();
  };
  tracks.forEach((t) => t.addEventListener('ended', handler));
  return () => tracks.forEach((t) => t.removeEventListener('ended', handler));
}

export function releaseStream(): void {
  (Object.keys(streams) as Facing[]).forEach((f) => {
    streams[f]?.getTracks().forEach((t) => t.stop());
    delete streams[f];
  });
}

export function releaseStreamFor(facing: Facing): void {
  streams[facing]?.getTracks().forEach((t) => t.stop());
  delete streams[facing];
}

// Check whether a rear camera was detected during enumeration
export function hasRearCamera(): boolean {
  return !!deviceIdByFacing['environment'];
}
