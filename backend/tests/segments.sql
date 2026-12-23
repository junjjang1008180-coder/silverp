begin;
set local search_path=public,extensions,ongil_roads;
set local plpgsql.check_asserts=on;
insert into regions(code,name) values ('test-west','가상 서부'),('test-east','가상 동부');
insert into segments(region_code,source,source_key,source_date,is_sample,path) values
 ('test-west','fixture','one',current_date,true,'LINESTRING(127 37,127 37.0002)'),
 ('test-east','fixture','two',current_date,true,'LINESTRING(127 37.0004,127 37.0002)'),
 ('test-east','fixture','cross',current_date,true,'LINESTRING(126.9999 37.0003,127.0001 37.0003)');
insert into coverage(category,area,source,source_date,is_sample,approved)
values('light','MULTIPOLYGON(((126.99 36.99,127.01 36.99,127.01 37.01,126.99 37.01,126.99 36.99)))','fixture',current_date,true,true);
insert into safety_points(category,shape,source,source_key,source_date,is_sample,approved,resolved_at) values
 ('light','POINT(127.0003 37)','fixture','end',current_date,true,true,null),
 ('light','POINT(127 37)','fixture','other',current_date,false,true,null),
 ('accident','POINT(127.0005 37)','fixture','crash',current_date,true,true,null),
 ('report','POINT(127.0002 37)','fixture','pending',current_date,true,false,null),
 ('report','POINT(127.0002 37)','fixture','closed',current_date,true,true,now()),
 ('report','POINT(127.0002 37)','fixture','valid',current_date,true,true,null),
 ('report','POINT(127.0003 37)','fixture','outside',current_date,true,true,null),
 ('sidewalk','LINESTRING(127 37,127 37.0006)','fixture','sidewalk',current_date,true,true,null);
do $$
declare data jsonb; first_part jsonb; last_part jsonb;
begin
  data := (/*CALL*/);
  assert jsonb_array_length(data)=3;
  first_part:=data->0; last_part:=data->2;
  assert first_part->>'segment_id'='fixture:1';
  assert first_part->>'streetlight_count'='1';
  assert (first_part->>'nearest_light_distance_m')::float between 26 and 27;
  assert first_part->>'accident_risk_count'='1';
  assert first_part->>'verified_report_count'='1';
  assert first_part->>'sidewalk_status'='separated';
  assert jsonb_array_length(first_part->'road_matches')=2;
  assert first_part#>>'{road_matches,0,same_direction}'='true';
  assert first_part#>>'{road_matches,1,same_direction}'='false';
  assert last_part->>'streetlight_count'='0' and last_part#>>'{data_coverage,light}'='true';
  assert last_part->'accident_risk_count'='null'::jsonb and last_part#>>'{data_coverage,accident}'='false';
  assert last_part->'verified_report_count'='null'::jsonb;
  assert last_part->>'sidewalk_status'='unknown';
end $$;
rollback;
