from dataclasses import dataclass
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from .features import differences, pairs
from .evaluation import evaluate

MIN_TRAIN, MIN_TEST = 50,10
MODEL_SHARE = .20


@dataclass
class Run:
    reason: str
    sample: bool
    train_count: int=0
    test_count: int=0
    version: str|None=None
    pipeline: Pipeline|None=None
    metrics: dict|None=None
    share: float=0


def split(records,sample=False):
    unique={}
    for e in records:
        if e.sample!=sample or not e.valid():
            continue
        if e.event in unique and e!=unique[e.event]:
            raise ValueError('같은 선택 사건에 서로 다른 기록이 있습니다.')
        unique[e.event]=e
    ordered=sorted(unique.values(),key=lambda e:e.time)
    if not ordered:
        return [],[]
    cutoff=ordered[int(len(ordered)*.8)].time
    return [e for e in ordered if e.time<cutoff],[e for e in ordered if e.time>=cutoff]


def train(records,*,sample=False):
    train_set,test_set=split(records,sample)
    run=Run('insufficient_events',sample,len(train_set),len(test_set))
    if len(train_set)<MIN_TRAIN or len(test_set)<MIN_TEST:
        return run
    if any(len({y for e in group for _,_,y,_ in pairs(e)})<2 for group in (train_set,test_set)):
        run.reason='insufficient_classes'
        return run
    x,y,w=[],[],[]
    for event in train_set:
        for a,b,label,weight in pairs(event):
            delta=differences(a,b,event.night,event.weights)
            x.extend([delta,[-v for v in delta]])
            y.extend([label,1-label]);w.extend([weight/2]*2)
    pipeline=Pipeline([('scale',StandardScaler(with_mean=False)),
                       ('lr',LogisticRegression(fit_intercept=False,max_iter=1000,random_state=7))])
    pipeline.fit(x,y,scale__sample_weight=w,lr__sample_weight=w)
    run.version=('simulation' if sample else 'choice')+'-lr-v2-'+train_set[-1].time.strftime('%Y%m%dT%H%M%S%z')
    run.pipeline=pipeline
    run.metrics=evaluate(pipeline,test_set)
    if sample:
        run.reason='simulation_only'
    elif run.metrics['model']['log_loss'] < min(run.metrics[k]['log_loss'] for k in ('survey','equal')):
        run.reason='ready';run.share=MODEL_SHARE
    else:
        run.reason='baseline_not_beaten'
    return run
