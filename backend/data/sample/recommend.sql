-- 같은 양 끝점을 잇는 가상 동·서 경로. 개인 이동 자료가 아니다.
set search_path=public,extensions;
insert into public.safety_points(category,shape,source,source_key,source_date,is_sample,approved)
select kind,wkt::geography,'demo-choice-v1',key,date '2026-12-23',true,true
from (values
 ('sidewalk','POLYGON((129 35.9999,129.001 35.9999,129.001 36.0015,129 36.0015,129 35.9999))','east'),
 ('mixed','POLYGON((128.999 35.9999,129 35.9999,129 36.0015,128.999 36.0015,128.999 35.9999))','west')
) v(kind,wkt,key) on conflict(source,source_key,is_sample) do nothing;
insert into public.safety_points(category,shape,source,source_key,source_date,is_sample,approved)
select 'light',st_setsrid(st_makepoint(128.99944,36+i*0.00015),4326)::geography,
  'demo-choice-v1','lamp-'||i,date '2026-12-23',true,true from generate_series(0,9) i
on conflict(source,source_key,is_sample) do nothing;
insert into ongil_roads.coverage(category,area,source,source_date,is_sample,approved)
select kind,'MULTIPOLYGON(((128.99 35.99,129.01 35.99,129.01 36.01,128.99 36.01,128.99 35.99)))'::geography,
 'demo-choice-v1',date '2026-12-23',true,true from unnest(array['light','sidewalk','report','accident']) kind
where not exists(select 1 from ongil_roads.coverage c where c.source='demo-choice-v1' and c.is_sample and c.category=kind);
reset search_path;
