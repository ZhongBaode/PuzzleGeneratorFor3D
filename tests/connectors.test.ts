import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectorProfiles, flattenProfile } from '../src/connector-profiles';
import { mixKinds } from '../src/mix-assignment';
import { defaults, validateSettings } from '../src/settings';
import { generate, generateChecked, isSimple, area, booleanPaths, unionContours, type Edge, type Point } from '../src/geometry';
import { placeConnector } from '../src/place-connector';
import { exportSvg } from '../src/svg';

test('15 canonical sketch profiles are simple, distinct, and contain actual flat segments',()=>{
  assert.equal(connectorProfiles.length,15);
  assert.equal(new Set(connectorProfiles.map(p=>JSON.stringify(flattenProfile(p,.001).points))).size,15);
  for(const p of connectorProfiles){const f=flattenProfile(p,.001);assert.ok(isSimple(f.points),p.id);assert.ok(f.neck>0);if(p.family!=='comma'&&!p.id.endsWith('smooth'))assert.ok(f.flats.length,p.id);}
  const spans=connectorProfiles.map(p=>{const h=flattenProfile(p,.001).points.filter(v=>v[1]>=.35);return Math.max(...h.map(v=>v[0]))-Math.min(...h.map(v=>v[0]));});
  assert.ok(Math.max(...spans)/Math.min(...spans)<1.15,'Built-in head widths should be comparable at a common depth.');
});

test('grouped exact unions preserve coverage and hole winding',()=>{
  const p=generate({...defaults,geometry:'h2',count:25});
  const paths=p.pieces.map(p=>p.nominal),grouped=unionContours(paths),reference=booleanPaths(paths,[],'union');
  assert.equal(booleanPaths(grouped,reference,'difference').length,0);
  assert.equal(booleanPaths(reference,grouped,'difference').length,0);
  const shell:Point[]=[[0,0],[10,0],[10,10],[0,10]],hole:Point[]=[[2,2],[2,8],[8,8],[8,2]];
  assert.equal(unionContours([shell,hole]).reduce((sum,p)=>sum+area(p),0),64);
});

test('50/50 mixed assignment scatters exact quotas without bands across seeds',()=>{
  let previous='';
  for(let seed=0;seed<12;seed++) {
    const s={...defaults,geometry:'mixed' as const,count:200,seed:`scatter-${seed}`},k=mixKinds(s,14,15);
    assert.equal(k.filter(v=>v==='h2').length,105);assert.equal(k.filter(v=>v==='compatible').length,105);
    assert.deepEqual(k,mixKinds(s,14,15));assert.notEqual(k.join(','),previous);previous=k.join(',');
    for(const top of [true,false])for(const left of [true,false]) {
      const ids=k.map((_,i)=>i).filter(i=>(Math.floor(i/15)<7)===top&&(i%15<7)===left);
      const share=ids.filter(i=>k[i]==='h2').length/ids.length;assert.ok(share>=.35&&share<=.65);
    }
    for(let r=0;r<14;r++)for(let c=0;c<15;c++) {
      if(c>=8)assert.ok(!Array.from({length:9},(_,j)=>k[r*15+c-j]).every(v=>v===k[r*15+c]));
      if(r>=8)assert.ok(!Array.from({length:9},(_,j)=>k[(r-j)*15+c]).every(v=>v===k[r*15+c]));
    }
  }
});

test('rectangles use rounded connectors without beta; interior polarities vary around two',()=>{
  const p=generate({...defaults,geometry:'compatible',count:100});
  assert.ok(p.edges.filter(e=>e.cells.length===2).every(e=>e.profile==='jigsaw'));
  assert.equal(Object.keys(p.connectorCounts||{}).length,0);
  const counts=p.interiorOutgoingHistogram!,n=Object.values(counts).reduce((a,b)=>a+b,0),mean=Object.entries(counts).reduce((sum,[k,v])=>sum+Number(k)*v,0)/n;
  assert.ok(mean>1.7&&mean<2.3);assert.ok(counts[2]>(counts[0]||0));
  assert.equal(Object.entries(p.outgoingHistogram!).reduce((sum,[k,v])=>sum+Number(k)*v,0),p.edges.filter(e=>e.cells.length===2).length);
});

test('sketch profiles preserve real flats after curvature, are seeded, and export their parameters',()=>{
  const s={...defaults,geometry:'h2' as const,count:25,variationBeta:true,seamCurvature:1};
  const p=generateChecked(s),repeat=generateChecked(s);
  assert.ok(p.fitCheck?.passed);assert.deepEqual(p.edges,repeat.edges);
  assert.ok(p.edges.some(e=>e.connectors?.some(c=>c.family==='comma')));
  for(const e of p.edges)for(const [a,b] of e.flatSegments||[]) {
    const ia=e.points.findIndex(p=>Math.hypot(p[0]-a[0],p[1]-a[1])<1e-6),ib=e.points.findIndex(p=>Math.hypot(p[0]-b[0],p[1]-b[1])<1e-6);
    assert.ok(ia>=0&&ib>=ia);
    for(const point of e.points.slice(ia,ib+1)) {
      const distance=Math.abs((b[0]-a[0])*(point[1]-a[1])-(b[1]-a[1])*(point[0]-a[0]))/Math.hypot(b[0]-a[0],b[1]-a[1]);
      assert.ok(distance<=3e-5,`${distance}`);
    }
  }
  const svg=exportSvg(p);assert.ok(svg.includes('geometryVersion&quot;:7'));assert.ok(svg.includes('requestedId'));
});

test('profile selection respects enabled families, hard depth ranges, and physical fallback',()=>{
  const s={...defaults,geometry:'h2' as const,count:16,variationBeta:true,knobLong:false,knobComma:false,randomTabs:true,tabMin:1.5,tabMax:3};
  const p=generateChecked(s);assert.ok(p.fitCheck?.passed);
  for(const c of p.edges.flatMap(e=>e.connectors||[])){assert.equal(c.family,'round');assert.ok(c.depth>=1.5&&c.depth<=3);}
  const exact=generate({...s,count:9,tabMin:2,tabMax:2});
  assert.ok(exact.edges.flatMap(e=>e.connectors||[]).every(c=>c.depth===2));
  assert.throws(()=>validateSettings({...s,knobRound:false}),/at least one connector/);
  let found=false;
  for(const length of [4,5,6,7,8]) {
    const e:Edge={id:'fallback',a:[0,0],b:[length,0],cells:[0,1],points:[],requestedSize:4,size:0,curvature:0};
    const centers:Point[]=[[length/2,length/2],[length/2,-length/2]];
    const result=placeConnector(e,centers,{...defaults,variationBeta:true,knobComma:false,weightLong:100,weightRound:.001,disabledVariants:connectorProfiles.filter(p=>p.family==='long').map(p=>p.id),customProfiles:[{id:'custom-tight',name:'Tight test',baseId:'long-smooth',width:.8,offset:0,neckWidth:.7,neckHeight:1,neckRoundness:1}]},0,0,1,4);
    if(result?.instance.family==='round'&&result.instance.requestedId==='custom-tight')found=true;
  }
  assert.ok(found,'A narrow edge should substitute an enabled round profile for an unsafe custom neck.');
});


test('knob position variation is seeded, bounded by the requested axis, and leaves corner buffers',()=>{
  const base={...defaults,geometry:'rectangular' as const,gridMode:'manual' as const,rows:4,columns:4,tabStyle:'jigsaw' as const,clearance:0,knobOffsetX:8,knobOffsetY:0};
  const centered=generate({...base,knobOffsetX:0}), moved=generate(base);
  assert.deepEqual(moved.edges,generate(base).edges);
  let changed=0;
  for(let i=0;i<moved.edges.length;i++) {
    const e=moved.edges[i], original=centered.edges[i];
    if(e.cells.length!==2)continue;
    const dx=e.b[0]-e.a[0],dy=e.b[1]-e.a[1],len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len;
    const delta=(e.points[1][0]-original.points[1][0])*ux+(e.points[1][1]-original.points[1][1])*uy;
    if(Math.abs(delta)>1e-4)changed++;
    assert.ok(Math.abs(delta)<=8.001);
    if(Math.abs(dx)<1e-8)assert.ok(Math.abs(delta)<1e-4,'X should not move a vertical edge');
    for(const p of e.points.slice(1,-1)) {
      const along=(p[0]-e.a[0])*ux+(p[1]-e.a[1])*uy;
      assert.ok(along>=Math.max(.5,len*.05)-.001 && along<=len-Math.max(.5,len*.05)+.001);
    }
  }
  assert.ok(changed>0);
  assert.equal(validateSettings({...defaults,knobOffsetX:3}).knobOffsetX,3);
  assert.throws(()=>validateSettings({...defaults,knobOffsetY:-1}));
});
