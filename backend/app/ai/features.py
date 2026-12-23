"""좌표 없이 같은 시점에 제시된 후보끼리 비교한다."""
from dataclasses import dataclass
from datetime import datetime
from math import isfinite


@dataclass(frozen=True)
class Candidate:
    number: int
    meters: float
    minutes: float
    risks: tuple[float, float, float, float]  # 조명, 보행, 교통, 제보
    red_m: float

    def valid(self):
        return (len(self.risks)==4 and all(v is not None and isfinite(v) and 0<=v<=100 for v in self.risks)
                and isfinite(self.meters) and isfinite(self.minutes) and self.meters>0
                and self.minutes>0 and 0<=self.red_m<=self.meters)


@dataclass(frozen=True)
class Choice:
    event: str
    time: datetime
    candidates: tuple[Candidate,...]
    selected: int
    night: bool
    weights: tuple[float,float,float,float]
    sample: bool

    def valid(self):
        ids={c.number for c in self.candidates}
        return (bool(self.event) and self.time.utcoffset() is not None and
                2<=len(ids)==len(self.candidates)<=3 and self.selected in ids and
                all(c.valid() for c in self.candidates) and valid_weights(self.weights))


def valid_weights(weights):
    return len(weights)==4 and all(isfinite(w) and 0<=w<=1 for w in weights) and abs(sum(weights)-1)<1e-6


def differences(a,b,night,weights,fastest):
    def raw(c):
        return [c.meters,c.minutes,c.minutes-fastest,*c.risks,c.red_m]
    delta=[x-y for x,y in zip(raw(a),raw(b))]
    return delta + [x*int(night) for x in delta] + [x*w for w in weights for x in delta]


def pairs(event):
    selected=next(c for c in event.candidates if c.number==event.selected)
    fastest=min(c.minutes for c in event.candidates)
    for alt in event.candidates:
        if alt.number==selected.number:
            continue
        a,b=sorted((selected,alt),key=lambda c:c.number)
        x=differences(a,b,event.night,event.weights,fastest)
        yield x,int(a==selected),1/(len(event.candidates)-1)
