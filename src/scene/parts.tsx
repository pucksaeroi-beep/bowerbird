// Shared pieces for element renderers: the render context, easing helpers and rich text.
import React, { createContext, useContext } from 'react';
import { Easing, interpolate, spring } from 'remotion';
import type { El, NMovie, NScene } from './normalize';

export type Ctx = { m: NMovie; s: NScene; f: number; fps: number };
export const SceneCtx = createContext<Ctx>(null as any);
export const useScene = () => useContext(SceneCtx);

export type ElProps = { e: El; t: number /* frames since e.at */ };

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** 0 → 1 over `frames`, eased. */
export function ramp(t: number, frames: number, delay = 0): number {
  return interpolate(t - delay, [0, Math.max(1, frames)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
}

export function pop(t: number, fps: number, delay = 0): number {
  return spring({ frame: t - delay, fps, config: { damping: 13, stiffness: 140, mass: 0.7 } });
}

/** "**bold**" parts become accent-coloured. */
export function Rich({ text, accent }: { text: string; accent: string }) {
  const parts = String(text ?? '').split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') && p.length > 4 ? (
          <span key={i} style={{ color: accent, fontWeight: 700 }}>
            {p.slice(2, -2)}
          </span>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        ),
      )}
    </>
  );
}

export const plain = (s: unknown) => String(s ?? '').replace(/\*\*/g, '');
