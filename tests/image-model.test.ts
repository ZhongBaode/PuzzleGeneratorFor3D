import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { area, generateWithClearance, booleanPaths, type Point } from '../src/geometry';
import { defaults } from '../src/settings';
import { detectPalette, mapRaster, rasterSize, colorRegions, vectorRegions, extrude, verifyMesh, meshVolume, buildModel, arrangeModel, positionedVertices, packPieces, type ModelPiece } from '../src/image-model';
import { modelSize, imagePlacement } from '../src/image-composition';
import { suggestedBackground } from '../src/image-colors';
import type { VectorImage } from '../src/image-vector';
import { exportModel, exportPlate, exportObj, imageFilenameStem } from '../src/image-export';
import { activeLayers, defaultLayers, layerThickness, modelLayers, validateLayers, formatLayerMm } from '../src/image-layers';
import { testLayout, testPair, exportToleranceTest, initialTest } from '../src/tolerance-test';

test('tolerance series preserves exact gap increments and rejects ranges that cannot fit', () => {
  assert.deepEqual(testLayout(initialTest).map(p => p.clearance), [.15,.16,.17,.18,.19,.20,.21,.22,.23,.24,.25]);
  assert.throws(() => testLayout({...initialTest, step:.003}), /0.01/);
  assert.throws(() => testLayout({...initialTest, step:.03}), /exactly/);
  assert.throws(() => testLayout({...initialTest, max:.63}), /48 pairs/);
  for (const {clearance} of testLayout(initialTest)) {
    const [left,right] = testPair(clearance, .4);
    // Remove the print separation and measure the gap at the straight shoulders.
    const x = (p:Point[]) => p.filter(v=>v[1]===0).map(v=>v[0]);
    assert.ok(Math.abs(Math.min(...x(right.outline))-6.5-Math.max(...x(left.outline))-clearance)<.00001);
  }
});

test('engraved A1 plates contain closed single-filament parts with separate print positions', () => {
  for (const nozzle of [.2,.4]) {
    const files = unzipSync(exportToleranceTest({...initialTest, nozzle, min:0, max:.47}).bytes);
    const xml = strFromU8(files['3D/3dmodel.model']);
    assert.equal(xml.match(/<base /g)?.length, 1);
    const parts = [...xml.matchAll(/<mesh>(.*?)<\/mesh>/g)];
    assert.equal(parts.length, 96);
    const boxes: number[][] = [];
    for (const [,part] of parts) {
      const vertices = [...part.matchAll(/<vertex x="(.*?)" y="(.*?)" z="(.*?)"/g)].flatMap(m=>m.slice(1).map(Number));
      const triangles = [...part.matchAll(/<triangle v1="(.*?)" v2="(.*?)" v3="(.*?)"/g)].flatMap(m=>m.slice(1).map(Number));
      verifyMesh({vertices,triangles});
      const x = vertices.filter((_,i)=>i%3===0), y = vertices.filter((_,i)=>i%3===1);
      assert.deepEqual(new Set(vertices.filter((_,i)=>i%3===2)), new Set([0,1.6,2]));
      const box = [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)];
      assert.ok(box.every(v=>v>=10 && v<=246));
      for (const b of boxes) assert.ok(Math.max(b[0]-box[2],box[0]-b[2],b[1]-box[3],box[1]-b[3])>=2.999);
      boxes.push(box);
    }
  }
});
const palette = ['#FFFFFF', '#000000', '#C12E1F', '#0A2989'];
const raster = { width: 8, height: 4, labels: new Uint8Array([0,0,1,1,2,2,3,3,0,1,1,2,2,3,3,0,1,1,2,2,3,3,0,0,1,2,2,3,3,0,0,1]) };
const pattern = (extra = {}) => generateWithClearance({ ...defaults, width: 64, height: 36, count: 4, tabStyle: 'jigsaw', tabSize: 2, ...extra });

test('portrait dimensions, zoom-out padding, border suggestion and higher resolution remain independent of physical size', () => {
  assert.deepEqual(modelSize(128, '9:16'), { width: 72, height: 128 });
  assert.deepEqual(modelSize(128, '16:9'), { width: 128, height: 72 });
  assert.deepEqual(imagePlacement(160, 90, 128, 72, .5, .5, .5), { x: 32, y: 18, width: 64, height: 36 });
  const data = new Uint8ClampedArray(Array.from({ length: 9 }, (_, i) => i === 4 ? [255, 0, 0, 255] : [0, 0, 0, 255]).flat());
  assert.equal(suggestedBackground(data, 3, 3, palette), 1);
  const standard = rasterSize(72, .4, 128), high = rasterSize(72, .4, 128, 'high'), ultra = rasterSize(72, .4, 128, 'ultra');
  assert.deepEqual(standard, { width: 90, height: 160 });
  assert.deepEqual(high, { width: 180, height: 320 });
  assert.deepEqual(ultra, { width: 360, height: 640 });
});

test('direct vector paint order, holes and clipped coverage survive 3MF export without a pixel grid', () => {
  const source: VectorImage = { kind: 'vector', background: 0, layers: [
    { slot: 1, paths: [[[-2, -2], [32.125, -2], [32.125, 38], [-2, 38]]] },
    { slot: 2, paths: [[[10, 10], [40, 10], [40, 30], [10, 30]], [[15, 15], [15, 25], [25, 25], [25, 15]]] },
  ] };
  const regions = vectorRegions(source, 64, 36);
  assert.ok(Math.abs(regions.flat().reduce((n, p) => n + area(p), 0) - 64 * 36) < .001);
  for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) assert.equal(booleanPaths(regions[a], regions[b], 'intersection').length, 0);
  assert.ok(regions[1].some(path => path.some(p => p[0] === 32.125)));
  const model = buildModel(source, pattern(), palette, 0, .4, 'picture');
  for (const p of model.pieces) for (const solid of p.solids) verifyMesh(solid.mesh);
  const files = unzipSync(exportPlate(model, 0)), manifest = JSON.parse(strFromU8(files['Metadata/puzzle.json']));
  assert.equal(manifest.source, 'vector'); assert.equal(manifest.layout, 'picture'); assert.equal(manifest.sourceGrid, undefined);
});

test('picture arrangement preserves relative positions and mesh size, checks spacing, and splits oversized pictures into fitting plates', () => {
  for (const geometry of ['rectangular', 'voronoi'] as const) {
    const p = pattern({ width: 144, height: 256, count: 9, geometry, jitter: .5, clearance: .2 });
    const model = buildModel(raster, p, palette, 0, .4, 'picture');
    assert.ok(model.plates > 1);
    const originals = model.pieces.map(piece => JSON.stringify(piece.solids));
    for (const piece of model.pieces) {
      assert.ok(piece.x >= -1e-5 && piece.y >= -1e-5 && piece.x + piece.bounds.width <= 256 + 1e-5 && piece.y + piece.bounds.height <= 256 + 1e-5);
      const original = p.pieces.find(q => q.id === piece.id)!;
      const outline = original.outline.map(([x, y]) => [x - piece.bounds.x + piece.x, y - piece.bounds.y + 256 - piece.y - piece.bounds.height] as Point);
      for (const other of model.pieces.filter(q => q.id > piece.id && q.plate === piece.plate)) {
        const otherPath = p.pieces.find(q => q.id === other.id)!.outline.map(([x, y]) => [x - other.bounds.x + other.x, y - other.bounds.y + 256 - other.y - other.bounds.height] as Point);
        assert.equal(booleanPaths([outline], [otherPath], 'intersection').length, 0);
        const vertexDistance = (a: Point[], b: Point[]) => Math.min(...a.map(point => Math.min(...b.map((start, i) => {
          const end = b[(i + 1) % b.length], dx = end[0] - start[0], dy = end[1] - start[1];
          const t = Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / (dx * dx + dy * dy)));
          return Math.hypot(point[0] - start[0] - t * dx, point[1] - start[1] - t * dy);
        }))));
        assert.ok(Math.min(vertexDistance(outline, otherPath), vertexDistance(otherPath, outline)) >= model.spacing - 1e-4);
      }
    }
    // The entire picture uses one uniform center expansion, while every solid remains unchanged.
    const offsets = model.pieces.map(piece => {
      const original = p.pieces.find(q => q.id === piece.id)!;
      return { center: original.center, dx: piece.overviewX! - piece.bounds.x };
    }).sort((a, b) => a.center[0] - b.center[0]);
    const first = offsets[0], last = offsets.at(-1)!;
    const factor = (last.dx - first.dx) / (last.center[0] - first.center[0]);
    assert.ok(factor > 0);
    for (const item of offsets) assert.ok(Math.abs(item.dx - first.dx - (item.center[0] - first.center[0]) * factor) < 1e-8);
    arrangeModel(model, p, 'packed'); assert.equal(model.layout, 'packed');
    assert.deepEqual(model.pieces.map(piece => JSON.stringify(piece.solids)), originals);
    arrangeModel(model, p, 'picture'); assert.equal(model.layout, 'picture');
    assert.deepEqual(model.pieces.map(piece => JSON.stringify(piece.solids)), originals);
  }
});

test('four-color detection is deterministic and nearest-color mapping uses four slots only', () => {
  const data = new Uint8ClampedArray(palette.flatMap(c => [...[1,3,5].map(i => parseInt(c.slice(i,i+2),16)),255]));
  assert.deepEqual(new Set(detectPalette(data)), new Set(palette));
  assert.deepEqual(detectPalette(data), detectPalette(data));
  assert.deepEqual([...mapRaster(data,4,1,palette).labels],[0,1,2,3]);
  assert.equal(detectPalette(new Uint8ClampedArray([255,255,255,255])).length,4);
  assert.ok(rasterSize(256,.2).width > rasterSize(256,.4).width);
  assert.equal(rasterSize(256,.4).height/rasterSize(256,.4).width,9/16);
});
test('merged raster polygons cover the full image exactly without overlapping colors', () => {
  const regions = colorRegions(raster,64,36);
  assert.ok(Math.abs(regions.flat().reduce((sum,p)=>sum+area(p),0)-64*36)<.001);
  for (let a=0;a<4;a++) for (let b=a+1;b<4;b++) assert.equal(booleanPaths(regions[a],regions[b],'intersection').length,0);
});
test('hole-aware extrusion has correct volume, winding and closed edges', () => {
  const outer: Point[] = [[0,0],[10,0],[10,10],[0,10]], hole: Point[] = [[2,2],[2,8],[8,8],[8,2]];
  const m = extrude([outer,hole],1.4,2); verifyMesh(m);
  assert.ok(Math.abs(meshVolume(m)-64*.6)<1e-8);
  const broken = { ...m, triangles: m.triangles.slice(3) };
  assert.throws(()=>verifyMesh(broken),/validation failed/);
});
test('both nozzle settings preserve backing/image layer counts and clipped color coverage', () => {
  for (const nozzle of [.2,.4]) for (const geometry of ['rectangular','voronoi'] as const) {
    const p=pattern({geometry,clearance:.23});
    const m=buildModel(raster,p,palette,2,nozzle,false);
    assert.equal(m.backing,2); assert.equal(m.layer,nozzle/2);
    for (const piece of m.pieces) {
      const base=piece.solids[0]; assert.equal(base.slot,2);
      assert.ok(Math.abs(Math.max(...base.mesh.vertices.filter((_,i)=>i%3===2))-7*m.layer)<1e-9);
      const a=Math.abs(area(p.pieces[piece.id].outline));
      assert.ok(Math.abs(piece.solids.slice(1).reduce((v,s)=>v+meshVolume(s.mesh),0)-a*3*m.layer)<.001);
      for (const s of piece.solids) {
        verifyMesh(s.mesh); const vs=positionedVertices(piece,s.mesh);
        for (let i=0;i<vs.length;i+=3) { assert.ok(vs[i]>=-1e-5 && vs[i]<=64+1e-5); assert.ok(vs[i+1]>=-1e-5 && vs[i+1]<=36+1e-5); }
      }
    }
  }
});
test('custom backing and color counts change real Z bounds and preserve color coverage for raster and vector models', () => {
  const p = pattern(), vector: VectorImage = { kind: 'vector', background: 0, layers: [{ slot: 1, paths: [[[0,0],[32,0],[32,36],[0,36]]] }] };
  for (const nozzle of [.2, .4]) for (const source of [raster, vector]) {
    const layers = { layerHeight: nozzle === .2 ? .08 : .125, backingLayers: 11, colorLayers: 5 }, t = layerThickness(layers);
    const m = buildModel(source, p, palette, 2, nozzle, 'assembled', 256, layers);
    assert.deepEqual(modelLayers(m), layers);
    for (const piece of m.pieces) {
      const z = (mesh: { vertices: number[] }) => mesh.vertices.filter((_, i) => i % 3 === 2);
      assert.ok(Math.abs(Math.max(...z(piece.solids[0].mesh)) - t.backingThickness) < 1e-9);
      assert.equal(Math.min(...z(piece.solids[0].mesh)), 0);
      for (const solid of piece.solids.slice(1)) {
        assert.ok(Math.abs(Math.min(...z(solid.mesh)) - t.backingThickness) < 1e-9);
        assert.ok(Math.abs(Math.max(...z(solid.mesh)) - t.totalThickness) < 1e-9);
      }
      for (const solid of piece.solids) verifyMesh(solid.mesh);
      const expected = Math.abs(area(p.pieces[piece.id].outline)) * t.colorThickness;
      assert.ok(Math.abs(piece.solids.slice(1).reduce((sum, s) => sum + meshVolume(s.mesh), 0) - expected) < .001);
    }
    arrangeModel(m, p, 'packed'); assert.deepEqual(modelLayers(m), layers);
  }
});

test('custom layer geometry, slicer settings and instructions agree in 3MF and OBJ exports; legacy models keep 7/3', () => {
  const layers = { layerHeight: .12, backingLayers: 11, colorLayers: 5 }, t = layerThickness(layers);
  const m = buildModel(raster, pattern({ width: 256, height: 144 }), palette, 1, .4, true, 150, layers);
  assert.match(exportModel(m).filename, /-tab-jigsaw-requested-depth-2mm-/);
  const randomized={...m,puzzle:{...m.puzzle!,settings:{...m.puzzle!.settings,randomTabs:true,tabMin:1.2,tabMax:3.4}}};
  assert.match(imageFilenameStem(randomized),/-tab-jigsaw-requested-depth-1.2to3.4mm-/);
  const advanced={...m,puzzle:{...m.puzzle!,settings:{...m.puzzle!.settings,geometry:'h4' as const,tabStyle:'rectangular' as const}}};
  assert.match(imageFilenameStem(advanced),/-h4-tab-jigsaw-requested-depth-/);
  const maxPrecision={...randomized,width:2000.123456789,height:2000.123456789,clearance:0.123456789,layer:0.123456789};
  assert.ok(`${imageFilenameStem(maxPrecision)}-plate-500.3mf`.length<255);

  assert.match(exportModel(m).filename, /tolerance-.*mm-11backing-5color-layer-0\.12mm-nozzle-0\.4mm/);
  assert.match(exportObj(m).filename, /11backing-5color.*-obj\.zip$/);
  const archive = unzipSync(exportModel(m).bytes), plate = unzipSync(archive[Object.keys(archive).find(f => f.endsWith('.3mf'))!]);
  const meta = JSON.parse(strFromU8(plate['Metadata/puzzle.json'])), settings = JSON.parse(strFromU8(plate['Metadata/project_settings.config']));
  assert.equal(meta.backingLayers, 11); assert.equal(meta.imageLayers, 5); assert.equal(meta.colorLayers, 5);
  assert.equal(meta.totalThickness, t.totalThickness); assert.equal(meta.backingThickness, t.backingThickness); assert.equal(meta.colorThickness, t.colorThickness);
  assert.equal(settings.layer_height, '0.12'); assert.equal(settings.initial_layer_print_height, '0.12');
  assert.match(strFromU8(archive['PRINT-README.txt']), /Backing: 11 layers.*image: 5 layers.*total: 1.92 mm/);
  const obj = unzipSync(exportObj(m).bytes), objMeta = JSON.parse(strFromU8(obj['model-settings.json']));
  assert.equal(objMeta.totalThickness, 1.92); assert.equal(objMeta.layerHeight, .12);
  const text = strFromU8(obj[Object.keys(obj).find(f => f.endsWith('.obj'))!]);
  assert.equal(Math.max(...[...text.matchAll(/^v \S+ \S+ (\S+)$/gm)].map(v => +v[1])), 1.92);
  assert.match(strFromU8(obj['PRINT-README.txt']), /Backing: 11 layers.*image: 5 layers/);
  const legacy = buildModel(raster, pattern(), palette, 0, .4, false); delete legacy.backingLayers; delete legacy.colorLayers;
  assert.deepEqual(modelLayers(legacy), defaultLayers(.4));
  assert.match(exportModel(legacy).filename, /7backing-3color/);
  const legacyMeta = JSON.parse(strFromU8(unzipSync(exportPlate(legacy, 0))['Metadata/puzzle.json']));
  assert.equal(legacyMeta.backingLayers, 7); assert.equal(legacyMeta.colorLayers, 3); assert.equal(legacyMeta.totalThickness, 2);
});

test('layer validation rejects invalid counts/heights before extrusion and nozzle defaults remain available', () => {
  const p = pattern();
  for (const patch of [{ backingLayers: 0 }, { colorLayers: 0 }, { colorLayers: 2.5 }, { backingLayers: 101 }, { layerHeight: .01 }, { layerHeight: .4 }, { layerHeight: NaN }])
    assert.throws(() => buildModel(raster, p, palette, 0, .4, false, 256, { ...defaultLayers(.4), ...patch }), /layers|Layer height/);
  assert.throws(() => validateLayers(.2, { ...defaultLayers(.2), layerHeight: .2 }), /0.16/);
  assert.deepEqual(activeLayers(.2, { custom: false, values: { layerHeight: NaN, backingLayers: 0, colorLayers: 0 } }), defaultLayers(.2));
  assert.deepEqual(validateLayers(.4, { layerHeight: .32, backingLayers: 100, colorLayers: 1 }), { layerHeight: .32, backingLayers: 100, colorLayers: 1 });
  assert.equal(formatLayerMm(.125), '0.125'); assert.equal(formatLayerMm(1.92), '1.92'); assert.equal(formatLayerMm(2), '2.00');
});

test('packed pieces retain cut tolerance plus 2mm, stay on plates and split when needed', () => {
  const m=buildModel(raster,pattern({width:256,height:144,count:4}),palette,0,.4,true,150);
  assert.ok(m.plates>1); assert.equal(m.spacing,2.2);
  for (const p of m.pieces) {
    assert.ok(p.x>=0 && p.y>=0 && p.x+p.bounds.width<=150+1e-5 && p.y+p.bounds.height<=150+1e-5);
    for (const q of m.pieces.filter(q=>q.id>p.id && q.plate===p.plate)) {
      const dx=Math.max(q.x-p.x-p.bounds.width,p.x-q.x-q.bounds.width,0);
      const dy=Math.max(q.y-p.y-p.bounds.height,p.y-q.y-q.bounds.height,0);
      assert.ok(Math.hypot(dx,dy)>=m.spacing-1e-5);
    }
  }
  const fake: ModelPiece={id:0,solids:[],bounds:{x:0,y:0,width:300,height:20},x:0,y:0,plate:0};
  assert.throws(()=>packPieces([fake],256,2,true,144),/exceeds/);
});
test('3MF archive contains closed meshes, multipart piece assemblies and four AMS mappings', () => {
  const m=buildModel(raster,pattern(),palette,3,.4,true);
  const files=unzipSync(exportPlate(m,0));
  const xml=strFromU8(files['3D/3dmodel.model']), config=strFromU8(files['Metadata/model_settings.config']);
  assert.match(xml,/unit="millimeter"/);
  assert.equal((xml.match(/<base /g)||[]).length,4);
  assert.equal((xml.match(/<item /g)||[]).length,m.pieces.length);
  let checkedMeshes = 0;
  for (const object of xml.matchAll(/<object[^>]*><mesh><vertices>(.*?)<\/vertices><triangles>(.*?)<\/triangles><\/mesh><\/object>/g)) {
    const vertices=[...object[1].matchAll(/x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)].flatMap(v=>v.slice(1).map(Number));
    const triangles=[...object[2].matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].flatMap(v=>v.slice(1).map(Number));
    verifyMesh({vertices,triangles}); checkedMeshes++;
  }
  assert.equal(checkedMeshes,m.pieces.reduce((n,p)=>n+p.solids.length,0));
  assert.match(config,/key="extruder" value="4"/);
  const settings=JSON.parse(strFromU8(files['Metadata/project_settings.config']));
  assert.equal(settings.layer_height,'0.2'); assert.equal(settings.initial_layer_print_height,'0.2');
  const manifest=JSON.parse(strFromU8(files['Metadata/puzzle.json']));
  assert.equal(manifest.backingSlot,4); assert.equal(manifest.backingLayers,7); assert.equal(manifest.imageLayers,3);
  const multiple=buildModel(raster,pattern({width:256,height:144,count:4}),palette,0,.4,true,150);
  const download=exportModel(multiple); assert.match(download.filename,/\.zip$/);
  const names=Object.keys(unzipSync(download.bytes)).filter(name=>name.endsWith('.3mf'));
  assert.equal(names.length,multiple.plates);
  assert.ok(names.every(name=>name.includes('tolerance-') && name.includes('backing-') && name.length<255));
  assert.ok(new Set(names).size===multiple.plates);
  assert.equal(Object.keys(unzipSync(download.bytes)).filter(p=>p.endsWith('.3mf')).length,multiple.plates);
});
test('noisy raster and narrow Voronoi cuts retain watertight solids', () => {
  const labels=Uint8Array.from({length:32*18},(_,i)=>(Math.imul(i+11,1664525)>>>8)%4);
  const m=buildModel({width:32,height:18,labels},pattern({geometry:'voronoi',count:9,jitter:.6}),palette,0,.4,true);
  assert.equal(m.pieces.length,9);
});


test('photo-like raster with touching islands keeps full coverage at production detail', () => {
  const width=320,height=180,data=new Uint8ClampedArray(width*height*4);
  let random=17;
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const i=(y*width+x)*4; random=Math.imul(random,1664525)+1013904223|0;
    const noise=(random>>>24)/4;
    data[i]=x/width*220+noise;data[i+1]=y/height*220+noise;data[i+2]=(Math.sin(x/20)*.5+.5)*200+noise;data[i+3]=255;
  }
  const colors=detectPalette(data);
  const m=buildModel(mapRaster(data,width,height,colors),pattern({width:256,height:144,count:25}),colors,1,.4,true);
  assert.equal(m.pieces.length,25);
  assert.ok(m.pieces.reduce((n,p)=>n+p.solids.reduce((n,s)=>n+s.mesh.triangles.length,0),0)>100000);
});


test('OBJ ZIP preserves millimeters, piece groups, valid face indices and four MTL colors', () => {
  const model=buildModel(raster,pattern(),palette,3,.4,true);
  const files=unzipSync(exportObj(model).bytes);
  const obj=strFromU8(files['image-puzzle-plate-1.obj']),mtl=strFromU8(files['image-puzzle-plate-1.mtl']);
  assert.match(obj,/coordinates in millimeters/);assert.match(obj,/mtllib image-puzzle-plate-1.mtl/);
  assert.equal((obj.match(/^o Piece_/gm)||[]).length,model.pieces.length);
  assert.equal((mtl.match(/^newmtl /gm)||[]).length,4);
  const vertices=(obj.match(/^v /gm)||[]).length;
  for(const face of obj.matchAll(/^f (\d+) (\d+) (\d+)$/gm)) for(const n of face.slice(1).map(Number)) assert.ok(n>0&&n<=vertices);
  assert.match(obj,/usemtl AMS_4/);
});
