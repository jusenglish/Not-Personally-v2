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
    await call(code,host,{action:'mode',mode:'closest',phase:'lobby'});
    const started=await call(code,host,{action:'start',phase:'lobby'});
    const turn=started.state.turn.id;
    const seat=Number(started.state.turn.seatName.split(' ')[1]);
    assert.ok((await call(code,players[(seat+1)%20],{action:'openAnswers',turn,question:'Wrong author'})).error);
    assert.equal((await call(code,players[seat],{action:'openAnswers',turn,question:'Where would I go?'})).state.turn.question,'Where would I go?');
    assert.ok((await call(code,players[seat],{action:'answer',turn,text:'Secret'})).error);
    await Promise.all(players.map((key,i)=>i===seat?null:call(code,key,{action:'answer',turn,text:'Entry '+i})));
    const {state}=await call(code,host,{action:'state'});
    assert.equal(state.phase,'judge');assert.equal(state.turn.question,'');
    assert.equal(state.turn.answers.length,19);
    assert.ok((await call(code,host,{action:'judge',turn,choice:'none'})).error);
  } finally {db.close();}
});
