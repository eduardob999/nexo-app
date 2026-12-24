import { useEffect, useRef, type CSSProperties } from 'react';
import { countFor, make, spawn, step, type P } from './particles';
import { readable, ridges, type Particle, type SkyState } from './sky';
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

/* Hills around Uji, far to near, on a 400 by 250 field that stretches with the screen. */
const HILLS = [
  'M0 168C30 152 52 140 78 138C104 136 118 158 146 156C178 153 196 118 232 116C262 114 280 140 306 138C338 136 356 118 400 122V250H0Z',
  'M0 176C26 170 48 156 76 160C108 165 124 184 158 180C190 176 204 152 236 156C268 160 290 182 322 174C352 167 372 148 400 152V250H0Z',
  'M0 196C34 188 60 178 96 186C128 193 150 206 190 204C228 202 248 182 286 184C322 186 344 204 400 190V250H0Z',
];
const STARS = [[6, 14], [14, 40], [22, 9], [31, 28], [39, 52], [47, 12], [55, 36], [63, 8], [70, 47], [77, 22], [84, 11], [90, 38], [96, 19], [12, 62], [52, 62], [87, 58]] as const;
/** Cloud shapes on a 120 by 40 field: a flat base and three rounded tops. */
const CLOUD = 'M14 34C4 34 2 22 14 21C13 10 30 5 39 14C45 1 72 0 77 17C90 10 104 17 101 24C116 22 121 34 104 34Z';

/** A small mix of clouds: how many and how thick follows the cover, and nothing is drawn under a clear sky. */
function clouds(cover: number): { left: number; top: number; w: number; s: number }[] {
  const all = [{ left: 58, top: 12, w: 130, s: 90 }, { left: 4, top: 70, w: 96, s: 120 }, { left: 76, top: 76, w: 84, s: 75 }, { left: 30, top: 24, w: 150, s: 140 }, { left: 40, top: 96, w: 110, s: 100 }];
  return all.slice(0, cover < 0.15 ? 0 : Math.min(5, 1 + Math.round(cover * 4)));
}

/** The sky behind the app: a scene of the hours and the weather. Fixed, never takes a tap, still when less motion is asked for. */
export function Sky({ state, dark, mode, still }: { state: SkyState; dark: boolean; mode: 'subtle' | 'full'; still?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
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
    let ps = make(particle, countFor(particle, intensity, w, h), w, h, rand);
    if (reduce) { draw(ctx, particle, ps, w, h, dark); return undefined; }
    let raf = 0, last = performance.now(), acc = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) { last = now; return; }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now; acc += dt;
      if (acc < 1 / 30) return;
      const t = now / 1000;
      ps = ps.map((p) => step(p, particle, acc, w, h, t) ?? spawn(particle, w, h, rand));
      acc = 0;
      draw(ctx, particle, ps, w, h, dark);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [particle, intensity, reduce, dark]);

  /* The sky behind the header text is made readable; lower down, where only hills and opaque buttons are, it keeps its colour. */
  const calm = mode === 'full' ? 0 : 0.1;
  const [top, mid] = state.stops.map((c) => readable(c, dark, calm)) as [string, string];
  const low = `color-mix(in srgb, ${state.stops[2]} ${mode === 'full' ? 72 : 55}%, var(--bg))`;
  const hills = ridges(state.stops[2], state.at, dark);
  const night = !!state.moon;
  /* Sun and moon keep to the right of the title: their arc runs from 56% to 92% of the width, down to the ridges. */
  const orb = (o: { x: number; y: number }) => ({ left: `${56 + o.x * 36}%`, top: `${126 - o.y * 110}px` });
  const cover = state.cover;
  const moon = state.moon;
  return (
    <div className={`sky${reduce ? ' still' : ''}${mode === 'full' ? ' full' : ''}`} aria-hidden="true">
      <div className="sky-grad" style={{ background: `linear-gradient(180deg, ${top} 0px, ${mid} 96px, ${low} 176px, var(--bg) 250px)` }} />
      {state.stars > 0.1 ? <div className="sky-stars" style={{ opacity: state.stars * (dark ? 1 : 0.6) }}>{STARS.map(([x, y], i) => <i key={i} style={{ left: `${x}%`, top: y, animationDelay: `${(i % 7) * 0.7}s` }} />)}</div> : null}
      {state.sun ? <div className="sky-sun" style={{ ...orb(state.sun), '--warm': state.sun.y < 0.45 ? '#ff9d4d' : '#ffd24a', opacity: Math.max(0.15, (dark ? 0.75 : 1) - cover * 0.8) } as CSSProperties} /> : null}
      {moon ? (
        <svg className="sky-moon" viewBox="-12 -12 24 24" style={{ ...orb(moon), opacity: Math.max(0.25, 1 - cover * 0.7) }}>
          {/* The lit side: half a disc and the terminator, an ellipse whose width follows the phase. */}
          <circle r="10" fill={dark ? '#2b3150' : '#d9deea'} />
          <path fill={dark ? '#f4f0dc' : '#8f9ac2'} d={`M0 -10A10 10 0 0 ${moon.phase < 0.5 ? 1 : 0} 0 10A${Math.abs(Math.cos(2 * Math.PI * moon.phase)) * 10} 10 0 0 ${(moon.phase < 0.25 || (moon.phase > 0.5 && moon.phase < 0.75)) ? 0 : 1} 0 -10`} />
        </svg>
      ) : null}
      {clouds(cover).map((c) => (
        <svg key={c.left} className="sky-cloud" viewBox="0 0 120 40" width={c.w} style={{ left: `${c.left}%`, top: c.top, animationDuration: `${c.s}s`, opacity: dark ? 0.12 + cover * 0.1 : 0.5 + cover * 0.3 }}>
          <path d={CLOUD} fill={dark ? '#aeb8cc' : cover > 0.7 ? '#eceef2' : '#ffffff'} />
        </svg>
      ))}
      <svg className="sky-hills" viewBox="0 0 400 250" preserveAspectRatio="none">
        {HILLS.map((d, i) => <path key={d} d={d} fill={hills[i]} />)}
      </svg>
      {/* A five-storey pagoda on the hills, for wide screens where the sides are open. */}
      <svg className="sky-pagoda" viewBox="0 0 24 44" fill={hills[2]}><path d="M11.5 0h1v7h-1zM7 12l5-5 5 5zM9 12h6v4H9zM5 20l7-5 7 5zM8 20h8v4H8zM3 28l9-5 9 5zM7 28h10v5H7zM1 37l11-5 11 5zM6 37h12v7H6z" /></svg>
      {night ? <div className="sky-lights">{[[14, 196], [19, 203], [44, 212], [66, 194], [71, 199], [86, 205]].map(([x, y]) => <i key={x} style={{ left: `${x}%`, top: y }} />)}</div> : null}
      {state.horizon ? <div className="sky-train"><b /><b /><b /></div> : null}
      {particle !== 'none' ? <canvas ref={canvas} className="sky-canvas" /> : null}
      <div className="sky-fade" />
      {state.edge ? <div className="sky-edge" style={{ background: state.edge.color, opacity: 0.35 + state.edge.strength * 0.65 }} /> : null}
      {state.tint ? <div className="sky-tint" style={{ background: state.tint.color, opacity: state.tint.strength * 0.25 }} /> : null}
      {dark && state.dim > 0 ? <div className="sky-dim" style={{ background: `rgba(0,0,0,${state.dim})` }} /> : null}
    </div>
  );
}
