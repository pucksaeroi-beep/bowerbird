// Standalone player for exported HTML pages: window.Bowerbird.mount(element, script, options).
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Player } from '@remotion/player';
import { Movie } from '../scene/Movie';
import { normalize } from '../scene/normalize';

type Opts = { autoplay?: boolean; loop?: boolean; controls?: boolean };

function mount(el: HTMLElement, script: unknown, opts: Opts = {}) {
  const m = normalize(script, { fps: 30 });
  createRoot(el).render(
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
    />,
  );
  return m;
}

(window as any).Bowerbird = { mount, normalize };
