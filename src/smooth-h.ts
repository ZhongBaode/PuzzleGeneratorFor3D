import { flattenProfile, type Segment } from './connector-profiles';
import { seededRandom, type Point } from './geometry';

// A profile has a single crown and two tangent-continuous sides. Dimensions
// are millimetres at 15 mm pitch. The seed only chooses the profile order.
export function smoothCandidate(id:number, scale=1) {
  const random = seededRandom('smooth-h:'+id);
  const range = (a:number,b:number) => a + (b-a)*(.5-.5*Math.cos(Math.PI*random()));
  const depth = range(3.55,5.55);
  const radius = range(2.12,3.55);
  const neck = range(1.65,Math.min(3.85,2*radius-1.28));
  const axis = range(-1,1)*Math.min(.98,radius-neck/2-.4);
  const crown = axis + range(-1,1);
  const side = (sign:number) => {
    const n = sign*neck/2, r = axis + sign*radius;
    const root = range(.43,1.62), widest = range(Math.max(1.72,root+1),depth-1.05);
    const base = n + sign*range(.7,1.65);
    const rise = widest-root, cap = depth-widest;
    const arc = range(.36,.76);
    return [
      [base,0], [base+(n-base)*.55,0], [n,root*.42], [n,root],
      [n,root+rise*range(.32,.63)], [r,widest-rise*range(.32,.63)], [r,widest],
      [r,widest+cap*arc], [crown+(r-crown)*arc,depth], [crown,depth]
    ] as Point[];
  };
  const left=side(-1), right=side(1);
  const controls = [...left,...right.reverse().slice(1)];
  const segments:Segment[]=[];
  for(let i=1;i<controls.length;i+=3)
    segments.push({kind:'cubic',c1:controls[i],c2:controls[i+1],to:controls[i+2]});
  const path=flattenProfile({id:'smooth',name:'Smooth H',family:'round',neck,start:controls[0],segments},.005/scale);
  return {depth:depth*scale,points:path.points.map(([x,y]):Point=>[x*depth*scale,y*depth*scale])};
}

// Candidate IDs selected offline after screening corner radii, aspect ratio,
// seam envelope and pairwise fit. Keep the library stable across puzzles.
const profileIds = [
  3575, 99851, 267292, 204, 49767, 166442, 790, 647, 128852, 1846, 9261, 1503,
  2726, 1567, 14139, 26046, 3055, 4115, 6274, 5303, 5521, 305416, 10801, 35035,
  35757, 7356, 8070, 42251, 8302, 31089, 8625, 207141, 59119, 11436, 11728, 21742,
  92140, 16234, 16358, 16996, 17321, 17360, 232568, 57601, 174783, 58834, 24841, 26459,
  26903, 69541, 28802, 31070, 34510, 51108, 408166, 215437, 41171, 41411, 67954, 58738,
  44946, 45046, 49426, 51509, 51848, 57244, 58727, 59445, 63105, 61281, 89551, 72064,
  69708, 168336, 78869, 127889, 90603, 91439, 95561, 99123, 184626, 104303, 104319, 104758,
  115407, 117415, 409872, 128154, 130687, 138465, 147613, 151350, 151901, 157635, 164859, 183885,
  191116, 194106, 204159, 210935, 211917, 212480, 217153, 218112, 221108, 234020, 238458, 240389,
  270788, 277192, 287972, 288369, 292162, 292811, 298018, 299140, 345764, 346514, 350930, 352169,
];
export const smoothCount = profileIds.length;
export function smoothProfile(index:number, scale=1) {
  return smoothCandidate(profileIds[index],scale);
}
