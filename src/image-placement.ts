import type { ModelPiece, Mesh } from './image-model';
export function positionedVertices(p: ModelPiece, mesh: Mesh, overview = false) {
  const x = overview ? p.overviewX ?? p.x : p.x, y = overview ? p.overviewY ?? p.y : p.y;
  return mesh.vertices.map((v, i) => i % 3 === 0 ? v - p.bounds.x + x : i % 3 === 1 ? v + p.bounds.y + p.bounds.height + y : v);
}
