import ClipperLib from 'clipper-lib';
import { booleanPaths, type Pattern, type Point } from './geometry';
import type { Model, ModelPiece } from './image-model';

export type PieceLayout = 'packed' | 'picture' | 'assembled';
const box = (paths: Point[][]) => {
  let x = Infinity, y = Infinity, xx = -Infinity, yy = -Infinity;
  for (const path of paths) for (const p of path) { x = Math.min(x, p[0]); y = Math.min(y, p[1]); xx = Math.max(xx, p[0]); yy = Math.max(yy, p[1]); }
  return { x, y, width: xx - x, height: yy - y };
};
export function pictureLayout(pieces: ModelPiece[], pattern: Pattern, gap: number, bed: number) {
  const centers = new Map(pattern.pieces.map(p => [p.id, p.center]));
  const outlines = new Map(pattern.pieces.map(p => [p.id, p.outline]));
  // Test buffered outlines, rather than bounding boxes, so interlocking tabs stay close.
  const buffered = pieces.map(p => {
    const offset = new ClipperLib.ClipperOffset(2, 2000), result: ClipperLib.Paths = [];
    offset.AddPath(outlines.get(p.id)!.map(([x, y]) => ({ X: Math.round(x * 100000), Y: Math.round(y * 100000) })), ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
    // Include the round-offset chord tolerance so the true outline gap meets the requested minimum.
    offset.Execute(result, gap * 50000 + 2100);
    return result.map(path => path.map(v => [v.X / 100000, v.Y / 100000] as Point));
  });
  const translated = (paths: Point[][], center: Point, factor: number) => paths.map(path => path.map(([x, y]) => [x + center[0] * factor, y + center[1] * factor] as Point));
  const clear = (factor: number) => {
    const paths = pieces.map((p, i) => translated(buffered[i], centers.get(p.id)!, factor)), boxes = paths.map(p => box(p));
    for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y) continue;
      if (booleanPaths(paths[i], paths[j], 'intersection').length) return false;
    }
    return true;
  };
  let high = .01;
  while (!clear(high) && high < 64) high *= 1.6;
  if (high >= 64) throw new Error('Could not space this picture layout. Choose packed layout or different cuts.');
  let low = 0;
  for (let i = 0; i < 18; i++) { const mid = (low + high) / 2; if (clear(mid)) high = mid; else low = mid; }
  const positions = pieces.map(p => {
    const c = centers.get(p.id)!;
    return { p, x: p.bounds.x + c[0] * high, y: p.bounds.y + c[1] * high };
  });
  const extent = (items: typeof positions) => box(items.map(({ p, x, y }) => [[x, y], [x + p.bounds.width, y + p.bounds.height]]));
  const full = extent(positions);
  for (const item of positions) { item.p.overviewX = item.x - full.x; item.p.overviewY = full.y + full.height - item.y - item.p.bounds.height; }
  let plates = 0;
  // Split oversized pictures into contiguous spatial groups, preserving each group's arrangement.
  function place(items: typeof positions) {
    const b = extent(items);
    if (b.width <= bed + 1e-5 && b.height <= bed + 1e-5) {
      for (const { p, x, y } of items) { p.x = x - b.x; p.y = b.y + b.height - y - p.bounds.height; p.plate = plates; }
      plates++; return;
    }
    if (items.length === 1) throw new Error(`Piece ${items[0].p.id + 1} exceeds the ${bed} mm plate. Choose more pieces or a smaller model.`);
    const axis = b.width >= b.height ? 'x' : 'y';
    items.sort((a, b) => a[axis] - b[axis] || a.p.id - b.p.id);
    const mid = Math.ceil(items.length / 2); place(items.slice(0, mid)); place(items.slice(mid));
  }
  place(positions); return plates;
}
export function updateLayout(model: Model, pattern: Pattern, layout: PieceLayout, bed = 256) {
  model.layout = layout; model.exploded = layout !== 'assembled'; model.spacing = model.exploded ? 2 + model.clearance : 0;
  for (const p of model.pieces) { delete p.overviewX; delete p.overviewY; }
  if (layout === 'picture') model.plates = pictureLayout(model.pieces, pattern, model.spacing, bed);
  return model;
}
