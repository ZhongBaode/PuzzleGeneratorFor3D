import { flattenProfile, type Segment } from './connector-profiles';
import type { Point } from './geometry';

// Coordinates in mm at a 15 mm pitch, viewed with the knob facing +Y.
// Equal sums keep one shoulder pattern from nesting inside another.
const waves:number[][] = [[0,0,0]];
for(const left of [-1.1,0,1.1]) for(const right of [-1.1,0,1.1]) {
  if(left!==right) waves.push([left,-left-right,right]);
}
const shoulders = waves.flatMap(left=>waves.map(right=>[...left,...right]));
// A shorter head is wider. Long heads flare earlier from a wider neck
// so pulling back to clear the tip also blocks the neck.
const heads = [
  { depth: 2.75, radius: 2.25, neck: 1.85 },
  { depth: 3.55, radius: 1.89, neck: 1.93 },
  { depth: 4.35, radius: 1.56, neck: 1.97 },
];
export const keyCount = shoulders.length * heads.length;

export function keyedProfile(index: number, scale = 1) {
  const [a,b,c,d,e,f] = shoulders[Math.floor(index / heads.length)];
  const { depth, radius: r, neck } = heads[index % heads.length];
  const n = neck/2, h = 1.65 - (index % heads.length) * .11;
  const segments: Segment[] = [];
  const curve = (c1:Point, c2:Point, to:Point) => segments.push({kind:'cubic',c1,c2,to});
  function wave(x:number,y:number,xx:number,yy:number) {
    const handle = (xx-x)*.4;
    curve([x+handle,y],[xx-handle,yy],[xx,yy]);
  }
  wave(-6.9,0,-5.8,a);
  wave(-5.8,a,-4.55,b);
  wave(-4.55,b,-3.35,c);
  wave(-3.35,c,-2.15,0);
  curve([-1.9,0],[-n,0],[-n,.42]);
  curve([-n,.8],[-r,h-.62],[-r,h]);
  curve([-r,h+.55*(depth-h)],[-.55*r,depth],[0,depth]);
  curve([.55*r,depth],[r,h+.55*(depth-h)],[r,h]);
  curve([r,h-.62],[n,.8],[n,.42]);
  curve([n,0],[1.9,0],[2.15,0]);
  wave(2.15,0,3.35,d);
  wave(3.35,d,4.55,e);
  wave(4.55,e,5.8,f);
  wave(5.8,f,6.9,0);
  const path = flattenProfile({id:'keyed',name:'Keyed H',family:'round',neck,start:[-6.9,0],segments},.005/scale);
  return {depth:depth*scale, points:path.points.map(([x,y]):Point=>[x*depth*scale,y*depth*scale])};
}

export function keySequence(random:()=>number, count = keyCount) {
  const deck = Array.from({length:count}, (_,i)=>i);
  let next = 0;
  return () => {
    if (!next) for (let i = deck.length-1; i>0; i--) {
      const j = Math.floor(random()*(i+1));
      [deck[i],deck[j]] = [deck[j],deck[i]];
    }
    const id = deck[next];
    next = (next+1)%deck.length;
    return id;
  };
}