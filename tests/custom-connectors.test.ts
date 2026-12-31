import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaults,validateSettings} from '../src/settings';
import {connectorProfiles,getProfiles,flattenProfile,validateCustomProfiles,customDefaults} from '../src/connector-profiles';
import {generate,generateChecked,isSimple} from '../src/geometry';
import {parsePresets} from '../src/presets';
import {exportSvg} from '../src/svg';

test('custom profiles and variant selections persist and are used exclusively when selected',()=>{
  const custom={id:'custom-subtle',name:'My subtle base',baseId:'long-smooth',...customDefaults,offset:.06,neckWidth:.95};
  const settings={...defaults,geometry:'h2' as const,count:9,variationBeta:true,customProfiles:[custom],disabledVariants:connectorProfiles.map(p=>p.id),connectorPreviewId:custom.id,connectorPreviewDepth:3};
  assert.deepEqual(parsePresets({version:1,presets:[{id:'custom',name:'Custom',settings} ]})[0].settings,settings);
  assert.ok(isSimple(flattenProfile(getProfiles(settings).at(-1)!,.001).points));
  const p=generateChecked(settings);assert.ok(p.fitCheck?.passed);
  assert.ok(p.edges.flatMap(e=>e.connectors||[]).every(c=>c.id===custom.id));
  assert.ok(exportSvg(p).includes('custom-subtle'));
  assert.throws(()=>validateCustomProfiles([{...custom,offset:1}]),/offset/);
  assert.throws(()=>validateCustomProfiles([{...custom,baseId:'custom-subtle'}]),/base profile/);
  assert.throws(()=>validateSettings({...settings,customProfiles:[]}),/at least one connector/);
});

test('neck randomization is seeded, independent and stays within physical and requested bounds',()=>{
  const s={...defaults,geometry:'h2' as const,count:16,variationBeta:true,randomNecks:true,neckWidthMin:.85,neckWidthMax:1.15,neckRadiusMin:.8,neckRadiusMax:1.2,neckHeightMin:.9,neckHeightMax:1.1};
  const p=generate(s),repeat=generate(s);assert.deepEqual(p.edges,repeat.edges);
  const profiles=p.edges.flatMap(e=>e.connectors||[]);
  for(const c of profiles){assert.ok(c.neckWidth!>=.85&&c.neckWidth!<=1.15);assert.ok(c.neckRadius!>=.8&&c.neckRadius!<=1.2);assert.ok(c.neckHeight!>=.9&&c.neckHeight!<=1.1);assert.ok(c.neckMm!>=.5-1e-8);}
  assert.ok(new Set(profiles.map(c=>c.neckWidth!.toFixed(3))).size>4);
  assert.ok(new Set(profiles.map(c=>c.neckRadius!.toFixed(3))).size>4);
  assert.notDeepEqual(p.edges,generate({...s,randomNecks:false}).edges);
  assert.throws(()=>validateSettings({...s,neckWidthMin:1.2,neckWidthMax:.8}),/minimums/);
});

test('random curvature touches only selected neighbors, includes subtle waves and honors bend ranges',()=>{
  const s={...defaults,count:100,tabStyle:'none' as const,seamSubset:true,seamCoverage:30,seamMin:.3,seamMax:.8,seamShape:'mixed' as const};
  const p=generate(s),selected=new Set(p.curvatureSummary!.selected);
  assert.equal(selected.size,30);assert.deepEqual(p.edges,generate(s).edges);
  assert.ok(p.curvatureSummary!.arcs>0);assert.ok(p.curvatureSummary!.waves>0);
  assert.ok(p.curvatureSummary!.affected.every(id=>selected.has(id)));
  assert.ok(p.edges.some(e=>e.cells.length===2&&e.curvature===0));
  for(const e of p.edges) {
    if(e.cells.length===1){assert.equal(e.points.length,2);continue;}
    if(e.curvature){assert.ok(e.cells.every(id=>selected.has(id)));assert.ok(e.curvature>=.3-1e-5&&e.curvature<=.8+1e-5);}
    if(e.curveKind==='wave'){
      const signed=e.points.map(v=>(e.b[0]-e.a[0])*(v[1]-e.a[1])-(e.b[1]-e.a[1])*(v[0]-e.a[0]));
      assert.ok(Math.min(...signed)<-.01&&Math.max(...signed)>.01);
    }
  }
});

test('zero coverage and disabled curvature suppress all bows, even with beta enabled',()=>{
  const s={...defaults,count:9,geometry:'h2' as const,variationBeta:true,seamSubset:true,seamCoverage:0,seamShape:'wave' as const};
  assert.ok(generate(s).edges.every(e=>e.curvature===0));
  assert.ok(generate({...s,seamCoverage:100,curvatureEnabled:false}).edges.every(e=>e.curvature===0));
  const full=generate({...defaults,count:9,tabStyle:'none',seamSubset:true,seamCoverage:100,seamMin:.2,seamMax:.2,seamShape:'wave'});
  assert.ok(full.edges.filter(e=>e.cells.length===2).every(e=>e.curvature>0&&e.curveKind==='wave'));
  assert.throws(()=>validateSettings({...defaults,seamSubset:true,seamMin:2,seamMax:1}),/Minimum seam/);
});


test('free-form connector validation rejects zero-height and crossed imports',()=>{
 const base=connectorProfiles[0],custom={id:'custom-drawn',name:'Drawn',baseId:base.id,...customDefaults,freeform:{start:base.start,segments:base.segments,neck:base.neck}};
 assert.equal(validateCustomProfiles([custom])[0].freeform?.segments.length,base.segments.length);
 assert.throws(()=>validateCustomProfiles([{...custom,freeform:{start:[-1,0],neck:.5,segments:[{kind:'line',to:[0,0]},{kind:'line',to:[1,0]}]}}]),/positive height/);
 assert.throws(()=>validateCustomProfiles([{...custom,freeform:{start:[-1,0],neck:.5,segments:[{kind:'line',to:[1,1]},{kind:'line',to:[-1,1]},{kind:'line',to:[1,0]}]}}]),/non-crossing/);
});


test('overall height changes the connector Y extent without stretching X',()=>{
 const base={id:'custom-height',name:'Height',baseId:'long-smooth',...customDefaults};
 const profile=(height:number)=>getProfiles({...defaults,customProfiles:[{...base,height}]}).at(-1)!;
 const original=profile(1),tall=profile(1.5),a=flattenProfile(original,.0001).points,b=flattenProfile(tall,.0001).points;
 const span=(p:[number,number][])=>Math.max(...p.map(q=>q[0]))-Math.min(...p.map(q=>q[0]));
 assert.ok(Math.abs(span(a)-span(b)*tall.depthScale!)<.002);
 assert.equal(tall.depthScale,1.5);
});
