import { useEffect, useMemo, useRef } from 'react';
import { countFor, make, spawn, step, type P } from './particles';
import { hex, mix, readable, ridges, toHex, type Particle, type SkyState } from './sky';
import type { Scene } from './gl';
import { pace, runner } from './rest';
import './sky.css';

function draw(ctx: CanvasRenderingContext2D, kind: Particle, ps: P[], w: number, h: number, dark: boolean): void {
  ctx.clearRect(0, 0, w, h);
  for (const p of ps) {
    ctx.globalAlpha = p.a;
    if (kind === 'rain') { ctx.strokeStyle = dark ? '#a8c4e8' : '#4f79b5'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.vx * 0.02, p.y - p.r); ctx.stroke(); }
    else if (kind === 'snow' || kind === 'stars') { ctx.fillStyle = dark ? '#ffffff' : '#93a8c8'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.3); ctx.fill(); }
    else if (kind === 'fireflies') { ctx.fillStyle = `hsl(${p.hue} 90% 65%)`; ctx.shadowColor = `hsl(${p.hue} 90% 60%)`; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.3); ctx.fill(); ctx.shadowBlur = 0; }
    else { ctx.fillStyle = kind === 'petals' ? `hsl(${p.hue} 70% 78%)` : `hsl(${p.hue} 75% 50%)`; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.spin + p.y * 0.01); ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, 6.3); ctx.fill(); ctx.restore(); }
  }
  ctx.globalAlpha = 1;
}

/** The sky behind the app: a scene of the hours and the weather. Fixed, never takes a tap, still when less motion is asked for. */
export function Sky({ state, dark, mode, still, quiet }: { state: SkyState; dark: boolean; mode: 'subtle' | 'full'; still?: boolean; quiet?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const land = useRef<HTMLCanvasElement>(null);
  const reduce = still ?? (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const { particle, intensity } = state;
  useEffect(() => {
    const el = canvas.current;
    if (!el || particle === 'none') return undefined;
    const w = el.clientWidth || 390, h = el.clientHeight || 260;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
    const ctx = el.getContext('2d');
    if (!ctx) return undefined;
    ctx.scale(dpr, dpr);
    const rand = Math.random;
    const full = countFor(particle, intensity, w, h);
    let ps = make(particle, full, w, h, rand);
    if (reduce) { draw(ctx, particle, ps, w, h, dark); return undefined; }
    let last = 0;
    const run = runner((now, sinceWake) => {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.033;
      last = now;
      const speed = pace(sinceWake);
      // Falling things finish their fall once nobody is touching the app; the rest hold still where they are.
      const falling = particle !== 'stars' && particle !== 'fireflies';
      ps = ps.flatMap((p) => step(p, particle, falling ? dt : dt * speed, w, h, now / 1000) ?? (speed === 1 ? spawn(particle, w, h, rand) : []));
      draw(ctx, particle, ps, w, h, dark);
      if (speed === 1 && ps.length < full) ps.push(spawn(particle, w, h, rand));
      if (speed === 1 || (falling && ps.length > 0)) return true;
      last = 0;
      return speed > 0 && !falling;
    });
    return run.stop;
  }, [particle, intensity, reduce, dark]);

  /* The sky behind the header text is made readable; lower down, where only hills and opaque buttons are, it keeps its colour. */
  const calm = mode === 'full' ? 0 : 0.1;
  const [top, mid] = state.stops.map((c) => readable(c, dark, calm)) as [string, string];
  const low = `color-mix(in srgb, ${state.stops[2]} ${mode === 'full' ? 72 : 55}%, var(--bg))`;
  const hills = ridges(state.stops[2], state.at, dark);
  const cover = state.cover;
  /* Sun and moon keep to the right of the title: their arc runs from 56% to 92% of the width, down to the hills. */
  const orb = (o: { x: number; y: number }) => ({ x: 0.56 + o.x * 0.36, y: 132 - o.y * 112 });
  // The colours and the sun move a little every minute. A new scene is a new canvas, so it is made every ten.
  const scene = useMemo(() => JSON.stringify({
    top, mid, ground: '', low: state.stops[2], ridges: hills, dark, cover, stars: state.stars > 0.1 ? state.stars * (dark ? 1 : 0.55) : 0,
    sun: state.sun ? { ...orb(state.sun), low: state.sun.y < 0.45, a: Math.max(0.2, (dark ? 0.8 : 1) - cover * 0.7) } : null,
    moon: state.moon ? { ...orb(state.moon), phase: state.moon.phase, a: Math.max(0.3, 1 - cover * 0.6) } : null,
    lights: !!state.moon,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [dark, mode, cover, !!state.sun, !!state.moon, Math.floor(Date.now() / 600_000)]);
  useEffect(() => {
    const el = land.current;
    if (!el) return undefined;
    let off: (() => void) | null = null, gone = false;
    const css = getComputedStyle(el);
    const bg = css.getPropertyValue('--bg').trim() || (dark ? '#0f1114' : '#ffffff');
    const sc = JSON.parse(scene) as Scene;
    const tone = (c: string, part: number) => toHex(mix(hex(c), hex(bg), part));
    void import('./gl').then((m) => {
      if (gone) return;
      off = m.paint(el, { ...sc, ground: bg, low: tone(sc.low, mode === 'full' ? 0.22 : 0.42) }, hex, !!reduce);
      if (off) el.classList.add('on');
    }, () => undefined);
    return () => { gone = true; off?.(); };
  }, [scene, mode, reduce, dark]);
  return (
    <div className={`sky${reduce ? ' still' : ''}${mode === 'full' ? ' full' : ''}${quiet ? ' quiet' : ''}`} aria-hidden="true">
      <div className="sky-grad" style={{ background: `linear-gradient(180deg, ${top} 0px, ${mid} 96px, ${low} 176px, var(--bg) 250px)` }} />
      {/* A new canvas for a new scene: a context that was drawn on keeps its size and program. */}
      <canvas ref={land} key={`${scene}${mode}${reduce}`} className="sky-land" />
      {state.horizon ? <div className="sky-train"><b /><b /><b /></div> : null}
      {particle !== 'none' ? <canvas ref={canvas} className="sky-canvas" /> : null}
      {state.edge ? <div className="sky-edge" style={{ background: state.edge.color, opacity: 0.35 + state.edge.strength * 0.65 }} /> : null}
      {state.tint ? <div className="sky-tint" style={{ background: state.tint.color, opacity: state.tint.strength * 0.25 }} /> : null}
      {dark && state.dim > 0 ? <div className="sky-dim" style={{ background: `rgba(0,0,0,${state.dim})` }} /> : null}
    </div>
  );
}
