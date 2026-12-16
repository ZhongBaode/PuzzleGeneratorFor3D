import { seededRandom, type Edge, type Point } from './geometry';
import type { PieceFamily, Settings } from './settings';

// Assign the whole graph before drawing profiles. An edge contributes one
// outgoing side to one cell and an incoming side to its neighbor, never two
// independently sampled and potentially incompatible choices.
export function connectorSigns(edges:Edge[],centers:Point[],kinds:PieceFamily[]|undefined,s:Settings,columns:number) {
  const internal=edges.filter(e=>e.cells.length===2),random=seededRandom(`${s.seed}:polarities`);
  const outgoing=internal.map(()=>random()<.5),fixed=internal.map(e=>e.cells.some(id=>kinds?.[id]==='h4'));
  const incident=centers.map(()=>[] as number[]);
  internal.forEach((e,i)=>{for(const id of e.cells)incident[id].push(i);});
  const cross=(a:Point,b:Point,c:Point)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  for(let i=0;i<internal.length;i++)if(fixed[i]) {
    const e=internal[i],id=e.cells.find(id=>kinds?.[id]==='h4')!;
    const vertical=Math.abs(e.a[1]-e.b[1])>Math.abs(e.a[0]-e.b[0]);
    const out=vertical===((Math.floor(id/columns)+id%columns)%2===0);
    outgoing[i]=e.cells[0]===id?out:!out;
  }
  const targets=incident.map((list,id)=>{
    let target=list.reduce(sum=>sum+(random()<.5?1:0),0);
    if(kinds?.[id]==='h2'&&random()<.45)target=Math.round(list.length/2);
    return target;
  });
  function cost(id:number) {
    const outs=incident[id].filter(i=>outgoing[i]===(internal[i].cells[0]===id)),target=targets[id];
    let c=(outs.length-target)**2;
    if(kinds?.[id]==='h2'&&outs.length===2) {
      const vec=outs.map(i=>{const e=internal[i],x=(e.a[0]+e.b[0])/2-centers[id][0],y=(e.a[1]+e.b[1])/2-centers[id][1],l=Math.hypot(x,y);return [x/l,y/l];});
      if(vec[0][0]*vec[1][0]+vec[0][1]*vec[1][1]>-.5)c+=.35;
    }
    return c;
  }
  for(let pass=0;pass<6;pass++)for(let j=0;j<internal.length;j++) {
    const i=Math.floor(random()*internal.length);if(fixed[i])continue;
    const [a,b]=internal[i].cells,before=cost(a)+cost(b);outgoing[i]=!outgoing[i];
    if(cost(a)+cost(b)>before)outgoing[i]=!outgoing[i];
  }
  return new Map(internal.map((e,i)=>[e.id,(outgoing[i]?-1:1)*(cross(e.a,e.b,centers[e.cells[0]])>0?1:-1)]));
}
