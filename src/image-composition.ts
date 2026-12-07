export type Aspect = '16:9' | '9:16';
export type Detail = 'standard' | 'high' | 'ultra';
export function modelSize(edge: number, aspect: Aspect) {
  return aspect === '16:9' ? { width: edge, height: edge * 9 / 16 } : { width: edge * 9 / 16, height: edge };
}
// Zoom 1 covers the model. Values below 1 reveal the selected background.
export function imagePlacement(sw: number, sh: number, width: number, height: number, zoom: number, x: number, y: number) {
  const scale = Math.max(width / sw, height / sh) * zoom;
  const w = sw * scale, h = sh * scale;
  return { x: (width - w) * x, y: (height - h) * y, width: w, height: h };
}
