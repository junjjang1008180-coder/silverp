from datetime import date, datetime
from zoneinfo import ZoneInfo

from . import risk_config as cfg

SEOUL = ZoneInfo('Asia/Seoul')


def is_night(when: datetime) -> bool:
    hour = when.astimezone(SEOUL).hour
    return hour >= cfg.NIGHT_START or hour < cfg.NIGHT_END


def color(score):
    if score is None:
        return 'GRAY'
    if score < cfg.YELLOW:
        return 'GREEN'
    return 'YELLOW' if score < cfg.RED else 'RED'


def weighted(values):
    observed = {k:v for k,v in values.items() if v is not None}
    total = sum(cfg.WEIGHTS[k] for k in observed)
    coverage = total / sum(cfg.WEIGHTS.values())
    if not total or coverage < cfg.MIN_COVERAGE:
        return None, coverage
    return round(sum(cfg.WEIGHTS[k]*v for k,v in observed.items())/total, 2), coverage


def factors(part, when, radii):
    return _factors(part, when.astimezone(SEOUL).date(), is_night(when), radii)


def _factors(part, today, night, radii):
    covered = part['data_coverage']
    out = dict.fromkeys(cfg.WEIGHTS)
    if covered['light'] and part['streetlight_count'] is not None:
        expected = cfg.LIGHT_PER_50M*part['length_m']/50
        density_gap = max(0, 1-part['streetlight_count']/expected)
        distance = part['nearest_light_distance_m']
        distance_gap = 1 if distance is None else min(1,distance/radii.light)
        out['light'] = 100*(cfg.DENSITY_SHARE*density_gap+(1-cfg.DENSITY_SHARE)*distance_gap)*(1 if night else cfg.DAY_FACTOR)
    if covered['sidewalk']:
        out['sidewalk'] = cfg.SIDEWALK.get(part['sidewalk_status'])
    for category in ('accident','report'):
        if not covered[category]:
            continue
        risks=[]
        for event in part['events']:
            if event['category']!=category or not event['approved'] or event['resolved']:
                continue
            age = (today-date.fromisoformat(event['source_date'])).days
            if age<0:
                continue
            if category=='accident':
                impact = 100*max(0,1-event['distance_m']/radii.accident)
                risks.append(impact * 2**(-age/cfg.ACCIDENT_HALF_DAYS))
            elif event['severity'] is not None:
                risks.append(event['severity'] * 2**(-age/cfg.REPORT_HALF_DAYS))
            else:
                break  # 심각도 미상은 위험 0점이 아니다.
        else:
            out[category] = max(risks,default=0)
    return {k:None if v is None else round(v,4) for k,v in out.items()}


def evaluate(parts, when: datetime, radii):
    today,night=when.astimezone(SEOUL).date(),is_night(when)
    segments=[]
    labels={'light':'조명 부족 추정','sidewalk':'보행 공간 미분리','accident':'사고 다발지역 인접','report':'확인된 미해결 제보'}
    for part in parts:
        values=_factors(part,today,night,radii)
        score,coverage=weighted(values)
        reasons=[labels[k] for k,v in values.items() if v is not None and v>=cfg.YELLOW]
        if score is None:
            reasons.insert(0,'분석 자료 부족')
        if part['blocked']:
            reasons.insert(0,'통행금지')
        public={k:v for k,v in part.items() if k not in ('events','road_matches')}
        segments.append(dict(**public, risk_score=score, coverage=coverage, color=color(score),
                             factors=values, reason=' · '.join(reasons) or '관측 항목별 지수 30 미만'))
    known=[s for s in segments if s['risk_score'] is not None]
    red=[s for s in known if s['color']=='RED']
    def length(items):
        return sum(s['length_m'] for s in items)
    total,usable=length(segments),length(known)
    score=round(sum(s['risk_score']*s['length_m'] for s in known)/usable,2) if usable else None
    return dict(risk_score=score,color=color(score),distance_m=round(total,3),
                analyzed_m=round(usable,3),unanalyzed_m=round(total-usable,3),
                coverage=round(sum(s['length_m']*s['coverage'] for s in segments)/total,4),
                high_risk_count=len(red),high_risk_m=round(length(red),3),
                low_light_m=round(length(s for s in segments if (s['factors']['light'] or 0)>=cfg.RED),3),
                blocked=any(s['blocked'] for s in segments),segments=segments)
