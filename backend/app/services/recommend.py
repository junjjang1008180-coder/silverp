from ..ai.features import Candidate
from ..ai.prediction import compare
from .risk import is_night

MIN_ANALYZED = .8
MAJOR_SEVERITY = 90
FACTORS = ('light','sidewalk','accident','report')
LABELS = ('조명 부족','보행 공간','교통','제보')


def major_hazard(parts):
    return any(e['category']=='report' and e['approved'] and not e['resolved']
               and (e['severity'] or 0)>=MAJOR_SEVERITY for p in parts for e in p['events'])


def candidate(route,n):
    parts=route['segments']
    total=sum(p['length_m'] for p in parts)
    risks=[]
    for key in FACTORS:
        known=[p for p in parts if p['factors'][key] is not None and p['risk_score'] is not None]
        length=sum(p['length_m'] for p in known)
        if length<total*MIN_ANALYZED:
            return None
        risks.append(sum(p['length_m']*p['factors'][key] for p in known)/length)
    return Candidate(n,route['distance_m'],route['duration_minutes'],tuple(risks),route['high_risk_m'])


def rank(routes,preferences,when,run=None):
    return rank_with_candidates(routes,preferences,when,run)[0]


def rank_with_candidates(routes,preferences,when,run=None):
    limit=preferences['max_detour_minutes']
    weights=tuple(preferences['weights'][k] for k in ('light','sidewalk','traffic','report'))
    night=is_night(when)
    allowed=[r for r in routes if not r['blocked'] and not r['major_hazard']]
    fastest_time=min((r['duration_minutes'] for r in allowed),default=None)
    eligible=[]
    reasons={'BLOCKED':'통행금지','MAJOR_HAZARD':'확인된 중대 위험','DETOUR':'우회 시간 초과','NO_DATA':'분석 자료 부족'}
    for n,r in enumerate(routes,1):
        r['candidate_number']=n
        r['extra_minutes']=None if fastest_time is None or r['blocked'] or r['major_hazard'] else round(r['duration_minutes']-fastest_time,6)
        r['suitability']=None
        if r['blocked']:
            code='BLOCKED'
        elif r['major_hazard']:
            code='MAJOR_HAZARD'
        elif r['extra_minutes']>limit:
            code='DETOUR'
        elif r['risk_score'] is None or r['analyzed_m']<MIN_ANALYZED*r['distance_m']:
            code='NO_DATA'
        else:
            c=candidate(r,n)
            code=None if c else 'NO_DATA'
            if c:
                eligible.append((r,c))
        r['excluded_reason']=reasons.get(code)
    result=dict(routes=routes,max_detour_minutes=limit,method='survey',model_used=False,model_version=None,model_weight=0,
                recommendations=dict(FASTEST=None,LOWEST_RISK=None,PERSONALIZED=None))
    if not eligible:
        result['method']='none'
        details=' · '.join(dict.fromkeys(r['excluded_reason'] for r in routes)) or '후보 없음'
        return dict(**result,reason='추천 가능한 경로가 없어요. '+details),eligible
    for r,c in eligible:
        comps=[compare(c,alt,weights,night,run) for _,alt in eligible if alt!=c]
        if comps:
            r['suitability']=round(100*sum(v['probability_a'] for v in comps)/len(comps),2)
            result.update({k:comps[0][k] for k in ('method','model_used','model_weight','model_version')})
        else:
            result['method']='only_eligible'
    fast=min(eligible,key=lambda t:(t[1].minutes,t[0]['risk_score']))
    low=min(eligible,key=lambda t:(t[0]['risk_score'],t[1].minutes))
    pick=min(eligible,key=lambda t:(-(t[0]['suitability'] or 0),t[1].minutes,t[0]['risk_score']))
    result['recommendations']=dict(zip(('FASTEST','LOWEST_RISK','PERSONALIZED'),[t[0]['route_id'] for t in (fast,low,pick)]))
    if len(eligible)==1:
        result['reason']='통행 조건과 우회 시간, 자료 기준을 모두 충족하는 경로가 하나예요.'
        return result,eligible
    alt=fast if fast!=pick else max((t for t in eligible if t!=pick),key=lambda t:t[0]['suitability'])
    diff=round((pick[1].minutes-alt[1].minutes)*60)
    time='시간은 같고' if diff==0 else f"{abs(diff)}초 {'더 걸리고' if diff>0 else '덜 걸리고'}"
    changes=[round(y-x,2) for x,y in zip(pick[1].risks,alt[1].risks)]
    i=max(range(4),key=lambda j:weights[j]*changes[j])
    if changes[i]>0:
        text=f'{LABELS[i]} 위험 지수가 {changes[i]:g}점 낮아요.'
    else:
        margin=round(pick[0]['suitability']-alt[0]['suitability'],2)
        text=f'적합도가 {margin:g}점 높아요.' if margin else '적합도도 같아요.'
    result['reason']=f"{alt[0]['route_id']} 경로와 비교하면 {time} {text}"
    return result,eligible
