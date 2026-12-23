// 프로젝트 루트에서 컴파일한 api-client.js 경로를 인수로 실행한다. 실제 계정과 외부 요청은 사용하지 않는다.
const {PGlite}=require('@electric-sql/pglite')
const {postgis}=require('@electric-sql/pglite-postgis')
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const fs=require('node:fs'), assert=require('node:assert/strict')
const {createOngil,guidance,sampleRequest}=require(require('node:path').resolve(process.argv[2]))
const uid='00000000-0000-4000-8000-000000000003'
const db=new PGlite({extensions:{postgis}})
async function sql(path,b){
  const one=async (text,params)=>(await db.query('select '+text+' as value',params)).rows[0].value
  switch(path){
    case '/auth/v1/user':return {id:uid}
    case '/rest/v1/rpc/ongil_save_survey':return one('ongil_save_survey($1,$2,$3,$4)',[b.initial,b.scores,b.detour,b.weights])
    case '/rest/v1/user_preferences':return one('(select jsonb_agg(t) from (select * from user_preferences where user_id=$1 order by version desc limit 1) t)',[uid])
    case '/rest/v1/rpc/ongil_risk_inputs':return one('ongil_risk_inputs($1,$2,$3)',[JSON.stringify(b.parts),b.sample,JSON.stringify(b.radii)])
    case '/rest/v1/rpc/ongil_trip':return one('ongil_trip($1,$2,$3)',[b.who,b.action,JSON.stringify(b.payload)])
    default: throw Error('unknown fixture')
  }
}
async function main(){
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;
    create table auth.users(id uuid primary key);insert into auth.users values('${uid}');
    create function auth.uid() returns uuid language sql as $$ select '${uid}'::uuid $$;`)
  for(const f of fs.readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort())await db.exec(fs.readFileSync('supabase/migrations/'+f,'utf8'))
  for(const f of ['risk','recommend'])await db.exec(fs.readFileSync(`backend/data/sample/${f}.sql`,'utf8'))
  await db.exec(`insert into profiles(user_id,is_sample) values('${uid}',true)`)
  const py=spawn(process.env.PYTHON||'python',['-m','scripts.bridge_fixture'],{cwd:'backend',stdio:['pipe','pipe','inherit']})
  const lines=createInterface({input:py.stdout})[Symbol.asyncIterator]()
  const read=async()=>JSON.parse((await lines.next()).value)
  const send=obj=>py.stdin.write(JSON.stringify(obj)+'\n')
  try{
    assert((await read()).ready)
    let authCalls=0
    global.fetch=async (url,opt)=>{
      assert.equal(new URL(url).host,'fixture.invalid')
      send({method:opt.method,path:new URL(url).pathname,signed:!!opt.headers.Authorization,body:opt.body && JSON.parse(opt.body)})
      let msg=await read()
      while(msg.path){
        if(msg.path==='/auth/v1/user') authCalls++
        try{send({status:200,data:await sql(msg.path,msg.body)})}
        catch(e){if(!/^PT\d{3}$/.test(e.code))throw e;send({status:Number(e.code.slice(2)),data:{code:e.code}})}
        msg=await read()
      }
      return Response.json(msg.data,{status:msg.status})
    }
    const fixed=createOngil({mode:'sample'}), input=sampleRequest()
    const snapshot=await fixed.recommend(input)
    await assert.rejects(fixed.recommend({...input,is_sample:false}),{code:'SAMPLE_ONLY'})
    const api=createOngil({mode:'server',origin:'https://fixture.invalid',getToken:async()=>'fixture'})
    const result=await api.recommend(input)
    assert.deepEqual(snapshot.recommendations,result.recommendations)
    assert(!result.event_id && !result.model_used)
    const east=guidance(result.routes.find(r=>r.route_id==='east'))
    assert(east.canNavigate && east.notices.some(n=>n.type==='DARK'))
    assert.equal(east.map.features[0].properties.color,'YELLOW')
    assert.deepEqual(east.notices[0].coordinates,[129,36])
    for(const n of east.notices)assert(n.message.length<=32 && n.segment_id && n.level)
    const unknown=await api.recommend({...input,is_sample:false})
    assert(Object.values(unknown.recommendations).every(id=>id===null))
    const none=guidance(unknown.routes[0]);assert(!none.canNavigate && none.notices.every(n=>n.type==='UNKNOWN'))
    const blocked=await api.analyze({is_sample:true,at:input.at,route_id:'closed',geometry:{type:'LineString',coordinates:[[128,36],[128,36.0018]]}})
    const stop=guidance({...result.routes[0],...blocked})
    assert(!stop.canNavigate && stop.notices.some(n=>n.level==='STOP'))
    assert.deepEqual(stop.map.features.map(f=>f.properties.color),['GREEN','YELLOW','RED','GRAY'])
    await assert.rejects(api.recommend({...input,routes:input.routes.slice(0,1)}),{code:'INVALID_ROUTE'})
    console.log('PASS: sample, map, watch, missing, closure, invalid route')
    await api.register({avoid_dark:3,prefer_light:3,avoid_mixed:3,prefer_sidewalk:4,avoid_crossing:3,avoid_damage:3})
    const {survey,...body}=input
    authCalls=0
    const saved=await api.recommend({...body,save_for_30_days:true})
    assert.equal(authCalls,1,'저장 추천은 한 요청 안에서 한 번만 인증')
    const chosen=saved.routes.find(r=>r.route_id===saved.recommendations.PERSONALIZED)
    assert.equal(chosen.route_id,'east');assert(saved.event_id)
    await api.complete(saved.event_id,chosen.candidate_number)
    assert.equal(authCalls,2,'별도 요청은 다시 인증')
    const feedback={event_id:saved.event_id,satisfaction:1,reason:'TOO_DARK',segment_seq:2}
    assert((await api.feedback(feedback)).changed)
    await assert.rejects(api.feedback(feedback),{code:'CONFLICT'})
    assert.equal((await api.history()).changes.length,1)
    assert.equal((await api.recommend(body)).recommendations.PERSONALIZED,'west')
    assert.equal((await api.erase()).deleted_events,1)
    assert.equal((await api.preferences()).origin,'survey')
    console.log('PASS: client → FastAPI → local PostGIS → complete → feedback → west → erase')
  }finally{py.stdin.end('{}\n');await db.close()}
}
main().catch(e=>{console.error(e.code||e.name,e.stack?.split('\n').find(l=>l.includes('check_bridge.cjs:')));process.exit(1)})
