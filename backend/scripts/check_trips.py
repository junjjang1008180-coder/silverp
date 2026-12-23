"""전용 테스트 환경에서만 실행. 이 실행에서 만든 임시 계정만 정리한다."""
import secrets
import httpx
from app.config import Settings
from app.api.recommend import demo


def check():
    cfg=Settings()
    key=cfg.supabase_service_role_key.get_secret_value()
    anon=cfg.supabase_anon_key.get_secret_value()
    auth=cfg.supabase_url+'/auth/v1'
    admin={'apikey':key,'Authorization':'Bearer '+key}
    api='http://localhost:5173/api/v1/'
    users=[]
    sessions=[]
    with httpx.Client(timeout=20) as c:
        def call(method,path,index=0,body=None,status=200):
            r=c.request(method,api+path,headers=sessions[index],json=body)
            if r.status_code!=status:
                raise RuntimeError((path,r.status_code,r.json().get('error')))
            return r.json()
        try:
            for n in range(2):
                account={'email':'ongil-'+secrets.token_hex(12)+'@example.com','password':secrets.token_urlsafe(28)+'A7!'}
                r=c.post(auth+'/admin/users',headers=admin,json={**account,'email_confirm':True})
                assert r.is_success,r.status_code
                uid=r.json()['id'];users.append(uid)
                r=c.post(cfg.supabase_url+'/rest/v1/profiles',headers=admin,json={'user_id':uid,'is_sample':True})
                assert r.is_success,r.status_code
                r=c.post(auth+'/token?grant_type=password',headers={'apikey':anon},json=account)
                assert r.is_success,r.status_code
                sessions.append({'Authorization':'Bearer '+r.json()['access_token']})
                survey=dict(avoid_dark=3,prefer_light=3,avoid_mixed=3,prefer_sidewalk=4,avoid_crossing=3,avoid_damage=3)
                initial=call('POST','preferences',n,survey,201)
            request=demo('light');request.pop('survey')
            assert 'event_id' not in call('POST','recommend',body=request)
            result=call('POST','recommend',body=dict(request,save_for_30_days=True))
            completion=dict(event_id=result['event_id'],chosen_candidate=1)
            feedback=dict(event_id=result['event_id'],satisfaction=1,reason='TOO_DARK',segment_seq=2)
            call('POST','trips/complete',1,completion,404)
            call('POST','feedback',body=feedback,status=409)
            call('POST','trips/complete',body=completion)
            call('POST','trips/complete',body=completion,status=409)
            call('POST','feedback',body=dict(feedback,segment_seq=500),status=422)
            change=call('POST','feedback',body=feedback)
            call('POST','feedback',body=feedback,status=409)
            assert len(call('GET','preferences/history')['changes'])==1
            assert not call('GET','preferences/history',1)['changes']
            assert call('GET','preferences/me',1)==initial
            new=call('POST','recommend',body=request)
            print('light',change['before'][0],change['after'][0], 'ranking',result['recommendations']['PERSONALIZED'],new['recommendations']['PERSONALIZED'])
            assert result['recommendations']['PERSONALIZED']=='east' and new['recommendations']['PERSONALIZED']=='west'
            assert call('DELETE','me/movement-history',1)['deleted_events']==0
            assert call('DELETE','me/movement-history')['deleted_events']==1
            assert call('GET','preferences/me')==initial
            assert not call('GET','preferences/history')['changes']
            assert call('POST','recommend',body=request)['recommendations']==result['recommendations']
            print('PASS: no consent, isolation, duplicate, history, invalid segment, deletion, restored survey')
        finally:
            for uid in users:
                print('fixture cleanup',c.delete(auth+'/admin/users/'+uid,headers=admin).status_code)


if __name__=='__main__':
    check()
