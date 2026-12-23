from .features import differences,valid_weights
from .evaluation import survey_probability


def compare(a,b,weights,night,run=None):
    if not a.valid() or not b.valid() or not valid_weights(weights):
        return {'method':'insufficient_information','probability_a':None,'model_used':False,'model_weight':0,'model_version':None}
    probability=survey_probability(a,b,weights)
    use=bool(run and not run.sample and run.reason=='ready' and run.pipeline is not None and run.share>0)
    if use:
        features=differences(a,b,night,weights,min(a.minutes,b.minutes))
        learned=float(run.pipeline.predict_proba([features])[0,1])
        probability=(1-run.share)*probability+run.share*learned
    return dict(method='survey_and_choice' if use else 'survey',probability_a=probability,
                model_used=use,model_weight=run.share if use else 0,model_version=run.version if use else None)
