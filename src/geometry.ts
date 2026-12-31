import { Delaunay } from 'd3-delaunay';
import ClipperLib from 'clipper-lib';
import { layout, usesHProfiles, validateSettings, type Settings, type PieceFamily } from './settings';
import { familyLayout, isFamilyLayout, varyBase } from './piece-layout';
import { checkWrongFits, type Progress } from './fit-check';
import { connectorSigns } from './connector-topology';
import { smoothProfile, smoothCount } from './smooth-h';
import { keyedProfile, keySequence, keyCount } from './keyed-h';
import { placeConnector, type ConnectorInstance } from './place-connector';

export type Point = [number, number];
export interface Diagnostic { cells: Point[][]; affected: number[]; width: number; height: number; parameter?: string }
export class GeometryIssue extends Error {
  diagnostic?: Diagnostic;
  constructor(message: string, public affected: number[], public parameter?: string) { super(message); }
}
export interface Edge {
  id: string; a: Point; b: Point; cells: number[]; points: Point[];
  requestedSize: number; size: number; curvature: number;
  knobCount?: number; profile?: Settings['tabStyle'];
  keyIndex?: number;
  connectors?: ConnectorInstance[]; flatSegments?: [Point,Point][];
  outgoingCell?:number;
  curveKind?:'arc'|'wave';curveCycles?:number;
}
export interface Piece { id: number; base: Point[]; nominal: Point[]; outline: Point[]; center: Point; family?: PieceFamily; boundaryAdjusted?: boolean }
export interface Pattern {
  settings: Settings; pieces: Piece[]; edges: Edge[]; warnings: string[];
  rows: number; columns: number; elapsed: number; minTab: number; maxTab: number;
  tabCapacity: { min: number; max: number };
  minCurve: number; maxCurve: number;
  familyCounts?: Partial<Record<PieceFamily,number>>;
  variationAttempt?: number;
  connectorCounts?: Record<string,number>; connectorSubstitutions?:number; outgoingHistogram?:Record<number,number>;
  interiorOutgoingHistogram?:Record<number,number>;
  curvatureSummary?:{selected:number[];affected:number[];curvedEdges:number;arcs:number;waves:number};
  fitCheck?: { passed:boolean; complete:boolean; checked:number; affected:number[]; alternatives:Record<number,number[]>; maxInterchangeable:number; attempts:number };
}
const SCALE = 100000; // integer operations at 0.00001 mm resolution
const EPS = 1 / SCALE;
const snap = (n: number) => Math.round(n * SCALE) / SCALE;
const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
const minimumTabDepth = (s: Settings) => Math.max(0.8, (s.clearance + 0.5) / (s.tabStyle === 'jigsaw' ? 0.55 : 0.65));
const key = (p: Point) => `${p[0]},${p[1]}`;
const edgeKey = (a: Point, b: Point) => key(a) < key(b) ? `${key(a)}|${key(b)}` : `${key(b)}|${key(a)}`;
export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function area(p: Point[]) { return p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2; }
function mean(p: Point[]): Point { return [p.reduce((s, v) => s + v[0], 0) / p.length, p.reduce((s, v) => s + v[1], 0) / p.length]; }
function cross(a: Point, b: Point, c: Point) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }

export function seededRandom(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => { h += 0x6D2B79F5; let t = Math.imul(h ^ h >>> 15, 1 | h); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

export function poissonPoints(n: number, w: number, h: number, random: () => number): Point[] {
  // Exact-count hard-core Poisson sampling. Restart with a smaller exclusion radius
  // if rejection sampling saturates; never silently fall back to a grid.
  let radius = 0.72 * Math.sqrt(w * h / n);
  for (let restart = 0; restart < 24; restart++, radius *= 0.9) {
    const points: Point[] = [];
    const bins = new Map<string, Point[]>(); const step = radius / Math.SQRT2;
    for (let attempt = 0; attempt < Math.max(1000, n * 350) && points.length < n; attempt++) {
      const p: Point = [w * (0.015 + random() * 0.97), h * (0.015 + random() * 0.97)];
      const bx = Math.floor(p[0] / step), by = Math.floor(p[1] / step);
      let valid = true;
      for (let x = bx - 2; x <= bx + 2 && valid; x++) for (let y = by - 2; y <= by + 2 && valid; y++)
        for (const q of bins.get(`${x},${y}`) || []) if (distance(p, q) < radius) { valid = false; break; }
      if (valid) { points.push(p); const k = `${bx},${by}`; bins.set(k, [...(bins.get(k) || []), p]); }
    }
    if (points.length === n) return points;
  }
  throw new Error('Could not place Poisson points. Try a less narrow boundary or another seed.');
}

function basePolygons(s: Settings): { polygons: Point[][]; rows: number; columns: number } {
  const grid = layout(s), { rows, columns } = grid;
  if (s.geometry === 'rectangular') {
    const polygons: Point[][] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      const x = s.width * c / columns, y = s.height * r / rows;
      const xx = s.width * (c + 1) / columns, yy = s.height * (r + 1) / rows;
      polygons.push([[x, y], [xx, y], [xx, yy], [x, yy]]);
    }
    return { polygons, ...grid };
  }
  const random = seededRandom(`${s.seed}:points`);
  let points: Point[];
  if (s.distribution === 'poisson') points = poissonPoints(s.count, s.width, s.height, random);
  else {
    points = [];
    const nr = s.sizingMode === 'size' ? rows : Math.max(1, Math.floor(Math.sqrt(s.count)));
    // Balanced rows keep the requested point count, including prime counts.
    for (let r = 0; r < nr; r++) {
      const nc = Math.floor(s.count / nr) + (r < s.count % nr ? 1 : 0);
      for (let c = 0; c < nc; c++) points.push([
        (c + 0.5 + (random() - 0.5) * (s.jitterEnabled ? s.jitter : 0)) * s.width / nc,
        (r + 0.5 + (random() - 0.5) * (s.jitterEnabled ? s.jitter : 0)) * s.height / nr,
      ]);
    }
  }
  const v = Delaunay.from(points).voronoi([0, 0, s.width, s.height]);
  const polygons = points.map((_, i) => {
    const p = v.cellPolygon(i);
    if (!p) throw new Error('A seed produced an empty cell. Try another seed.');
    return p.slice(0, -1) as Point[];
  });
  return { polygons, ...grid };
}

const toClip = (p: Point[]) => p.map(([x, y]) => ({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) }));
const fromClip = (p: ClipperLib.Path): Point[] => p.map(v => [v.X / SCALE, v.Y / SCALE]);
export function booleanPaths(subject: Point[][], clip: Point[][], type: 'intersection' | 'difference' | 'union'): Point[][] {
  const c = new ClipperLib.Clipper();
  c.StrictlySimple = true;
  c.AddPaths(subject.map(toClip), ClipperLib.PolyType.ptSubject, true);
  if (clip.length) c.AddPaths(clip.map(toClip), ClipperLib.PolyType.ptClip, true);
  const result: ClipperLib.Paths = [];
  const operation = { intersection: ClipperLib.ClipType.ctIntersection, difference: ClipperLib.ClipType.ctDifference, union: ClipperLib.ClipType.ctUnion }[type];
  c.Execute(operation, result, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  return result.map(fromClip);
}

// Preserve each group's outer/hole winding together. A balanced union removes
// matching shared curves early, avoiding Clipper's quadratic common-edge join
// list when hundreds of touching puzzle outlines are submitted in one batch.
export function unionContours(paths:Point[][]):Point[][] {
  if(!paths.length)return [];
  let groups=paths.map(p=>[p]);
  // Input may contain holes; keep all such contours in a single exact operation.
  if(paths.some(p=>area(p)<0))return booleanPaths(paths,[],'union');
  while(groups.length>1){const next:Point[][][]=[];for(let i=0;i<groups.length;i+=4)next.push(booleanPaths(groups.slice(i,i+4).flat(),[],'union'));groups=next;}
  return groups[0];
}

export function isSimple(p: Point[]): boolean {
  const boxes=p.map((a,i)=>{const b=p[(i+1)%p.length];return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];});
  const on = (a: Point, b: Point, c: Point) => Math.abs(cross(a, b, c)) < 1e-8 && c[0] >= Math.min(a[0], b[0]) - EPS && c[0] <= Math.max(a[0], b[0]) + EPS && c[1] >= Math.min(a[1], b[1]) - EPS && c[1] <= Math.max(a[1], b[1]) + EPS;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    if (distance(a, b) < EPS / 2) return false;
    for (let j = i + 2; j < p.length; j++) {
      if (i === 0 && j === p.length - 1) continue;
      const x=boxes[i],y=boxes[j];
      if(x[2]<y[0]-EPS||y[2]<x[0]-EPS||x[3]<y[1]-EPS||y[3]<x[1]-EPS)continue;
      const c = p[j], d = p[(j + 1) % p.length];
      if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0 || on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b)) return false;
    }
  }
  return p.length >= 3 && Math.abs(area(p)) > 0.001;
}

// Reserve a triangle from each edge to the cell's interior center. Check the
// selected profile's convex envelope, rather than an oversized square box.
// A 6% reserve keeps neighboring features separated inside their triangles.
function safeSize(e: Edge, centers: Point[], style: Settings['tabStyle']): number {
  const len = distance(e.a, e.b), u: Point = [(e.b[0] - e.a[0]) / len, (e.b[1] - e.a[1]) / len];
  const mid: Point = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
  let limit = Math.min(100, len / 2);
  // The rounded envelope contains every cubic control point, so it also
  // contains every point on the curve, independent of tessellation tolerance.
  const envelope = style === 'jigsaw'
    ? [[-1,0],[-.6,.8],[-.35,1],[.35,1],[.6,.8],[1,0]]
    : style === 'triangular' ? [[-1,.3],[0,1],[1,.3],[-.4,0],[.4,0]]
    : [[-1,0],[-1,1],[1,1],[1,0]];
  for (const cell of e.cells) {
    const center = centers[cell];
    const sign = cross(e.a, e.b, center) > 0 ? 1 : -1;
    const normal: Point = [-u[1] * sign, u[0] * sign];
    const tri = [e.a, e.b, center];
    const fits = (size: number) => envelope.every(([t, depth]) => {
      const p: Point = [mid[0] + (u[0] * t + normal[0] * depth) * size, mid[1] + (u[1] * t + normal[1] * depth) * size];
      return tri.every((a, i) => cross(a, tri[(i + 1) % 3], p) * sign >= -1e-9);
    });
    let lo = 0, hi = limit;
    for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; }
    limit = lo;
  }
  return limit * 0.94;
}

function jigsawProfile(size: number, broad = false): Point[] {
  // Tangent-continuous shoulders, a narrow neck, and a rounded bulb. All
  // control points stay in the same reserved envelope as the angular tabs.
  const curves: [Point, Point, Point, Point][] = [
    [[-1, 0], [-0.65, 0], [-0.3, 0], [-0.3, 0.14]],
    [[-0.3, 0.14], [-0.3, 0.28], [-0.6, 0.28], [-0.6, 0.55]],
    [[-0.6, 0.55], [-0.6, 0.8], [-0.35, 1], [0, 1]],
    [[0, 1], [0.35, 1], [0.6, 0.8], [0.6, 0.55]],
    [[0.6, 0.55], [0.6, 0.28], [0.3, 0.28], [0.3, 0.14]],
    [[0.3, 0.14], [0.3, 0], [0.65, 0], [1, 0]],
  ];
  const points: Point[] = [curves[0][0]];
  const midpoint = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const tolerance = 0.005 / size;
  function flatten(a: Point, b: Point, c: Point, d: Point, depth = 0) {
    const length = distance(a, d);
    const deviation = length ? Math.max(Math.abs(cross(a, d, b)), Math.abs(cross(a, d, c))) / length : Math.max(distance(a, b), distance(a, c));
    if (deviation <= tolerance || depth === 12) { points.push(d); return; }
    const ab = midpoint(a, b), bc = midpoint(b, c), cd = midpoint(c, d);
    const abc = midpoint(ab, bc), bcd = midpoint(bc, cd), middle = midpoint(abc, bcd);
    flatten(a, ab, abc, middle, depth + 1);
    flatten(middle, bcd, cd, d, depth + 1);
  }
  // Flatten once per shared seam, to a 0.005 mm chord tolerance, so clipping,
  // sockets, preview, and both SVG modes all use the same vector geometry.
  for (const curve of curves) flatten(...curve.map(([x,y]):Point=>[broad&&Math.abs(x)===.3?Math.sign(x)*.4:x,y]) as [Point,Point,Point,Point]);
  return points;
}

function tabPoints(e: Edge, size: number, style: Settings['tabStyle'], sign: number, broad = false): Point[] {
  const len = distance(e.a, e.b), u: Point = [(e.b[0] - e.a[0]) / len, (e.b[1] - e.a[1]) / len], n: Point = [-u[1] * sign, u[0] * sign];
  const m: Point = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
  const coords = style === 'jigsaw' ? jigsawProfile(size,broad) : style === 'rectangular'
    ? [[-0.4, 0], [-0.4, 0.35], [-1, 0.35], [-1, 1], [1, 1], [1, 0.35], [0.4, 0.35], [0.4, 0]]
    : [[-0.4, 0], [-0.4, 0.3], [-1, 0.3], [0, 1], [1, 0.3], [0.4, 0.3], [0.4, 0]];
  return [e.a, ...coords.map(([x, y]): Point => {
    return [snap(m[0] + size * (u[0] * x + n[0] * y)), snap(m[1] + size * (u[1] * x + n[1] * y))];
  }), e.b];
}

// Sample a normal distribution truncated to the chosen maximum on either side.
// Rejection rather than clamping avoids an artificial pile-up at the limits.
function boundedNormal(random: () => number, mean: number, spread: number): number {
  let sample:number;
  do {
    sample=mean/100+Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random())*spread/100;
  } while (Math.abs(sample)>1);
  return sample;
}

export function geometryVersion(pattern: Pattern): number {
  const s=pattern.settings;
  if (s.geometry === 'smoothH') return 10;
  if (s.geometry === 'keyedH') return 9;
  return s.knobOffsetX || s.knobOffsetY || s.knobOffsetCenter || s.knobRotation ? 8 : pattern.familyCounts || s.variationBeta ? 7 : 4;
}

// Transform the whole connector, preserving its profile and matching socket.
// Its shoulders reconnect to the fixed segment endpoints; transformations stay
// inside the neighboring reserved triangles and retain an end buffer.
function varyConnectorPosition(edge: Edge, points: Point[], centers: Point[], s: Settings, attempt: number, index: number) {
  const length=distance(edge.a,edge.b), u:Point=[(edge.b[0]-edge.a[0])/length,(edge.b[1]-edge.a[1])/length];
  // Positive center movement points toward the first neighboring cell.
  const side=Math.sign(cross(edge.a,edge.b,centers[edge.cells[0]]))||1, n:Point=[-u[1]*side,u[0]*side];
  const xRandom=seededRandom(`${s.seed}:position-x:${attempt}:${edge.id}:${index}`);
  const yRandom=seededRandom(`${s.seed}:position-y:${attempt}:${edge.id}:${index}`);
  const alongRequest=boundedNormal(xRandom,s.knobXMean,s.knobXSpread)*s.knobOffsetX*u[0]+boundedNormal(yRandom,s.knobYMean,s.knobYSpread)*s.knobOffsetY*u[1];
  const centerRandom=seededRandom(`${s.seed}:center-position:${attempt}:${edge.id}:${index}`);
  const normalRequest=boundedNormal(centerRandom,s.knobCenterMean,s.knobCenterSpread)*s.knobOffsetCenter;
  const rotationRandom=seededRandom(`${s.seed}:rotation:${attempt}:${edge.id}:${index}`);
  const rotationRequest=boundedNormal(rotationRandom,s.knobRotationMean,s.knobRotationSpread)*s.knobRotation*Math.PI/180;
  const pivot:Point=points.length>=3?[(points[1][0]+points[points.length-2][0])/2,(points[1][1]+points[points.length-2][1])/2]:edge.a;
  const transform=(p:Point,along:number,normal:number,angle:number):Point=>{
    const x=p[0]-pivot[0],y=p[1]-pivot[1],c=Math.cos(angle),sin=Math.sin(angle);
    return [pivot[0]+x*c-y*sin+u[0]*along+n[0]*normal,pivot[1]+x*sin+y*c+u[1]*along+n[1]*normal];
  };
  const buffer=Math.max(.5,s.clearance/2+.25,length*.05);
  const inside=(along:number,normal:number,angle=0)=>points.slice(1,-1).every(p=>{
    const q=transform(p,along,normal,angle);
    const projection=(q[0]-edge.a[0])*u[0]+(q[1]-edge.a[1])*u[1];
    return projection>=buffer && projection<=length-buffer && edge.cells.some(id=>{
      const tri=[edge.a,edge.b,centers[id]],orientation=Math.sign(cross(edge.a,edge.b,centers[id]));
      return tri.every((a,i)=>cross(a,tri[(i+1)%3],q)*orientation>=-1e-8);
    });
  });
  let along=0,normal=0,angle=0;
  if (points.length>=3 && (alongRequest || normalRequest || rotationRequest) && inside(0,0)) {
    const limit=(request:number,fits:(value:number)=>boolean)=>{
      if (!request || fits(request)) return request;
      let lo=0,hi=1;
      for(let i=0;i<30;i++){const mid=(lo+hi)/2;if(fits(request*mid))lo=mid;else hi=mid;}
      return request*lo;
    };
    along=limit(alongRequest,value=>inside(value,0));
    normal=limit(normalRequest,value=>inside(along,value));
    angle=limit(rotationRequest,value=>inside(along,normal,value));
  }
  const transformPoint=(p:Point):Point=>transform(p,along,normal,angle).map(snap) as Point;
  return {points:points.map((p,i):Point=>i===0||i===points.length-1?p:transformPoint(p)),delta:along,rotationDegrees:angle*180/Math.PI,transformPoint};
}

function curveSeam(edge: Edge, centers: Point[], amplitude: number, sign: number, kind:'arc'|'wave'='arc',cycles=1) {
  const length = distance(edge.a, edge.b);
  const u: Point = [(edge.b[0]-edge.a[0])/length,(edge.b[1]-edge.a[1])/length];
  const n: Point = [-u[1]*sign,u[0]*sign];
  const localX = (p: Point) => Math.max(0,Math.min(1,((p[0]-edge.a[0])*u[0]+(p[1]-edge.a[1])*u[1])/length));
  const peak=kind==='wave'?Math.max(...Array.from({length:257},(_,i)=>Math.abs(Math.sin(2*Math.PI*cycles*i/256)*Math.sin(Math.PI*i/256))))||1:1;
  const shape=(t:number)=>kind==='arc'?4*t*(1-t):Math.sin(2*Math.PI*cycles*t)*Math.sin(Math.PI*t)/peak;
  const samples: Point[] = [edge.a];
  // The quadratic bow is flattened with <= 0.005 mm chord error. Warp tab
  // vertices too, so the neck joins the same curved baseline continuously.
  for(let i=1;i<edge.points.length;i++) {
    const a=edge.points[i-1],b=edge.points[i];
    const bound=kind==='arc'?8:Math.pow(2*Math.PI*cycles+Math.PI,2)/peak;
    const steps=Math.max(1,Math.ceil(Math.abs(localX(b)-localX(a))*Math.sqrt(amplitude*bound/(8*.005))));
    for(let j=1;j<=steps;j++) samples.push([a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps]);
  }
  const warp = (p: Point, depth: number): Point => {
    const t=localX(p); let bow=shape(t)*depth;
    // Preserve the sketch's real straight sections: interpolate bow affinely
    // along each flat instead of applying the parabolic seam warp to it.
    for(const [a,b] of edge.flatSegments||[]) {
      const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;
      const along=l?((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l:-1;
      if(along>=-1e-7&&along<=1+1e-7&&Math.abs(dx*(p[1]-a[1])-dy*(p[0]-a[0]))<1e-7) {
        const ta=localX(a),tb=localX(b);bow=(shape(ta)*(1-along)+shape(tb)*along)*depth;break;
      }
    }
    return [p[0]+n[0]*bow,p[1]+n[1]*bow];
  };
  const inside = (p: Point) => edge.cells.some(id=>{
    const tri=[edge.a,edge.b,centers[id]], orientation=Math.sign(cross(edge.a,edge.b,centers[id]));
    return tri.every((a,i)=>cross(a,tri[(i+1)%3],p)*orientation>=-1e-8);
  });
  let low=0,high=amplitude;
  // Stay in the union of this edge's two reserved fan triangles. Adjacent
  // edges use disjoint fans, so their bows cannot cross or leave the boundary.
  for(let i=0;i<28;i++) {
    const middle=(low+high)/2;
    if(samples.every(p=>inside(warp(p,middle)))) low=middle; else high=middle;
  }
  edge.curvature=snap(low>=amplitude*(1-1e-6)?amplitude:low*.95);
  edge.curveKind=kind;edge.curveCycles=cycles;
  edge.points=samples.map(p=>warp(p,edge.curvature).map(snap) as Point);
  edge.flatSegments=edge.flatSegments?.map(([a,b]):[Point,Point]=>[warp(a,edge.curvature).map(snap) as Point,warp(b,edge.curvature).map(snap) as Point]);
  edge.points[0]=edge.a; edge.points[edge.points.length-1]=edge.b;
}

function validatePiece(p: Point[], s: Settings, id: number, stage = 'tab geometry') {
  if (!isSimple(p)) throw new GeometryIssue(`Piece ${id + 1} would self-intersect after ${stage}. Reduce tab size or change the seed.`, [id], stage === 'clearance' ? 'clearance' : 'tabSize');
  if (p.some(([x, y]) => x < -EPS || y < -EPS || x > s.width + EPS || y > s.height + EPS))
    throw new GeometryIssue(`Piece ${id + 1} would exceed the boundary. Try smaller tabs.`, [id], 'tabSize');
  if (Math.abs(area(p)) < 1) throw new GeometryIssue(`Piece ${id + 1} is smaller than 1 mm². Increase dimensions or use fewer pieces.`, [id], stage === 'clearance' ? 'clearance' : 'count');
}

function registryFor(polygons: Point[][]): Map<string, Edge> {
  const registry = new Map<string, Edge>();
  for (let cell = 0; cell < polygons.length; cell++) {
    const p = polygons[cell];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], k = edgeKey(a, b);
      if (!registry.has(k)) registry.set(k, { id: `edge-${String(registry.size + 1).padStart(4, '0')}`, a, b, cells: [], points: [a, b], requestedSize: 0, size: 0, curvature: 0 });
      registry.get(k)!.cells.push(cell);
    }
  }
  return registry;
}

function simplifyShortSeams(polygons: Point[][], s: Settings): { polygons: Point[][]; merged: number } {
  if (s.geometry !== 'voronoi' || s.tabStyle === 'none') return { polygons, merged: 0 };
  const minimum = Math.max(minimumTabDepth(s), s.randomTabs ? s.tabMin : 0);
  let merged = 0;
  const boundary = (p: Point) => p[0] === 0 || p[1] === 0 || p[0] === s.width || p[1] === s.height;
  // Collapse a short seam globally, never per piece. This turns nearly coincident
  // triple vertices into one shared vertex while keeping the same piece count.
  // Only accept a collapse that keeps every affected polygon simple and star-shaped.
  for (let iteration = 0; iteration < 400; iteration++) {
    const centers = polygons.map(mean);
    const candidates = [...registryFor(polygons).values()].filter(e => e.cells.length === 2 && safeSize(e, centers, s.tabStyle) < minimum * 1.02 && distance(e.a, e.b) < minimum * 8).sort((a, b) => distance(a.a, a.b) - distance(b.a, b.b));
    let accepted = false;
    for (const e of candidates) {
      if (boundary(e.a) && boundary(e.b)) continue;
      const point: Point = boundary(e.a) ? e.a : boundary(e.b) ? e.b : [snap((e.a[0] + e.b[0]) / 2), snap((e.a[1] + e.b[1]) / 2)];
      let okay = true;
      const next = polygons.map(p => {
        if (!p.some(v => same(v, e.a) || same(v, e.b))) return p;
        const replaced = p.map(v => same(v, e.a) || same(v, e.b) ? point : v);
        const q = replaced.filter((v, i) => !same(v, replaced[(i + replaced.length - 1) % replaced.length]));
        const center = mean(q);
        if (q.length < 3 || !isSimple(q) || area(q) < 1 || q.some((a, i) => cross(a, q[(i + 1) % q.length], center) <= 1e-6)) okay = false;
        return q;
      });
      if (okay) { polygons = next; merged++; accepted = true; break; }
    }
    if (!accepted) break;
  }
  return { polygons, merged };
}

export function generate(input: Settings, attempt = 0, progress?:Progress): Pattern {
  const s = validateSettings(input), context: { cells?: Point[][]; attempt:number;progress?:Progress } = {attempt,progress};
  try { return generatePattern(s, context); }
  catch (error) {
    if (error instanceof GeometryIssue && context.cells) error.diagnostic = { cells: context.cells, affected: error.affected, width: s.width, height: s.height, parameter: error.parameter };
    throw error;
  }
}
function generatePattern(input: Settings, context: { cells?: Point[][]; attempt?:number;progress?:Progress }): Pattern {
  const start = performance.now();
  const s = validateSettings(input), advanced=isFamilyLayout(s);
  const result:{polygons:Point[][];rows:number;columns:number;kinds?:PieceFamily[]}=advanced ? familyLayout(s) : basePolygons(s);
  const kinds = result.kinds;
  let polygons = varyBase(result.polygons,s,context.attempt||0).map(poly => {
    let p = poly.map(([x, y]): Point => [snap(x), snap(y)]).filter((v, i, a) => !same(v, a[(i + a.length - 1) % a.length]));
    if (area(p) < 0) p = p.reverse();
    return p;
  });
  const simplified = advanced ? { polygons,merged:0 } : simplifyShortSeams(polygons, s); polygons = simplified.polygons;
  context.cells = polygons;
  const centers = polygons.map(mean), registry = registryFor(polygons);
  const edges = [...registry.values()], warnings: string[] = [];
  const signs=connectorSigns(edges,centers,kinds,s,result.columns);
  const smooth = s.geometry === 'smoothH';
  const profileCount = smooth ? smoothCount : keyCount;
  const nextKey = usesHProfiles(s.geometry) ? keySequence(seededRandom(s.seed + ':keys'), profileCount) : undefined;
  const keyScale = Math.min(2, s.width/result.columns/15, s.height/result.rows/15);
  const capacities = edges.filter(e => e.cells.length === 2).map(e => {
    if(!advanced)return safeSize(e,centers,s.tabStyle)*(s.variationBeta?.8:1);
    const count=e.cells.some(id=>kinds?.[id]==='h4')?2:1;
    const style='jigsaw';
    return Math.min(...Array.from({length:count},(_,k)=>safeSize({...e,a:e.a.map((v,i)=>v+(e.b[i]-v)*k/count) as Point,b:e.a.map((v,i)=>v+(e.b[i]-v)*(k+1)/count) as Point},centers,style)))*(s.variationBeta?.8:1);
  });
  const tabCapacity = { min: capacities.length ? Math.floor(Math.min(...capacities) * 100) / 100 : 0, max: capacities.length ? Math.floor(Math.max(...capacities) * 100) / 100 : 0 };
  if (simplified.merged) warnings.push(`${simplified.merged} short Voronoi seam${simplified.merged === 1 ? '' : 's'} merged at shared vertices to make room for usable tabs. Piece count preserved.`);
  let capped = 0, plainSeams = 0;
  const tabIssues: GeometryIssue[] = [];
  let edgeDone=0;
  for (const e of edges) {
    if(edgeDone++%64===0)context.progress?.('Drawing matching connectors',edgeDone,edges.length);
    if (e.cells.length > 2) throw new Error('Invalid edge topology. Try another seed.');
    if (e.cells.length === 1) {
      const onBoundary = e.a[0] === e.b[0] && (e.a[0] === 0 || e.a[0] === s.width) || e.a[1] === e.b[1] && (e.a[1] === 0 || e.a[1] === s.height);
      if (!onBoundary) throw new Error('A very short Voronoi edge could not be resolved. Change the seed or reduce jitter.');
      continue;
    }
    if (s.tabStyle === 'none' && !advanced) continue;
    if (nextKey) {
      e.keyIndex = nextKey();
      const { points, depth } = (smooth ? smoothProfile : keyedProfile)(e.keyIndex, keyScale);
      const sign = signs.get(e.id)!;
      // Keep the local frame right-handed on all four sides. Mirroring
      // would swap the left and right sides of an asymmetric knob.
      const ux = Math.sign(e.b[0]-e.a[0]), uy = Math.sign(e.b[1]-e.a[1]);
      const mx = (e.a[0]+e.b[0])/2, my = (e.a[1]+e.b[1])/2;
      if (sign < 0) points.reverse();
      e.points = [e.a, ...points.map(([x,y]):Point => [
        snap(mx+sign*(ux*x-uy*y)), snap(my+sign*(uy*x+ux*y))
      ]), e.b];
      e.size = e.requestedSize = depth;
      e.profile = 'jigsaw';
      e.knobCount = 1;
      e.outgoingCell = e.cells.find(id => cross(e.a,e.b,centers[id])*sign < 0);
      continue;
    }
    const random = seededRandom(`${s.seed}:tab:${e.id}`);
    e.requestedSize = s.randomTabs ? s.tabMin + random() * (s.tabMax - s.tabMin) : s.tabSize;
    if(s.variationBeta) {
      const count=e.cells.some(id=>kinds?.[id]==='h4')?2:1;
      const parts:Point[]=[e.a],instances:ConnectorInstance[]=[],flats:[Point,Point][]=[];
      for(let k=0;k<count;k++) {
        const segment:Edge={...e,a:e.a.map((v,i)=>v+(e.b[i]-v)*k/count) as Point,b:e.a.map((v,i)=>v+(e.b[i]-v)*(k+1)/count) as Point};
        const placed=placeConnector(segment,centers,s,context.attempt||0,k,signs.get(e.id)!,e.requestedSize);
        if(!placed){tabIssues.push(new GeometryIssue('No enabled connector profile fits safely on this edge. Enable short/round connectors, reduce clearance or minimum depth, or use fewer/larger pieces.',e.cells,'clearance'));continue;}
        const shifted=varyConnectorPosition(segment,placed.points,centers,s,context.attempt||0,k), len=distance(segment.a,segment.b);
        parts.push(...shifted.points.slice(1).map(p=>p.map(snap) as Point));flats.push(...placed.flats.map(([a,b]):[Point,Point]=>[shifted.transformPoint(a),shifted.transformPoint(b)]));const instance:ConnectorInstance=placed.instance;instance.position+=shifted.delta/len;if(s.knobRotation)instance.rotationDegrees=shifted.rotationDegrees;instances.push(instance);
      }
      e.points=parts;e.connectors=instances;e.flatSegments=flats;e.profile='jigsaw';e.knobCount=instances.length;
      e.outgoingCell=e.cells.find(id=>cross(e.a,e.b,centers[id])*signs.get(e.id)!<0);
      e.size=instances.length?Math.min(...instances.map(v=>v.depth)):0;
      if(e.size+EPS<e.requestedSize)capped++;
      continue;
    }
    if (advanced) {
      const h=e.cells.find(id=>kinds?.[id]==='h2'||kinds?.[id]==='h4');
      const count=e.cells.some(id=>kinds?.[id]==='h4')?2:1;
      const style:Settings['tabStyle']='jigsaw';
      const sign=signs.get(e.id)!;
      const parts:Point[]=[e.a]; const sizes:number[]=[];
      for(let k=0;k<count;k++) {
        const segment:Edge={...e,a:e.a.map((v,i)=>v+(e.b[i]-v)*k/count) as Point,b:e.a.map((v,i)=>v+(e.b[i]-v)*(k+1)/count) as Point};
        const size=Math.min(e.requestedSize,safeSize(segment,centers,style));
        const minimum=h!==undefined?Math.max(.65,(s.clearance+.5)/.8):minimumTabDepth({...s,tabStyle:style});
        if(size<minimum && h===undefined && !s.randomTabs) { plainSeams++; parts.push(segment.b); continue; }
        if(size<minimum || s.randomTabs&&size<s.tabMin-EPS) { tabIssues.push(new GeometryIssue('A seam cannot fit a safe tab at this piece size. Reduce tab minimum/clearance, use fewer pieces, or increase dimensions.',e.cells,s.randomTabs?'tabMin':'clearance')); continue; }
        const points=varyConnectorPosition(segment,tabPoints(segment,size,style,sign,h!==undefined),centers,s,context.attempt||0,k).points;
        parts.push(...points.slice(1)); sizes.push(size);
      }
      e.points=parts; e.size=sizes.length?Math.min(...sizes):0; e.knobCount=sizes.length; e.profile=style;
      e.outgoingCell=e.cells.find(id=>cross(e.a,e.b,centers[id])*sign<0);
      if(e.size+EPS<e.requestedSize)capped++;
      continue;
    }
    e.size = snap(Math.min(e.requestedSize, safeSize(e, centers, s.tabStyle)));
    // Reserve at least 0.5 mm after clearance, with extra allowance for
    // the rounded style's narrower neck and curved transitions.
    const minimum = minimumTabDepth(s);
    if (e.size < minimum) { tabIssues.push(new GeometryIssue(`A short seam cannot fit a safe tab (available ${e.size.toFixed(2)} mm; need ${minimum.toFixed(2)} mm). Try another seed, fewer pieces, larger dimensions, lower clearance, or Tabs: None.`, e.cells, s.clearance > 0 ? 'clearance' : 'tabSize')); continue; }
    if (e.size + EPS < e.requestedSize) capped++;
    if (s.randomTabs && e.size + EPS < s.tabMin) { tabIssues.push(new GeometryIssue(`A seam cannot fit the minimum random tab size (${s.tabMin} mm). Lower the minimum, increase dimensions, or change the seed.`, e.cells, 'tabMin')); continue; }
    const direction=random()<.5?-1:1;
    e.points = varyConnectorPosition(e,tabPoints(e, e.size, s.tabStyle, direction),centers,s,context.attempt||0,0).points;
    e.outgoingCell=e.cells.find(id=>cross(e.a,e.b,centers[id])*direction<0);
  }
  if (tabIssues.length) throw new GeometryIssue(tabIssues[0].message, [...new Set(tabIssues.flatMap(issue => issue.affected))], tabIssues[0].parameter);
  const selectedCurved=new Set<number>();
  if(!nextKey&&s.curvatureEnabled&&s.seamSubset&&s.seamCoverage>0&&polygons.length>1){
    const r=seededRandom(`${s.seed}:curved-pieces`),ids=polygons.map((_,i)=>i);
    for(let i=ids.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[ids[i],ids[j]]=[ids[j],ids[i]];}
    selectedCurved.add(ids[0]);
    const neighbors=edges.filter(e=>e.cells.length===2&&e.cells.includes(ids[0])).map(e=>e.cells.find(id=>id!==ids[0])!);
    if(neighbors.length)selectedCurved.add(neighbors[Math.floor(r()*neighbors.length)]);
    const target=Math.max(2,Math.round(polygons.length*s.seamCoverage/100));
    for(const id of ids){if(selectedCurved.size>=target)break;selectedCurved.add(id);}
  }
  if(!nextKey && s.curvatureEnabled && (s.seamSubset?s.seamMax>0:s.seamCurvature>0)) {
    let limited=0;
    for(const edge of edges.filter(e=>e.cells.length===2)) {
      if(s.seamSubset&&!edge.cells.every(id=>selectedCurved.has(id)))continue;
      const random=seededRandom(`${s.seed}:curve:${edge.id}`);
      const kind=s.seamShape==='mixed'?(random()<.5?'arc':'wave'):s.seamShape;
      const amount=s.seamSubset?s.seamMin+random()*(s.seamMax-s.seamMin):s.seamCurvature;
      curveSeam(edge,centers,amount,random()<.5?-1:1,kind,s.waveCycles);
      if(edge.curvature<amount-EPS) limited++;
    }
    if(limited) warnings.push(`${limited} seam bends limited by neighboring geometry. Actual curvature is shown in Pattern settings.`);
  }
  if (capped) warnings.push(`${capped} tab${capped === 1 ? '' : 's'} limited by local space. Actual sizes are shown below.`);
  const pieces: Piece[] = polygons.map((base, id) => {
    if(id%32===0)context.progress?.('Validating piece outlines',id,polygons.length);
    const nominal: Point[] = [];
    for (let i = 0; i < base.length; i++) {
      const a = base[i], b = base[(i + 1) % base.length], edge = registry.get(edgeKey(a, b))!;
      const path = same(a, edge.a) ? edge.points : [...edge.points].reverse();
      nominal.push(...path.slice(0, -1));
    }
    validatePiece(nominal, s, id);
    return { id, base, nominal, outline: nominal, center: centers[id], ...(kinds?{family:kinds[id],boundaryAdjusted:base.some(p=>p[0]===0||p[1]===0||p[0]===s.width||p[1]===s.height)}:{}) };
  });
  // Remove a real geometric channel of total width clearance from both neighbors.
  // Outer edges are never offset; open-square seam caps cover junctions fully.
  if (s.clearance > 0) {
    const localized=advanced||s.variationBeta;
    const edgeBounds=edges.filter(e=>e.cells.length===2).map(e=>({e,x:Math.min(...e.points.map(p=>p[0])),y:Math.min(...e.points.map(p=>p[1])),xx:Math.max(...e.points.map(p=>p[0])),yy:Math.max(...e.points.map(p=>p[1]))}));
    const offset = new ClipperLib.ClipperOffset(2, 0.01 * SCALE);
    if(!localized)offset.AddPaths(edges.filter(e => e.cells.length === 2).map(e => toClip(e.points)), ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etOpenSquare);
    const channels: ClipperLib.Paths = [];
    if(!localized)offset.Execute(channels, s.clearance * SCALE / 2);
    const channelPolygons = channels.map(fromClip);
    let clearanceDone=0;
    for (const piece of pieces) {
      if(clearanceDone++%32===0)context.progress?.('Applying geometric clearance',clearanceDone,pieces.length);
      let localChannels=channelPolygons;
      if(localized) {
        const x=Math.min(...piece.nominal.map(p=>p[0]))-s.clearance*2,y=Math.min(...piece.nominal.map(p=>p[1]))-s.clearance*2;
        const xx=Math.max(...piece.nominal.map(p=>p[0]))+s.clearance*2,yy=Math.max(...piece.nominal.map(p=>p[1]))+s.clearance*2;
        const local=new ClipperLib.ClipperOffset(2,0.01*SCALE),result:ClipperLib.Paths=[];
        local.AddPaths(edgeBounds.filter(b=>b.x<=xx&&b.xx>=x&&b.y<=yy&&b.yy>=y).map(b=>toClip(b.e.points)),ClipperLib.JoinType.jtMiter,ClipperLib.EndType.etOpenSquare);
        local.Execute(result,s.clearance*SCALE/2);localChannels=result.map(fromClip);
      }
      const paths = booleanPaths([piece.nominal], localChannels, 'difference');
      if (paths.length !== 1) throw new GeometryIssue(`Clearance splits or erases piece ${piece.id + 1}. Reduce clearance, increase dimensions, or use fewer pieces.`, [piece.id], 'clearance');
      // Integer offset intersections can leave one-unit spikes at junctions.
      // Remove only numerical artifacts within 0.00002 mm before validation.
      piece.outline = fromClip(ClipperLib.Clipper.CleanPolygon(toClip(paths[0]), 2));
      validatePiece(piece.outline, s, piece.id, 'clearance');
      if (Math.abs(area(piece.outline)) < Math.abs(area(piece.nominal)) * 0.5)
        throw new GeometryIssue(`Clearance removes too much of piece ${piece.id + 1}. Reduce clearance or use fewer pieces.`, [piece.id], 'clearance');
    }
  }
  // A union checks the partition as a whole, beyond each individual polygon.
  context.progress?.('Verifying complete partition',0,1);
  const united = unionContours(pieces.map(p => p.nominal));
  const totalArea = united.reduce((n, p) => n + area(p), 0);
  const sumArea = pieces.reduce((n, p) => n + Math.abs(area(p.nominal)), 0);
  const tolerance = Math.max(0.005, s.width * s.height * 1e-7);
  const rectangle: Point[] = [[0, 0], [s.width, 0], [s.width, s.height], [0, s.height]];
  // Clipper can retain touching components in its union output. Check actual
  // coverage against the boundary rather than requiring one output contour.
  const missing = booleanPaths([rectangle], united, 'difference').reduce((n, p) => n + Math.abs(area(p)), 0);
  if (missing > tolerance || Math.abs(Math.abs(totalArea) - s.width * s.height) > tolerance || Math.abs(sumArea - s.width * s.height) > tolerance)
    throw new Error('The pieces did not form a complete, non-overlapping partition. Try a different seed.');
  context.progress?.('Verifying complete partition',1,1);
  if (s.geometry === 'rectangular' && pieces.length !== s.count) warnings.push(`Requested ${s.count}; this ${result.rows} × ${result.columns} grid contains ${pieces.length} pieces.`);
  const sizes = edges.filter(e => e.size > 0).map(e => e.size);
  if (smooth && s.clearance > .2)
    warnings.push('Smooth H can admit more incorrect matches above 0.20 mm. Test your printer before making a full puzzle.');
  if (nextKey && sizes.length > profileCount)
    warnings.push(`This puzzle has ${sizes.length} seams. All ${profileCount} profiles are used before repeating. Repeated profiles can fit the wrong socket.`);
  const curves=edges.filter(e=>e.cells.length===2).map(e=>e.curvature);
  const curved=edges.filter(e=>e.curvature>0),affected=[...new Set(curved.flatMap(e=>e.cells))];
  const curvatureSummary={selected:[...selectedCurved],affected,curvedEdges:curved.length,arcs:curved.filter(e=>e.curveKind==='arc').length,waves:curved.filter(e=>e.curveKind==='wave').length};
  if(plainSeams)warnings.push(`${plainSeams} short transition seams kept plain to avoid tiny unusable features.`);
  const familyCounts=kinds?Object.fromEntries(['h2','h4','compatible','classic','voronoi'].map(f=>[f,kinds.filter(k=>k===f).length])):undefined;
  const connectorCounts:Record<string,number>={},outgoingHistogram:Record<number,number>={},interiorOutgoingHistogram:Record<number,number>={};let connectorSubstitutions=0;
  for(const e of edges)for(const v of e.connectors||[]){connectorCounts[v.id]=(connectorCounts[v.id]||0)+1;if(v.requestedId!==v.id)connectorSubstitutions++;}
  for(const piece of pieces){const outgoing=edges.filter(e=>e.outgoingCell===piece.id).reduce((sum,e)=>sum+(e.knobCount??(e.size?1:0)),0);outgoingHistogram[outgoing]=(outgoingHistogram[outgoing]||0)+1;if(!edges.some(e=>e.cells.length===1&&e.cells[0]===piece.id))interiorOutgoingHistogram[outgoing]=(interiorOutgoingHistogram[outgoing]||0)+1;}
  if(connectorSubstitutions)warnings.push(`${connectorSubstitutions} selected connector variants replaced with other enabled profiles to keep usable necks and safe spacing.`);
  return { settings: s, pieces, edges, warnings, rows: result.rows, columns: result.columns, elapsed: performance.now() - start, minTab: sizes.length ? Math.min(...sizes) : 0, maxTab: sizes.length ? Math.max(...sizes) : 0, tabCapacity, minCurve:curves.length?Math.min(...curves):0,maxCurve:curves.length?Math.max(...curves):0, familyCounts,variationAttempt:context.attempt||0,connectorCounts,connectorSubstitutions,outgoingHistogram,interiorOutgoingHistogram,curvatureSummary };
}

// A physical gap can consume a small tab. Keep strict generation available for
// validation, while the UI can recover by explicitly reporting a smaller gap.
export function generateWithClearance(input: Settings, attempt = 0, progress?:Progress): Pattern {
  const s = validateSettings(input);
  try { return generate(s,attempt,progress); }
  catch (error) {
    if (!s.autoClearance || !s.clearance || !/clearance|safe tab|smaller than 1 mm²|self-intersect/i.test((error as Error).message)) throw error;
    let best = generate({ ...s, clearance: 0 },attempt,progress);
    let low = 0, high = s.clearance;
    for (let i = 0; i < 10; i++) {
      const clearance = (low + high) / 2;
      try { best = generate({ ...s, clearance },attempt,progress); low = clearance; }
      catch { high = clearance; }
    }
    const clearance = Math.floor(best.settings.clearance * 100) / 100;
    best = generate({ ...s, clearance },attempt,progress);
    best.warnings.unshift(`Clearance adjusted from ${s.clearance} to ${clearance} mm to preserve usable pieces. Increase dimensions or reduce piece count for a larger gap.`);
    return best;
  }
}

export function generateChecked(input:Settings,progress?:Progress):Pattern {
  if(!input.variationBeta)return generateWithClearance(input,0,progress);
  let best:Pattern|undefined,firstError:unknown,attempts=0;
  for(let attempt=0;attempt<3;attempt++) {
    attempts=attempt+1;
    progress?.(`Generating subtle variations · attempt ${attempt+1}/3`,0,1);
    let p:Pattern;
    try { p=generateWithClearance(input,attempt,progress); }
    catch(error) { firstError??=error;continue; }
    p.fitCheck=checkWrongFits(p,progress); p.fitCheck.attempts=attempt+1;
    if(!best || p.fitCheck.passed || p.fitCheck.affected.length<(best.fitCheck?.affected.length||Infinity))best=p;
    if(p.fitCheck.passed)return p;
    if(!p.fitCheck.complete)break;
  }
  if(!best)throw firstError;
  best.fitCheck!.attempts=attempts;
  best!.warnings.push('Beta fit target not met: some pieces may fit more than three wrong slots, or the check could not finish. Increase variation strength, change seed, or disable beta. Export is paused.');
  return best!;
}
