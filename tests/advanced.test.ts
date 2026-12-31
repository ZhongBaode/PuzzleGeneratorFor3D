import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, generateChecked, generateWithClearance, area, booleanPaths, unionContours, isSimple, type Pattern } from '../src/geometry';
import { defaults, families, validateSettings } from '../src/settings';
import { checkWrongFits } from '../src/fit-check';
import { buildModel } from '../src/image-model';
import { exportModel } from '../src/image-export';
import { exportSvg } from '../src/svg';
import { parsePresets } from '../src/presets';
import { unzipSync, strFromU8 } from 'fflate';

function partition(p:Pattern) {
  const a=p.settings.width*p.settings.height;
  assert.ok(Math.abs(p.pieces.reduce((sum,p)=>sum+Math.abs(area(p.nominal)),0)-a)<.02);
  assert.ok(Math.abs(unionContours(p.pieces.map(p=>p.nominal)).reduce((sum,p)=>sum+area(p),0)-a)<.02);
  for(const piece of p.pieces) {
    assert.ok(isSimple(piece.outline)); assert.ok(Math.abs(area(piece.outline))>=1);
    assert.ok(piece.outline.every(([x,y])=>x>=-1e-5&&y>=-1e-5&&x<=p.settings.width+1e-5&&y<=p.settings.height+1e-5));
  }
  for(const e of p.edges) {
    if(e.cells.length===1){assert.equal(e.points.length,2);continue;}
    const forward=e.points.map(v=>v.join(',')).join('|'),reverse=[...e.points].reverse().map(v=>v.join(',')).join('|');
    const [a,b]=e.cells.map(id=>{const points=p.pieces[id].nominal;return [...points,...points].map(v=>v.join(',')).join('|');});
    assert.ok(a.includes(forward)&&b.includes(reverse)||a.includes(reverse)&&b.includes(forward));
  }
}

test('H-inspired families have complementary sockets, varied polarity, and straight border pieces',()=>{
  for(const geometry of ['h2','h4'] as const) {
    const p=generate({...defaults,geometry,count:25}); partition(p);
    const piece=p.pieces.find(v=>!v.boundaryAdjusted)!;
    const edges=p.edges.filter(e=>e.cells.includes(piece.id));
    const cross=(a:number[],b:number[],c:number[])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    const outward=edges.filter(e=>e.points.some(v=>cross(e.a,e.b,v)*Math.sign(cross(e.a,e.b,piece.center))<-.1));
    if(geometry==='h4'){assert.equal(outward.length,2);assert.equal(outward.reduce((sum,e)=>sum+(e.knobCount||0),0),4);}
    else assert.ok(outward.length>=0&&outward.length<=4);
    assert.deepEqual(p.edges,generate({...defaults,geometry,count:25}).edges);
    assert.ok(exportSvg(p).includes(' Z"'));
  }
});

test('mixed guardrails, all ratio selections, 500-piece limit, and old presets',()=>{
  assert.throws(()=>validateSettings({...defaults,geometry:'mixed',count:100}),/at least 200/);
  assert.throws(()=>validateSettings({...defaults,geometry:'mixed',count:200,mixH2:false,mixH4:false,mixCompatible:false,mixVoronoi:false,mixClassic:false}),/at least one/);
  assert.throws(()=>validateSettings({...defaults,count:501}),/500/);
  assert.equal(generate({...defaults,count:500,tabStyle:'none'}).pieces.length,500);
  assert.equal(validateSettings({width:200,height:160}).variationBeta,false);
  const settings={...defaults,geometry:'mixed' as const,count:200,variationBeta:true,variationStrength:43,weightH2:40};
  const parsed=parsePresets({version:1,presets:[{id:'advanced',name:'Advanced',settings}]});
  assert.deepEqual(parsed[0].settings,settings);
});

test('200/250 requested pieces tile completely and produce printable multicolor 3MF',()=>{
  for(const count of [200,250]) {
    const p=generateWithClearance({...defaults,geometry:'mixed',count}); partition(p);
    assert.ok(p.pieces.length>=count&&p.pieces.length<=500);
    for(const family of families) assert.ok(Math.abs(p.familyCounts![family.id]!/p.pieces.length-defaults[family.weight]/100)<.035);
    const model=buildModel({width:2,height:2,labels:new Uint8Array([0,1,2,3])},p,['#ffffff','#000000','#cc0000','#0000cc'],0,.4,'packed');
    assert.equal(model.pieces.length,p.pieces.length);
    const exported=exportModel(model),files=unzipSync(exported.bytes);
    // Multi-plate exports may wrap per-plate 3MFs in a ZIP.
    const inner=files['Metadata/puzzle.json']?files:unzipSync(files[Object.keys(files).find(k=>k.endsWith('.3mf'))!]);
    const metadata=JSON.parse(strFromU8(inner['Metadata/puzzle.json']));
    assert.deepEqual(metadata.puzzle.familyCounts,p.familyCounts);
    assert.ok(model.pieces.every(piece=>piece.x>=0&&piece.y>=0&&piece.x+piece.bounds.width<=256.001&&piece.y+piece.bounds.height<=256.001));
  }
});

test('beta differences are seeded, bounded, complementary, checked, and required for export',()=>{
  const settings={...defaults,geometry:'h2' as const,count:16,variationBeta:true};
  const p=generateChecked(settings),repeat=generateChecked(settings); partition(p);
  assert.deepEqual(p.edges,repeat.edges); assert.ok(p.fitCheck?.passed); assert.ok(p.fitCheck.maxInterchangeable<=4);
  assert.notDeepEqual(p.edges,generate({...settings,variationBeta:false}).edges);
  assert.ok(exportSvg(p).includes('fitCheck'));
  assert.throws(()=>exportSvg(generate(settings)),/check has not passed/);
  const repeated=generate({...defaults,count:25,tabStyle:'none',clearance:0});
  const report=checkWrongFits(repeated);assert.equal(report.passed,false);assert.ok(report.maxInterchangeable>=5);
  const unfinished=checkWrongFits(repeated,undefined,-1);assert.equal(unfinished.complete,false);assert.equal(unfinished.passed,false);
});

test('mixed seed sweep either validates or provides a physical limit without corrupting topology',()=>{
  for(const seed of ['mixed-a','mixed-b','mixed-c']) {
    const p=generateWithClearance({...defaults,geometry:'mixed',count:200,seed});partition(p);
  }
  assert.throws(()=>generate({...defaults,geometry:'mixed',count:200,mixCompatible:false,mixH4:true,weightH4:50}),/compatible rectangles|incompatible H/);
});

test('250-piece sketch beta preserves physical dimensions and closed printable volumes',()=>{
  const p=generateChecked({...defaults,width:256,height:144,geometry:'mixed',count:250,variationBeta:true});
  assert.ok(p.fitCheck?.passed);partition(p);
  assert.equal(Object.keys(p.connectorCounts||{}).length,15);
  const model=buildModel({width:2,height:2,labels:new Uint8Array([0,1,2,3])},p,['#ffffff','#000000','#cc0000','#0000cc'],0,.4,'packed');
  assert.equal(model.width,256);assert.equal(model.height,144);assert.equal(model.pieces.length,p.pieces.length);
  assert.deepEqual(model.puzzle!.connectorCounts,p.connectorCounts);
  const result=exportModel(model),files=unzipSync(result.bytes);
  const inner=files['Metadata/puzzle.json']?files:unzipSync(files[Object.keys(files).find(k=>k.endsWith('.3mf'))!]);
  const metadata=JSON.parse(strFromU8(inner['Metadata/puzzle.json']));
  assert.ok(metadata.puzzle.connectors.length>0);
});

test('Keyed H uses unique shared profiles in a 6 by 11 puzzle and supports image export',()=>{
  const settings = {...defaults, geometry:'keyedH' as const, width:90,height:165,
    rows:11,columns:6,gridMode:'manual' as const,clearance:.15,knobRotation:25,seamCurvature:2};
  const p = generateChecked(settings);
  partition(p);
  const seams = p.edges.filter(e=>e.cells.length===2);
  assert.equal(seams.length,115);
  assert.equal(new Set(seams.map(e=>e.keyIndex)).size,115);
  assert.equal(p.maxCurve,0);
  assert.equal(p.settings.clearance,.15);
  assert.throws(()=>generate({...settings,width:89}),/15 mm/);
  assert.throws(()=>generate({...settings,clearance:.31}),/0.30/);
  const small = generate({...settings,width:30,height:30,rows:2,columns:2});
  assert.deepEqual(small.edges.map(e=>e.keyIndex).filter(k=>k!==undefined), seams.slice(0,4).map(e=>e.keyIndex));
  const model = buildModel({width:2,height:2,labels:new Uint8Array([0,1,2,3])},small,
    ['#ffffff','#000000','#cc0000','#0000cc'],0,.4,'packed',256,{layerHeight:.2,backingLayers:12,colorLayers:3});
  assert.equal(model.puzzle?.geometryVersion,9);
  assert.match(exportModel(model).filename,/keyedH.*auto-depth/);
});

test('Smooth H has one rounded knob, straight flanks and distinct seams on a 6 × 11 print',async()=>{
  const {smoothProfile,smoothCount} = await import('../src/smooth-h');
  assert.equal(smoothCount,120);
  for(let k=0;k<smoothCount;k++) {
    const {points,depth}=smoothProfile(k);
    assert.equal(points[0][1],0);
    assert.equal(points.at(-1)![1],0);
    const peak=points.findIndex(([,y])=>Math.abs(y-depth)<1e-6);
    assert.ok(peak>0 && peak<points.length-1);
    for(const [i,[x,y]] of points.entries()){
      assert.ok(Math.abs(x)+y<=6.85);
      if(i) assert.ok(i<=peak ? y>points[i-1][1] : y<points[i-1][1]);
    }
  }
  const settings = {...defaults,geometry:'smoothH' as const,width:90,height:165,gridMode:'manual' as const,
    rows:11,columns:6,clearance:.15,knobRotation:25,seamCurvature:2,randomTabs:true};
  const puzzle=generateChecked(settings);
  partition(puzzle);
  const seams=puzzle.edges.filter(e=>e.cells.length===2);
  assert.equal(new Set(seams.map(e=>e.keyIndex)).size,115);
  for(const e of seams) {
    assert.equal(e.knobCount,1);
    assert.equal(e.curvature,0);
    const axis=e.a[0]===e.b[0]?0:1;
    assert.equal(e.points[1][axis],e.a[axis]);
    assert.equal(e.points.at(-2)![axis],e.b[axis]);
  }
  const small=generate({...settings,width:30,height:30,rows:2,columns:2,clearance:.25});
  assert.ok(small.warnings.some(w=>w.includes('0.20 mm')));
  const model=buildModel({width:2,height:2,labels:new Uint8Array([0,1,2,3])},small,
    ['#ffffff','#000000','#cc0000','#0000cc'],0,.4,'packed',256,{layerHeight:.2,backingLayers:12,colorLayers:3});
  assert.equal(model.puzzle?.geometryVersion,10);
  assert.match(exportModel(model).filename,/smoothH.*auto-depth/);
});
