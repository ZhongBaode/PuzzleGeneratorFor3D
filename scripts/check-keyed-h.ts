// Run with node --import tsx scripts/check-keyed-h.ts
import { smoothCount } from '../src/smooth-h';
import { keyCount } from '../src/keyed-h';
import { samplePair } from './h-samples';
import { area, booleanPaths, type Point } from '../src/geometry';

// Rasterize the socket material at 0.01 mm resolution. Center the seam at
// the origin, with the knob facing +Y. Short-circuit on the first collision.
function socketGrid(path:Point[]) {
  const result = [path.map(([x,y])=>({X:Math.round(x*1e5),Y:Math.round(y*1e5)}))];
  const mask = new Uint8Array(2000*1400);
  for(const poly of result) {
    const lines = Array.from({length:1400},()=>[] as number[]);
    poly.forEach((p,i)=>{
      const q = poly[(i+1)%poly.length];
      const start = Math.ceil(Math.min(p.Y,q.Y)/1000), end = Math.ceil(Math.max(p.Y,q.Y)/1000);
      for(let y=start; y<end; y++) lines[y+600]?.push(Math.max(0,Math.min(2000,1000+Math.ceil((p.X+(y*1000-p.Y)*(q.X-p.X)/(q.Y-p.Y))/1000))));
    });
    lines.forEach((line,y)=>{
      line.sort((a,b)=>a-b);
      for(let i=0;i<line.length;i+=2) mask.fill(1,2000*y+line[i],2000*y+line[i+1]);
    });
  }
  return mask;
}

function rotatedKnob(path:Point[],angle:number) {
  const cos=Math.cos(angle*Math.PI/180), sin=Math.sin(angle*Math.PI/180);
  const samples:number[]=[];
  for(let i=1;i<=path.length;i++) {
    const [x,y]=path[i-1],next=path[i%path.length],dx=next[0]-x,dy=next[1]-y;
    if(y < -5 || next[1] < -5)continue;
    const n=Math.ceil(Math.hypot(dx,dy)/.08);
    for(let j=0;j<n;j++){
      const u=x+dx*j/n,v=y+dy*j/n;
      samples.push(1000+Math.round((u*cos-v*sin)*100)+2000*(600+Math.round((u*sin+v*cos)*100)));
    }
  }
  // Check points across the entire seam before filling in between.
  const ordered:number[]=[];
  for(let i=0;i<17;i++)for(let j=i;j<samples.length;j+=17)ordered.push(samples[j]);
  return new Int32Array(ordered);
}

function screen(geometry:'smoothH'|'keyedH'|'h2',gap:number,fine=false) {
  const count = geometry==='smoothH' ? smoothCount : keyCount;
  const step = fine ? 5 : 10, degrees = fine ? .5 : 1;
  const angleLimit = geometry==='smoothH' ? 10 : 6;
  const pairs = Array.from({length:count},(_,i)=>samplePair(i,gap,geometry)
    .map(poly=>poly.map(([x,y]):Point=>[7.5-y,x-24])));
  const rotated = pairs.map(([knob])=>Array.from({length:2*angleLimit/degrees+1},(_,i)=>rotatedKnob(knob,i*degrees-angleLimit)));
  const withdrawals = [0];
  for(let y=step;y<=30;y+=step) withdrawals.push(-y/100);
  for(let y=step;y<=200;y+=step) withdrawals.push(y/100);
  const counts=withdrawals.map(()=>0);
  let correct=0;
  for(let j=0;j<pairs.length;j++){
    const socket=pairs[j][1],mask=socketGrid(socket);
    for(let i=0;i<pairs.length;i++) {
      if(i===j){
        if(!booleanPaths([pairs[i][0]],[socket],'intersection').length) correct++;
        continue;
      }
      search:for(const [index,withdrawal] of withdrawals.entries()) {
        const row=-Math.round(withdrawal*100)*2000;
        for(const [a,positions] of rotated[i].entries()) {
          shift:for(let dx=-150;dx<=150;dx+=step) {
            for(let k=0;k<positions.length;k++)if(mask[positions[k]+row+dx])continue shift;
            // Confirm survivors with an exact polygon intersection.
            const angle=(a*degrees-angleLimit)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
            const moved=pairs[i][0].map(([x,y]):Point=>[x*c-y*s+dx/100,x*s+y*c-withdrawal]);
            if(booleanPaths([moved],[socket],'intersection').some(p=>Math.abs(area(p))>1e-6))continue;
            if(fine) console.log({knob:i,socket:j,withdrawal,angle:a*degrees-angleLimit,dx:dx/100});
            for(let n=index;n<counts.length;n++) counts[n]++;
            break search;
          }
        }
      }
    }
  }
  console.log({geometry,gap,correct,total:pairs.length*(pairs.length-1),stepMm:step/100,degrees,wrong:counts.at(-1)});
  if(correct!==count || geometry!=='h2' && (geometry!=='smoothH' || gap<=.2) && counts.at(-1)! >= .01*count*(count-1))
    throw Error('Connector screen failed');
}
if (process.argv.includes('--fine')) {
  for (const gap of [.2,.15]) screen('smoothH',gap,true);
}
else if (process.argv.includes('--smooth')) {
  for (const gap of [.1,.12,.14,.15,.16,.18,.2,.25,.3]) screen('smoothH',gap);
} else {
  for (const gap of [.1,.15,.2,.3]) screen('keyedH',gap);
  screen('h2',.2);
}
