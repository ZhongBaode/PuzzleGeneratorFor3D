import { area, booleanPaths, type Pattern, type Point } from './geometry';

export type Progress = (message:string,completed:number,total:number)=>void;
const box=(p:Point[])=>({x:Math.min(...p.map(v=>v[0])),y:Math.min(...p.map(v=>v[1])),xx:Math.max(...p.map(v=>v[0])),yy:Math.max(...p.map(v=>v[1]))});
const overlaps=(a:ReturnType<typeof box>,b:ReturnType<typeof box>)=>a.x<b.xx&&b.x<a.xx&&a.y<b.yy&&b.y<a.yy;
function inside(p:Point,paths:Point[][]) {
  let winding=0;
  for(const path of paths) {
    let hit=false;
    for(let i=0,j=path.length-1;i<path.length;j=i++) {
      const a=path[i],b=path[j];
      if(Math.abs((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))<1e-7&&p[0]>=Math.min(a[0],b[0])-1e-8&&p[0]<=Math.max(a[0],b[0])+1e-8&&p[1]>=Math.min(a[1],b[1])-1e-8&&p[1]<=Math.max(a[1],b[1])+1e-8)return true;
      if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) hit=!hit;
    }
    if(hit) winding+=area(path)>0?1:-1;
  }
  return winding!==0;
}

// A deliberately conservative geometric screen, not a printer-fit certificate.
// Colors are ignored. Pieces with >3% area difference are visibly/loosely wrong
// and are not classified as interchangeable. All size-compatible candidates are
// checked; there is no nearest-neighbor/top-K truncation.
export function checkWrongFits(p:Pattern,progress?:Progress,budgetMs=20000):NonNullable<Pattern['fitCheck']> {
  const started=performance.now(),pieces=p.pieces,boxes=pieces.map(v=>box(v.outline));
  const areas=pieces.map(v=>Math.abs(area(v.outline))),alternatives:Record<number,number[]>={};
  let checked=0,complete=true;
  const tolerance=Math.max(.0002,p.settings.width*p.settings.height*1e-10);
  const gap=p.settings.clearance/2,offsets=[0,-gap,gap];
  outer:for(let i=0;i<pieces.length;i++) {
    if(performance.now()-started>budgetMs){complete=false;break;}
    progress?.('Checking plausible wrong-piece fits',i,pieces.length);
    const b=boxes[i],pad=p.settings.clearance+.02;
    const frame:Point[]=[[Math.max(0,b.x-pad),Math.max(0,b.y-pad)],[Math.min(p.settings.width,b.xx+pad),Math.max(0,b.y-pad)],[Math.min(p.settings.width,b.xx+pad),Math.min(p.settings.height,b.yy+pad)],[Math.max(0,b.x-pad),Math.min(p.settings.height,b.yy+pad)]];
    const frameBox=box(frame);
    const neighbors=pieces.filter((_,j)=>j!==i&&overlaps(frameBox,boxes[j]));
    const slot=booleanPaths([frame],neighbors.map(v=>v.outline),'difference');
    const slotBox=box(slot.flat()),target=pieces[i];
    alternatives[i]=[];
    candidate:for(let j=0;j<pieces.length;j++) {
      if(i===j||Math.abs(areas[j]/areas[i]-1)>.03)continue;
      if(performance.now()-started>budgetMs){complete=false;break outer;}
      checked++;
      const source=pieces[j];
      const angle=(poly:Point[])=>{let best=0,result=0;for(let k=0;k<poly.length;k++){const a=poly[k],b=poly[(k+1)%poly.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l>best){best=l;result=Math.atan2(b[1]-a[1],b[0]-a[0]);}}return result;};
      const aligned=angle(target.base)-angle(source.base);
      const angles=[0,Math.PI/2,Math.PI,Math.PI*1.5,aligned,aligned+Math.PI];
      for(const theta of angles) {
        const cos=Math.cos(theta),sin=Math.sin(theta),rotated=source.outline.map(([x,y]):Point=>[cos*(x-source.center[0])-sin*(y-source.center[1]),sin*(x-source.center[0])+cos*(y-source.center[1])]);
        const rb=box(rotated);
        if(rb.xx-rb.x>slotBox.xx-slotBox.x+.001||rb.yy-rb.y>slotBox.yy-slotBox.y+.001)continue;
        const anchors:Point[]=[target.center,[(b.x+b.xx-rb.x-rb.xx)/2,(b.y+b.yy-rb.y-rb.yy)/2]];
        for(const anchor of anchors) for(const dx of offsets) for(const dy of offsets) {
          const shifted=rotated.map(([x,y]):Point=>[x+anchor[0]+dx,y+anchor[1]+dy]);
          const sb=box(shifted);
          if(sb.x<slotBox.x-.001||sb.y<slotBox.y-.001||sb.xx>slotBox.xx+.001||sb.yy>slotBox.yy+.001)continue;
          let possible=true;
          for(let k=0;k<24;k++)if(!inside(shifted[Math.floor(k*shifted.length/24)],slot)){possible=false;break;}
          if(!possible)continue;
          const outside=booleanPaths([shifted],slot,'difference').reduce((sum,path)=>sum+Math.abs(area(path)),0);
          if(outside<=tolerance) {
            alternatives[i].push(j);
            if(alternatives[i].length>=4)break candidate;
            continue candidate;
          }
        }
      }
    }
  }
  const affected=pieces.filter(v=>(alternatives[v.id]?.length||0)>3).map(v=>v.id);
  if(!complete) for(const piece of pieces)if(!alternatives[piece.id]) affected.push(piece.id);
  progress?.(complete?'Wrong-fit check complete':'Wrong-fit check reached its time limit',Object.keys(alternatives).length,pieces.length);
  return {passed:complete&&!affected.length,complete,checked,affected,alternatives,maxInterchangeable:Math.max(1,...Object.values(alternatives).map(v=>v.length+1)),attempts:1};
}

export function requireFitCheck(p:Pattern) {
  if(p.settings.variationBeta && !p.fitCheck?.passed)throw new Error('Beta wrong-fit check has not passed. Generate a checked preview, increase variation strength, change seed, or turn off the beta.');
}
