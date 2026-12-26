import {test} from 'node:test';
import assert from 'node:assert/strict';
import {train,personalize,snapshot} from './lib/learning.ts';

const choices=[{seconds:500,help:1,sidewalk:null,security:2},{seconds:555,help:6,sidewalk:null,security:3}];
const good={choice:2,score:5,candidates:choices,reason:'불편 없음'};
const model=train([good,good,good]);
test('기존 평가·단일 후보·비교 차이가 없는 평가는 학습 표본에서 제외',()=>{
 const m=train([{...good,candidates:undefined},{...good,candidates:choices.slice(0,1)},{...good,candidates:[choices[0],choices[0]]},good,good]);
 assert.equal(m.count,2);assert.equal(personalize(choices,'light',m,true).pick,choices[0]);
});
test('학습과 끄기, 낮은 만족도, 우선 조건 및 우회 제한',()=>{
 assert.equal(personalize(choices,'light',model,true).pick,choices[1]);
 assert.equal(personalize(choices,'light',model,false).pick,choices[0]);
 assert.equal(personalize(choices,'speed',model,true).pick,choices[0]);
 assert.equal(personalize(choices.slice(0,1),'light',model,true).pick,choices[0]);
 assert.equal(personalize(choices,'light',train(Array(3).fill({...good,score:1})),true).pick,choices[0]);
 const slow=train(Array(3).fill({...good,reason:'너무 오래 걸렸어요'}));
 assert.ok(slow.weights.speed>model.weights.speed);
});
test('한 후보라도 미관측이면 해당 학습 항목은 비교하지 않고 위치 정보는 저장하지 않음',()=>{
 const rows=[{...choices[0],help:null,security:null},choices[1]];
 assert.deepEqual(personalize(rows,'light',model,true).keys,[]);
 assert.deepEqual(snapshot([{...choices[0],geometry:{},name:'가상 장소'}]),[choices[0]]);
});
