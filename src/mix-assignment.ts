import { families, type PieceFamily, type Settings } from './settings';
import { seededRandom } from './geometry';

export function mixKinds(s:Settings,rows:number,columns:number):PieceFamily[] {
  const n=rows*columns,enabled=families.filter(f=>s[f.enabled]&&s[f.weight]>0),total=enabled.reduce((v,f)=>v+s[f.weight],0);
  const quotas=enabled.map(f=>({id:f.id,exact:n*s[f.weight]/total,count:Math.floor(n*s[f.weight]/total)}));
  for(let left=n-quotas.reduce((v,q)=>v+q.count,0);left>0;left--){quotas.sort((a,b)=>(b.exact-b.count)-(a.exact-a.count));quotas[0].count++;}
  const bag=quotas.flatMap(q=>Array<PieceFamily>(q.count).fill(q.id));
  const balanced=enabled.length===2&&enabled.some(f=>f.id==='h2')&&enabled.some(f=>f.id==='compatible')&&quotas.every(q=>Math.abs(q.count/n-.5)<.01);
  const neighbors=(i:number)=>[i%columns?i-1:-1,i%columns<columns-1?i+1:-1,i>=columns?i-columns:-1,i<n-columns?i+columns:-1].filter(j=>j>=0);
  const conflict=(a:PieceFamily,b:PieceFamily)=>a==='h4'&&b==='h2'||a==='h2'&&b==='h4';
  function spatial(k:PieceFamily[]) {
    if(!balanced)return true;
    for(const top of [false,true])for(const left of [false,true]) {
      let h=0,count=0;for(let i=0;i<n;i++)if((Math.floor(i/columns)<Math.floor(rows/2))===top&&(i%columns<Math.floor(columns/2))===left){count++;if(k[i]==='h2')h++;}
      if(h/count<.35||h/count>.65)return false;
    }
    for(let r=0;r<rows;r++)for(let c=0;c<columns;c++) {
      if(c>=8&&Array.from({length:9},(_,j)=>k[r*columns+c-j]).every(v=>v===k[r*columns+c]))return false;
      if(r>=8&&Array.from({length:9},(_,j)=>k[(r-j)*columns+c]).every(v=>v===k[r*columns+c]))return false;
    }
    return true;
  }
  for(let attempt=0;attempt<12;attempt++) {
    const k=[...bag],random=seededRandom(`${s.seed}:scatter:${attempt}`);
    for(let i=n-1;i>0;i--){const j=Math.floor(random()*(i+1));[k[i],k[j]]=[k[j],k[i]];}
    // Repair compound/single H interfaces by swaps only. Never alter quotas or
    // relabel a user's selected family to make an assignment easier.
    if(k.includes('h4')&&k.includes('h2')) {
      const local=(a:number,b:number)=>{const cells=new Set([a,b,...neighbors(a),...neighbors(b)]);let score=0;for(const i of cells)for(const j of neighbors(i))if(conflict(k[i],k[j]))score++;return score;};
      for(let t=0;t<n*100;t++) {
        const a=Math.floor(random()*n),b=Math.floor(random()*n);if(k[a]===k[b])continue;
        const before=local(a,b);[k[a],k[b]]=[k[b],k[a]];
        if(local(a,b)>before)[k[a],k[b]]=[k[b],k[a]];
      }
      if(k.some((v,i)=>neighbors(i).some(j=>conflict(v,k[j]))))continue;
    }
    if(spatial(k))return k;
  }
  throw new Error('Could not scatter these families without incompatible H interfaces. Enable more compatible rectangles or change the seed.');
}
