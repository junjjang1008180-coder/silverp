"""학습 전용 연결로만 읽는다. 사용자 식별 정보, 주소, 원본 위치는 조회하지 않는다."""
from .features import Candidate, Choice

QUERY = '''
select h.id, h.created_at, h.is_night, m.chosen_candidate,
       array[u.light,u.sidewalk,u.traffic,u.report],
       jsonb_agg(jsonb_build_array(r.candidate,r.distance_m,r.duration_minutes,
         r.light_risk,r.sidewalk_risk,r.traffic_risk,r.report_risk,r.high_risk_m)
         order by r.candidate)
from public.recommendation_history h
join public.profiles p on p.user_id=h.user_id
join public.user_preferences u on u.user_id=h.user_id and u.version=h.preference_version
join public.movement_logs m on m.user_id=h.user_id and m.event_id=h.id
join public.routes r on r.user_id=h.user_id and r.event_id=h.id
where p.consent and not p.is_sample and not h.is_sample and p.consent_until>now() and h.expires_at>now()
  and m.completed_at>=h.created_at and m.completed_at<=now()
group by h.id,h.created_at,h.is_night,m.chosen_candidate,u.light,u.sidewalk,u.traffic,u.report
having count(*) between 2 and 3
 and bool_and(r.light_risk is not null and r.sidewalk_risk is not null
              and r.traffic_risk is not null and r.report_risk is not null)
order by h.created_at
'''


def load(connection):
    for eid,when,night,chosen,weights,rows in connection.execute(QUERY):
        candidates=tuple(Candidate(r[0],r[1],r[2],tuple(r[3:7]),r[7]) for r in rows)
        yield Choice(str(eid),when,candidates,chosen,night,tuple(map(float,weights)),False)
