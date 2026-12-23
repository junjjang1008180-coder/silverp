-- 전용 테스트 프로젝트에서만 실행. 다음 테스트와 같은 트랜잭션에 넣는다.
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into profiles(user_id,consent,consent_until,is_sample)
select id,true,now()+interval '2 days',true from auth.users where id in
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002');
insert into user_preferences select user_id,1,0.35,0.30,0.20,0.15,3,'survey',now() from profiles where is_sample;
insert into recommendation_history(user_id,preference_version,is_night,expires_at)
select user_id,1,true,now()+interval '1 day' from profiles where is_sample;
insert into routes(user_id,event_id,candidate,distance_m,duration_minutes,high_risk_m)
select h.user_id,h.id,n,50,1,0 from recommendation_history h join profiles p using(user_id)
cross join generate_series(1,2) n where p.is_sample;
insert into route_segments select r.user_id,r.id,1,50,20,1 from routes r join profiles p using(user_id) where p.is_sample;
insert into movement_logs(user_id,event_id,chosen_candidate)
select h.user_id,h.id,2 from recommendation_history h join profiles p using(user_id) where p.is_sample;
insert into feedback(user_id,event_id,satisfaction) select m.user_id,event_id,4 from movement_logs m join profiles p using(user_id) where p.is_sample;
insert into reports(user_id,location,category) select user_id,st_geogfromtext('POINT(127 37)'),'light' from profiles where is_sample;
insert into safety_points(category,shape,source,source_key,source_date,is_sample,approved)
values ('light',st_geogfromtext('POINT(127 37)'),'fixture','sample',current_date,true,true);
