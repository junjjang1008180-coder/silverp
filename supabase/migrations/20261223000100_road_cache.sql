-- 공개 도로망 전용. 개인별 후보/이동 궤적을 이 스키마에 넣지 않는다.
create extension if not exists postgis;
create schema ongil_roads;
revoke all on schema ongil_roads from public;
set search_path = pg_catalog, public, extensions;

create table ongil_roads.regions (
  code text primary key check (btrim(code) <> ''),
  parent_code text references ongil_roads.regions(code),
  name text not null,
  check (parent_code <> code)
);
create index region_parent on ongil_roads.regions(parent_code);

create table ongil_roads.segments (
  id bigint generated always as identity primary key,
  region_code text not null references ongil_roads.regions(code),
  source text not null,
  source_key text not null,
  source_date date not null,
  is_sample boolean not null,
  path geography(LineString,4326) not null check (st_length(path) > 0),
  revision bigint not null default 1 check (revision > 0),
  unique (is_sample, source, source_key)
);
create index road_region on ongil_roads.segments(region_code,is_sample);
create index road_path on ongil_roads.segments using gist(path);

-- 구간의 현재 revision과 일치하는 결과만 사용한다. 0(관측)과 NULL(자료 없음)을 구분한다.
create table ongil_roads.observations (
  segment_id bigint not null references ongil_roads.segments(id) on delete cascade,
  analysis_version text not null check (btrim(analysis_version) <> ''),
  revision bigint not null check (revision > 0),
  light_count integer check (light_count >= 0),
  nearest_light_m numeric check (nearest_light_m >= 0 and nearest_light_m < 'Infinity'::numeric),
  sidewalk_status text check (sidewalk_status in ('separated','mixed','absent')),
  accident_count integer check (accident_count >= 0),
  calculated_at timestamptz not null default now(),
  primary key(segment_id,analysis_version)
);

create function ongil_roads.bump_revision() returns trigger language plpgsql as $$
begin
  new.revision := old.revision + 1;
  return new;
end $$;
create trigger road_changed before update of path, source_date, source_key, source, is_sample
on ongil_roads.segments for each row execute function ongil_roads.bump_revision();

-- 자료 변경과 같은 트랜잭션에서 호출한다. 추가/삭제는 없는 쪽을 NULL로 전달한다.
create function ongil_roads.invalidate(before_shape geography, after_shape geography,
                                      radius_m double precision, sample boolean)
returns bigint language plpgsql set search_path = pg_catalog, public, extensions as $$
declare affected bigint;
begin
  if (before_shape is null and after_shape is null) or sample is null or radius_m is null
     or radius_m < 0 or radius_m >= 'Infinity'::double precision then
    raise exception '변경 위치, 반경 및 자료 유형을 확인하세요.';
  end if;
  update ongil_roads.segments s set revision = revision + 1
  where s.is_sample = sample and (st_dwithin(s.path,before_shape,radius_m)
                                or st_dwithin(s.path,after_shape,radius_m));
  get diagnostics affected = row_count;
  return affected;
end $$;

-- 한 번에 여러 도로를 조회한다. 누락된 ID는 미분석으로 처리한다.
create function ongil_roads.lookup(ids bigint[], algorithm text, sample boolean)
returns setof ongil_roads.observations language sql stable as $$
  select o.* from ongil_roads.segments s join ongil_roads.observations o
    on o.segment_id=s.id and o.revision=s.revision
  where s.id=any(ids) and s.is_sample=sample and o.analysis_version=algorithm
$$;
revoke all on all functions in schema ongil_roads from public;
reset search_path;
