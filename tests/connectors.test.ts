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


test('center variation moves connectors perpendicular to the seam with matching pieces',()=>{
  const base={...defaults,geometry:'rectangular' as const,gridMode:'manual' as const,rows:4,columns:4,tabStyle:'jigsaw' as const,clearance:0,knobOffsetCenter:5};
  const original=generate({...base,knobOffsetCenter:0}), varied=generate(base);
  assert.deepEqual(varied.edges,generate(base).edges);
  const shifts:number[]=[];
  for(let i=0;i<varied.edges.length;i++) {
    const e=varied.edges[i],old=original.edges[i]; if(e.cells.length!==2)continue;
    const dx=e.b[0]-e.a[0],dy=e.b[1]-e.a[1],len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len;
    const x=e.points[1][0]-old.points[1][0],y=e.points[1][1]-old.points[1][1];
    const normal=-uy*x+ux*y;
    assert.ok(Math.abs(normal)<=5.001);
    assert.ok(Math.abs(x*ux+y*uy)<.001);
    shifts.push(normal);
  }
  assert.ok(shifts.some(n=>n>.01)); assert.ok(shifts.some(n=>n<-.01));
  assert.ok(Math.abs(varied.pieces.reduce((n,p)=>n+area(p.nominal),0)-base.width*base.height)<.01);
  assert.equal(validateSettings({}).knobOffsetCenter,0);
  assert.throws(()=>validateSettings({...defaults,knobOffsetCenter:-1}));
});


test('center variation preserves valid pieces across connector modes',()=>{
  for(const overrides of [
    {geometry:'h4' as const},
    {geometry:'h2' as const,variationBeta:true},
    {geometry:'voronoi' as const,jitter:.2},
    {geometry:'rectangular' as const,curvatureEnabled:true,seamCurvature:1},
  ]) {
    const pattern=generate({...defaults,...overrides,tabStyle:'jigsaw',count:16,knobOffsetX:2,knobOffsetY:2,knobOffsetCenter:3});
    assert.ok(pattern.pieces.every(p=>isSimple(p.nominal)));
    assert.ok(Math.abs(pattern.pieces.reduce((n,p)=>n+area(p.nominal),0)-pattern.settings.width*pattern.settings.height)<.1);
  }
});


test('knob variation favors small movements while retaining bounded two-sided tails',()=>{
  const base={...defaults,width:400,height:400,geometry:'rectangular' as const,gridMode:'manual' as const,rows:20,columns:20,tabStyle:'jigsaw' as const,tabSize:2,clearance:0};
  const original=generate(base);
  for(const axis of ['knobOffsetX','knobOffsetY','knobOffsetCenter'] as const) {
    const varied=generate({...base,[axis]:3}),shifts:number[]=[];
    for(let i=0;i<varied.edges.length;i++) {
      const e=varied.edges[i],old=original.edges[i]; if(e.cells.length!==2)continue;
      const dx=e.b[0]-e.a[0],dy=e.b[1]-e.a[1],length=Math.hypot(dx,dy),ux=dx/length,uy=dy/length;
      if(axis==='knobOffsetX' && Math.abs(ux)<.9 || axis==='knobOffsetY' && Math.abs(uy)<.9)continue;
      const x=e.points[1][0]-old.points[1][0],y=e.points[1][1]-old.points[1][1];
      shifts.push(axis==='knobOffsetCenter' ? -uy*x+ux*y : x*ux+y*uy);
    }
    assert.ok(shifts.every(n=>Math.abs(n)<=3.001),axis);
    const central=shifts.filter(n=>Math.abs(n)<1).length/shifts.length;
    const tails=shifts.filter(n=>Math.abs(n)>2).length/shifts.length;
    assert.ok(central>.58&&central<.77,`${axis}: central fraction ${central}`);
    assert.ok(tails>.01&&tails<.12,`${axis}: tail fraction ${tails}`);
    assert.ok(shifts.some(n=>n>1)&&shifts.some(n=>n< -1),axis);
    assert.ok(exportSvg(varied).includes('geometryVersion&quot;:8'));
  }
});


test('knob rotation is seeded, normally distributed, bounded and complementary',()=>{
  const base={...defaults,width:400,height:400,geometry:'rectangular' as const,gridMode:'manual' as const,rows:20,columns:20,tabStyle:'jigsaw' as const,tabSize:2,clearance:0};
  const original=generate(base),rotated=generate({...base,knobRotation:10});
  assert.deepEqual(rotated.edges,generate({...base,knobRotation:10}).edges);
  const angles:number[]=[];
  for(let i=0;i<rotated.edges.length;i++) {
    const e=rotated.edges[i],old=original.edges[i];if(e.cells.length!==2)continue;
    const a=old.points[1],b=old.points[old.points.length-2],c=e.points[1],d=e.points[e.points.length-2];
    const x=b[0]-a[0],y=b[1]-a[1],rx=d[0]-c[0],ry=d[1]-c[1];
    const angle=Math.atan2(x*ry-y*rx,x*rx+y*ry)*180/Math.PI;
    assert.ok(Math.abs(angle)<=10.001);angles.push(angle);
    const len=Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1]),ux=(e.b[0]-e.a[0])/len,uy=(e.b[1]-e.a[1])/len;
    for(const p of e.points.slice(1,-1)) {
      const along=(p[0]-e.a[0])*ux+(p[1]-e.a[1])*uy;
      assert.ok(along>=Math.max(.5,len*.05)-.001&&along<=len-Math.max(.5,len*.05)+.001);
    }
  }
  const central=angles.filter(a=>Math.abs(a)<10/3).length/angles.length;
  assert.ok(central>.58&&central<.77,`central fraction ${central}`);
  assert.ok(angles.some(a=>a>4)&&angles.some(a=>a< -4));
  assert.ok(Math.abs(rotated.pieces.reduce((sum,p)=>sum+area(p.nominal),0)-base.width*base.height)<.1);
  assert.ok(exportSvg(rotated).includes('geometryVersion&quot;:8'));
  assert.equal(validateSettings({}).knobRotation,0);
  assert.throws(()=>validateSettings({...defaults,knobRotation:45.1}));
});

test('knob rotation works with shifted beta, multi-knob, Voronoi and curved seams',()=>{
  for(const overrides of [
    {geometry:'h4' as const}, {geometry:'h2' as const,variationBeta:true},
    {geometry:'voronoi' as const,jitter:.2}, {geometry:'rectangular' as const,curvatureEnabled:true,seamCurvature:1},
  ]) {
    const pattern=generate({...defaults,...overrides,tabStyle:'jigsaw',count:16,knobOffsetX:2,knobOffsetY:2,knobOffsetCenter:3,knobRotation:10});
    assert.ok(pattern.pieces.every(p=>isSimple(p.nominal)));
    assert.ok(Math.abs(pattern.pieces.reduce((n,p)=>n+area(p.nominal),0)-pattern.settings.width*pattern.settings.height)<.1);
    if(overrides.variationBeta)assert.ok(pattern.edges.some(e=>e.connectors?.some(c=>Math.abs(c.rotationDegrees||0)>.01)));
  }
});


test('independent distribution peaks and widths change the generated variations',()=>{
  const base={...defaults,width:200,height:200,geometry:'rectangular' as const,gridMode:'manual' as const,rows:10,columns:10,tabStyle:'jigsaw' as const,tabSize:2,clearance:0};
  const original=generate(base);
  function movements(axis:'x'|'y'|'center'|'rotation',overrides:Partial<typeof base>) {
    const pattern=generate({...base,...overrides}),values:number[]=[];
    for(let i=0;i<pattern.edges.length;i++) {
      const edge=pattern.edges[i],old=original.edges[i];if(edge.cells.length!==2)continue;
      const dx=edge.b[0]-edge.a[0],dy=edge.b[1]-edge.a[1],len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len;
      if(axis==='x'&&Math.abs(ux)<.9||axis==='y'&&Math.abs(uy)<.9)continue;
      const a=old.points[1],b=old.points[old.points.length-2],c=edge.points[1],d=edge.points[edge.points.length-2];
      if(axis==='rotation'){const x=b[0]-a[0],y=b[1]-a[1],rx=d[0]-c[0],ry=d[1]-c[1];values.push(Math.atan2(x*ry-y*rx,x*rx+y*ry)*180/Math.PI);continue;}
      const x=c[0]-a[0],y=c[1]-a[1];
      if(axis==='x') values.push(x);
      else if(axis==='y') values.push(y);
      else {const first=pattern.pieces[edge.cells[0]].center,side=Math.sign(dx*(first[1]-edge.a[1])-dy*(first[0]-edge.a[0]));values.push((-uy*x+ux*y)*side);}
    }
    return values;
  }
  const cases=[
    ['x',{knobOffsetX:2,knobXMean:50,knobXSpread:10}],
    ['y',{knobOffsetY:2,knobYMean:50,knobYSpread:10}],
    ['center',{knobOffsetCenter:2,knobCenterMean:50,knobCenterSpread:10}],
    ['rotation',{knobRotation:8,knobRotationMean:50,knobRotationSpread:10}],
  ] as const;
  for(const [axis,settings] of cases) {
    const values=movements(axis,settings),mean=values.reduce((a,b)=>a+b,0)/values.length;
    assert.ok(mean>(axis==='rotation'?2:.5),`${axis} peak moves toward positive direction: ${mean}`);
  }
  const narrow=movements('x',{knobOffsetX:2,knobXSpread:8}),wide=movements('x',{knobOffsetX:2,knobXSpread:60});
  const deviation=(values:number[])=>Math.sqrt(values.reduce((a,b)=>a+b*b,0)/values.length);
  assert.ok(deviation(wide)>deviation(narrow)*2);
  assert.throws(()=>validateSettings({...defaults,knobXSpread:0}));
  assert.throws(()=>validateSettings({...defaults,knobRotationMean:101}));
});


test('45 degree rotation remains bounded and preserves valid shared pieces',()=>{
  for(const geometry of ['rectangular','h4','h2','voronoi'] as const) {
    for(const seed of ['wide-1','wide-2','wide-3']) {
      const p=generate({...defaults,seed,geometry,tabStyle:'jigsaw',count:16,knobRotation:45,knobRotationMean:80,knobRotationSpread:10});
      assert.ok(p.pieces.every(piece=>isSimple(piece.nominal)));
      assert.ok(Math.abs(p.pieces.reduce((n,piece)=>n+area(piece.nominal),0)-p.settings.width*p.settings.height)<.1);
    }
  }
  const p=generate({...defaults,geometry:'h2',variationBeta:true,count:16,knobRotation:45,knobRotationMean:80,knobRotationSpread:10});
  const angles=p.edges.flatMap(e=>(e.connectors||[]).map(c=>c.rotationDegrees||0));
  assert.ok(angles.some(a=>a>10),'the increased range is usable');
  assert.ok(angles.every(a=>Math.abs(a)<=45));
});
