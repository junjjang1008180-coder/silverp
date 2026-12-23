-- 공개 클라이언트는 호출할 수 없다. 좌표는 쿼리 매개변수로만 사용한다.
grant usage on schema ongil_roads to service_role;
grant select on ongil_roads.coverage,ongil_roads.segments to service_role;
grant execute on function ongil_roads.analyze_segments(jsonb,boolean,jsonb) to service_role;
create function public.ongil_risk_inputs(parts jsonb, sample boolean, radii jsonb)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public,extensions as $$
  with measured as materialized (
    select part, ord, st_setsrid(st_geomfromgeojson(part->'geometry'),4326)::geography path
    from jsonb_array_elements(ongil_roads.analyze_segments(parts,sample,radii))
      with ordinality as r(part,ord)
  )
  select jsonb_agg(m.part || jsonb_build_object('events',coalesce(e.items,'[]'::jsonb)) order by ord)
  from measured m cross join lateral (
    select jsonb_agg(jsonb_build_object('category',s.category,'source_date',s.source_date,
      'distance_m',st_distance(m.path,s.shape),'severity',s.severity,
      'approved',s.approved,'resolved',s.resolved_at is not null)) items
    from public.safety_points s where s.is_sample=sample and s.approved and s.resolved_at is null
      and s.category in ('accident','report')
      and st_dwithin(s.shape,m.path,greatest((radii->>'accident')::float8,(radii->>'report')::float8))
      and st_distance(m.path,s.shape)<=(radii->>s.category)::float8
  ) e
$$;
revoke all on function public.ongil_risk_inputs(jsonb,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.ongil_risk_inputs(jsonb,boolean,jsonb) to service_role;
notify pgrst,'reload schema';
