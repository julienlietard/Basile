import type { ReactNode } from "react";
import type { Biome } from "./biomes";

/**
 * Albion landscapes drawn as hairline ink, one per screen: the five biomes of the Royal
 * Continent. Layers are filled with the page background so nearer ridges hide farther ones
 * (a cut-paper effect), and the ink is the text colour: the same drawing works in both themes.
 * The sun shows in the light theme, the moon and stars in the dark one. Purely decorative.
 */

type Pt = readonly [number, number];
const W = 1200;
const H = 260;
/** Empty sky above the drawings, left out of the band. */
const SKY_CROP = 40;

/** Smooth curve through the points (Catmull-Rom as cubic Béziers). */
function curve(points: readonly Pt[]): string {
  const p = points;
  let d = `M${p[0]![0]},${p[0]![1]}`;
  for (let i = 0; i < p.length - 1; i++) {
    const [x0, y0] = p[i - 1] ?? p[i]!;
    const [x1, y1] = p[i]!;
    const [x2, y2] = p[i + 1]!;
    const [x3, y3] = p[i + 2] ?? p[i + 1]!;
    const c1 = [x1 + (x2 - x0) / 6, y1 + (y2 - y0) / 6];
    const c2 = [x2 - (x3 - x1) / 6, y2 - (y3 - y1) / 6];
    d += ` C${c1[0]!.toFixed(1)},${c1[1]!.toFixed(1)} ${c2[0]!.toFixed(1)},${c2[1]!.toFixed(1)} ${x2},${y2}`;
  }
  return d;
}

const jagged = (points: readonly Pt[]) => `M${points.map(([x, y]) => `${x},${y}`).join(" L")}`;
/** Closes a ridge down to the bottom edge so it can be filled. */
const ground = (ridge: string, from: number, to: number) => `${ridge} L${to},${H} L${from},${H} Z`;

const pine = (x: number, y: number, h: number) => {
  const w = h * 0.32;
  return `M${x},${y - h} L${x - w * 0.62},${y - h * 0.48} L${x - w * 0.34},${y - h * 0.48} L${x - w},${y - h * 0.08} L${x + w},${y - h * 0.08} L${x + w * 0.34},${y - h * 0.48} L${x + w * 0.62},${y - h * 0.48} Z M${x},${y - h * 0.08} L${x},${y}`;
};
const oak = (x: number, y: number, r: number) =>
  `M${x},${y} L${x},${y - r * 0.9} M${x - r},${y - r * 1.55} a${r},${r * 0.86} 0 1 1 ${r * 2},0 a${r},${r * 0.86} 0 1 1 ${-r * 2},0 Z`;
const rock = (x: number, y: number, w: number) =>
  `M${x - w},${y} Q${x - w * 0.7},${y - w * 0.85} ${x - w * 0.05},${y - w * 0.78} Q${x + w * 0.75},${y - w * 0.7} ${x + w},${y} Z`;
const reed = (x: number, y: number, h: number, lean: number) =>
  `M${x},${y} Q${x + lean * 0.4},${y - h * 0.5} ${x + lean},${y - h} M${x + lean - 1.4},${y - h + 2} l1.4,-9 l1.4,9 Z`;
const bird = (x: number, y: number, s = 1) =>
  `M${x - 6 * s},${y} q${3 * s},${-3.4 * s} ${6 * s},0 q${3 * s},${-3.4 * s} ${6 * s},0`;
const cloud = (x: number, y: number, s = 1) =>
  `M${x},${y} h${70 * s} a${9 * s},${9 * s} 0 0 0 -${12 * s},-${12 * s} a${14 * s},${14 * s} 0 0 0 -${26 * s},-${6 * s} a${11 * s},${11 * s} 0 0 0 -${20 * s},${4 * s} a${9 * s},${9 * s} 0 0 0 -${12 * s},${14 * s} Z`;
const star = (x: number, y: number, r: number) =>
  `M${x},${y - r} Q${x},${y} ${x + r},${y} Q${x},${y} ${x},${y + r} Q${x},${y} ${x - r},${y} Q${x},${y} ${x},${y - r} Z`;

interface Layer {
  /** 0 = farthest. */
  depth: 0 | 1 | 2;
  ground: string;
  /** Strokes standing on this layer (trees, rocks…), drawn before nearer layers hide them. */
  details?: string;
  /** Fine lines with no fill (snow caps, water, cliff hatching). */
  lines?: string;
}

interface Scene {
  layers: Layer[];
  /** Sun / moon position. */
  sky: Pt;
}

const SCENES: Record<Biome, Scene> = {
  // Lymhurst: rolling hills, oaks and pines.
  forest: {
    sky: [930, 84],
    layers: [
      {
        depth: 0,
        ground: ground(
          curve([
            [0, 150],
            [220, 132],
            [430, 146],
            [650, 120],
            [860, 142],
            [1050, 112],
            [1200, 128],
          ]),
          0,
          W,
        ),
      },
      {
        depth: 1,
        ground: ground(
          curve([
            [0, 190],
            [260, 174],
            [520, 186],
            [760, 160],
            [980, 176],
            [1200, 156],
          ]),
          0,
          W,
        ),
        details: [
          oak(690, 168, 11),
          pine(718, 166, 30),
          oak(746, 163, 9),
          pine(800, 166, 26),
          pine(1012, 172, 28),
          oak(1040, 166, 12),
          pine(1070, 164, 34),
          oak(1104, 160, 10),
          pine(1136, 158, 30),
          pine(1170, 157, 24),
        ].join(" "),
      },
      {
        depth: 2,
        ground: ground(
          curve([
            [0, 236],
            [320, 224],
            [620, 232],
            [900, 212],
            [1200, 226],
          ]),
          0,
          W,
        ),
        details: [
          pine(944, 214, 62),
          pine(990, 216, 46),
          oak(1128, 222, 20),
          rock(870, 222, 12),
        ].join(" "),
      },
    ],
  },
  // Fort Sterling: snowy peaks above pine slopes.
  mountains: {
    sky: [990, 86],
    layers: [
      {
        depth: 0,
        ground: ground(
          jagged([
            [0, 172],
            [150, 124],
            [260, 152],
            [390, 86],
            [480, 128],
            [570, 102],
            [710, 38],
            [830, 112],
            [905, 86],
            [1015, 136],
            [1105, 66],
            [1200, 118],
          ]),
          0,
          W,
        ),
        lines:
          "M690,50 L702,62 L712,54 L722,64 L732,57 M1093,76 L1102,86 L1110,80 L1118,88 M378,98 L388,106 L398,100",
      },
      {
        depth: 1,
        ground: ground(
          curve([
            [0, 206],
            [300, 186],
            [600, 198],
            [850, 174],
            [1200, 190],
          ]),
          0,
          W,
        ),
        details: [
          pine(820, 178, 30),
          pine(850, 176, 36),
          pine(884, 177, 28),
          pine(1120, 187, 30),
          pine(1150, 188, 24),
        ].join(" "),
      },
      {
        depth: 2,
        ground: ground(
          curve([
            [0, 242],
            [500, 234],
            [900, 222],
            [1200, 236],
          ]),
          0,
          W,
        ),
        details: [pine(960, 224, 54), pine(1004, 226, 40), rock(1080, 232, 14)].join(" "),
      },
    ],
  },
  // Martlock: a long plateau with cliffs, grass and stones.
  highlands: {
    sky: [1050, 84],
    layers: [
      {
        depth: 0,
        ground: ground(
          curve([
            [0, 158],
            [300, 142],
            [600, 150],
            [900, 132],
            [1200, 144],
          ]),
          0,
          W,
        ),
      },
      {
        depth: 1,
        ground: `M520,${H} L566,162 L760,152 L792,176 L898,170 L934,136 L1126,128 L1166,176 L1200,172 L1200,${H} Z`,
        lines:
          "M580,172 L572,196 M612,166 L606,186 M700,160 L694,180 M948,146 L940,172 M990,140 L984,160 M1060,136 L1054,164 M1110,134 L1104,152",
      },
      {
        depth: 2,
        ground: ground(
          curve([
            [0, 238],
            [380, 226],
            [720, 236],
            [1000, 216],
            [1200, 230],
          ]),
          0,
          W,
        ),
        details: [
          oak(1010, 218, 16),
          rock(1080, 224, 16),
          rock(1112, 226, 9),
          rock(780, 234, 10),
        ].join(" "),
        lines: "M840,230 l3,-9 M846,231 l1,-11 M852,230 l-2,-8 M1150,226 l3,-9 M1156,226 l0,-11",
      },
    ],
  },
  // Bridgewatch: dunes under a wide sky, a lone acacia.
  steppe: {
    sky: [990, 84],
    layers: [
      {
        depth: 0,
        ground: ground(
          curve([
            [0, 176],
            [260, 168],
            [560, 178],
            [820, 160],
            [1060, 172],
            [1200, 164],
          ]),
          0,
          W,
        ),
      },
      {
        depth: 1,
        ground: ground(
          curve([
            [0, 204],
            [340, 196],
            [640, 206],
            [900, 188],
            [1200, 200],
          ]),
          0,
          W,
        ),
        details:
          "M1050,194 L1052,170 M1052,176 L1040,166 M1052,172 L1064,163 M1018,166 Q1046,148 1092,162 Q1056,170 1018,166 Z",
      },
      {
        depth: 2,
        ground: ground(
          curve([
            [0, 240],
            [420, 232],
            [760, 238],
            [1000, 222],
            [1200, 232],
          ]),
          0,
          W,
        ),
        lines: "M820,236 q20,-6 40,0 M900,232 q16,-5 32,0 M1110,228 q14,-4 28,0",
      },
    ],
  },
  // Thetford: still water, reeds, a dead tree in the mist.
  swamp: {
    sky: [960, 86],
    layers: [
      {
        depth: 0,
        ground: ground(
          curve([
            [0, 164],
            [120, 150],
            [240, 160],
            [380, 146],
            [520, 158],
            [660, 142],
            [800, 156],
            [940, 140],
            [1080, 154],
            [1200, 144],
          ]),
          0,
          W,
        ),
      },
      {
        depth: 1,
        ground: ground(
          curve([
            [0, 196],
            [400, 194],
            [800, 196],
            [1200, 192],
          ]),
          0,
          W,
        ),
        details:
          "M1000,194 L1004,150 M1003,162 L986,146 M1002,172 L1022,154 M1021,155 L1030,152 M1004,150 L998,138",
        lines:
          "M640,210 h60 M730,214 h38 M800,208 h70 M900,216 h44 M980,210 h80 M700,226 h40 M860,224 h56 M1000,230 h70 M1100,220 h50",
      },
      {
        depth: 2,
        ground: ground(
          curve([
            [0, 248],
            [600, 244],
            [1200, 246],
          ]),
          0,
          W,
        ),
        details: [
          reed(880, 246, 40, -4),
          reed(890, 246, 52, 3),
          reed(902, 246, 34, 6),
          reed(1100, 246, 46, -5),
          reed(1112, 246, 58, 2),
          reed(1126, 246, 38, 7),
        ].join(" "),
      },
    ],
  },
};

/** Ink per depth: farther ridges are paler (scenery tokens, one set per theme). */
const DEPTH_INK = ["stroke-scenery-far", "stroke-scenery-mid", "stroke-scenery-near"] as const;

function Sky({ at }: { at: Pt }) {
  const [x, y] = at;
  return (
    <>
      {/* Day: the sun, and clouds drifting slowly. */}
      <g className="hidden light:inline">
        <circle
          cx={x}
          cy={y}
          r={24}
          className="fill-secondary-soft stroke-secondary"
          strokeWidth={1.2}
        />
        <g className="bn-drift">
          <path d={cloud(x - 230, y + 6, 0.9)} className="fill-bg stroke-scenery-mid" />
          <path d={cloud(x + 40, y + 34, 0.7)} className="fill-bg stroke-scenery-far" />
        </g>
      </g>
      {/* Night: a crescent moon and a few stars. */}
      <g className="light:hidden">
        <path
          d={`M${x + 6},${y - 20} a20,20 0 1 0 14,34 a16,16 0 1 1 -14,-34 Z`}
          className="fill-secondary-soft stroke-secondary"
          strokeWidth={1.2}
        />
        {(
          [
            [x - 180, y - 24, 3.2],
            [x - 90, y + 30, 2.2],
            [x + 70, y - 34, 2.6],
            [x + 150, y + 12, 2],
            [x - 300, y + 8, 2.4],
          ] as const
        ).map(([sx, sy, r]) => (
          <path key={`${sx}`} d={star(sx, sy, r)} className="fill-scenery-near stroke-none" />
        ))}
      </g>
      <path
        d={`${bird(x - 120, y + 50)} ${bird(x - 96, y + 40, 0.8)}`}
        className="bn-glide fill-none stroke-scenery-near"
      />
    </>
  );
}

export function Scenery({ biome, className }: { biome: Biome; className?: string }): ReactNode {
  const scene = SCENES[biome];
  return (
    <svg
      aria-hidden
      data-biome={biome}
      viewBox={`${-W} ${SKY_CROP} ${W * 2} ${H - SKY_CROP}`}
      preserveAspectRatio="xMaxYMax slice"
      className={`bn-scenery pointer-events-none ${className ?? ""}`}
      strokeWidth={1.15}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Sky at={scene.sky} />
      {scene.layers.map((layer, i) => (
        <g key={i} className={DEPTH_INK[layer.depth]}>
          {/* The scene and, to its left, its mirror image: the band stays whole on wide windows
              (the right part, with the sky, is what narrow windows show). */}
          {[false, true].map((mirrored) => (
            <g key={String(mirrored)} transform={mirrored ? "scale(-1 1)" : undefined}>
              <path d={layer.ground} className="fill-bg" />
              {layer.lines && <path d={layer.lines} className="fill-none" />}
              {layer.details && <path d={layer.details} className="fill-bg" />}
            </g>
          ))}
        </g>
      ))}
    </svg>
  );
}
