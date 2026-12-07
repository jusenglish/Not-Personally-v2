import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoom,update,view,advanceRound} from '../game.mjs';
function setup() {
  const room=createRoom('host');
  for(let i=0;i<4;i++) update(room,'p'+i,'join',{name:'Player '+i});
  const act=(token,action,data={})=>update(room,token,action,{phase:room.phase,turn:room.turn?.id,...data});
  act('host','start');act('p0','openAnswers',{question:'Where?'});
  return {room,act};
}
function readAll(room) {
  for(let i=0;i<room.turn.answers.length;i++) {
    const page=view(room,'host').turn;
    assert.equal(page.position,i);assert.equal(page.answers.length,1);
    assert.deepEqual(Object.keys(page.answers[0]).sort(),['id','text']);
    assert.equal(advanceRound(room),false);
    room.turn.advanceAt=0;advanceRound(room);
  }
  assert.equal(room.phase,'judge');
}
test('only non-judges write, all see anonymous cards, only the judge chooses after review',()=>{
  const {room,act}=setup();
  assert.throws(()=>act('p0','answer',{text:'secret'}));
  act('p1','answer',{text:'The beach'});act('p2','answer',{text:'THE BEACH'});act('p3','answer',{text:'Paris'});
  const choice=room.turn.answers.find(a=>a.text==='The beach').id;
  assert.throws(()=>act('p0','judge',{choice}));
  readAll(room);assert.equal(view(room,'host').turn.answers.length,0);
  assert.equal(view(room,'p0').turn.answers.length,3);
  assert.throws(()=>act('p2','judge',{choice}));assert.throws(()=>act('host','judge',{choice}));
  room.goal=1;act('p0','judge',{choice});
  assert.deepEqual(room.players.map(p=>p.score),[0,1,1,0]);assert.equal(room.phase,'final');
  assert.throws(()=>act('p0','judge',{choice}));
});
test('all wrong scores zero and rotates the judge',()=>{
  const {room,act}=setup();for(let i=1;i<4;i++) act('p'+i,'answer',{text:'Choice '+i});
  readAll(room);act('p0','judge',{choice:'none'});
  assert.equal(room.turn.reason,'All wrong');assert.ok(room.players.every(p=>p.score===0));
  act('host','next');assert.equal(room.turn.seat,room.players[1].id);
});
test('practice bots write and judge a full timed round',()=>{
  const room=createRoom('host');
  const host=action=>update(room,'host',action,{phase:room.phase,turn:room.turn?.id});
  host('bots');host('start');host('openAnswers');
  room.turn.botTime=1;advanceRound(room);readAll(room);room.turn.botTime=1;advanceRound(room);
  assert.equal(room.phase,'reveal');assert.equal(room.players.reduce((n,p)=>n+p.score,0),1);
});
