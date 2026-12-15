// The diagram as a movie element: reads the frame from the scene and draws DiagramSvg.
import React from 'react';
import { useScene, type ElProps } from '../scene/parts';
import { DiagramSvg } from './Diagram';
import type { DiagramScene } from './scene';

export function DiagramEl({ e }: ElProps) {
  const { m, f, fps } = useScene();
  const ds: DiagramScene = e.p.ds;
  // diagram units are 1080p pixels; the box is in frame pixels
  return <DiagramSvg model={ds.model} layout={ds.layout} tl={ds.tl} f={f} fps={fps} theme={m.theme} accent={m.accent} box={{ x: 0, y: 0, w: e.w, h: e.h }} />;
}
