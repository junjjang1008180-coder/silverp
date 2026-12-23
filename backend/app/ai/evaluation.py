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
    from .features import differences, pairs
    x,y,w,base=[],[],[],[]
    for e in events:
        for a,b,label,weight in pairs(e):
            x.append(differences(a,b,e.night,e.weights));y.append(label);w.append(weight)
            base.append(survey_probability(a,b,e.weights))
    return {'model':metrics(y,pipeline.predict_proba(x)[:,1],w),
            'survey':metrics(y,base,w),'equal':metrics(y,[.5]*len(y),w)}
