-- 테스트 전용 합성 도형. 광양읍 조사 자료와 무관하다.
set search_path=public,extensions;
insert into public.safety_points(category,shape,source,source_key,source_date,is_sample,approved,severity,resolved_at)
select kind,wkt::geography,'demo-risk-v1',key,date '2026-12-23',true,true,severity,closed
from (values
 ('light','POINT(128 36)','l1',null::smallint,null::timestamptz),
 ('light','POINT(128 36.00005)','l2',null,null),
 ('light','POINT(128 36.00010)','l3',null,null),
 ('sidewalk','LINESTRING(128 36,128 36.00091)','s1',null,null),
 ('mixed','LINESTRING(128 36.001,128 36.0013)','s2',null,null),
 ('accident','POINT(128 36.00128)','a',null,null),
 ('report','POINT(128 36.00122)','r1',90,null),
 ('report','POINT(128 36.00001)','r2',100,timestamptz '2026-12-23 09:00+09'),
 ('closure','POINT(128 36.00168)','b',null,null)
) v(kind,wkt,key,severity,closed)
on conflict(source,source_key,is_sample) do nothing;
insert into ongil_roads.coverage(category,area,source,source_date,is_sample,approved)
select kind,'MULTIPOLYGON(((127.99 35.99,128.01 35.99,128.01 36.00182,127.99 36.00182,127.99 35.99)))'::geography,
 'demo-risk-v1',date '2026-12-23',true,true from unnest(array['light','sidewalk','report','accident']) kind
where not exists(select 1 from ongil_roads.coverage c where c.source='demo-risk-v1' and c.is_sample and c.category=kind);
reset search_path;
