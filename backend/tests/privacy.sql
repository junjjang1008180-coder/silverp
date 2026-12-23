-- seed.sql 뒤에서 실행한다. 공개 자료를 흉내내는 두 행은 롤백 전까지만 존재한다.
insert into safety_points(category,shape,source,source_key,source_date,is_sample,approved)
values ('light',st_geogfromtext('POINT(127 37)'),'fixture','pending',current_date,false,false),
       ('light',st_geogfromtext('POINT(127 37)'),'fixture','approved',current_date,false,true);
do $$
begin
  begin
    insert into route_segments select '00000000-0000-4000-8000-000000000002',id,2,10,10,1 from routes
      where user_id='00000000-0000-4000-8000-000000000001';
    raise exception '다른 사용자 경로 참조 허용됨';
  exception when foreign_key_violation then null; end;
  begin
    insert into recommendation_history(user_id,is_night,expires_at) values
      ('00000000-0000-4000-8000-000000000001',true,now()+interval '3 days');
    raise exception '보관 기간 초과';
  exception when raise_exception then
    if sqlerrm <> '유효한 동의 기간이 필요합니다.' then raise; end if;
  end;
end $$;
set local role anon;
do $$ begin
  assert (select count(*) from safety_points where source='fixture')=1;
  assert exists(select from safety_points where source='fixture' and source_key='approved');
  assert not has_table_privilege('profiles','select');
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$
declare t text; n integer;
begin
  foreach t in array array['profiles','user_preferences','recommendation_history','routes','route_segments','movement_logs','feedback','reports'] loop
    execute format('select count(*) from %I where user_id<>auth.uid()',t) into n;
    assert n=0;
    execute format('select count(*) from %I where user_id=auth.uid()',t) into n;
    assert n>0;
  end loop;
  assert not has_column_privilege('reports','status','update');
  delete from profiles where user_id='00000000-0000-4000-8000-000000000002';
  assert not found;
  delete from recommendation_history where user_id=auth.uid();
  assert found;
  foreach t in array array['routes','route_segments','movement_logs','feedback'] loop
    execute format('select count(*) from %I',t) into n; assert n=0;
  end loop;
  assert exists(select from user_preferences);
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
do $$ begin
  assert (select count(*) from routes)=2 and (select count(*) from feedback)=1;
  update profiles set consent=false where user_id=auth.uid();
  assert not exists(select from movement_logs);
  assert not exists(select from recommendation_history);
end $$;
rollback;
