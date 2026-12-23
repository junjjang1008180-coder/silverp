set search_path = public, extensions;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  consent boolean not null default false,
  consent_until timestamptz,
  is_sample boolean not null default false,
  check (not consent or consent_until is not null)
);
create table public.user_preferences (
  user_id uuid references public.profiles on delete cascade,
  version integer check(version>0),
  light numeric not null check(light between 0 and 1),
  sidewalk numeric not null check(sidewalk between 0 and 1),
  traffic numeric not null check(traffic between 0 and 1),
  report numeric not null check(report between 0 and 1),
  detour_minutes smallint not null check(detour_minutes in (0,3,5,10)),
  origin text not null check(origin in ('default','survey','feedback')),
  created_at timestamptz not null default now(),
  primary key(user_id,version),
  check(abs(light+sidewalk+traffic+report-1)<0.000001)
);
-- 공개 시설 및 검수한 제보의 비식별 사본만 취급한다. 점·선·면을 유지한다.
create table public.safety_points (
  id uuid primary key default gen_random_uuid(),
  category text not null check(category in ('light','cctv','accident','sidewalk','mixed','report','closure')),
  shape geography(Geometry,4326) not null check(not st_isempty(shape::geometry)),
  source text not null, source_key text not null, source_date date not null,
  severity smallint check(severity between 0 and 100),
  data_quality numeric check(data_quality between 0 and 1),
  is_sample boolean not null,
  approved boolean not null default false,
  resolved_at timestamptz,
  unique(source,source_key,is_sample)
);
create index safety_spatial on public.safety_points using gist(shape);
create index safety_category on public.safety_points(category,source_date) where approved and not is_sample;

-- 한 번의 추천 아래 후보를 묶는다. 사용자 이동선, 출도착 좌표, 외부 경로 ID는 저장하지 않는다.
create table public.recommendation_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  preference_version integer,
  model_version text,
  model_weight numeric not null default 0 check(model_weight between 0 and 1),
  is_night boolean not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null check(expires_at>created_at),
  check(model_weight=0 or model_version is not null),
  unique(user_id,id),
  foreign key(user_id,preference_version) references public.user_preferences(user_id,version) on delete cascade
);
create index history_expiry on public.recommendation_history(expires_at);
create table public.routes (
  id uuid primary key default gen_random_uuid(), user_id uuid not null,
  event_id uuid not null, candidate smallint not null check(candidate between 1 and 3),
  distance_m numeric not null check(distance_m>0 and distance_m<'Infinity'::numeric),
  duration_minutes numeric not null check(duration_minutes>0 and duration_minutes<'Infinity'::numeric),
  high_risk_m numeric not null check(high_risk_m between 0 and distance_m),
  light_risk numeric check(light_risk between 0 and 100),
  sidewalk_risk numeric check(sidewalk_risk between 0 and 100),
  traffic_risk numeric check(traffic_risk between 0 and 100),
  report_risk numeric check(report_risk between 0 and 100),
  unique(user_id,id), unique(event_id,candidate),
  foreign key(user_id,event_id) references public.recommendation_history(user_id,id) on delete cascade
);
create table public.route_segments (
  user_id uuid not null, route_id uuid not null, seq integer check(seq>0),
  length_m numeric not null check(length_m>0 and length_m<=50.01),
  risk numeric check(risk between 0 and 100),
  coverage numeric not null check(coverage between 0 and 1),
  primary key(user_id,route_id,seq),
  foreign key(user_id,route_id) references public.routes(user_id,id) on delete cascade
);
create table public.movement_logs (
  user_id uuid not null, event_id uuid not null, chosen_candidate smallint not null,
  completed_at timestamptz not null default now(),
  primary key(user_id,event_id),
  foreign key(user_id,event_id) references public.recommendation_history(user_id,id) on delete cascade,
  foreign key(event_id,chosen_candidate) references public.routes(event_id,candidate) on delete cascade
);
create table public.feedback (
  user_id uuid not null, event_id uuid not null,
  satisfaction smallint not null check(satisfaction between 1 and 5),
  segment_seq integer check(segment_seq>0),
  reason text check(reason in ('TOO_DARK','NO_SIDEWALK','HEAVY_TRAFFIC','DANGEROUS_CROSSING','ROAD_DAMAGE','CONSTRUCTION','OTHER')),
  primary key(user_id,event_id),
  foreign key(user_id,event_id) references public.movement_logs on delete cascade
);
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  location geography(Point,4326) not null,
  category text not null check(category in ('light','sidewalk','traffic','damage','construction','closure','other')),
  status text not null default 'pending' check(status in ('pending','approved','rejected','resolved')),
  created_at timestamptz not null default now(), verified_at timestamptz,
  check(status='pending' or verified_at is not null)
);
create index reports_owner on public.reports(user_id);
create index reports_spatial on public.reports using gist(location);

-- Supabase의 기본 권한을 먼저 제거한다. 공개 조회는 승인된 실제 자료만 허용한다.
alter table public.safety_points enable row level security;
revoke all on public.safety_points from public, anon, authenticated;
grant select on public.safety_points to anon,authenticated;
create policy approved_only on public.safety_points for select to anon,authenticated
  using (approved and not is_sample);

do $$
declare t text;
begin
  foreach t in array array['profiles','user_preferences','recommendation_history','routes',
      'route_segments','movement_logs','feedback','reports'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select,delete on public.%I to authenticated',t);
    execute format('create policy own_read on public.%I for select to authenticated using ((select auth.uid())=user_id)',t);
    execute format('create policy own_delete on public.%I for delete to authenticated using ((select auth.uid())=user_id)',t);
  end loop;
end $$;
grant insert(user_id,consent,consent_until), update(consent,consent_until) on public.profiles to authenticated;
create policy own_profile_insert on public.profiles for insert to authenticated with check ((select auth.uid())=user_id);
create policy own_profile_update on public.profiles for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
grant insert(user_id,location,category) on public.reports to authenticated;
create policy own_report_insert on public.reports for insert to authenticated with check ((select auth.uid())=user_id);

-- 동의 철회 시 기존 추천과 파생 기록도 지운다. 만료 후에는 신규 저장을 거절한다.
create function ongil_roads.require_consent() returns trigger language plpgsql set search_path='' as $$
begin
  perform 1 from public.profiles where user_id=new.user_id and consent and consent_until>=new.expires_at for update;
  if not found then raise exception '유효한 동의 기간이 필요합니다.'; end if;
  return new;
end $$;
create trigger valid_consent before insert or update on public.recommendation_history
for each row execute function ongil_roads.require_consent();
create function ongil_roads.withdraw() returns trigger language plpgsql set search_path='' as $$
begin
  delete from public.recommendation_history where user_id=new.user_id and
    (not new.consent or expires_at>new.consent_until);
  return new;
end $$;
create trigger consent_changed after update of consent,consent_until on public.profiles
for each row execute function ongil_roads.withdraw();
revoke all on function ongil_roads.withdraw(),ongil_roads.require_consent() from public;
reset search_path;
