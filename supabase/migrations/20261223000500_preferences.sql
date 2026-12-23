-- 질문 순서: 어두운 골목, 밝은 길, 보차혼용, 인도, 사고 교차로, 공사·파손.
alter table public.user_preferences add column answers smallint[]
  check(answers is null or (array_ndims(answers)=1 and cardinality(answers)=6
    and 1<=all(answers) and 5>=all(answers)));
create schema ongil_personal;
revoke all on schema ongil_personal from public;
grant usage on schema ongil_personal to authenticated;
create function ongil_personal.save_survey(initial boolean, scores smallint[], detour smallint, weights numeric[])
returns integer language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); previous integer;
begin
  if who is null or initial is null or cardinality(scores) is distinct from 6
     or cardinality(weights) is distinct from 4 or array_lower(scores,1)<>1 or array_lower(weights,1)<>1
     or array_ndims(weights)<>1 or 0.05>any(weights) then raise exception 'invalid preference'; end if;
  insert into public.profiles(user_id) values(who) on conflict(user_id) do nothing;
  perform 1 from public.profiles where user_id=who for update;
  select coalesce(max(version),0) into previous from public.user_preferences where user_id=who;
  if initial and previous>0 then raise sqlstate 'PT409' using message='already exists'; end if;
  if not initial and previous=0 then raise sqlstate 'PT404' using message='not found'; end if;
  insert into public.user_preferences(user_id,version,light,sidewalk,traffic,report,detour_minutes,origin,answers)
  values(who,previous+1,weights[1],weights[2],weights[3],weights[4],detour,
    case when cardinality(array_remove(scores,null))=0 then 'default' else 'survey' end,scores);
  return previous+1;
end $$;
revoke all on function ongil_personal.save_survey(boolean,smallint[],smallint,numeric[]) from public,anon;
grant execute on function ongil_personal.save_survey(boolean,smallint[],smallint,numeric[]) to authenticated;
create function public.ongil_save_survey(initial boolean, scores smallint[], detour smallint, weights numeric[])
returns integer language sql security invoker set search_path='' as $$
 select ongil_personal.save_survey(initial,scores,detour,weights)
$$;
revoke all on function public.ongil_save_survey(boolean,smallint[],smallint,numeric[]) from public,anon;
grant execute on function public.ongil_save_survey(boolean,smallint[],smallint,numeric[]) to authenticated;
notify pgrst,'reload schema';
