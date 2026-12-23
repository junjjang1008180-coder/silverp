"""재현 가능한 가상 선택 실험. 실제 저장소나 추천 모델에는 쓰지 않는다."""
from datetime import datetime,timedelta,timezone
import json
import random

from app.ai.features import Candidate,Choice
from app.ai.training import train


def simulate(count=600,seed=17):
    rng=random.Random(seed)
    start=datetime(2026,1,1,tzinfo=timezone.utc)
    events=[]
    for n in range(count):
        night=rng.choice([True,False])
        weights=rng.choice([(.55,.15,.15,.15),(.15,.55,.15,.15),(.15,.15,.55,.15)])
        options=[]
        for k in range(1,4 if n%3==0 else 3):
            meters=rng.randint(550,1450)
            risks=tuple(rng.randint(0,100) for _ in range(4))
            options.append(Candidate(k,meters,meters/75+rng.random(),risks,rng.randint(0,240)))
        def cost(c):
            return (c.minutes*.3 + sum(v*w for v,w in zip(c.risks,weights))*.04
                    + c.red_m*.022 + night*c.risks[0]*.045 + rng.gauss(0,1.2))
        selected=min(options,key=cost).number
        events.append(Choice(f'sim-{n}',start+timedelta(hours=n),tuple(options),selected,night,weights,True))
    return events


if __name__=='__main__':
    run=train(simulate(),sample=True)
    print(json.dumps({k:v for k,v in vars(run).items() if k!='pipeline'},indent=2))
