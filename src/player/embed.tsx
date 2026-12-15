// Standalone player for exported HTML pages: window.Bowerbird.mount(element, script, options).
//   mode "auto"  – plays like a video (Remotion controls)
//   mode "steps" – stops after every step; ◀ ▶ buttons, arrow keys, space, click
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Player, type PlayerRef } from '@remotion/player';
import { Movie } from '../scene/Movie';
import { normalize, type NMovie } from '../scene/normalize';
import { prepare } from '../diagram/prepare';

type Opts = { autoplay?: boolean; loop?: boolean; controls?: boolean; mode?: 'auto' | 'steps' };

async function mount(el: HTMLElement, input: unknown, opts: Opts = {}) {
  const script = await prepare(input);
  const m = normalize(script, { fps: 30 });
  createRoot(el).render(opts.mode === 'steps' ? <Steps m={m} script={script} /> : <Auto m={m} script={script} opts={opts} />);
  return m;
}

function Auto({ m, script, opts }: { m: NMovie; script: unknown; opts: Opts }) {
  return (
    <Player
      component={Movie}
      inputProps={{ script }}
      durationInFrames={m.total}
      compositionWidth={m.W}
      compositionHeight={m.H}
      fps={30}
      controls={opts.controls !== false}
      loop={opts.loop !== false}
      autoPlay={opts.autoplay !== false}
      initiallyMuted
      acknowledgeRemotionLicense
      clickToPlay
      style={{ width: '100%', aspectRatio: `${m.W} / ${m.H}`, borderRadius: 12, overflow: 'hidden' }}
    />
  );
}

function Steps({ m, script }: { m: NMovie; script: unknown }) {
  const ref = useRef<PlayerRef>(null);
  const stops = m.stops.length ? m.stops : [m.total - 1];
  const [k, setK] = useState(0);
  const target = useRef(stops[0]);

  const go = (next: number, animate: boolean) => {
    const p = ref.current;
    if (!p) return;
    const n = Math.max(0, Math.min(stops.length - 1, next));
    setK(n);
    target.current = stops[n];
    if (animate) {
      const from = n === 0 ? 0 : stops[n - 1];
      if (Math.abs(p.getCurrentFrame() - from) > 2) p.seekTo(from);
      p.play();
    } else {
      p.pause();
      p.seekTo(stops[n]);
    }
  };

  useEffect(() => {
    const p = ref.current;
    if (!p) return;
    const onFrame = (e: any) => {
      if (e.detail.frame >= target.current) {
        p.pause();
        p.seekTo(target.current);
      }
    };
    p.addEventListener('frameupdate', onFrame);
    const t = setTimeout(() => go(0, true), 150);
    return () => { p.removeEventListener('frameupdate', onFrame); clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); go(k + 1, true); }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(k - 1, false); }
      if (e.key === 'Home') go(0, true);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const btn: React.CSSProperties = {
    font: '600 14px "IBM Plex Sans Thai", system-ui, sans-serif', border: 0, borderRadius: 999, padding: '9px 18px',
    cursor: 'pointer', background: 'rgba(255,255,255,0.12)', color: '#fff',
  };
  return (
    <div style={{ width: '100%' }}>
      <div onClick={() => go(k + 1, true)} style={{ cursor: 'pointer', borderRadius: 12, overflow: 'hidden' }}>
        <Player
          ref={ref}
          component={Movie}
          inputProps={{ script }}
          durationInFrames={m.total}
          compositionWidth={m.W}
          compositionHeight={m.H}
          fps={30}
          controls={false}
          initiallyMuted
          acknowledgeRemotionLicense
          style={{ width: '100%', aspectRatio: `${m.W} / ${m.H}` }}
        />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'center', padding: '14px 8px', flexWrap: 'wrap' }}>
        <button style={{ ...btn, opacity: k === 0 ? 0.4 : 1 }} onClick={() => go(k - 1, false)} aria-label="ก่อนหน้า">◀ ก่อนหน้า</button>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {stops.map((_, i) => (
            <button
              key={i}
              aria-label={`ขั้นที่ ${i + 1}`}
              onClick={() => go(i, i === k + 1)}
              style={{ width: i === k ? 22 : 9, height: 9, borderRadius: 9, border: 0, padding: 0, cursor: 'pointer', background: i <= k ? '#fff' : 'rgba(255,255,255,0.3)', transition: 'width .2s' }}
            />
          ))}
        </div>
        <span style={{ font: '500 13px system-ui', color: 'rgba(255,255,255,0.6)', minWidth: 48, textAlign: 'center' }}>{k + 1} / {stops.length}</span>
        <button style={{ ...btn, background: '#fff', color: '#111', opacity: k === stops.length - 1 ? 0.4 : 1 }} onClick={() => go(k + 1, true)} aria-label="ถัดไป">ถัดไป ▶</button>
        <button style={btn} onClick={() => go(k, true)} title="เล่นขั้นนี้อีกครั้ง">⟲</button>
      </div>
    </div>
  );
}

(window as any).Bowerbird = { mount, normalize, prepare };
