import {aggregate, type Lamp} from '../server/streetlights';

let loading: Promise<Map<number,Lamp[]>> | undefined;
async function loadLamps() {
  const response = await fetch('./lamps.json', {signal:AbortSignal.timeout(14000)});
  if (!response.ok) throw Error('조명 자료를 읽지 못했어요.');
  const grid = new Map<number,Lamp[]>();
  for (const lamp of await response.json() as Lamp[]) {
    const cell = Math.trunc(lamp.lng*1000)*100000 + Math.trunc(lamp.lat*1000);
    const items = grid.get(cell);
    if (items) items.push(lamp);
    else grid.set(cell,[lamp]);
  }
  return grid;
}
export async function localLights(body: string, signal: AbortSignal) {
  const result = await aggregate(JSON.parse(body), async (_,keys) => {
    signal.throwIfAborted();
    loading ??= loadLamps().catch(error=>{loading=undefined;throw error});
    const grid = await loading;
    signal.throwIfAborted();
    return (JSON.parse(keys) as number[]).flatMap(k=>grid.get(k) ?? []);
  });
  return Response.json(result);
}
