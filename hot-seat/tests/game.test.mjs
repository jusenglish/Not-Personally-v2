import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoom,update,view,playBots} from '../game.mjs';
function setup(n) {
  const room=createRoom('host');
  for(let i=0;i<n;i++) update(room,'p'+i,'join',{name:'Player '+i});
  const host=(action,data={})=>update(room,'host',action,{phase:room.phase,turn:room.turn?.id,...data});
  const player=(i,action,data)=>update(room,'p'+i,action,{turn:room.turn.id,...data});
  host('start');
  player(0,'openAnswers',{});
  return {room,host,player};
}
test('20 players, anonymous ballot, self-vote rejection, correct scoring and rotation',()=>{
  const {room,host,player}=setup(20);
  for(let i=0;i<20;i++) player(i,'answer',{text:'Answer '+i});
  const hostView=view(room,'host');
  assert.equal(hostView.turn.answers.length,20);
  assert.ok(hostView.turn.answers.every(a=>!('author' in a) && !('seat' in a)));
  const choice=i=>room.turn.answers.find(a=>a.text==='Answer '+i).id;
  assert.throws(()=>player(1,'vote',{choice:choice(1)}));
  assert.throws(()=>player(0,'vote',{choice:choice(1)}));
  for(let i=1;i<20;i++) player(i,'vote',{choice:choice(i===1?2:0)});
  assert.deepEqual(room.players.slice(0,4).map(p=>p.score),[18,0,3,2]);
  assert.equal(room.phase,'reveal');
  host('next');assert.equal(room.turn.seat,room.players[1].id);
});
test('multiple matching answers immediately end a round and can share a win',()=>{
  const {room,player}=setup(4);room.goal=4;
  ['Blue sky',' BLUE  SKY ','Other','blue sky'].forEach((text,i)=>player(i,'answer',{text}));
  assert.equal(room.phase,'final');
  assert.deepEqual(room.players.map(p=>p.score),[0,4,0,4]);
});
test('duplicate decoys removed, disconnected players resume and skipped rounds award nothing',()=>{
  const {room,host,player}=setup(4);
  ['Seat','Same','same','Different'].forEach((text,i)=>player(i,'answer',{text}));
  assert.equal(view(room,'host').turn.answers.length,2);
  room.players[1].seen=0;assert.equal(view(room,'host').players[1].online,false);
  update(room,'p1','join',{name:'Changed'});assert.equal(room.players.length,4);
  player(1,'vote',{choice:room.turn.answers.find(a=>a.text==='Seat').id});
  host('skip');assert.equal(room.phase,'question');assert.ok(room.players.every(p=>p.score===0));
  const removed=room.players[0];host('remove',{player:removed.id});
  assert.throws(()=>view(room,removed.token));host('restart');assert.equal(room.phase,'lobby');
});

test('practice bots complete a demo and wait for a human player in a mixed round',()=>{
  const r=createRoom('host');
  const host=(action)=>update(r,'host',action,{phase:r.phase,turn:r.turn?.id});
  host('bots');
  host('start');host('openAnswers');
  assert.equal(playBots(r),false);
  r.turn.botTime=1;assert.ok(playBots(r));assert.equal(r.phase,'vote');
  r.turn.botTime=1;assert.ok(playBots(r));assert.equal(r.phase,'reveal');
  update(r,'human','join',{name:'Guest'});
  host('next');host('openAnswers');
  r.turn.botTime=1;playBots(r);assert.equal(r.phase,'write');
  update(r,'human','answer',{turn:r.turn.id,text:'A human answer'});
  r.turn.botTime=1;playBots(r);assert.equal(r.phase,'vote');
  update(r,'human','vote',{turn:r.turn.id,choice:r.turn.answers.find(a=>a.author===r.turn.seat).id});
  assert.equal(r.phase,'reveal');
});
