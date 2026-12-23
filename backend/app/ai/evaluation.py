from math import exp


def survey_probability(a,b,weights):
    def cost(c):
        return sum(r*w for r,w in zip(c.risks,weights))/20 + c.minutes/4
    return 1/(1+exp(max(-30,min(30,cost(a)-cost(b)))))


def metrics(y,p,weights):
    from sklearn.metrics import accuracy_score, log_loss
    return dict(accuracy=round(float(accuracy_score(y,[int(v>=.5) for v in p],sample_weight=weights)),5),
                log_loss=round(float(log_loss(y,p,labels=[0,1],sample_weight=weights)),5))


def evaluate(pipeline,events):
    from .features import pairs
    x,y,w,base=[],[],[],[]
    for e in events:
        chosen=next(c for c in e.candidates if c.number==e.selected)
        alternatives=[c for c in e.candidates if c.number!=e.selected]
        for (features,label,weight),alt in zip(pairs(e),alternatives):
            a,b=sorted((chosen,alt),key=lambda c:c.number)
            x.append(features);y.append(label);w.append(weight)
            base.append(survey_probability(a,b,e.weights))
    return {'model':metrics(y,pipeline.predict_proba(x)[:,1],w),
            'survey':metrics(y,base,w),'equal':metrics(y,[.5]*len(y),w)}
