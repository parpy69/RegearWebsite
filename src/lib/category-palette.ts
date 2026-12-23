import type { CSSProperties } from "react";
import { GUCCI_REGEARS_SLUG } from "@/lib/category-seeds";

/** Per-role card colours (light + dark), shared by the Regears page and dashboards. */
export type Palette = {
  /** Light: card fill, border, pill/footer fill, text on pill, role name. */
  l: [string, string, string, string, string];
  /** Dark: same five slots. */
  d: [string, string, string, string, string];
};

export const PALETTES: Record<string, Palette> = {
  tank: {
    l: ["#EAF1FD", "#B5D0F7", "#CFE0FA", "#0C447C", "#185FA5"],
    d: ["#18283f", "#2f5185", "#24406b", "#bcd6fb", "#7db2f5"],
  },
  dps: {
    l: ["#FCECEC", "#F2B8B8", "#F7CFCF", "#791F1F", "#A32D2D"],
    d: ["#3a1c20", "#7d3a42", "#5e2a31", "#fbc4c4", "#f58a8a"],
  },
  healer: {
    l: ["#EBF5E1", "#BFDDA0", "#D3EBB8", "#27500A", "#3B6D11"],
    d: ["#1b3324", "#3b6b4a", "#29523a", "#c2ebc9", "#7fd194"],
  },
  support: {
    l: ["#FDF1E1", "#F5CE98", "#FAE0BB", "#633806", "#854F0B"],
    d: ["#3a2a14", "#7d5a2a", "#5e4220", "#fad9a8", "#f2b45e"],
  },
  [GUCCI_REGEARS_SLUG]: {
    l: ["#F0EDFD", "#CFC8F5", "#DDD7F8", "#3C3489", "#534AB7"],
    d: ["#2a2145", "#5a4b9a", "#40336f", "#d4cbfa", "#a99bf5"],
  },
  "runho-bs": {
    l: ["#E1F5F0", "#9FD9CB", "#BDE8DE", "#0B4F44", "#0F6E5E"],
    d: ["#152f2b", "#2f6b60", "#22504a", "#b5ebdf", "#6fd6c1"],
  },
  "rookie-bs": {
    l: ["#FCE8F1", "#F2B2CF", "#F7CCE0", "#72173F", "#A8265F"],
    d: ["#3a1b2b", "#7d3a5c", "#5e2943", "#f9c6dc", "#f58bb9"],
  },
  "akorthus-bs": {
    l: ["#F1F5DC", "#CFDC8A", "#E0EAAE", "#3F4D0B", "#5F7414"],
    d: ["#2a3014", "#5c6b27", "#444f1f", "#dde8a8", "#bcd460"],
  },
  "t10-regear": {
    l: ["#FBF1D0", "#EAD27A", "#F6E2A6", "#5c4100", "#8a6400"],
    d: ["#352c0f", "#6e5a1c", "#52431a", "#f3dfa0", "#e6c25a"],
  },
  "sankai-bs": {
    l: ["#E0F4F8", "#9ED6E3", "#BDE6EF", "#0C4B5C", "#12708A"],
    d: ["#12303a", "#2a6477", "#1c4a5a", "#b3e4f0", "#66c7de"],
  },
};

/** Admin-created roles (no entry above) get a neutral card. */
export const NEUTRAL_PALETTE: Palette = {
  l: ["#F1F0EC", "#D3D1C7", "#E2E0D8", "#444441", "#5F5E5A"],
  d: ["#23262b", "#454b54", "#343942", "#d3d6db", "#b0b5bd"],
};

export function paletteVars(p: Palette): CSSProperties {
  return {
    "--bg": p.l[0],
    "--bd": p.l[1],
    "--pl": p.l[2],
    "--tx": p.l[3],
    "--nm": p.l[4],
    "--dbg": p.d[0],
    "--dbd": p.d[1],
    "--dpl": p.d[2],
    "--dtx": p.d[3],
    "--dnm": p.d[4],
  } as CSSProperties;
}

