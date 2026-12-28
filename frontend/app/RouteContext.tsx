import { useEffect, useState } from 'react';
import type { Point } from '../lib/api-types';
import { lineDistance, meters } from '../lib/walk';

const kinds = { convenience: '편의점', police: '경찰 시설', fire_station: '소방 시설' };
const labels = { sidewalk: '인도', crossing: '횡단 구간', unlit: '조명 없음' };
type Tag = keyof typeof labels;
type Data = {
  points: { point: Point; kind: keyof typeof kinds; id: number }[];
  edges: Record<string, Tag[]>;
  timestamp: string;
};
const url = 'https://api.open-meteo.com/v1/forecast?latitude=34.974&longitude=127.584&current=temperature_2m,precipitation&daily=sunrise,sunset&timezone=Asia%2FSeoul&forecast_days=1';
async function forecast(signal: AbortSignal) {
  const { daily, current, utc_offset_seconds } = await (await fetch(url, { signal, referrerPolicy: 'no-referrer', credentials: 'omit' })).json();
  const today = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0,10);
  const rise = daily.sunrise[0], set = daily.sunset[0];
  const { time, temperature_2m: temp, precipitation: rain } = current;
  if (utc_offset_seconds !== 32400 || ![rise,set,time].every(t => typeof t==='string' && t.startsWith(today+'T') && Number.isFinite(Date.parse(t+':00+09:00'))) || rise>=set ||
      Math.abs(Date.now()-Date.parse(time+':00+09:00'))>3600000 || !Number.isFinite(temp) || !Number.isFinite(rain) || rain<0 || current.interval!==900) throw Error();
  return `일출 ${rise.slice(11)} · 일몰 ${set.slice(11)} / ${time.slice(11)} 기준 ${temp}°C · 15분 강수량 ${rain}mm`;
}

export function RouteContext({line}:{line:Point[]}) {
  const [data, load] = useState<Data | null>();
  const [weather, update] = useState('날씨를 불러오고 있어요.');
  useEffect(()=>{
    const stop = new AbortController();
    fetch('./context.json',{signal:stop.signal}).then(r=>r.json()).then(load).catch(()=>{if(!stop.signal.aborted)load(null)});
    const refresh = () => forecast(AbortSignal.timeout(7000))
      .then(text=>{if(!stop.signal.aborted)update(text)}).catch(()=>{if(!stop.signal.aborted)update('현재 날씨와 일몰 정보를 확인할 수 없어요.')});
    void refresh();
    const timer=setInterval(refresh,900000);
    return ()=>{stop.abort();clearInterval(timer)};
  },[]);
  const nearby = data?.points.map(p=>({...p,d:lineDistance(p.point,line)})).filter(p=>p.d<=100).sort((a,b)=>a.d-b.d);
  const lengths = {sidewalk:0,crossing:0,unlit:0};
  if(data) for(let i=1;i<line.length;i++) {
    const pair=[line[i-1],line[i]];
    const key=pair.map(p=>p.map(n=>n.toFixed(7)).join(',')).sort().join('|');
    for(const tag of data.edges[key]??[]) lengths[tag]+=meters(pair[0],pair[1]);
  }
  const observed=(Object.keys(labels) as Tag[]).filter(k=>lengths[k]>0).map(k=>`${labels[k]} 약 ${Math.max(1,Math.round(lengths[k]))}m`);
  return <section className="notice" aria-label="선택한 길 주변 정보">
    <strong>선택한 길 주변 100m · 참고용</strong>
    {data && nearby ? <>
      <p>{nearby.length ? Object.entries(kinds).map(([k,name])=>{
        const count=nearby.filter(p=>p.kind===k).length;
        return count?`${name} ${count}곳`:null;
      }).filter(Boolean).join(' · ') : '지도에 등록된 주변 시설을 찾지 못했어요.'}</p>
      {nearby.length>0 && <details><summary>시설 위치와 거리 보기</summary>
        {nearby.map(p=><p key={p.id}><a target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/node/${p.id}`}>{kinds[p.kind]} · 경로에서 직선 약 {Math.round(p.d)}m ↗</a></p>)}
      </details>}
      <p>도로 표시 · {observed.join(' · ') || '정보 부족'}</p>
      <p className="note">등록된 구간만 합산했어요. 시설이 누락될 수 있고 영업 여부와 실제 접근로는 확인되지 않았어요. 위험 지수에는 반영하지 않아요.</p>
      <small><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap 기여자</a> · <a href="./context.json" download>ODbL 자료 {data.timestamp.slice(0,10)} ↓</a></small>
    </> : <p>{data===null?'주변 정보를 불러올 수 없어요.':'주변 정보를 찾고 있어요.'}</p>}
    <p className="note">광양읍 일대 예보 · <a href="https://open-meteo.com/">Open-Meteo</a><br/>{weather}</p>
  </section>;
}
