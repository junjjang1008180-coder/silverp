set search_path=public,extensions;
-- 검수한 조사 범위만 등록한다. 행정경계나 시설 한 건의 존재는 조사 완료 근거가 아니다.
create table ongil_roads.coverage (
  id bigint generated always as identity primary key,
  category text not null check(category in ('light','accident','report','sidewalk')),
  area geography(MultiPolygon,4326) not null check(st_isvalid(area::geometry)),
  source text not null, source_date date not null,
  is_sample boolean not null, approved boolean not null default false
);
create index coverage_area on ongil_roads.coverage using gist(area);

create function ongil_roads.analyze_segments(parts jsonb, sample boolean, radii jsonb)
returns jsonb language sql stable set search_path=pg_catalog,public,extensions as $$
with input as materialized (
  select item,ord,st_setsrid(st_geomfromgeojson(item->'geometry'),4326)::geography as path
  from jsonb_array_elements(parts) with ordinality as t(item,ord)
), sources as (
  select key as category,value::float8 as radius from jsonb_each_text(radii)
  union all select 'sidewalk',0
), measured as (
  select i.*, cov.flags, obs.*, rd.matches
  from input i
  cross join lateral (
    select jsonb_object_agg(s.category,exists(
      select from ongil_roads.coverage c where c.category=s.category and c.approved
        and c.is_sample=sample and st_intersects(c.area,i.path)
        and st_covers(c.area::geometry, i.path::geometry)
        and (s.radius=0 or st_distance(st_boundary(c.area::geometry)::geography,i.path)>=s.radius)
    )) flags from sources s
  ) cov
  cross join lateral (
    select count(*) filter(where category='light' and d<=(radii->>'light')::float8) lights,
      min(d) filter(where category='light' and d<=(radii->>'light')::float8) nearest,
      count(*) filter(where category='accident' and d<=(radii->>'accident')::float8) accidents,
      count(*) filter(where category='report' and d<=(radii->>'report')::float8) reports,
      bool_or(category='mixed' and shared_length>0) mixed,
      bool_or(category='sidewalk' and shared_length>=st_length(i.path)-0.0001) walkway,
      bool_or(category='closure' and d=0) blocked
    from (
      select p.category,st_distance(p.shape,i.path) d,
        case when p.category in ('mixed','sidewalk') then
          st_length(st_collectionextract(st_intersection(p.shape::geometry,i.path::geometry),2)::geography)
        end shared_length
      from public.safety_points p
      where p.approved and p.is_sample=sample and p.resolved_at is null
        and st_dwithin(p.shape,i.path,(select max(radius) from sources))
    ) near_path
  ) obs
  cross join lateral (
    -- 일치하는 선만 사용한다. 평행한 인접 도로나 한 점에서 교차하는 도로는 제외한다.
    select jsonb_agg(jsonb_build_object('road_id',id,'overlap_m',st_length(piece::geography),
      'same_direction',st_linelocatepoint(road,st_startpoint(piece)) < st_linelocatepoint(road,st_endpoint(piece)))
      order by id) matches
    from (
      select s.id,s.path::geometry road,
        (st_dump(st_sharedpaths(i.path::geometry,s.path::geometry))).geom piece
      from ongil_roads.segments s where s.is_sample=sample and st_intersects(s.path,i.path)
    ) q where st_dimension(piece)=1 and st_length(piece::geography)>0
  ) rd
)
select coalesce(jsonb_agg(item || jsonb_build_object(
  'data_coverage',flags,
  'streetlight_count',case when lights>0 or (flags->>'light')::boolean then lights end,
  'nearest_light_distance_m',nearest,
  'accident_risk_count',case when accidents>0 or (flags->>'accident')::boolean then accidents end,
  'verified_report_count',case when reports>0 or (flags->>'report')::boolean then reports end,
  'sidewalk_status',case when mixed and walkway then 'unknown' when mixed then 'mixed'
                         when walkway then 'separated' else 'unknown' end,
  'blocked',coalesce(blocked,false),'road_matches',coalesce(matches,'[]'::jsonb)
) order by ord),'[]'::jsonb) from measured
$$;
revoke all on function ongil_roads.analyze_segments(jsonb,boolean,jsonb) from public,anon,authenticated;
reset search_path;
