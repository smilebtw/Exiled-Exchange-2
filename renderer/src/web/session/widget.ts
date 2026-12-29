import type { Anchor, Widget } from "../overlay/widgets";

export interface SessionArea {
  zone: string;
  areaLevel: number;
  seed: number;
  startedAt: number;
  durationMs: number;
  deaths: number;
  isMap: boolean;
}

export interface SessionRecord {
  id: number;
  startedAt: number;
  lastEventAt: number;
  character: string | null;
  levelFrom: number | null;
  levelTo: number | null;
  deaths: number;
  areas: SessionArea[];
}

export interface SessionWidget extends Widget {
  anchor: Anchor;
  toggleKey: string | null;
  history: SessionRecord[];
}
