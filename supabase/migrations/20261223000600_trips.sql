alter table public.recommendation_history add column is_sample boolean not null default false;
alter table public.recommendation_history drop constraint recommendation_history_user_id_preference_version_fkey,
  add foreign key(user_id,preference_version) references public.user_preferences(user_id,version)
    on delete set null (preference_version);
alter table public.feedback add column before_weights numeric[], add column after_weights numeric[],
  add column created_at timestamptz not null default now();
alter table public.user_preferences add column feedback_event uuid;
-- 개인 평가로부터 만들어진 버전은 기록 삭제 시 함께 정리한다.
create function ongil_personal.clear_derived() returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from public.user_preferences where user_id=old.user_id and feedback_event=old.event_id and origin='feedback';
  return old;
end $$;
revoke all on function ongil_personal.clear_derived() from public;
create trigger clean_feedback after delete on public.feedback for each row execute function ongil_personal.clear_derived();

-- 서버가 로그인 세션으로 확인한 사용자만 전달한다. 경로명과 위치는 받지 않는다.
create function public.ongil_trip(who uuid, action text, payload jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  evt uuid:=(payload->>'event_id')::uuid; history public.recommendation_history;
  pref public.user_preferences; person public.profiles; item jsonb; rid uuid;
  prior numeric[]; revised numeric[]; target integer; i integer; room numeric; delta numeric;
  why text:=payload->>'reason'; rating integer:=(payload->>'satisfaction')::integer;
  seq_no integer:=(payload->>'segment_seq')::integer; n integer; ans jsonb;
begin
  select * into person from profiles where user_id=who for update;
  if action='erase' then
    delete from recommendation_history where user_id=who;
    get diagnostics n=row_count;
    delete from user_preferences where user_id=who and origin='feedback';
    update profiles set consent=false,consent_until=null where user_id=who;
    return jsonb_build_object('deleted_events',n,'consent',false);
  end if;
  if person.user_id is null then raise sqlstate 'PT404' using message='survey required'; end if;
  delete from recommendation_history where user_id=who and expires_at<=now();
  if action='history' then
    select coalesce(jsonb_agg(jsonb_build_object('event_id',f.event_id,'is_sample',h.is_sample,
      'created_at',f.created_at,'before',f.before_weights,'after',f.after_weights,'reason',f.reason,
      'satisfaction',f.satisfaction,'segment_seq',f.segment_seq,'chosen_candidate',m.chosen_candidate)
      order by f.created_at desc),'[]') into ans from feedback f join movement_logs m using(user_id,event_id)
      join recommendation_history h on h.user_id=f.user_id and h.id=f.event_id where f.user_id=who;
    return jsonb_build_object('changes',ans);
  end if;
  select * into pref from user_preferences where user_id=who order by version desc limit 1;
  if action='record' then
    if pref.version is null or pref.version is distinct from (payload->>'version')::int then
      raise sqlstate 'PT409' using message='refresh preferences'; end if;
    if (payload->>'sample')::boolean is distinct from person.is_sample then
      raise sqlstate 'PT403' using message='test account required'; end if;
    update profiles set consent=true,consent_until=greatest(consent_until,now()+interval '30 days') where user_id=who;
    insert into recommendation_history(user_id,preference_version,is_night,expires_at,is_sample,model_version,model_weight)
    values(who,pref.version,(payload->>'night')::boolean,now()+interval '30 days',(payload->>'sample')::boolean,
      payload->>'model_version',(payload->>'model_weight')::numeric) returning id into evt;
    for item in select value from jsonb_array_elements(payload->'choices') loop
      insert into routes(user_id,event_id,candidate,distance_m,duration_minutes,high_risk_m,light_risk,sidewalk_risk,traffic_risk,report_risk)
      values(who,evt,(item->>'number')::int,(item->>'meters')::numeric,(item->>'minutes')::numeric,
        (item->>'red_m')::numeric,(item#>>'{risks,0}')::numeric,(item#>>'{risks,1}')::numeric,
        (item#>>'{risks,2}')::numeric,(item#>>'{risks,3}')::numeric) returning id into rid;
      insert into route_segments(user_id,route_id,seq,length_m,risk,coverage)
      select who,rid,ord,(s->>0)::numeric,(s->>1)::numeric,(s->>2)::numeric
        from jsonb_array_elements(item->'segments') with ordinality as t(s,ord);
    end loop;
    return jsonb_build_object('event_id',evt,'expires_at',now()+interval '30 days');
  end if;
  select * into history from recommendation_history where user_id=who and id=evt and expires_at>now();
  if not found or not person.consent or person.consent_until<=now() then raise sqlstate 'PT404' using message='no trip'; end if;
  if action='complete' then
    if not exists(select from routes where event_id=evt and user_id=who and candidate=(payload->>'chosen_candidate')::int)
      then raise sqlstate 'PT422' using message='invalid route'; end if;
    insert into movement_logs(user_id,event_id,chosen_candidate) values(who,evt,(payload->>'chosen_candidate')::int);
    return jsonb_build_object('completed',true,'event_id',evt);
  end if;
  if action<>'feedback' then raise sqlstate 'PT422' using message='unknown action'; end if;
  select r.id into rid from routes r join movement_logs m on r.event_id=m.event_id and r.candidate=m.chosen_candidate
    where r.user_id=who and m.user_id=who and r.event_id=evt;
  if not found then raise sqlstate 'PT409' using message='complete first'; end if;
  if seq_no is not null and not exists(select from route_segments s where s.route_id=rid and s.user_id=who and s.seq=seq_no)
    then raise sqlstate 'PT422' using message='invalid segment'; end if;
  prior:=array[pref.light,pref.sidewalk,pref.traffic,pref.report]; revised:=prior;
  target:=case why when 'TOO_DARK' then 1 when 'NO_SIDEWALK' then 2 when 'HEAVY_TRAFFIC' then 3
    when 'DANGEROUS_CROSSING' then 3 when 'ROAD_DAMAGE' then 4 when 'CONSTRUCTION' then 4 end;
  -- 만족도가 낮을수록 한 번에 최대 4%p, 나머지 항목은 5% 하한을 지킨다.
  if target is not null then
    room:=1-prior[target]-0.15;
    if room>0 then
      delta:=least(room,0.04,(5-rating)*0.01);
      for i in 1..4 loop
        if i<>target then revised[i]:=round(prior[i]-delta*(prior[i]-0.05)/room,8); end if;
      end loop;
      revised[target]:=1-(revised[1]+revised[2]+revised[3]+revised[4]-prior[target]);
    end if;
  end if;
  insert into feedback(user_id,event_id,satisfaction,segment_seq,reason,before_weights,after_weights)
    values(who,evt,rating,seq_no,why,prior,revised);
  if revised<>prior then
    insert into user_preferences(user_id,version,light,sidewalk,traffic,report,detour_minutes,origin,answers,feedback_event)
    values(who,pref.version+1,revised[1],revised[2],revised[3],revised[4],pref.detour_minutes,'feedback',pref.answers,evt);
  end if;
  return jsonb_build_object('event_id',evt,'before',prior,'after',revised,'reason',why,'changed',revised<>prior);
exception when unique_violation then raise sqlstate 'PT409' using message='duplicate';
end $$;
revoke all on function public.ongil_trip(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.ongil_trip(uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
