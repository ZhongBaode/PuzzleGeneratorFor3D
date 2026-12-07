import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { type Curve, type Vector2, type Path } from 'three';
import { area, type Point } from './geometry';
import { imagePlacement } from './image-composition';
import { nearest, rgb } from './image-colors';

export interface VectorLayer { paths: Point[][]; color: string }
export interface VectorImage { kind: 'vector'; layers: { paths: Point[][]; slot: number }[]; background: number }
export interface SvgImage { text: string; box: number[]; vectorError?: string }

export function readSvg(text: string): SvgImage {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('SVG document types and entities are unsupported. Export a plain SVG.');
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), root = doc.documentElement;
  if (doc.querySelector('parsererror') || root.localName !== 'svg') throw new Error('This is not a valid SVG image.');
  const elements = [...root.querySelectorAll('*')];
  if (elements.length > 5000) throw new Error('SVG exceeds 5,000 elements. Simplify the artwork first.');
  for (const node of [root, ...elements]) {
    if (['script', 'foreignObject', 'use', 'image', 'a', 'animate', 'animateTransform', 'set'].includes(node.localName)) throw new Error('Use a self-contained SVG without scripts, linked content, embedded images or use elements. Expand symbols first.');
    for (const attr of [...node.attributes]) {
      if (attr.name === 'xmlns' || attr.prefix === 'xmlns') continue;
      const externalUrl = [...attr.value.matchAll(/url\(\s*["']?([^)'"\s]+)["']?\s*\)/gi)].some(match => !match[1].startsWith('#'));
      if (/^on/i.test(attr.name) || /href$/i.test(attr.name) || /@import|@font-face|(?:https?:|data:|javascript:)/i.test(attr.value) || externalUrl) throw new Error('SVG external resources and event handlers are unsupported. Export a self-contained SVG.');
    }
    if (node.localName === 'style' && /@|url\(/i.test(node.textContent || '')) throw new Error('SVG styles must not load resources.');
  }
  let box = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  if (box.length !== 4) {
    const length = (name: string) => {
      const value = root.getAttribute(name) || '';
      const match = value.match(/^\s*([\d.]+)(px|mm|cm|in|pt|pc)?\s*$/);
      return match ? +match[1] * ({ px: 1, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, pt: 96 / 72, pc: 16 }[match[2] || 'px']!) : NaN;
    };
    box = [0, 0, length('width'), length('height')];
  }
  if (box.some(v => !Number.isFinite(v)) || box[2] <= 0 || box[3] <= 0) throw new Error('SVG needs a positive viewBox or explicit width and height.');
  const allowed = new Set(['svg', 'g', 'path', 'rect', 'polygon', 'polyline', 'circle', 'ellipse', 'line', 'title', 'desc', 'metadata']);
  let vectorError: string | undefined;
  for (const node of [root, ...elements]) {
    if (!allowed.has(node.localName) || (node !== root && node.localName === 'svg')) vectorError = 'Direct SVG mode supports filled paths and basic shapes. Use raster mode for text, gradients, masks, CSS stylesheets or clipping; convert text to paths for vector output.';
    const style = (node.getAttribute('style') || '') + ';' + [...node.attributes].map(a => `${a.name}:${a.value}`).join(';');
    if (/(?:stroke\s*:\s*(?!none(?:\s*;|$))[^;]+|(?:fill-)?opacity\s*:\s*(?!1(?:\.0*)?(?:\s*;|$))[^;]+|(?:fill|stroke)\s*:\s*(?:url\(|currentColor)|(?:clip-path|mask|filter|display|visibility|vector-effect)\s*:)/i.test(style)) vectorError = 'Direct SVG mode needs opaque, solid fills. Expand strokes to filled paths and remove transparency, effects and clipping, or use raster mode.';
  }
  // Normalize the raster preview viewport to the same viewBox used by direct geometry.
  const scale = Math.min(1, 2048 / Math.max(box[2], box[3]));
  root.setAttribute('width', String(Math.max(1, Math.round(box[2] * scale)))); root.setAttribute('height', String(Math.max(1, Math.round(box[3] * scale))));
  root.setAttribute('viewBox', box.join(' '));
  return { text: new XMLSerializer().serializeToString(root), box, vectorError };
}

// Flatten curves by their deviation from the chord in model millimeters, independent of a pixel grid.
function flatten(path: Path, project: (p: Vector2) => Point, budget: { count: number }): Point[] {
  const points: Point[] = [];
  const push = (p: Point) => {
    if (++budget.count > 100000) throw new Error('SVG is too complex for direct conversion. Simplify its paths or use raster mode.');
    const prev = points.at(-1); if (!prev || Math.hypot(prev[0] - p[0], prev[1] - p[1]) > 1e-6) points.push(p);
  };
  const sample = (curve: Curve<Vector2>, t0: number, t1: number, a: Point, b: Point, depth: number) => {
    const samples = [.25, .5, .75].map(t => project(curve.getPoint(t0 + (t1 - t0) * t)));
    const dx = b[0] - a[0], dy = b[1] - a[1], length = dx * dx + dy * dy;
    const deviation = (p: Point) => {
      const t = length ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length)) : 0;
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    if (depth < 14 && samples.some(p => deviation(p) > .02)) {
      const mid = (t0 + t1) / 2; sample(curve, t0, mid, a, samples[1], depth + 1); sample(curve, mid, t1, samples[1], b, depth + 1);
    } else push(b);
  };
  for (const curve of path.curves) { const a = project(curve.getPoint(0)); push(a); sample(curve, 0, 1, a, project(curve.getPoint(1)), 0); }
  if (points.length > 1 && Math.hypot(points[0][0] - points.at(-1)![0], points[0][1] - points.at(-1)![1]) < 1e-6) points.pop();
  return points;
}
export function svgLayers(svg: SvgImage, width: number, height: number, zoom: number, x: number, y: number): VectorLayer[] {
  if (svg.vectorError) throw new Error(svg.vectorError);
  const [vx, vy, vw, vh] = svg.box, placement = imagePlacement(vw, vh, width, height, zoom, x, y);
  const project = (p: Vector2): Point => [placement.x + (p.x - vx) * placement.width / vw, placement.y + (p.y - vy) * placement.height / vh];
  const loader = new SVGLoader(); loader.defaultDPI = 96;
  const parsed = loader.parse(svg.text), layers: VectorLayer[] = [], budget = { count: 0 };
  for (const path of parsed.paths) {
    const style = path.userData?.style;
    if (style?.fill === 'none') continue;
    const paths: Point[][] = [];
    for (const shape of SVGLoader.createShapes(path)) {
      const outer = flatten(shape, project, budget); if (outer.length < 3) continue;
      if (area(outer) < 0) outer.reverse(); paths.push(outer);
      for (const hole of shape.holes) { const p = flatten(hole, project, budget); if (p.length < 3) continue; if (area(p) > 0) p.reverse(); paths.push(p); }
    }
    if (paths.length) layers.push({ paths, color: '#' + path.color.getHexString().toUpperCase() });
  }
  if (!layers.length) throw new Error('SVG has no filled shapes. Expand strokes or text to paths, or choose raster mode.');
  return layers;
}
export function mapVector(layers: VectorLayer[], palette: string[], background: number): VectorImage {
  return { kind: 'vector', background, layers: layers.map(layer => ({ paths: layer.paths, slot: nearest(rgb(layer.color), palette.map(rgb)) })) };
}
