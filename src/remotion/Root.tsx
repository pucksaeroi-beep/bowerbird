// Remotion entry for the MP4 / GIF / PNG render. The script arrives as input props.
import React from 'react';
import { Composition } from 'remotion';
import { Movie } from '../scene/Movie';
import { normalize } from '../scene/normalize';
import { prepare } from '../diagram/prepare';
import demo from '../../examples/how-https-works.json';

export const Root: React.FC = () => (
  <Composition
    id="Movie"
    component={Movie}
    fps={30}
    width={1920}
    height={1080}
    durationInFrames={300}
    defaultProps={{ script: demo as unknown, stops: [] as number[] }}
    calculateMetadata={async ({ props }) => {
      const script = await prepare(props.script);
      const m = normalize(script, { fps: 30 });
      return { durationInFrames: m.total, width: m.W, height: m.H, props: { script, stops: m.stops } };
    }}
  />
);
