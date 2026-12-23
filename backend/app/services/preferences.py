from typing import Annotated
from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator

from . import preference_config as cfg

Score = Annotated[StrictInt,Field(ge=1,le=5)]
EXAMPLES = {}
for key, title in [('light','조명 중시'),('sidewalk','인도 중시'),('traffic','교통 중시')]:
    values = {q:5 if group==key else 1 for group,qs in cfg.QUESTIONS.items() for q in qs}
    EXAMPLES[key]={'summary':title,'value':{**values,'max_detour_minutes':5}}
EXAMPLES['default']={'summary':'무응답 · 기본값','value':{}}


class Survey(BaseModel):
    model_config=ConfigDict(extra='forbid')
    avoid_dark: Score|None = Field(None,title='어두운 골목을 피하고 싶어요')
    prefer_light: Score|None = Field(None,title='밝은 길을 선호해요')
    avoid_mixed: Score|None = Field(None,title='차와 함께 걷는 길이 불편해요')
    prefer_sidewalk: Score|None = Field(None,title='차도와 분리된 인도를 선호해요')
    avoid_crossing: Score|None = Field(None,title='사고가 잦은 교차로를 피하고 싶어요')
    avoid_damage: Score|None = Field(None,title='공사 중이거나 파손된 길을 피하고 싶어요')
    max_detour_minutes: StrictInt = Field(cfg.DEFAULT_DETOUR,title='허용 우회 시간(분)',json_schema_extra={'enum':[0,3,5,10]})

    @field_validator('max_detour_minutes')
    @classmethod
    def check_minutes(cls,value):
        if value not in (0,3,5,10):
            raise ValueError('0, 3, 5, 10분 중 선택하세요.')
        return value


def calculate(survey: Survey):
    data=survey.model_dump()
    answers={q:v for q,v in data.items() if q!='max_detour_minutes'}
    observed=any(v is not None for v in answers.values())
    weights=cfg.DEFAULT.copy()
    if observed:
        # 기본 가중치 × 10을 무응답의 항목별 점수로 쓴다(3.5, 3, 2, 1.5).
        means={k:sum(answers[q] if answers[q] is not None else cfg.DEFAULT[k]*10 for q in qs)/len(qs)
               for k,qs in cfg.QUESTIONS.items()}
        total=sum(means.values())
        raw={k:(1-cfg.SURVEY_SHARE)*cfg.DEFAULT[k]+cfg.SURVEY_SHARE*v/total for k,v in means.items()}
        # 최소 비중을 먼저 확보하고 남은 비중을 초과분에 비례해 배정한다.
        excess={k:max(0,v-cfg.MIN_WEIGHT) for k,v in raw.items()}
        remaining=1-len(raw)*cfg.MIN_WEIGHT
        weights={k:round(cfg.MIN_WEIGHT+remaining*v/sum(excess.values()),6) for k,v in excess.items()}
        high=max(weights,key=weights.get)
        weights[high]=round(weights[high]+1-sum(weights.values()),6)
    return {'weights':weights,'answers':answers,'max_detour_minutes':survey.max_detour_minutes,
            'origin':'survey' if observed else 'default','model_used':False}
