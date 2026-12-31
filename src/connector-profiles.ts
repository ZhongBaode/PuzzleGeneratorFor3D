import { isSimple, type Point } from './geometry';
import type { Settings } from './settings';
export type KnobFamily='long'|'round'|'comma';
export type Segment={kind:'line';to:Point}|{kind:'cubic';c1:Point;c2:Point;to:Point};
export interface ConnectorProfile {id:string;family:KnobFamily;name:string;start:Point;segments:Segment[];neck:number;depthScale?:number}
export interface CustomConnector {id:string;name:string;baseId:string;width:number;offset:number;neckWidth:number;neckHeight:number;neckRoundness:number;height?:number;freeform?:{start:Point;segments:Segment[];neck:number;depthScale?:number}}
export const customDefaults={width:1,offset:0,neckWidth:1,neckHeight:1,neckRoundness:1,height:1};
const C=(c1:Point,c2:Point,to:Point):Segment=>({kind:'cubic',c1,c2,to});
const L=(to:Point):Segment=>({kind:'line',to});
function base(family:Exclude<KnobFamily,'comma'>):ConnectorProfile {
  if(family==='long')return {id:'long-smooth',family,name:'Long · smooth',start:[-1.2,0],neck:.56,segments:[
    C([-.75,0],[-.3,0],[-.3,.14]),C([-.3,.26],[-.58,.27],[-.58,.48]),C([-.58,.70],[-.60,.94],[-.36,1.06]),
    C([-.15,1.18],[.18,1.15],[.35,1.04]),C([.58,.92],[.60,.67],[.58,.48]),C([.58,.27],[.3,.26],[.3,.14]),C([.3,0],[.75,0],[1.2,0])
  ]};
  return {id:'round-smooth',family,name:'Short/round · smooth',start:[-1.3,0],neck:.74,segments:[
    C([-.9,0],[-.38,0],[-.38,.13]),C([-.38,.25],[-.92,.26],[-.92,.52]),C([-.92,.75],[-.70,.94],[-.42,.97]),
    C([-.10,1.04],[.30,1.03],[.53,.94]),C([.86,.82],[.96,.61],[.90,.43]),C([.82,.24],[.38,.25],[.38,.13]),C([.38,0],[.90,0],[1.3,0])
  ]};
}
function make(f:KnobFamily,variant:number):ConnectorProfile {
  let p=base(f==='comma'?(variant%2?'round':'long'):f); const s=p.segments;
  if(f!=='comma') {
    if(variant===1){p.id=`${f}-flat-crown`;p.name=`${f==='long'?'Long':'Short/round'} · flat crown`;s[3]=L(s[3].to);}
    if(variant===2){p.id=`${f}-right-diagonal`;p.name=`${f==='long'?'Long':'Short/round'} · right diagonal`;s[4]=L(s[4].to);}
    if(variant===3){p.id=`${f}-left-diagonal`;p.name=`${f==='long'?'Long':'Short/round'} · left diagonal`;s[2]=L(s[2].to);}
    if(variant===4){p.id=`${f}-flat-sides`;p.name=`${f==='long'?'Long':'Short/round'} · ${f==='long'?'straight stems':'flat shoulders'}`;if(f==='long'){s[2]=L([-.58,1.04]);s[3]=C([-.22,1.20],[.22,1.20],[.58,1.04]);s[4]=L([.58,.48]);}else{s[2]=L(s[2].to);s[4]=L(s[4].to);}}
  } else {
    p.family='comma';p.id=['comma-smooth','comma-inner-flat','comma-reversed','comma-outer-flat','comma-compact'][variant];
    p.name=['Offset · long left','Offset · round right','Offset · long right','Offset · round left','Offset · soft long'][variant];
    p=deformProfile(p,{...customDefaults,offset:[-.07,.06,.07,-.06,.035][variant],neckRoundness:variant===4?1.08:1});
  }
  if(f==='long') {
    const tall=([x,y]:Point):Point=>[x,y*1.5];
    p.start=tall(p.start);p.segments=p.segments.map(v=>v.kind==='line'?L(tall(v.to)):C(tall(v.c1),tall(v.c2),tall(v.to)));
  }
  // Match actual head width/depth across families. Long is only slightly more
  // slender than round; neither family changes the physical depth control.
  const points=flattenProfile(p,.001).points,head=points.filter(v=>v[1]>=.35);
  const span=Math.max(...head.map(v=>v[0]))-Math.min(...head.map(v=>v[0]));
  const factor=(f==='long'?1.10:f==='round'?1.20:1.15)/span;
  const scale=([x,y]:Point):Point=>[x*factor,y];
  p.start=scale(p.start);p.segments=p.segments.map(v=>v.kind==='line'?L(scale(v.to)):C(scale(v.c1),scale(v.c2),scale(v.to)));p.neck*=factor;
  return p;
}
export const connectorProfiles:ConnectorProfile[]=(['long','round','comma'] as const).flatMap(f=>Array.from({length:5},(_,v)=>make(f,v)));
export const knobFamilies:{id:KnobFamily;name:string;enabled:'knobLong'|'knobRound'|'knobComma';weight:'weightLong'|'weightRound'|'weightComma'}[]=[
  {id:'long',name:'Long',enabled:'knobLong',weight:'weightLong'}, {id:'round',name:'Short / round',enabled:'knobRound',weight:'weightRound'}, {id:'comma',name:'Slightly off-center',enabled:'knobComma',weight:'weightComma'}
];

export function profilePath(p:ConnectorProfile) {
  const points=flattenProfile(p,.001).points;return points.map(([x,y],i)=>`${i?'L':'M'}${x} ${y}`).join(' ');
}

export function deformProfile(profile:ConnectorProfile,params:typeof customDefaults):ConnectorProfile {
  const depth=Math.max(...profile.segments.flatMap(s=>s.kind==='line'?[s.to[1]]:[s.c1[1],s.c2[1],s.to[1]]));
  const point=([x,y]:Point):Point=>{
    const neck=Math.exp(-Math.pow(y/(depth*.32),2))*Math.max(0,1-Math.pow(Math.abs(x)/(depth*1.15),4));
    return [(x*(1+(params.neckWidth-1)*neck)+params.offset*depth*neck)*params.width,Math.max(0,y*(1+(params.neckHeight-1)*neck)*params.height)];
  };
  let start=profile.start;
  const segments=profile.segments.map((s,i):Segment=>{
    const from=start;start=s.to;
    if(s.kind==='line')return L(point(s.to));
    const round=i<2||i>=profile.segments.length-2?params.neckRoundness:1;
    const bend=(p:Point,t:number):Point=>{const q:Point=[from[0]+(s.to[0]-from[0])*t,from[1]+(s.to[1]-from[1])*t];return point([q[0]+(p[0]-q[0])*round,q[1]+(p[1]-q[1])*round]);};
    return C(bend(s.c1,1/3),bend(s.c2,2/3),point(s.to));
  });
  return {...profile,start:point(profile.start),segments,neck:profile.neck*params.width*Math.min(1,params.neckWidth)*.98};
}
export function getProfiles(s:Pick<Settings,'customProfiles'>):ConnectorProfile[] {
  return [...connectorProfiles,...(s.customProfiles||[]).map(c=>{
    const p={...deformProfile(c.freeform ? {...connectorProfiles.find(p=>p.id===c.baseId)!,...c.freeform} : connectorProfiles.find(p=>p.id===c.baseId)!,{...customDefaults,...c}),id:c.id,name:c.name,depthScale:c.height||1};
    if(c.freeform){
      const shape=flattenProfile(p,.001), pts=shape.points;let width=Infinity;
      for(let y=.05;y<=.35;y+=.025){const intersections:number[]=[];for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];if((a[1]<=y&&b[1]>y)||(b[1]<=y&&a[1]>y))intersections.push(a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]));}intersections.sort((a,b)=>a-b);if(intersections.length!==2){width=0;break;}width=Math.min(width,intersections[1]-intersections[0]);}
      p.neck=Math.min(p.neck,width*shape.depth*.9);
    }
    return p;
  })];
}
export function validateCustomProfiles(value:unknown):CustomConnector[] {
  if(!Array.isArray(value)||value.length>50)throw new Error('Use at most 50 custom connectors.');
  const ids=new Set<string>();
  return value.map(c=>{
    if(!c||typeof c.id!=='string'||!/^custom-[a-z0-9-]{1,80}$/i.test(c.id)||ids.has(c.id)||typeof c.name!=='string'||!c.name.trim()||c.name.length>80||/[\x00-\x1f]/.test(c.name)||!connectorProfiles.some(p=>p.id===c.baseId))throw new Error('Invalid custom connector name, ID or base profile.');
    ids.add(c.id);
    c={height:1,...c};
    for(const [key,min,max] of [['height',.5,2],['width',.8,1.2],['offset',-.15,.15],['neckWidth',.7,1.3],['neckHeight',.75,1.25],['neckRoundness',.65,1.35]] as const)
      if(typeof c[key]!=='number'||!Number.isFinite(c[key])||c[key]<min||c[key]>max)throw new Error(`Custom connector ${key} must be between ${min} and ${max}.`);
    if(c.freeform){
      const f=c.freeform,point=(p:unknown)=>Array.isArray(p)&&p.length===2&&p.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=4)&&p[1]>=0;
      if(!point(f.start)||!Array.isArray(f.segments)||f.segments.length<2||f.segments.length>30||typeof f.neck!=='number'||f.neck<=0||f.neck>2||f.segments.some((s:Segment)=>!s||!point(s.to)||(s.kind!=='line'&&s.kind!=='cubic')||(s.kind==='cubic'&&(!point(s.c1)||!point(s.c2))))||Math.abs(f.start[1])>1e-8||Math.abs(f.segments.at(-1).to[1])>1e-8)throw new Error('Invalid free-form connector points.');
      const candidate={...connectorProfiles.find(p=>p.id===c.baseId)!,...f};
      const outline=flattenProfile(candidate,.001);if(!(outline.depth>1e-4)||!isSimple(outline.points))throw new Error('Free-form connector must have positive height and a non-crossing outline.');
    }
    return {id:c.id,name:c.name.trim(),baseId:c.baseId,width:c.width,height:c.height,offset:c.offset,neckWidth:c.neckWidth,neckHeight:c.neckHeight,neckRoundness:c.neckRoundness,...(c.freeform?{freeform:c.freeform}:{})};
  });
}
export function flattenProfile(p:ConnectorProfile,tolerance:number) {
  const points:Point[]=[p.start],flats:[Point,Point][]=[],hull:Point[]=[p.start];
  const mid=(a:Point,b:Point):Point=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  function flatten(a:Point,b:Point,c:Point,d:Point,depth=0) {
    const length=Math.hypot(d[0]-a[0],d[1]-a[1]);
    const distance=(v:Point)=>Math.abs((d[0]-a[0])*(v[1]-a[1])-(d[1]-a[1])*(v[0]-a[0]))/(length||1);
    if(Math.max(distance(b),distance(c))<=tolerance||depth>=12){points.push(d);return;}
    const ab=mid(a,b),bc=mid(b,c),cd=mid(c,d),abc=mid(ab,bc),bcd=mid(bc,cd),m=mid(abc,bcd);
    flatten(a,ab,abc,m,depth+1);flatten(m,bcd,cd,d,depth+1);
  }
  for(const s of p.segments){const a=points.at(-1)!;if(s.kind==='line'){flats.push([a,s.to]);points.push(s.to);hull.push(s.to);}else{flatten(a,s.c1,s.c2,s.to);hull.push(s.c1,s.c2,s.to);}}
  // Normalize to actual unit depth, rather than each variant's control-box height.
  const depth=Math.max(...points.map(p=>p[1]));
  const unit=([x,y]:Point):Point=>[x/depth,y/depth];
  return {depth,points:points.map(unit),flats:flats.map(([a,b]):[Point,Point]=>[unit(a),unit(b)]),hull:hull.map(unit),neck:p.neck/depth};
}
