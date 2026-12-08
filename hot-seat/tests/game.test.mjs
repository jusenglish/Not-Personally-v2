import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoom,update,view,advanceRound} from '../game.mjs';
function setup() {
  const room=createRoom('host');
  for(let i=0;i<4;i++) update(room,'p'+i,'join',{name:'Player '+i});
  const act=(token,action,data={})=>update(room,token,action,{phase:room.phase,turn:room.turn?.id,...data});
  act('host','mode',{mode:'closest'});act('host','start');act('p0','openAnswers',{question:'Where?'});
  return {room,act};
}
test('only non-judges write, the TV holds all guesses, only the judge chooses after review',()=>{
  const {room,act}=setup();
  assert.throws(()=>act('p0','answer',{text:'secret'}));
  act('p1','answer',{text:'The beach'});act('p2','answer',{text:'THE BEACH'});act('p3','answer',{text:'Paris'});
  const choice=room.turn.answers.find(a=>a.text==='The beach').id;
  const board=view(room,'host').turn.answers;
  assert.equal(board.length,3);assert.deepEqual(Object.keys(board[0]).sort(),['number','text']);
  assert.deepEqual(view(room,'p2').turn.answers,[]);
  assert.deepEqual(Object.keys(view(room,'p0').turn.answers[0]).sort(),['id','number']);
  assert.equal(view(room,'p0').turn.answers.length,3);
  assert.throws(()=>act('p2','judge',{choice}));assert.throws(()=>act('host','judge',{choice}));
  room.goal=1;act('p0','judge',{choice});
  assert.deepEqual(room.players.map(p=>p.score),[0,1,1,0]);assert.equal(room.phase,'final');
  const results=view(room,'host').turn.answers;
  assert.deepEqual(results.map(a=>a.text),board.map(a=>a.text));
  assert.deepEqual(Object.fromEntries(results.map(a=>[a.text,[a.author,a.closest]])),{
    'The beach':['Player 1',true],'THE BEACH':['Player 2',true],Paris:['Player 3',false]
  });
  assert.throws(()=>act('p0','judge',{choice}));
});
test('all wrong scores zero and rotates the judge',()=>{
  const {room,act}=setup();for(let i=1;i<4;i++) act('p'+i,'answer',{text:'Choice '+i});
  act('p0','judge',{choice:'none'});
  assert.equal(room.turn.reason,'All wrong');assert.ok(room.players.every(p=>p.score===0));
  for (const answer of view(room,'host').turn.answers) {
    assert.equal(answer.author,answer.text.replace('Choice','Player'));
    assert.equal(answer.closest,false);
  }
  act('host','next');assert.equal(room.turn.seat,room.players[1].id);
});
test('practice bots write and judge a full timed round',()=>{
  const room=createRoom('host');
  const host=action=>update(room,'host',action,{phase:room.phase,turn:room.turn?.id});
  update(room,'host','mode',{phase:'lobby',mode:'closest'});host('bots');host('start');host('openAnswers');
  room.turn.botTime=1;advanceRound(room);room.turn.botTime=1;advanceRound(room);
  assert.equal(room.phase,'reveal');assert.equal(room.players.reduce((n,p)=>n+p.score,0),1);
});
function classicRound(texts) {
  const room=createRoom('host');
  assert.equal(room.mode,'classic');
  const act=(token,action,data={})=>update(room,token,action,{phase:room.phase,turn:room.turn?.id,...data});
  texts.forEach((_,i)=>act('p'+i,'join',{name:'Guest '+i}));
  act('host','start');act('p0','openAnswers');
  texts.forEach((text,i)=>act('p'+i,'answer',{text}));
  assert.equal(room.phase,'review');
  assert.deepEqual(view(room,'host').turn.answers,[]);
  assert.deepEqual(view(room,'p1').turn.answers,[]);
  assert.throws(()=>act('p1','review',{groups:[]}));
  const answers=view(room,'p0').turn.answers;
  assert.ok(answers.every(a=>!('author' in a)));
  return {room,act,answers};
}

test('Classic review, private ballots, duplicate decoys and scoring',()=>{
  const {room,act,answers}=classicRound(['Pizza','Pasta','Salad',' salad ','Rice']);
  act('p0','review',{groups:answers.map((_,i)=>i)});
  assert.equal(room.phase,'vote');
  const board=view(room,'host').turn.answers;
  assert.equal(board.length,3);
  assert.ok(board.every(a=>Object.keys(a).length===2));
  function choose(i,text) {
    const pick=view(room,'p'+i).turn.answers.find(a=>a.text===text);
    act('p'+i,'vote',{choice:pick.id});
  }
  assert.throws(()=>choose(1,'Pasta'));
  choose(1,'Pizza');choose(1,'Pizza');
  assert.ok(view(room,'p1').turn.voted);
  choose(2,'Pasta');choose(3,'Pasta');choose(4,'Pizza');
  assert.equal(room.phase,'reveal');
  assert.deepEqual(room.players.map(p=>p.score),[2,4,0,0,2]);
  const results=view(room,'host').turn.answers;
  assert.ok(results.every(a=>a.author));
  assert.equal(results.filter(a=>a.real)[0].text,'Pizza');
  assert.equal(results.filter(a=>a.excluded).length,2);
});
test('Classic exact and judge-confirmed matches share four points and bypass voting',()=>{
  const {room,act,answers}=classicRound(['The beach','the BEACH','Going to the beach','Camping']);
  const first=answers.findIndex(a=>a.text!=='Camping');
  room.goal=4;
  act('p0','review',{groups:answers.map((a,i)=>a.text==='Camping'?i:first)});
  assert.equal(room.phase,'final');
  assert.deepEqual(room.players.map(p=>p.score),[0,4,4,0]);
});
test('Classic bots finish review and voting',()=>{
  const room=createRoom('host');
  for (const action of ['bots','start','openAnswers']) update(room,'host',action,{phase:room.phase,turn:room.turn?.id});
  for(const phase of ['review','vote','reveal']) {
    room.turn.botTime=1;assert.ok(advanceRound(room));assert.equal(room.phase,phase);
  }
});
test('host score adjustments preserve round awards and recalculate the winner',()=>{
  const {room,act}=setup();
  const player=room.players[1].id;
  const adjust=(who,expected,delta)=>act(who,'adjustScore',{player,expected,delta});
  assert.throws(()=>adjust('p1',0,10));
  assert.throws(()=>adjust('host',0,-1));
  assert.throws(()=>adjust('host',0,1.5));
  adjust('host',0,24);assert.throws(()=>adjust('host',0,24));
  for(let i=1;i<4;i++) act('p'+i,'answer',{text:'Choice '+i});
  act('p0','judge',{choice:room.turn.answers.find(a=>a.author===player).id});
  assert.equal(room.phase,'final');assert.equal(room.players[1].score,25);
  adjust('host',25,-3);
  assert.equal(room.phase,'reveal');assert.equal(room.turn.gain[player],1);
  adjust('host',22,4);
  assert.equal(view(room,'p2').players[1].score,26);assert.equal(room.phase,'final');
});
