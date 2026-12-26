from dataclasses import replace
import pytest

from app.ai.features import differences,pairs
from app.ai.training import split,train
from app.ai.prediction import compare
from scripts.simulate_training import simulate


def test_unusable_choices_and_no_model():
    events=simulate(10)
    e=events[1]
    assert train(events).pipeline is None
    few=train(events,sample=True)
    assert few.reason=='insufficient_events'
    assert not replace(e,candidates=e.candidates[:1]).valid()
    assert not replace(e,selected=4).valid()
    a,b=e.candidates
    for run in (None,few):
        result=compare(a,b,e.weights,e.night,run)
        assert not result['model_used'] and result['method']=='survey'
    assert compare(replace(a,risks=(None,0,0,0)),b,e.weights,e.night)['probability_a'] is None


def test_no_leakage_or_duplicate_events():
    events=simulate(100)
    events[79]=replace(events[79],time=events[80].time)
    a,b=split(list(reversed(events))+events,True)
    assert len(a)+len(b)==100 and a[-1].time<b[0].time
    assert not {e.event for e in a}&{e.event for e in b}
    assert all(sum(w for _,_,_,w in pairs(e))==1 for e in events)
    assert train([replace(e,selected=1) for e in events],sample=True).reason=='insufficient_classes'


def test_simulation_cannot_be_used_as_real():
    events=simulate(100)
    run=train(events,sample=True)
    assert run.reason=='simulation_only' and run.share==0
    e=events[-1];a,b=e.candidates[:2]
    assert not compare(a,b,e.weights,e.night,run)['model_used']
    x=differences(a,b,e.night,e.weights)
    assert len(x)==run.pipeline.n_features_in_==42
    p=run.pipeline.predict_proba([x,[-v for v in x]])[:,1]
    assert sum(p)==pytest.approx(1)
    altered=events[:80]+[replace(t,candidates=tuple(replace(c,meters=c.meters*10) for c in t.candidates)) for t in events[80:]]
    retrained=train(altered,sample=True)
    assert retrained.pipeline['scale'].scale_==pytest.approx(run.pipeline['scale'].scale_)
