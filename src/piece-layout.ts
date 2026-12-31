import { Delaunay } from 'd3-delaunay';
import { layout, usesHProfiles, type PieceFamily, type Settings } from './settings';
import { seededRandom, type Point } from './geometry';
import { mixKinds } from './mix-assignment';

export const isFamilyLayout = (s: Settings) => !['rectangular','voronoi'].includes(s.geometry);
export function familyLayout(s: Settings) {
  const { rows, columns } = layout(s), n = rows * columns;
  const kinds: PieceFamily[] = s.geometry === 'mixed' ? mixKinds(s,rows,columns) : Array(n).fill(usesHProfiles(s.geometry) ? 'h2' : s.geometry);
  const polygons:Point[][]=[];
  for(let r=0;r<rows;r++)for(let c=0;c<columns;c++) {
    const x=s.width*c/columns,y=s.height*r/rows,xx=s.width*(c+1)/columns,yy=s.height*(r+1)/rows;
    polygons.push([[x,y],[xx,y],[xx,yy],[x,yy]]);
  }
  // Each Voronoi patch replaces a complete rectangular run with exactly as
  // many clipped convex cells. Its interfaces are normalized below.
  for(let r=0;r<rows;r++) for(let c=0;c<columns;) {
    if(kinds[r*columns+c]!=='voronoi'){c++;continue;}
    const first=c; while(c<columns&&kinds[r*columns+c]==='voronoi') c++;
    const x=s.width*first/columns,xx=s.width*c/columns,y=s.height*r/rows,yy=s.height*(r+1)/rows;
    const random=seededRandom(`${s.seed}:patch:${r}:${first}`), points:Point[]=[];
    for(let j=first;j<c;j++)points.push([s.width*(j+.5+(random()-.5)*.36)/columns,y+(yy-y)*(.3+random()*.4)]);
    const v=Delaunay.from(points).voronoi([x,y,xx,yy]);
    points.forEach((_,j)=>{polygons[r*columns+first+j]=v.cellPolygon(j)!.slice(0,-1) as Point[];});
  }
  // Split collinear edges at every T junction before registering shared cuts.
  const snap=(v:number)=>Math.round(v*100000)/100000;
  const vertices=[...new Map(polygons.flat().map(p=>{const v=p.map(snap) as Point;return [v.join(','),v] as const;})).values()];
  const normalized=polygons.map(poly=>poly.flatMap((raw,i)=>{
    const a=raw.map(snap) as Point,b=poly[(i+1)%poly.length].map(snap) as Point;
    const dx=b[0]-a[0],dy=b[1]-a[1],len2=dx*dx+dy*dy;
    const inside=vertices.map(p=>({p,t:((p[0]-a[0])*dx+(p[1]-a[1])*dy)/len2}))
      .filter(({p,t})=>t>1e-8&&t<1-1e-8&&Math.abs(dx*(p[1]-a[1])-dy*(p[0]-a[0]))<1e-7)
      .sort((u,v)=>u.t-v.t).map(v=>v.p);
    return [a,...inside];
  }));
  return {polygons:normalized,rows,columns,kinds};
}

export function varyBase(polygons:Point[][],s:Settings,attempt:number) {
  if(!s.variationBeta)return polygons;
  const {rows,columns}=layout(s),dx=s.width/columns,dy=s.height/rows,strength=s.variationStrength/100;
  const nodes=new Map<string,Point>();
  const node=(c:number,r:number):Point=>{
    const key=`${c},${r}`; if(nodes.has(key))return nodes.get(key)!;
    const random=seededRandom(`${s.seed}:variation:${attempt}:vertex:${key}`);
    const p:Point=c===0||r===0||c===columns||r===rows?[0,0]:[(random()-.5)*.24*dx*strength,(random()-.5)*.24*dy*strength];
    nodes.set(key,p);return p;
  };
  return polygons.map(poly=>poly.map(([x,y]):Point=>{
    if(x<1e-5||y<1e-5||x>s.width-1e-5||y>s.height-1e-5)return [x,y];
    const c=Math.min(columns-1,Math.floor(x/dx)),r=Math.min(rows-1,Math.floor(y/dy)),u=x/dx-c,v=y/dy-r;
    const offsets=[node(c,r),node(c+1,r),node(c+1,r+1),node(c,r+1)],weights=[(1-u)*(1-v),u*(1-v),u*v,(1-u)*v];
    return [x+offsets.reduce((sum,p,i)=>sum+p[0]*weights[i],0),y+offsets.reduce((sum,p,i)=>sum+p[1]*weights[i],0)];
  }));
}
