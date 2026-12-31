import { useEffect, useRef, useState } from 'react';
import { X, Columns2, Scissors, Loader2 } from 'lucide-react';
import type { Video } from '@/lib/types';
import { acquireStream, releaseStream } from '@/lib/camera-cache';

export type RemixMode = 'duet' | 'stitch';

const W = 720;
const H = 1280;
const MAX_SECONDS = 60;
const STITCH_CLIP_SECONDS = 5;
const RED = '#FE2C55';

interface RemixRecorderProps {
  source: Video;
  mode: RemixMode;
  onClose: () => void;
  onRecorded: (file: File) => void;
}

type Phase = 'loading' | 'ready' | 'countdown' | 'recording' | 'saving' | 'error';

function drawCover(ctx: CanvasRenderingContext2D, el: HTMLVideoElement, x: number, y: number, w: number, h: number, mirror = false) {
  const sw = el.videoWidth;
  const sh = el.videoHeight;
  if (!sw || !sh || el.readyState < 2) {
    ctx.fillStyle = '#111';
    ctx.fillRect(x, y, w, h);
    return;
  }
  const scale = Math.max(w / sw, h / sh);
  const cw = w / scale;
  const ch = h / scale;
  const cx = (sw - cw) / 2;
  const cy = (sh - ch) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (mirror) {
    ctx.translate(x + w, y);
    ctx.scale(-1, 1);
    ctx.drawImage(el, cx, cy, cw, ch, 0, 0, w, h);
  } else {
    ctx.drawImage(el, cx, cy, cw, ch, x, y, w, h);
  }
  ctx.restore();
}

export function RemixRecorder({ source, mode, onClose, onRecorded }: RemixRecorderProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const srcRef = useRef<HTMLVideoElement>(null);
  const camRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micGainRef = useRef<GainNode | null>(null);
  const phaseRef = useRef<Phase>('loading');
  const switchedRef = useRef(false);
  const startedAtRef = useRef(0);

  const [phase, setPhaseState] = useState<Phase>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [countdown, setCountdown] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [switched, setSwitched] = useState(false);

  const setPhase = (p: Phase) => { phaseRef.current = p; setPhaseState(p); };
  const fail = (msg: string) => { setErrorMsg(msg); setPhase('error'); };

  const clipSeconds = () => Math.min(STITCH_CLIP_SECONDS, srcRef.current?.duration || STITCH_CLIP_SECONDS);

  useEffect(() => {
    let cancelled = false;
    acquireStream('user', true).then((stream) => {
      if (cancelled) return;
      if (!stream || !camRef.current) { fail('تعذر الوصول إلى الكاميرا. تأكد من منح الإذن.'); return; }
      streamRef.current = stream;
      camRef.current.srcObject = stream;
      camRef.current.play().catch(() => {});
      setPhase('ready');
    });
    return () => {
      cancelled = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      }
      audioCtxRef.current?.close().catch(() => {});
      releaseStream();
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      const cam = camRef.current;
      const src = srcRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx && cam && src) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, W, H);
        if (mode === 'duet') {
          drawCover(ctx, cam, 0, 0, W / 2, H, true);
          drawCover(ctx, src, W / 2, 0, W / 2, H);
          ctx.fillStyle = '#000';
          ctx.fillRect(W / 2 - 2, 0, 4, H);
        } else {
          const p = phaseRef.current;
          if (p === 'recording' && !switchedRef.current) {
            drawCover(ctx, src, 0, 0, W, H);
            if (src.currentTime >= clipSeconds() || src.ended) {
              switchedRef.current = true;
              src.pause();
              if (micGainRef.current) micGainRef.current.gain.value = 1;
              setSwitched(true);
            }
          } else {
            drawCover(ctx, cam, 0, 0, W, H, true);
            if (p !== 'recording') {
              const pw = 200;
              const ph = 356;
              ctx.save();
              ctx.shadowColor = 'rgba(0,0,0,0.5)';
              ctx.shadowBlur = 20;
              drawCover(ctx, src, W - pw - 32, 120, pw, ph);
              ctx.restore();
              ctx.strokeStyle = '#fff';
              ctx.lineWidth = 4;
              ctx.strokeRect(W - pw - 32, 120, pw, ph);
            }
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [mode]);

  useEffect(() => {
    if (phase !== 'recording') return;
    const t = setInterval(() => {
      const secs = (performance.now() - startedAtRef.current) / 1000;
      setElapsed(secs);
      if (secs >= MAX_SECONDS) stopRecording();
    }, 100);
    return () => clearInterval(t);
  }, [phase]);

  const beginCountdown = () => {
    if (phase !== 'ready') return;
    setPhase('countdown');
    let n = 3;
    setCountdown(n);
    const t = setInterval(() => {
      n -= 1;
      if (n <= 0) { clearInterval(t); startRecording(); } else setCountdown(n);
    }, 1000);
  };

  const startRecording = async () => {
    const canvas = canvasRef.current;
    const src = srcRef.current;
    const stream = streamRef.current;
    if (!canvas || !src || !stream) { fail('تعذر بدء التسجيل.'); return; }
    try {
      const actx = new AudioContext();
      const dest = actx.createMediaStreamDestination();
      const srcNode = actx.createMediaElementSource(src);
      srcNode.connect(dest);
      srcNode.connect(actx.destination);
      const micTracks = stream.getAudioTracks();
      if (micTracks.length > 0) {
        const gain = actx.createGain();
        gain.gain.value = mode === 'stitch' ? 0 : 1;
        actx.createMediaStreamSource(new MediaStream(micTracks)).connect(gain).connect(dest);
        micGainRef.current = gain;
      }
      audioCtxRef.current = actx;

      const out = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
      const mimeType = MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '';
      const recorder = new MediaRecorder(out, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        if (blob.size === 0) { fail('لم يتم تسجيل أي شيء. حاول مرة أخرى.'); return; }
        onRecorded(new File([blob], `${mode}-${Date.now()}.webm`, { type: 'video/webm' }));
      };
      recorderRef.current = recorder;

      src.currentTime = 0;
      src.muted = false;
      src.onended = mode === 'duet' ? () => stopRecording() : null;
      await src.play();
      recorder.start(250);
      startedAtRef.current = performance.now();
      setPhase('recording');
    } catch (e) {
      console.error('remix recording failed', e);
      fail('تعذر تسجيل هذا الفيديو. جرّب فيديو آخر.');
    }
  };

  function stopRecording() {
    if (phaseRef.current !== 'recording') return;
    setPhase('saving');
    srcRef.current?.pause();
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
  }

  const canStop = phase === 'recording' && (mode === 'duet' ? elapsed >= 1 : switched && elapsed >= clipSeconds() + 1);
  const progress = Math.min(1, elapsed / MAX_SECONDS);
  const Icon = mode === 'duet' ? Columns2 : Scissors;
  const label = mode === 'duet' ? 'ديو مع' : 'ستيتش مع';

  return (
    <div className="fixed inset-0 z-[10001] bg-black flex flex-col items-center animate-fade-in" dir="rtl">
      <video ref={srcRef} src={source.video_url ?? undefined} crossOrigin="anonymous" playsInline preload="auto" muted className="hidden" onError={() => fail('تعذر تحميل الفيديو الأصلي.')} />
      <video ref={camRef} playsInline muted className="hidden" />

      <div className="relative w-full max-w-md h-full flex items-center justify-center">
        <canvas ref={canvasRef} width={W} height={H} className="max-h-full max-w-full aspect-[9/16] rounded-none sm:rounded-2xl bg-neutral-950" />

        <div className="absolute top-0 inset-x-0 p-4 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent">
          <button
            onClick={onClose}
            disabled={phase === 'saving'}
            className="w-10 h-10 rounded-full bg-black/40 backdrop-blur flex items-center justify-center active:scale-90 transition-transform disabled:opacity-40"
          >
            <X className="w-5 h-5 text-white" />
          </button>
          <div className="flex items-center gap-2 rounded-full bg-black/40 backdrop-blur px-3 py-1.5 max-w-[70%]">
            <Icon className="w-4 h-4 text-white shrink-0" />
            <span className="text-white text-sm font-bold truncate">{label} {source.creator}</span>
          </div>
          <div className="w-10" />
        </div>

        {phase === 'recording' && (
          <div className="absolute top-[72px] inset-x-4 h-1 rounded-full bg-white/20 overflow-hidden">
            <div className="h-full transition-[width] duration-100" style={{ width: `${progress * 100}%`, backgroundColor: RED }} />
          </div>
        )}

        {phase === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center"><Loader2 className="w-8 h-8 text-white/70 animate-spin" /></div>
        )}

        {phase === 'countdown' && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
            <span key={countdown} className="text-white text-8xl font-bold animate-fade-in drop-shadow-lg">{countdown}</span>
          </div>
        )}

        {phase === 'saving' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/50">
            <Loader2 className="w-8 h-8 text-white animate-spin" />
            <span className="text-white text-sm font-semibold">جاري التجهيز...</span>
          </div>
        )}

        {phase === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/80 px-8 text-center">
            <p className="text-white text-sm leading-relaxed">{errorMsg}</p>
            <button onClick={onClose} className="px-6 h-10 rounded-full bg-white text-black text-sm font-bold">رجوع</button>
          </div>
        )}

        {(phase === 'ready' || phase === 'recording') && (
          <div className="absolute bottom-0 inset-x-0 pb-10 pt-16 flex flex-col items-center gap-4 bg-gradient-to-t from-black/70 to-transparent">
            <p className="text-white/85 text-xs font-semibold px-6 text-center">
              {phase === 'recording'
                ? (mode === 'stitch' && !switched ? 'المقطع الأصلي... استعد' : `${Math.floor(elapsed)} ث`)
                : mode === 'duet'
                  ? 'سجّل بجانب الفيديو الأصلي — ينتهي التسجيل مع نهايته'
                  : `أول ${STITCH_CLIP_SECONDS} ثوانٍ من الفيديو الأصلي، ثم دورك`}
            </p>
            {phase === 'ready' ? (
              <button onClick={beginCountdown} aria-label="ابدأ التسجيل" className="w-20 h-20 rounded-full border-4 border-white/90 flex items-center justify-center active:scale-90 transition-transform">
                <span className="w-16 h-16 rounded-full" style={{ backgroundColor: RED }} />
              </button>
            ) : (
              <button
                onClick={stopRecording}
                disabled={!canStop}
                aria-label="إيقاف التسجيل"
                className="w-20 h-20 rounded-full border-4 border-white/90 flex items-center justify-center active:scale-90 transition-transform disabled:opacity-50"
              >
                <span className="w-8 h-8 rounded-md" style={{ backgroundColor: RED }} />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
