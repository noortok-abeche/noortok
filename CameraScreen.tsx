import { useState, useRef, useEffect, useCallback } from 'react';
import {
  X, Repeat, Music, Sparkles, Gauge,
  Circle, Radio, CameraOff, RefreshCw, Loader2,
  Crop, Wand2, Smile, ImageUp,
} from 'lucide-react';
import { renderEffectsFrame, needsFaceTracking, NO_BEAUTY, type ArEffectId, type Beauty } from '@/lib/camera-effects';
import { loadFaceTracker, type FaceTracker } from '@/lib/face-tracker';
import { ArEffectsPanel, BeautyPanel, type TrackerStatus } from '@/components/EffectsPanel';
import {
  acquireStream, acquireStreamDetailed, getCachedStream, getCachedFacing,
  preloadOpposite, onStreamEnded, releaseStreamFor, isCameraSupported, hasRearCamera,
  refreshDeviceIds, releaseStream, type AspectRatio,
} from '@/lib/camera-cache';
import { useAuth } from '@/lib/auth';
import { validateUploadFile } from '@/components/CreateSheet';
import { SoundPicker } from '@/components/SoundPicker';
import type { Sound } from '@/lib/sounds';


const RED = '#FE2C55';
const MAX_RENDER_SIDE = 1280;
const SMOOTH_DOWNSCALE = 6;

function canvasSupportsFilter(): boolean {
  const ctx = document.createElement('canvas').getContext('2d');
  return !!ctx && typeof ctx.filter === 'string';
}

const CAMERA_FILTERS = [
  { id: 'none', label: 'أصلي', css: 'none' },
  { id: 'bright', label: 'ساطع', css: 'brightness(1.2) saturate(1.2)' },
  { id: 'warm', label: 'دافئ', css: 'sepia(0.3) saturate(1.3) brightness(1.05)' },
  { id: 'cool', label: 'بارد', css: 'hue-rotate(180deg) saturate(0.8) brightness(0.95)' },
  { id: 'bw', label: 'أبيض وأسود', css: 'grayscale(1) contrast(1.1)' },
  { id: 'vintage', label: 'كلاسيكي', css: 'sepia(0.5) contrast(1.2) brightness(0.9)' },
];

const SPEED_OPTIONS = [
  { id: '0.5', label: '0.5x', value: 0.5 },
  { id: '1', label: '1x', value: 1 },
  { id: '2', label: '2x', value: 2 },
  { id: '3', label: '3x', value: 3 },
];

const ASPECT_RATIOS: { id: AspectRatio; label: string; icon: string }[] = [
  { id: '4:3', label: '4:3', icon: '▭' },
  { id: '16:9', label: '16:9', icon: '▬' },
  { id: '1:1', label: '1:1', icon: '◻' },
  { id: 'full', label: 'Full', icon: '▮' },
];

type Duration = '10min' | '60s' | '15s' | 'photo' | 'live';

interface CameraScreenProps {
  onClose: () => void;
  onRecorded: (file: File, sound: Sound | null) => void;
  initialSound?: Sound | null;
  onStartLive: (title: string) => void;
}

export function CameraScreen({ onClose, onRecorded, initialSound = null, onStartLive }: CameraScreenProps) {
  const { session } = useAuth();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [facing, setFacing] = useState<'user' | 'environment'>(() => getCachedFacing() ?? 'user');
  const [duration, setDuration] = useState<Duration>('10min');
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [cameraState, setCameraState] = useState<'loading' | 'ready' | 'denied' | 'unavailable'>(() =>
    getCachedStream(getCachedFacing() ?? 'user') ? 'ready' : 'loading',
  );
  const [selectedTool, setSelectedTool] = useState<string | null>(null);
  const [liveTitle, setLiveTitle] = useState('');
  const [flipping, setFlipping] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [canFlip, setCanFlip] = useState(true);
  const [activeFilter, setActiveFilter] = useState('none');
  const [recSpeed, setRecSpeed] = useState(1);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('4:3');
  const [sound, setSound] = useState<Sound | null>(initialSound);
  const [showSoundPicker, setShowSoundPicker] = useState(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const soundAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackerRef = useRef<FaceTracker | null>(null);
  const [beauty, setBeauty] = useState<Beauty>(NO_BEAUTY);
  const [arEffect, setArEffect] = useState<ArEffectId>('none');
  const [trackerStatus, setTrackerStatus] = useState<TrackerStatus>('idle');
  const [ctxFilterOk] = useState(canvasSupportsFilter);
  const renderOptsRef = useRef({ filterCss: 'none', beauty: NO_BEAUTY, effect: 'none' as ArEffectId });

  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const startCamera = useCallback(async (camFacing: 'user' | 'environment') => {
    // If cached stream matches facing, attach instantly without re-requesting
    const cached = getCachedStream(camFacing);
    if (cached) {
      streamRef.current = cached;
      if (videoRef.current) {
        videoRef.current.srcObject = cached;
        await videoRef.current.play().catch(() => {});
      }
      setCameraState('ready');
      preloadOpposite(camFacing, aspectRatio);
      return;
    }

    setCameraState('loading');
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    if (!isCameraSupported()) {
      setCameraState('unavailable');
      return;
    }

    try {
      const { stream, error } = await acquireStreamDetailed(camFacing, false, aspectRatio);
      if (stream) {
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraState('ready');
        await refreshDeviceIds();
        setCanFlip(hasRearCamera());
        preloadOpposite(camFacing, aspectRatio);
      } else if (error === 'permission') {
        setCameraState('denied');
      } else {
        setCameraState('unavailable');
      }
    } catch {
      setCameraState('unavailable');
    }
  }, [aspectRatio]);

  useEffect(() => {
    startCamera(facing);
    return () => {
      // Don't release the stream on unmount — keep it cached for instant reopen
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [facing, startCamera]);

  // Clear flipping state once camera is ready (handles fallback non-cached flip)
  useEffect(() => {
    if (flipping && cameraState === 'ready') {
      const t = setTimeout(() => setFlipping(false), 150);
      return () => clearTimeout(t);
    }
  }, [flipping, cameraState]);

  // Auto-retry when camera becomes unavailable (transient hardware issue)
  useEffect(() => {
    if (cameraState !== 'unavailable' || flipping) return;
    if (retryCount >= 2) return; // Max 2 auto-retries

    retryTimerRef.current = setTimeout(() => {
      setRetryCount((c) => c + 1);
      // Force re-acquire by releasing the stale stream first
      releaseStreamFor(facing);
      startCamera(facing);
    }, 800);

    return () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [cameraState, flipping, retryCount, facing, startCamera]);

  // Reset retry count when camera becomes ready
  useEffect(() => {
    if (cameraState === 'ready') setRetryCount(0);
  }, [cameraState]);

  // Listen for stream track-ended events (hardware disconnect)
  useEffect(() => {
    if (cameraState !== 'ready') return;
    const cleanup = onStreamEnded(facing, () => {
      // Stream dropped — try to re-acquire silently
      releaseStreamFor(facing);
      startCamera(facing);
    });
    return cleanup;
  }, [facing, cameraState, startCamera]);

  const colorFilterCss = CAMERA_FILTERS.find((f) => f.id === activeFilter)?.css ?? 'none';
  const wantsTracking = needsFaceTracking(arEffect, beauty);

  useEffect(() => {
    renderOptsRef.current = { filterCss: ctxFilterOk ? colorFilterCss : 'none', beauty, effect: arEffect };
  }, [colorFilterCss, beauty, arEffect, ctxFilterOk]);

  useEffect(() => {
    if (!wantsTracking || trackerRef.current) return;
    let cancelled = false;
    setTrackerStatus('loading');
    loadFaceTracker()
      .then((t) => {
        if (cancelled) return;
        trackerRef.current = t;
        setTrackerStatus('ready');
      })
      .catch((e) => {
        console.error('face tracker failed', e);
        if (!cancelled) setTrackerStatus('error');
      });
    return () => { cancelled = true; };
  }, [wantsTracking]);

  useEffect(() => {
    if (cameraState !== 'ready') return;
    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || !video.videoWidth) return;
      const scale = Math.min(1, MAX_RENDER_SIDE / Math.max(video.videoWidth, video.videoHeight));
      const w = Math.round(video.videoWidth * scale);
      const h = Math.round(video.videoHeight * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (!workCanvasRef.current) workCanvasRef.current = document.createElement('canvas');
      const work = workCanvasRef.current;
      const ww = Math.max(1, Math.round(w / SMOOTH_DOWNSCALE));
      const wh = Math.max(1, Math.round(h / SMOOTH_DOWNSCALE));
      if (work.width !== ww || work.height !== wh) {
        work.width = ww;
        work.height = wh;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const opts = renderOptsRef.current;
      let face = null;
      if (trackerRef.current && needsFaceTracking(opts.effect, opts.beauty)) {
        try {
          face = trackerRef.current.detect(video, now);
        } catch (e) {
          console.error('face detect failed', e);
        }
      }
      renderEffectsFrame(ctx, video, work, { ...opts, face, time: now });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cameraState]);

  const flipCamera = useCallback(async () => {
    if (flipping || recording) return;
    const newFacing = facing === 'user' ? 'environment' : 'user';

    // If the opposite stream is already cached and live, swap instantly
    const cached = getCachedStream(newFacing);
    if (cached) {
      setFlipping(true);
      setTimeout(() => {
        streamRef.current = cached;
        if (videoRef.current) {
          videoRef.current.srcObject = cached;
          videoRef.current.play().catch(() => {});
        }
        setFacing(newFacing);
      }, 150);
      setTimeout(() => setFlipping(false), 300);
      return;
    }

    // Not cached — try to acquire with retry, never show error screen during flip
    setFlipping(true);
    setCameraState('loading');

    try {
      const { stream, error } = await acquireStreamDetailed(newFacing, false, aspectRatio);
      if (stream) {
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setFacing(newFacing);
        setCameraState('ready');
        preloadOpposite(newFacing, aspectRatio);
      } else if (error === 'permission') {
        // Permission denied — revert to current facing, don't crash
        setFacing(facing);
        const revertStream = getCachedStream(facing);
        if (revertStream && videoRef.current) {
          videoRef.current.srcObject = revertStream;
          videoRef.current.play().catch(() => {});
        }
        setCameraState('ready');
      } else {
        // Hardware error on this lens — revert to current facing
        setFacing(facing);
        const revertStream = getCachedStream(facing);
        if (revertStream && videoRef.current) {
          videoRef.current.srcObject = revertStream;
          videoRef.current.play().catch(() => {});
        }
        setCameraState('ready');
      }
    } catch {
      // Unexpected error — revert to current facing
      setFacing(facing);
      const revertStream = getCachedStream(facing);
      if (revertStream && videoRef.current) {
        videoRef.current.srcObject = revertStream;
        videoRef.current.play().catch(() => {});
      }
      setCameraState('ready');
    }
    setFlipping(false);
  }, [facing, flipping, recording, aspectRatio]);

  const changeRatio = useCallback((newRatio: AspectRatio) => {
    if (recording || newRatio === aspectRatio) return;
    releaseStream();
    setAspectRatio(newRatio);
  }, [recording, aspectRatio]);

  const maxSeconds = duration === '10min' ? 600 : duration === '60s' ? 60 : 15;

  const startRecording = async () => {
    if (!streamRef.current || duration === 'photo' || duration === 'live') return;

    // Ensure we have an audio track for the recording
    let recordingStream = streamRef.current;
    const hasAudioTrack = recordingStream.getAudioTracks().length > 0;

    if (!hasAudioTrack) {
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        const audioTracks = audioStream.getAudioTracks();
        // Combine current video tracks with new audio tracks
        const videoTracks = recordingStream.getVideoTracks();
        recordingStream = new MediaStream([...videoTracks, ...audioTracks]);
        streamRef.current = recordingStream;
        if (videoRef.current) {
          videoRef.current.srcObject = recordingStream;
        }
      } catch {
        // No microphone — record video-only
      }
    }

    const usedSound = sound;
    if (usedSound) {
      try {
        const audio = new Audio();
        audio.crossOrigin = 'anonymous';
        audio.src = usedSound.audio_url;
        const ctx = new AudioContext();
        const dest = ctx.createMediaStreamDestination();
        const soundSource = ctx.createMediaElementSource(audio);
        soundSource.connect(dest);
        soundSource.connect(ctx.destination);
        const micTracks = recordingStream.getAudioTracks();
        if (micTracks.length > 0) {
          ctx.createMediaStreamSource(new MediaStream(micTracks)).connect(dest);
        }
        await audio.play();
        soundAudioRef.current = audio;
        audioCtxRef.current = ctx;
        recordingStream = new MediaStream([...recordingStream.getVideoTracks(), ...dest.stream.getAudioTracks()]);
      } catch (e) {
        console.error('sound mix failed', e);
        stopSoundPlayback();
      }
    }

    const effectsTrack = canvasRef.current?.captureStream(30).getVideoTracks()[0];
    if (effectsTrack) {
      recordingStream = new MediaStream([effectsTrack, ...recordingStream.getAudioTracks()]);
    }

    chunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '';
    const recorder = new MediaRecorder(recordingStream, mimeType ? { mimeType } : undefined);
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
      const file = new File([blob], `recording-${Date.now()}.webm`, { type: 'video/webm' });
      onRecorded(file, usedSound);
    };
    recorder.start();
    recorderRef.current = recorder;
    setRecording(true);
    setRecordSeconds(0);
    timerRef.current = setInterval(() => {
      setRecordSeconds((s) => {
        if (s + 1 >= maxSeconds) {
          stopRecording();
          return maxSeconds;
        }
        return s + 1;
      });
    }, 1000);
  };

  function stopSoundPlayback() {
    soundAudioRef.current?.pause();
    soundAudioRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
  }

  useEffect(() => () => stopSoundPlayback(), []);

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    stopSoundPlayback();
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecording(false);
  };

  const handleRecord = () => {
    if (recording) stopRecording();
    else void startRecording();
  };

  const takePhoto = () => {
    const source = canvasRef.current;
    if (!source || !streamRef.current || !source.width) return;
    const vw = source.width;
    const vh = source.height;
    const frame = source.parentElement;
    const target = frame && frame.clientHeight > 0 ? frame.clientWidth / frame.clientHeight : 3 / 4;
    let cropW = vw, cropH = vh;
    if (vw / vh > target) cropW = vh * target;
    else cropH = vw / target;
    const cropX = (vw - cropW) / 2;
    const cropY = (vh - cropH) / 2;
    const canvas = document.createElement('canvas');
    canvas.width = cropW; canvas.height = cropH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (facing === 'user') { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
      onRecorded(file, null);
    }, 'image/jpeg', 0.9);
  };

  const startLive = () => {
    releaseStream();
    onStartLive(liveTitle.trim() || 'بث مباشر جديد');
  };

  const openGallery = () => {
    if (recording) return;
    setGalleryError(null);
    galleryInputRef.current?.click();
  };

  const handleGalleryFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = validateUploadFile(file);
    if (problem) {
      setGalleryError(problem);
      return;
    }
    onRecorded(file, null);
  };

  const handleMainButton = () => {
    if (duration === 'photo') takePhoto();
    else if (duration === 'live') {
      startLive();
    } else handleRecord();
  };

  const tools = [
    { id: 'ratio', label: 'تنسيق', icon: Crop },
    { id: 'filter', label: 'فلتر', icon: Sparkles },
    { id: 'speed', label: 'سرعة', icon: Gauge },
    { id: 'beauty', label: 'تجميل', icon: Wand2 },
    { id: 'effects', label: 'تأثيرات', icon: Smile },
  ];

  const durations: { key: Duration; label: string }[] = [
    { key: '10min', label: '10m' },
    { key: '60s', label: '60s' },
    { key: '15s', label: '15s' },
    { key: 'photo', label: 'PHOTO' },
    { key: 'live', label: 'LIVE' },
  ];

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  const isLiveMode = duration === 'live';

  return (
    <div className="fixed inset-0 z-[10000] bg-black overflow-hidden animate-slide-up" dir="ltr" style={{ height: '100vh' }}>
      <div className="relative w-full h-full max-w-md mx-auto" style={{ height: '100vh' }}>
        {/* Video element — always rendered so stream can attach */}
        {/* Aspect ratio frame — centered video container */}
        <div
          className={`absolute left-0 right-0 overflow-hidden bg-black ${aspectRatio === 'full' ? 'inset-0' : 'top-1/2 -translate-y-1/2 mx-auto'}`}
          style={aspectRatio === 'full' ? undefined : {
            aspectRatio: aspectRatio === '1:1' ? '1 / 1' : aspectRatio === '16:9' ? '9 / 16' : '3 / 4',
            maxHeight: '100%',
            width: '100%',
          }}
        >
          <video
            ref={videoRef}
            className="absolute inset-0 h-full w-full object-cover opacity-0 pointer-events-none"
            autoPlay
            playsInline
            muted
          />
          <canvas
            ref={canvasRef}
            className="relative h-full w-full object-cover"
            style={{
              transform: `${facing === 'user' ? 'scaleX(-1) ' : ''}${flipping ? 'scaleY(0)' : 'scaleY(1)'}`,
              transition: 'transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)',
              filter: ctxFilterOk ? undefined : colorFilterCss,
            }}
          />
        </div>

        {/* Permission denied / unavailable overlay */}
        {cameraState !== 'ready' && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black px-6 text-center">
            {cameraState === 'loading' && (
              <>
                <div className="w-10 h-10 border-2 border-white/20 border-t-white rounded-full animate-spin mb-4" />
                <p className="text-white/60 text-sm">جاري تشغيل الكاميرا...</p>
              </>
            )}
            {cameraState === 'denied' && (
              <>
                <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center mb-4">
                  <CameraOff className="w-8 h-8 text-white/60" />
                </div>
                <h3 className="text-white text-lg font-bold mb-2" dir="rtl">يلزم إذن الكاميرا</h3>
                <p className="text-white/50 text-sm mb-5 max-w-[260px]" dir="rtl">
                  لتسجيل الفيديوهات والتقاط الصور في NoorTok،
                  اسمح بالوصول إلى الكاميرا في متصفحك.
                </p>
                <button
                  onClick={() => startCamera(facing)}
                  className="px-8 py-3 rounded-full text-white font-bold text-sm active:scale-95 transition-transform"
                  style={{ backgroundColor: RED }}
                >
                  السماح بالكاميرا
                </button>
              </>
            )}
            {cameraState === 'unavailable' && (
              <>
                <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center mb-4">
                  <CameraOff className="w-8 h-8 text-white/60" />
                </div>
                <h3 className="text-white text-lg font-bold mb-2" dir="rtl">الكاميرا غير متاحة</h3>
                <p className="text-white/50 text-sm mb-5 max-w-[260px]" dir="rtl">
                  {retryCount > 0
                    ? 'جاري إعادة تشغيل الكاميرا...'
                    : 'لم يتم العثور على كاميرا في هذا الجهاز. يمكنك تحميل فيديو من المعرض.'
                  }
                </p>
                <div className="flex gap-3">
                  {retryCount >= 2 && (
                    <button
                      onClick={() => {
                        setRetryCount(0);
                        releaseStreamFor(facing);
                        startCamera(facing);
                      }}
                      className="px-6 py-3 rounded-full bg-white/15 text-white font-bold text-sm active:scale-95 transition-transform flex items-center gap-2"
                    >
                      <RefreshCw className="w-4 h-4" />
                      إعادة المحاولة
                    </button>
                  )}
                  <button
                    onClick={openGallery}
                    className="px-6 py-3 rounded-full text-white font-bold text-sm active:scale-95 transition-transform flex items-center gap-2"
                    style={{ backgroundColor: RED }}
                  >
                    <ImageUp className="w-4 h-4" />
                    تحميل من المعرض
                  </button>
                  <button
                    onClick={onClose}
                    className="px-6 py-3 rounded-full bg-white/15 text-white font-bold text-sm active:scale-95 transition-transform"
                  >
                    العودة للرئيسية
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Top bar */}
        <div className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-4 pt-6 pb-3">
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/15 backdrop-blur-sm flex items-center justify-center active:scale-90 transition-transform"
          >
            <X className="w-5 h-5 text-white" />
          </button>

          <button
            onClick={() => { if (!recording && !isLiveMode) setShowSoundPicker(true); }}
            disabled={recording || isLiveMode}
            className="flex items-center gap-1.5 max-w-[60%] rounded-full bg-white/15 backdrop-blur-sm px-4 py-2 active:scale-95 transition-transform disabled:opacity-50"
          >
            <Music className={`w-4 h-4 shrink-0 text-white ${sound && recording ? 'animate-spin' : ''}`} style={{ animationDuration: '3s' }} />
            <span className="text-white text-sm font-bold truncate" dir="rtl">{sound ? sound.title : 'إضافة صوت'}</span>
            {sound && !recording && (
              <span
                role="button"
                onClick={(e) => { e.stopPropagation(); setSound(null); }}
                className="shrink-0 w-4 h-4 rounded-full bg-white/25 flex items-center justify-center"
              >
                <X className="w-3 h-3 text-white" />
              </span>
            )}
          </button>

          {canFlip ? (
            <button
              onClick={flipCamera}
              disabled={cameraState !== 'ready' || flipping || recording}
              className="w-9 h-9 rounded-full bg-white/15 backdrop-blur-sm flex items-center justify-center active:scale-90 transition-transform disabled:opacity-50"
            >
              <Repeat className={`w-5 h-5 text-white transition-transform duration-300 ${flipping ? 'rotate-180' : ''}`} />
            </button>
          ) : (
            <div className="w-9 h-9" />
          )}
        </div>

        {showSoundPicker && session && (
          <SoundPicker
            userId={session.user.id}
            selectedId={sound?.id ?? null}
            onSelect={(s) => { setSound(s); setShowSoundPicker(false); }}
            onClose={() => setShowSoundPicker(false)}
          />
        )}

        {/* Recording timer */}
        {recording && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-red-500/80 backdrop-blur-sm rounded-full px-3 py-1">
            <Circle className="w-2.5 h-2.5 fill-white text-white animate-pulse" />
            <span className="text-white text-sm font-bold tabular-nums">{formatTime(recordSeconds)}</span>
          </div>
        )}

        {/* LIVE overlay — shown when LIVE is selected */}
        {isLiveMode && cameraState === 'ready' && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center px-6 text-center">
            <div className="flex flex-col items-center">
              <div className="w-20 h-20 rounded-full border-2 flex items-center justify-center mb-5" style={{ borderColor: RED }}>
                <Radio className="w-10 h-10" style={{ color: RED }} />
              </div>
              <h2 className="text-white text-2xl font-black mb-2 drop-shadow-lg">LIVE pour tous</h2>
              <p className="text-white/70 text-sm mb-1 drop-shadow-lg" dir="rtl">لا يلزم أي متابعين</p>
              <p className="text-white/50 text-xs mb-6 max-w-[260px]" dir="rtl">
                الجميع يمكنه بدء بث مباشر في NoorTok — على عكس TikTok الذي يشترط 1000 متابع.
              </p>

              <input
                type="text"
                value={liveTitle}
                onChange={(e) => setLiveTitle(e.target.value)}
                placeholder="عنوان البث المباشر..."
                className="w-full max-w-[280px] bg-white/10 backdrop-blur-md text-white rounded-xl px-4 py-3 mb-4 text-sm outline-none placeholder:text-white/40 focus:ring-2 focus:ring-red-500/50 text-center"
                dir="auto"
              />

              <button
                onClick={startLive}
                className="px-12 py-3.5 rounded-full text-white font-black text-lg active:scale-95 transition-transform shadow-lg shadow-red-500/30 flex items-center gap-2"
                style={{ backgroundColor: RED }}
              >
                ابدأ البث
              </button>
            </div>
          </div>
        )}

        {/* Right side tool list — hidden in live mode */}
        {!isLiveMode && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-5">
            {tools.map((tool) => {
              const Icon = tool.icon;
              const active = selectedTool === tool.id;
              return (
                <button
                  key={tool.id}
                  onClick={() => setSelectedTool(active ? null : tool.id)}
                  className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
                >
                  <Icon
                    className="w-6 h-6 transition-all drop-shadow-lg"
                    strokeWidth={1.8}
                    style={active ? { color: RED } : { color: '#ffffff' }}
                  />
                  <span
                    className="text-[10px] font-semibold whitespace-nowrap transition-all drop-shadow-lg"
                    style={active ? { color: RED } : { color: '#ffffff' }}
                  >
                    {tool.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Filter tool panel */}
        {selectedTool === 'filter' && !isLiveMode && (
          <div className="absolute bottom-24 left-0 right-0 z-20 px-4 pb-2" dir="rtl">
            <div className="bg-black/60 backdrop-blur-md rounded-2xl p-3">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {CAMERA_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setActiveFilter(f.id)}
                    className={`shrink-0 flex flex-col items-center gap-1.5 ${activeFilter === f.id ? 'opacity-100' : 'opacity-60'}`}
                  >
                    <div
                      className={`w-14 h-14 rounded-xl overflow-hidden border-2 ${activeFilter === f.id ? 'border-white' : 'border-transparent'}`}
                    >
                      <div className="w-full h-full bg-gradient-to-br from-orange-400 to-pink-600" style={{ filter: f.css === 'none' ? undefined : f.css }} />
                    </div>
                    <span className="text-white text-[10px] font-semibold">{f.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {selectedTool === 'beauty' && !isLiveMode && (
          <div className="absolute bottom-24 left-0 right-0 z-20 px-4 pb-2" dir="rtl">
            <BeautyPanel value={beauty} onChange={setBeauty} status={trackerStatus} />
          </div>
        )}

        {selectedTool === 'effects' && !isLiveMode && (
          <div className="absolute bottom-24 left-0 right-0 z-20 px-4 pb-2" dir="rtl">
            <ArEffectsPanel value={arEffect} onChange={setArEffect} status={trackerStatus} />
          </div>
        )}

        {/* Ratio tool panel */}
        {selectedTool === 'ratio' && !isLiveMode && (
          <div className="absolute bottom-24 left-0 right-0 z-20 px-4 pb-2" dir="rtl">
            <div className="bg-black/60 backdrop-blur-md rounded-2xl p-3">
              <div className="flex items-center justify-center gap-3">
                {ASPECT_RATIOS.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => { changeRatio(r.id); setSelectedTool(null); }}
                    className={`w-16 h-14 rounded-xl font-bold text-xs transition-all flex flex-col items-center justify-center gap-1 ${aspectRatio === r.id ? 'bg-white text-black scale-110' : 'bg-white/15 text-white'}`}
                  >
                    <span className="text-lg leading-none">{r.icon}</span>
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Speed tool panel */}
        {selectedTool === 'speed' && !isLiveMode && (
          <div className="absolute bottom-24 left-0 right-0 z-20 px-4 pb-2" dir="rtl">
            <div className="bg-black/60 backdrop-blur-md rounded-2xl p-3">
              <div className="flex items-center justify-center gap-3">
                {SPEED_OPTIONS.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setRecSpeed(s.value)}
                    className={`w-14 h-14 rounded-full font-bold text-sm transition-all ${recSpeed === s.value ? 'bg-white text-black scale-110' : 'bg-white/15 text-white'}`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Bottom section */}
        <div className="absolute bottom-0 left-0 right-0 z-20 pb-3">
          {/* Duration selector — now includes LIVE */}
          <div className="flex items-center justify-center gap-4 mb-5">
            {durations.map((d) => {
              const isActive = duration === d.key;
              const isLive = d.key === 'live';
              return (
                <button
                  key={d.key}
                  onClick={() => {
                    if (recording) stopRecording();
                    setDuration(d.key);
                  }}
                  className={`text-sm font-bold transition-all ${
                    isActive ? 'scale-110' : 'text-white/50'
                  }`}
                  style={isActive ? (isLive ? { color: RED } : { color: '#ffffff' }) : undefined}
                >
                  {isLive && (
                    <span className="flex items-center gap-1">
                      <Radio className="w-3.5 h-3.5" fill={isActive ? RED : 'currentColor'} />
                      {d.label}
                    </span>
                  )}
                  {!isLive && d.label}
                </button>
              );
            })}
          </div>

          {/* Gallery and record controls */}
          <div className="flex items-center justify-between px-8 mb-4">
            {/* Gallery button — TikTok-style shortcut */}
            <button
              onClick={openGallery}
              disabled={recording || isLiveMode}
              aria-label="تحميل من المعرض"
              className="flex flex-col items-center gap-1 active:scale-90 transition-transform disabled:opacity-30"
            >
              <div className="w-11 h-11 rounded-xl border-2 border-white/80 bg-gradient-to-br from-orange-400 to-red-500 flex items-center justify-center shadow-lg">
                <ImageUp className="w-5 h-5 text-white" />
              </div>
              <span className="text-white text-[10px] font-semibold">المعرض</span>
            </button>

            {/* Main button */}
            <button
              onClick={handleMainButton}
              disabled={cameraState !== 'ready' || isLiveMode}
              className="relative flex items-center justify-center active:scale-95 transition-transform disabled:opacity-30"
            >
              {isLiveMode ? (
                /* LIVE mode — show ring with LIVE text inside */
                <div
                  className="w-20 h-20 rounded-full border-4 flex items-center justify-center"
                  style={{ borderColor: RED }}
                >
                  <span className="text-white font-black text-xs" style={{ color: RED }}>LIVE</span>
                </div>
              ) : recording ? (
                /* Recording — square stop button */
                <>
                  <div
                    className="w-20 h-20 rounded-full border-4 flex items-center justify-center"
                    style={{ borderColor: RED }}
                  >
                    <div className="w-7 h-7 rounded-md" style={{ backgroundColor: RED }} />
                  </div>
                  <svg className="absolute inset-0 w-20 h-20 -rotate-90" viewBox="0 0 80 80">
                    <circle
                      cx="40" cy="40" r="36"
                      fill="none"
                      stroke={RED}
                      strokeWidth="2"
                      strokeDasharray={`${(recordSeconds / maxSeconds) * 226} 226`}
                      className="transition-all duration-1000 ease-linear"
                    />
                  </svg>
                </>
              ) : (
                /* Idle — round record button */
                <div
                  className="w-20 h-20 rounded-full border-4 flex items-center justify-center"
                  style={{ borderColor: RED }}
                >
                  <div
                    className="rounded-full"
                    style={{
                      width: duration === 'photo' ? '56px' : '64px',
                      height: duration === 'photo' ? '56px' : '64px',
                      backgroundColor: RED,
                    }}
                  />
                </div>
              )}
            </button>

            <div className="w-11 h-11" aria-hidden="true" />
          </div>
          {galleryError && <p className="text-center text-red-400 text-xs -mt-2 mb-3" dir="rtl">{galleryError}</p>}
        </div>
      </div>
      <input ref={galleryInputRef} type="file" accept="video/*,image/*" className="hidden" onChange={handleGalleryFile} />
    </div>
  );
}
