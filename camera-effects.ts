import type { Landmark } from '@/lib/face-tracker';

export type ArEffectId = 'none' | 'glasses' | 'cat' | 'crown' | 'hearts' | 'blush' | 'stars';

export const AR_EFFECTS: { id: ArEffectId; label: string }[] = [
  { id: 'none', label: 'بدون' },
  { id: 'glasses', label: 'نظارة' },
  { id: 'cat', label: 'قطة' },
  { id: 'crown', label: 'تاج' },
  { id: 'hearts', label: 'قلوب' },
  { id: 'blush', label: 'خدود' },
  { id: 'stars', label: 'نجوم' },
];

export interface Beauty {
  smooth: number;
  brighten: number;
}

export const NO_BEAUTY: Beauty = { smooth: 0, brighten: 0 };

export function needsFaceTracking(effect: ArEffectId, beauty: Beauty): boolean {
  return effect !== 'none' || beauty.smooth > 0;
}

const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const LEFT_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const RIGHT_EYE = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];
const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];

interface Pt { x: number; y: number }

interface FaceGeo {
  pt: (i: number) => Pt;
  eyeL: Pt;
  eyeR: Pt;
  mid: Pt;
  width: number;
  angle: number;
}

function faceGeometry(face: Landmark[], w: number, h: number): FaceGeo {
  const pt = (i: number) => ({ x: face[i].x * w, y: face[i].y * h });
  const avg = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const eyeL = avg(pt(33), pt(133));
  const eyeR = avg(pt(362), pt(263));
  const l = pt(234);
  const r = pt(454);
  return {
    pt,
    eyeL,
    eyeR,
    mid: avg(eyeL, eyeR),
    width: Math.hypot(r.x - l.x, r.y - l.y),
    angle: Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x),
  };
}

function tracePolygon(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function drawSmoothing(ctx: CanvasRenderingContext2D, work: HTMLCanvasElement, geo: FaceGeo, amount: number) {
  const { width: W, height: H } = ctx.canvas;
  const wctx = work.getContext('2d');
  if (!wctx) return;
  ctx.save();
  ctx.beginPath();
  tracePolygon(ctx, FACE_OVAL.map(geo.pt));
  tracePolygon(ctx, LEFT_EYE.map(geo.pt));
  tracePolygon(ctx, RIGHT_EYE.map(geo.pt));
  tracePolygon(ctx, LIPS.map(geo.pt));
  ctx.clip('evenodd');
  ctx.globalAlpha = 0.25 + amount * 0.45;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = 'none';
  ctx.drawImage(work, 0, 0, work.width, work.height, 0, 0, W, H);
  ctx.restore();
}

function heartPath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.3);
  ctx.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.8, x, y + s);
  ctx.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3);
  ctx.closePath();
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.28;
    ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fill();
}

function inFaceFrame(ctx: CanvasRenderingContext2D, origin: Pt, angle: number, draw: () => void) {
  ctx.save();
  ctx.translate(origin.x, origin.y);
  ctx.rotate(angle);
  draw();
  ctx.restore();
}

function drawEffect(ctx: CanvasRenderingContext2D, effect: ArEffectId, geo: FaceGeo, t: number) {
  const fw = geo.width;
  const top = geo.pt(10);
  ctx.filter = 'none';
  ctx.globalAlpha = 1;

  if (effect === 'glasses') {
    const half = Math.hypot(geo.eyeR.x - geo.eyeL.x, geo.eyeR.y - geo.eyeL.y) / 2;
    const lw = fw * 0.34;
    const lh = fw * 0.2;
    inFaceFrame(ctx, geo.mid, geo.angle, () => {
      for (const dx of [-half, half]) {
        const g = ctx.createLinearGradient(0, -lh / 2, 0, lh / 2);
        g.addColorStop(0, 'rgba(20,20,28,0.92)');
        g.addColorStop(1, 'rgba(60,40,70,0.85)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(dx - lw / 2, -lh / 2, lw, lh, lh * 0.45);
        ctx.fill();
        ctx.lineWidth = fw * 0.018;
        ctx.strokeStyle = '#d4a017';
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.ellipse(dx - lw * 0.2, -lh * 0.18, lw * 0.12, lh * 0.08, -0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(-half + lw / 2, -lh * 0.15);
      ctx.quadraticCurveTo(0, -lh * 0.45, half - lw / 2, -lh * 0.15);
      ctx.stroke();
    });
  }

  if (effect === 'cat') {
    inFaceFrame(ctx, top, geo.angle, () => {
      const s = fw * 0.3;
      for (const dir of [-1, 1]) {
        const bx = dir * fw * 0.3;
        ctx.fillStyle = '#3a2a24';
        ctx.beginPath();
        ctx.moveTo(bx - s * 0.5, -s * 0.05);
        ctx.lineTo(bx + dir * s * 0.12, -s * 1.05);
        ctx.lineTo(bx + s * 0.5, -s * 0.05);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f7a8b8';
        ctx.beginPath();
        ctx.moveTo(bx - s * 0.28, -s * 0.12);
        ctx.lineTo(bx + dir * s * 0.1, -s * 0.78);
        ctx.lineTo(bx + s * 0.28, -s * 0.12);
        ctx.closePath();
        ctx.fill();
      }
    });
    inFaceFrame(ctx, geo.pt(1), geo.angle, () => {
      ctx.fillStyle = '#f48aa0';
      ctx.beginPath();
      ctx.ellipse(0, 0, fw * 0.05, fw * 0.035, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,30,30,0.85)';
      ctx.lineWidth = fw * 0.008;
      ctx.lineCap = 'round';
      for (const dir of [-1, 1]) {
        for (const dy of [-0.03, 0.01, 0.05]) {
          ctx.beginPath();
          ctx.moveTo(dir * fw * 0.1, fw * 0.04);
          ctx.lineTo(dir * fw * 0.36, fw * (0.04 + dy * 1.6));
          ctx.stroke();
        }
      }
    });
  }

  if (effect === 'crown') {
    inFaceFrame(ctx, top, geo.angle, () => {
      const cw = fw * 0.7;
      const ch = fw * 0.32;
      const y0 = -fw * 0.06;
      const g = ctx.createLinearGradient(0, y0 - ch, 0, y0);
      g.addColorStop(0, '#ffe680');
      g.addColorStop(1, '#c9921a');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-cw / 2, y0);
      ctx.lineTo(-cw / 2, y0 - ch * 0.55);
      ctx.lineTo(-cw / 4, y0 - ch * 0.3);
      ctx.lineTo(0, y0 - ch);
      ctx.lineTo(cw / 4, y0 - ch * 0.3);
      ctx.lineTo(cw / 2, y0 - ch * 0.55);
      ctx.lineTo(cw / 2, y0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#8a5a00';
      ctx.lineWidth = fw * 0.01;
      ctx.stroke();
      const jewels: [number, string][] = [[-cw / 4, '#e0245e'], [0, '#1d9bf0'], [cw / 4, '#10b981']];
      for (const [x, c] of jewels) {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(x, y0 - ch * 0.18, fw * 0.03, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  if (effect === 'hearts') {
    for (let i = 0; i < 7; i++) {
      const phase = t / 1000 + i * 0.9;
      const a = (i / 7) * Math.PI * 2 + t / 2500;
      const x = top.x + Math.cos(a) * fw * 0.62;
      const y = top.y - fw * 0.1 + Math.sin(a) * fw * 0.22 - (phase % 1) * fw * 0.05;
      const s = fw * (0.1 + 0.03 * Math.sin(phase * 3));
      ctx.fillStyle = i % 2 ? '#ff3b6b' : '#ff7aa2';
      heartPath(ctx, x, y - s / 2, s);
      ctx.fill();
    }
  }

  if (effect === 'blush') {
    for (const idx of [50, 280]) {
      const c = geo.pt(idx);
      const r = fw * 0.15;
      const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
      g.addColorStop(0, 'rgba(255,90,130,0.5)');
      g.addColorStop(1, 'rgba(255,90,130,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (effect === 'stars') {
    const c = geo.mid;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + t / 4000;
      const tw = 0.5 + 0.5 * Math.sin(t / 250 + i * 1.7);
      ctx.globalAlpha = 0.35 + tw * 0.65;
      ctx.fillStyle = i % 3 === 0 ? '#ffe680' : '#ffffff';
      sparkle(ctx, c.x + Math.cos(a) * fw * 0.75, c.y + Math.sin(a) * fw * 0.95, fw * (0.04 + tw * 0.04));
    }
    ctx.globalAlpha = 1;
  }
}

export interface RenderOptions {
  filterCss: string;
  beauty: Beauty;
  effect: ArEffectId;
  face: Landmark[] | null;
  time: number;
}

export function renderEffectsFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  work: HTMLCanvasElement,
  opts: RenderOptions,
) {
  const { width: W, height: H } = ctx.canvas;
  const b = opts.beauty.brighten;
  const beautyCss = b > 0 ? `brightness(${1 + 0.18 * b}) saturate(${1 + 0.12 * b}) contrast(${1 - 0.06 * b})` : '';
  const css = [opts.filterCss !== 'none' ? opts.filterCss : '', beautyCss].filter(Boolean).join(' ') || 'none';

  ctx.save();
  ctx.filter = css;
  ctx.drawImage(video, 0, 0, W, H);
  ctx.restore();

  if (!opts.face) return;
  const geo = faceGeometry(opts.face, W, H);

  if (opts.beauty.smooth > 0) {
    const wctx = work.getContext('2d');
    if (wctx) {
      wctx.filter = css;
      wctx.drawImage(video, 0, 0, work.width, work.height);
      drawSmoothing(ctx, work, geo, opts.beauty.smooth);
    }
  }

  if (opts.effect !== 'none') {
    ctx.save();
    drawEffect(ctx, opts.effect, geo, opts.time);
    ctx.restore();
  }
}
