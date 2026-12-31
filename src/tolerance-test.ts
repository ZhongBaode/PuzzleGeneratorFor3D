import { generate, booleanPaths, area, type Point } from './geometry';
import { defaults } from './settings';
import { extrude, verifyMesh, meshVolume, type Mesh } from './image-model';
import { strToU8, zipSync } from 'fflate';

export interface TestSettings { nozzle: number; min: number; max: number; step: number }
export const initialTest: TestSettings = { nozzle: .4, min: .15, max: .25, step: .01 };

const bed = 256, margin = 10, width = 24, height = 16, depth = 3.5;
const separation = depth + 3, gap = 4, defaultThickness = 2, recess = .4;
const pairWidth = width * 2 + separation;
const maxColumns = Math.floor((bed - 2 * margin + gap) / (pairWidth + gap));
const maxRows = Math.floor((bed - 2 * margin + gap) / (height + gap));

export function testLayout({ nozzle, min, max, step }: TestSettings) {
  if (nozzle !== .4 && nozzle !== .2) throw new Error('Select a 0.4 or 0.2 mm nozzle.');
  const [start, end, increment] = [min, max, step].map(value => {
    const ticks = Math.round(value * 100);
    if (!Number.isFinite(value) || value < 0 || value > 1 || Math.abs(ticks - value * 100) > 1e-7)
      throw new Error('Enter 0.00–1.00 mm in multiples of 0.01 mm.');
    return ticks;
  });
  if (!increment) throw new Error('Use a step of at least 0.01 mm.');
  if (end < start) throw new Error('The end must be at least the start value.');
  if ((end - start) % increment) throw new Error('Choose a step that reaches the end value exactly.');
  const count = 1 + (end - start) / increment;
  if (count > maxColumns * maxRows)
    throw new Error(`${count} pairs exceed one A1 plate. Use at most ${maxColumns * maxRows} pairs by narrowing the range or increasing the step.`);
  const columns = Math.min(maxColumns, Math.max(Math.ceil(count / maxRows),
    Math.round(Math.sqrt(count * (height + gap) / (pairWidth + gap)))));
  const rows = Math.ceil(count / columns);
  const span = rows * (height + gap) - gap;
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / columns), rowCount = Math.min(columns, count - row * columns);
    const x = (bed - rowCount * (pairWidth + gap) + gap) / 2 + (i % columns) * (pairWidth + gap);
    const y = (bed - span) / 2 + row * (height + gap);
    return { x, y, clearance: (start + i * increment) / 100 };
  });
}

// Seven connected bars per digit. The decimal point is a separate recess.
const digits = ['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
export function engraving(label: string, cx: number, nozzle: number) {
  const stroke = nozzle === .4 ? 1 : .8, w = 3.8, h = 6.6, spacing = 1.1;
  const paths: Point[][] = [];
  let x = cx - (3 * w + 3 * spacing + 1.3) / 2;
  const y = (height - h) / 2;
  function bar(left: number, top: number, dx: number, dy: number) {
    const a = x + left, b = y + top;
    paths.push([[a,b],[a+dx,b],[a+dx,b+dy],[a,b+dy]]);
  }
  for (const char of label) {
    if (char === '.') {
      bar(0, h - 1.3, 1.3, 1.3);
      x += 1.3 + spacing;
      continue;
    }
    const active = digits[Number(char)];
    const half = (h - stroke) / 2;
    for (const [i, segment] of ['a','g','d'].entries())
      if (active.includes(segment)) bar(0, i * half, w, stroke);
    for (const [i, segment] of ['f','b','e','c'].entries())
      if (active.includes(segment)) bar(i % 2 ? w - stroke : 0, i < 2 ? 0 : half, stroke, half + stroke);
    x += w + spacing;
  }
  // Remove redundant points where bars overlap so the top and recess
  // triangulations share the same edges, including the islands inside 0 and 8.
  return booleanPaths(paths, [], 'union').map(path => path.filter(([x,y], i) => {
    const a = path[(i + 1) % path.length], b = path[(i + path.length - 1) % path.length];
    return !(x === a[0] && x === b[0] || y === a[1] && y === b[1]);
  }));
}

export function testPair(clearance: number, nozzle: number) {
  // Keep the same joint and cut direction for every value. No automatic gap reduction.
  const pattern = generate({ ...defaults, count: 2, rows: 1, columns: 2, gridMode: 'manual',
    width: 2 * width, height, tabStyle: 'jigsaw', tabSize: depth, clearance, autoClearance: false });
  const flip = pattern.edges.find(edge => edge.cells.length === 2)!.outgoingCell !== 0;
  return [0, 1].map(side => {
    const piece = pattern.pieces[flip ? 1 - side : side];
    const outline = piece.outline.map(([x,y]): Point =>
      [(flip ? 2 * width - x : x) + side * separation, y]);
    if (flip) outline.reverse();
    const center = side ? width * 1.5 + separation + 2 : width / 2;
    const marks = engraving(clearance.toFixed(2), center, nozzle);
    return { outline, marks };
  });
}

// Join the outside walls and base, a perforated top, and the reversed walls
// and floor of the engraving. Weld coincident vertices into one closed solid.
export function engravedMesh({ outline, marks }: ReturnType<typeof testPair>[number], thickness = defaultThickness) {
  const floor = thickness - recess;
  const mesh: Mesh = { vertices: [], triangles: [] };
  const indices = new Map<string, number>();
  function append(source: Mesh, topOnly: boolean, reverse = false) {
    const v = source.vertices, t = source.triangles;
    for (let i = 0; i < t.length; i += 3) {
      const face = t.slice(i, i + 3);
      if (face.every(index => v[index * 3 + 2] === thickness) !== topOnly) continue;
      if (reverse) face.reverse();
      for (const index of face) {
        const point = v.slice(index * 3, index * 3 + 3);
        const key = point.join(',');
        if (!indices.has(key)) {
          indices.set(key, mesh.vertices.length / 3);
          mesh.vertices.push(...point);
        }
        mesh.triangles.push(indices.get(key)!);
      }
    }
  }
  append(extrude([outline], 0, thickness), false);
  append(extrude([outline, ...marks.map(p => [...p].reverse())], floor, thickness), true);
  append(extrude(marks, floor, thickness), false, true);
  verifyMesh(mesh);
  const volume = area(outline) * thickness - marks.reduce((sum, p) => sum + area(p), 0) * recess;
  if (Math.abs(meshVolume(mesh) - volume) > .001) throw new Error('The engraved volume could not be verified.');
  return mesh;
}

export function exportToleranceTest(options: TestSettings) {
  const layout = testLayout(options);
  const bytes = testPlate(options, layout, clearance => testPair(clearance, options.nozzle));
  const filename = `A1-tolerance-${options.min.toFixed(2)}-${options.max.toFixed(2)}mm-step-${options.step.toFixed(2)}-nozzle-${options.nozzle}mm.3mf`;
  return { bytes, filename };
}

export function testPlate(options: TestSettings, layout: ReturnType<typeof testLayout>,
  makePair: (clearance:number, index:number) => ReturnType<typeof testPair>, thickness = defaultThickness) {
  const objects: string[] = [], items: string[] = [];
  const layer = options.nozzle / 2;
  for (const [index, { x, y, clearance }] of layout.entries()) {
    for (const [side, part] of makePair(clearance, index).entries()) {
      const { vertices: v, triangles: t } = engravedMesh(part, thickness);
      const id = objects.length + 2, name = `${clearance.toFixed(2)} mm ${side ? 'socket' : 'knob'}`;
      const vertices: string[] = [], triangles: string[] = [];
      // extrude flips SVG Y into print coordinates. Keep top markings readable.
      for (let i = 0; i < v.length; i += 3)
        vertices.push(`<vertex x="${(x + v[i]).toFixed(5)}" y="${(bed - y + v[i+1]).toFixed(5)}" z="${v[i+2]}"/>`);
      for (let i = 0; i < t.length; i += 3)
        triangles.push(`<triangle v1="${t[i]}" v2="${t[i+1]}" v3="${t[i+2]}"/>`);
      objects.push(`<object id="${id}" name="${name}" type="model" pid="1" pindex="0"><mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`);
      items.push(`<item objectid="${id}"/>`);
    }
  }
  const model = `<?xml version="1.0" encoding="UTF-8"?>
    <model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
    <metadata name="Title">Puzzle Foundry tolerance test · A1 · ${options.nozzle} mm nozzle</metadata>
    <resources><basematerials id="1"><base name="Test filament" displaycolor="#749080FF"/></basematerials>${objects.join('')}</resources>
    <build>${items.join('')}</build></model>`;
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/octet-stream"/><Default Extension="json" ContentType="application/json"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model': strToU8(model),
    'Metadata/project_settings.config': strToU8(JSON.stringify({
      nozzle_diameter: [String(options.nozzle)], layer_height: String(layer), initial_layer_print_height: String(layer),
      filament_colour: ['#749080'], filament_type: ['PLA'], filament_diameter: ['1.75']
    })),
    'Metadata/tolerance.json': strToU8(JSON.stringify({ ...options, bed, thickness, recess, layer, units: 'mm', layout }))
  });
}
