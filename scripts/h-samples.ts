import { generate, seededRandom, type Point } from '../src/geometry';
import { defaults } from '../src/settings';
import { keyCount, keySequence } from '../src/keyed-h';
import { smoothCount } from '../src/smooth-h';

// Exercise the actual clearance channel on one isolated seam. Fixed height
// matches the minimum piece pitch. Extra length gives room for an ID.
function sampleSeeds(count:number) {
  const seeds = new Map<number,string>();
  for(let i=0;seeds.size<count && i<10000;i++) {
    const seed = 'trial-'+i;
    seeds.set(keySequence(seededRandom(seed+':keys'),count)(),seed);
  }
  if (seeds.size !== count) throw Error('Could not cover all profiles');
  return seeds;
}
const keyedSeeds=sampleSeeds(keyCount), smoothSeeds=sampleSeeds(smoothCount);

export function samplePair(index:number,clearance:number,geometry:'smoothH'|'keyedH'|'h2'='keyedH') {
  const seed = (geometry==='smoothH' ? smoothSeeds : keyedSeeds).get(index)!;
  const p = generate({...defaults,seed,width:48,height:15,rows:1,columns:2,count:2,
    gridMode:'manual',geometry,tabStyle:'jigsaw',randomTabs:geometry==='h2',
    tabMin:2.75,tabMax:4.35,clearance,autoClearance:false});
  const seam = p.edges.find(e=>e.cells.length===2)!;
  if(geometry!=='h2' && seam.keyIndex!==index) throw Error('Unexpected key');
  const reverse = seam.outgoingCell===1;
  return [0,1].map(side=>p.pieces[reverse?1-side:side].outline.map(([x,y]):Point=>
    reverse?[48-x,15-y]:[x,y]));
}
