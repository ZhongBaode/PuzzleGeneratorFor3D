import { getProfiles, deformProfile, customDefaults, flattenProfile, knobFamilies, type ConnectorProfile, type KnobFamily } from './connector-profiles';
import { seededRandom, type Edge, type Point } from './geometry';
import type { Settings } from './settings';
export interface ConnectorInstance {id:string;family:KnobFamily;requestedId:string;depth:number;width:number;skew:number;position:number;rotationDegrees?:number;neckWidth?:number;neckRadius?:number;neckHeight?:number;neckMm?:number}
const cached=new Map<string,ReturnType<typeof flattenProfile>>();
function shape(p:ConnectorProfile,tolerance=.001) {
  const key=`${p.id}:${tolerance}:${JSON.stringify(p.segments)}:${p.neck}`;if(!cached.has(key)){if(cached.size>200)cached.delete(cached.keys().next().value!);cached.set(key,flattenProfile(p,tolerance));}return cached.get(key)!;
}
const cross=(a:Point,b:Point,c:Point)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
export function placeConnector(edge:Edge,centers:Point[],s:Settings,attempt:number,index:number,sign:number,requested:number) {
  const random=seededRandom(`${s.seed}:profile:${attempt}:${edge.id}:${index}`),available=getProfiles(s).filter(p=>!s.disabledVariants.includes(p.id)),enabled=knobFamilies.filter(f=>s[f.enabled]&&s[f.weight]>0&&available.some(p=>p.family===f.id));
  if(!enabled.length)return undefined;
  let pick=random()*enabled.reduce((sum,f)=>sum+s[f.weight],0),family=enabled[0];
  for(const f of enabled){pick-=s[f.weight];if(pick<=0){family=f;break;}}
  const choices=available.filter(p=>p.family===family.id),first=choices[Math.floor(random()*choices.length)];
  const remaining=available.filter(p=>p.id!==first.id&&enabled.some(f=>f.id===p.family));
  for(let i=remaining.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[remaining[i],remaining[j]]=[remaining[j],remaining[i]];}
  const length=Math.hypot(edge.b[0]-edge.a[0],edge.b[1]-edge.a[1]),u:Point=[(edge.b[0]-edge.a[0])/length,(edge.b[1]-edge.a[1])/length],n:Point=[-u[1]*sign,u[0]*sign];
  const amount=s.variationStrength/100,width=1+(random()-.5)*.20*amount,skew=(random()-.5)*.24*amount;
  const positions=[.5+(random()-.5)*.14*amount,.5];
  const desired=s.randomTabs?requested:requested*(1+(random()-.5)*.22*amount);
  const nr=seededRandom(`${s.seed}:neck:${attempt}:${edge.id}:${index}`),between=(a:number,b:number)=>a+nr()*(b-a);
  const neck={...customDefaults,neckWidth:s.randomNecks?between(s.neckWidthMin,s.neckWidthMax):1,neckHeight:s.randomNecks?between(s.neckHeightMin,s.neckHeightMax):1,neckRoundness:s.randomNecks?between(s.neckRadiusMin,s.neckRadiusMax):1};
  const at=(p:Point,size:number,t:number):Point=>[edge.a[0]+(edge.b[0]-edge.a[0])*t+size*(u[0]*(p[0]+skew*p[1])*width+n[0]*p[1]),edge.a[1]+(edge.b[1]-edge.a[1])*t+size*(u[1]*(p[0]+skew*p[1])*width+n[1]*p[1])];
  function fits(points:Point[]) {
    return points.every(p=>edge.cells.some(id=>{
      const tri=[edge.a,edge.b,centers[id]],orientation=Math.sign(cross(edge.a,edge.b,centers[id]));
      return tri.every((a,i)=>cross(a,tri[(i+1)%3],p)*orientation>=-1e-8);
    }));
  }
  for(const profile of [first,...remaining])for(const position of positions) {
    const modified=s.randomNecks?deformProfile(profile,neck):profile;
    const normalized=s.randomNecks?flattenProfile(modified,.001):shape(modified);
    const target=s.randomTabs ? Math.min(s.tabMax,desired*(profile.depthScale||1)) : desired*(profile.depthScale||1);
    let lo=0,hi=target;
    for(let i=0;i<26;i++){const mid=(lo+hi)/2;if(fits(normalized.hull.map(p=>at(p,mid,position))))lo=mid;else hi=mid;}
    const depth=fits(normalized.hull.map(p=>at(p,target,position)))?target:lo*.96;
    const minimum=Math.max(.65,(s.clearance+.5)/(normalized.neck*width));
    if(depth<minimum||s.randomTabs&&depth<s.tabMin-1e-5)continue;
    const fine=depth>5?(s.randomNecks?flattenProfile(modified,.005/depth):shape(modified,.005/depth)):normalized;
    const path=fine.points.map(p=>at(p,depth,position));
    const flats=fine.flats.map(([a,b]):[Point,Point]=>[at(a,depth,position),at(b,depth,position)]);
    if(!fits(fine.hull.map(p=>at(p,depth,position))))continue;
    return {points:[edge.a,...path,edge.b],flats,instance:{id:profile.id,family:profile.family,requestedId:first.id,depth,width,skew,position,neckWidth:neck.neckWidth,neckRadius:neck.neckRoundness,neckHeight:neck.neckHeight,neckMm:normalized.neck*width*depth-s.clearance} satisfies ConnectorInstance};
  }
  return undefined;
}
