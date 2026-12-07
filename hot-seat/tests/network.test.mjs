import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {api} from '../api.mjs';
import {openRooms} from '../storage.mjs';

test('concurrent API requests keep independent rooms, tokens, ballots and committed scores isolated',async()=>{
  const db=openRooms(':memory:');
  const token=()=>randomBytes(24).toString('hex');
  const host=token(), other=token();
  async function call(path,key,data) {
    const request=new Request('http://party.test/api/'+path,{method:'POST',headers:{
      authorization:'Bearer '+key,'content-type':'application/json',origin:'http://party.test'
    },body:JSON.stringify(data)});
    return (await api(request,db)).json();
  }
  try {
    const {code}=await call('create',host,{});
    const second=await call('create',other,{});
    const players=Array.from({length:20},token);
    const joins=await Promise.all(players.map((key,i)=>call(code,key,{action:'join',name:'Guest '+i})));
    assert.ok(joins.every(r=>r.state));
    assert.equal((await call(second.code,other,{action:'state'})).state.players.length,0);
    assert.ok((await call(code,other,{action:'state'})).error);
    const started=await call(code,host,{action:'start',phase:'lobby'});
    const turn=started.state.turn.id;
    const seat=Number(started.state.turn.seatName.split(' ')[1]);
    assert.ok((await call(code,players[(seat+1)%20],{action:'openAnswers',turn,question:'Wrong author'})).error);
    assert.equal((await call(code,players[seat],{action:'openAnswers',turn,question:'Where would I go?'})).state.turn.question,'Where would I go?');
    assert.equal((await call(code,players[seat],{action:'answer',turn,text:'Entry '+seat})).state.turn.question,'');
    assert.equal((await call(code,host,{action:'state'})).state.turn.question,'Where would I go?');
    await Promise.all(players.map((key,i)=>call(code,key,{action:'answer',turn,text:'Entry '+i})));
    const {state}=await call(code,host,{action:'state'});
    assert.equal(state.phase,'vote');assert.equal(state.turn.question,'');
    const answer=state.turn.answers.find(a=>a.text===state.turn.seatName.replace('Guest','Entry'));
    const seatIndex=Number(state.turn.seatName.split(' ')[1]);
    assert.ok((await call(code,players[seatIndex],{action:'vote',turn,choice:answer.id})).error);
    await Promise.all(players.filter((_,i)=>i!==seatIndex).map(key=>call(code,key,{action:'vote',turn,choice:answer.id})));
    const result=(await call(code,host,{action:'state'})).state;
    assert.equal(result.phase,'reveal');
    assert.equal(result.players.find(p=>p.id===result.turn.seat).score,19);
    assert.equal(result.players.filter(p=>p.score===2).length,19);
  } finally {db.close();}
});
