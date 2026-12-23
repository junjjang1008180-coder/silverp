-- 새 테스트 DB에만 사용. 자료와 모든 수정은 테스트 종료 시 취소한다.
begin;
set local search_path = ongil_roads, public, extensions;
insert into regions values ('test',null,'가상 지역'),('west','test','서쪽'),('east','test','동쪽');
insert into segments(region_code,source,source_key,source_date,is_sample,path)
select region,'fixture',key,current_date,sample,st_geogfromtext(line)
from (values
 ('west','a',true,'LINESTRING(127 37,127 37.0004)'),
 ('east','b',true,'LINESTRING(127.0002 37,127.0002 37.0004)'),
 ('east','c',true,'LINESTRING(127.01 37,127.01 37.0004)'),
 ('east','d',true,'LINESTRING(127.04 37,127.04 37.0004)'),
 ('west','a',false,'LINESTRING(127 37,127 37.0004)')
) f(region,key,sample,line);
insert into observations(segment_id,analysis_version,revision,light_count)
select id,'v1',revision,0 from segments where source='fixture';
do $$
declare ids bigint[] := array(select id from segments where source='fixture');
begin
  assert (select count(*) from lookup(ids,'v1',true))=4;
  assert (select count(*) from lookup(ids,'v2',true))=0;
  assert invalidate(st_geogfromtext('POINT(127 37.0002)'),st_geogfromtext('POINT(127.01 37.0002)'),30,true)=3;
  assert (select count(*) from lookup(ids,'v1',false))=1;
  assert (select count(*) from lookup(ids,'v1',true))=1;
  assert (select source_key from lookup(ids,'v1',true) o join segments s on s.id=o.segment_id)='d';
  assert invalidate(st_geogfromtext('POINT(127.04 37.0002)'),null,30,true)=1;
  assert not exists(select from lookup(ids,'v1',true));
  update segments set source_date=current_date-1 where source='fixture' and not is_sample;
  assert not exists(select from lookup(ids,'v1',false));
end $$;
rollback;
