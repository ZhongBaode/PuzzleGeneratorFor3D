// node --import tsx scripts/print-keyed-h.ts [--smooth]
import { mkdirSync, writeFileSync } from 'node:fs';
import { engraving, testPlate } from '../src/tolerance-test';
import { type Point } from '../src/geometry';
import { samplePair } from './h-samples';

const smooth = process.argv.includes('--smooth');
const dir = smooth ? 'artifacts/smooth-h' : 'artifacts/keyed-h';
const gaps = smooth ? [.1,.12,.14,.16,.18,.2] : [.05,.1,.15,.2];
mkdirSync(dir,{recursive:true});
const nozzle = .4, thickness = 3;
// Include similar pairs as well as different head sizes.
const challenge = smooth ? [1,3,11,14,20,21,22,23,26,27,43,46,52,54,68,78,86,100] : [8,9,16,23,29,40].flatMap(i=>[3*i,3*i+1,3*i+2]);

function plate(gap?:number) {
  const trial = smooth ? [11,23,32] : [24,49,122];
  const ids = gap ? challenge : gaps.flatMap(()=>trial);
  const rows = ids.length/3;
  const layout = ids.map((keyIndex,i)=>({
    x:128-61-28+(i%3)*61, y:128-rows*10+Math.floor(i/3)*20,
    clearance:gap ?? gaps[Math.floor(i/3)], keyIndex
  }));
  const bytes=testPlate({min:gap??gaps[0],max:gap??.2,step:smooth?.02:.05,nozzle},layout,(clearance,i)=>
    samplePair(ids[i],clearance,smooth?'smoothH':'keyedH').map((outline,side)=>{
      const center = side ? 38.5 : 11.5;
      const text = gap ? String(i+1).padStart(2,'0') : clearance.toFixed(2);
      const marks=engraving(text,center+(gap?3.1:0),nozzle);
      if(!gap) for(let j=0;j<=i%3;j++){
        const x=center-(i%3)*1.5+j*3-.6;
        marks.push([[x,12.4],[x+1.2,12.4],[x+1.2,13.6],[x,13.6]]);
      }
      const shift=(poly:Point[])=>poly.map(([x,y]):Point=>[x+side*8,y]);
      return {outline:shift(outline),marks:marks.map(shift)};
    }),thickness);
  const filename=gap ? `challenge-${gap.toFixed(2)}mm` : 'fit-trial';
  writeFileSync(`${dir}/${filename}.3mf`,bytes);
}
plate();
for (const gap of gaps) plate(gap);
