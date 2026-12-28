import type {Point} from './api-types';
import {lineDistance} from './walk';

type Kind='cctv'|'wifi';
type Group={labels:string[];cells:Record<number,number[]>};
export type Grid=Record<Kind,Group>;
export type PublicPoint=[Kind,number,number,string];
let cached:Promise<Grid>|undefined;
export function publicPoints(){
  return cached??=fetch('./public-points.json').then(async r=>{
    if(!r.ok)throw Error();
    const grid:Grid=await r.json();
    if(!grid.cctv?.cells||!grid.wifi?.cells)throw Error();
    return grid;
  }).catch(e=>{cached=undefined;throw e});
}

export function inBounds(grid:Grid,west:number,south:number,east:number,north:number){
  const result:PublicPoint[]=[];
  for(let i=Math.floor(west*100);i<=Math.floor(east*100);i++){
    for(let j=Math.floor(south*100);j<=Math.floor(north*100);j++){
      for(const kind of ['wifi','cctv'] as const){
        const {cells,labels}=grid[kind];
        const cell=cells[i*10000+j];if(!cell)continue;
        for(let k=0;k<cell.length;k+=3){
          const x=(i*10000+cell[k])/1e6,y=(j*10000+cell[k+1])/1e6;
          if(x<west||x>east||y<south||y>north)continue;
          const label=labels.filter((_,n)=>cell[k+2]&(1<<n)).join(' · ');
          result.push([kind,x,y,label]);
        }
      }
    }
  }
  return result;
}

export function routeCounts(grid:Grid,line:Point[]){
  const seen=new Set<string>();let wifi=0,cctv=0,security=0;
  // Split long paths into short windows so each candidate is checked only against nearby edges.
  for(let i=0;i<line.length-1;i+=20){
    const slice=line.slice(i,i+21),x=slice.map(p=>p[0]),y=slice.map(p=>p[1]);
    for(const [kind,lng,lat,label] of inBounds(grid,Math.min(...x)-.0013,Math.min(...y)-.001,Math.max(...x)+.0013,Math.max(...y)+.001)){
      const key=`${kind}:${lng}:${lat}`;
      if(seen.has(key)||lineDistance([lng,lat],slice)>100)continue;
      seen.add(key);
      if(kind==='wifi')wifi++;
      else {cctv++;if(label.includes('생활방범'))security++}
    }
  }
  return {wifi,cctv,security};
}
