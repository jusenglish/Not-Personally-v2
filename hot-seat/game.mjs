const id = () => crypto.randomUUID();
const requireThat = (ok, message) => { if (!ok) throw new Error(message); };
const normalized = text => text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
const online = p => p.bot || Date.now() - p.seen < 45000;
const shuffled = items => {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
};

export function createRoom(host) {
  return { host, phase:'lobby', goal:25, players:[], number:0, lastSeat:0, turn:null, revision:0 };
}

function startRound(r) {
  const available = r.players.filter(online);
  if (available.length < 3) {
    r.turn = null;
    r.phase = 'lobby';
    return;
  }
  const seat = available.find(p => p.order > r.lastSeat) || available[0];
  r.lastSeat = seat.order;
  r.number++;
  r.phase = 'question';
  r.turn = { botTime:Date.now()+4500, id:id(), seat:seat.id, members:available.map(p=>p.id), names:Object.fromEntries(available.map(p=>[p.id,p.name])), answers:[], judgeMode:true, gain:{}, reason:'' };
}

function finish(r, reason) {
  const t = r.turn;
  for (const p of r.players) p.score += t.gain[p.id] || 0;
  t.reason = reason;
  r.phase = r.players.some(p=>p.score >= r.goal) ? 'final' : 'reveal';
}

function startReview(room) {
  const t=room.turn;
  shuffled(t.answers);
  t.index=0;
  room.phase='review';
  scheduleAnswer(t);
}

function scheduleAnswer(t) {
  // Include time for polling, then allow longer entries more reading time.
  const words=t.answers[t.index].text.split(/\s+/u).length;
  t.advanceAt=Date.now()+Math.max(8000,3500+words*400);
}

export function update(r, token, action, data) {
  const host = token === r.host;
  let p = r.players.find(p=>p.token === token);
  const t = r.turn;
  if (action === 'join') {
    if (p) { p.seen = Date.now(); return; }
    requireThat(!host && r.players.length < 32, 'Room is full or this session is hosting.');
    const name = String(data.name || '').trim();
    requireThat(name && name.length <= 22, 'Use a name between 1 and 22 characters.');
    requireThat(!r.players.some(p=>normalized(p.name) === normalized(name)), 'That name is taken.');
    r.players.push({id:id(),token,name,seen:Date.now(),order:(r.players.at(-1)?.order || 0)+1,score:0});
    return;
  }
  requireThat(host || p, 'Session ended. Join the room again.');
  if (p) p.seen = Date.now();
  if (action === 'pulse') return;
  if (action === 'openAnswers') {
    requireThat(r.phase === 'question' && t.id === data.turn, 'This question is already locked.');
    const seated=p?.id === t.seat;
    const botSeat=r.players.some(member=>member.id===t.seat && member.bot);
    requireThat(seated || host,'Only the Hot Seat player or host can open answers.');
    const question=data.question ?? '';
    requireThat(typeof question==='string' && question.length<=300,'Use up to 300 characters.');
    requireThat(!question.trim() || seated || (host && botSeat),'Only the Hot Seat player can share the question.');
    t.question=question.trim();
    t.botTime=Date.now()+4500;
    r.phase='write';
    return;
  }
  if (action === 'answer') {
    requireThat(r.phase==='write' && t.id===data.turn && p && t.members.includes(p.id) && p.id!==t.seat,
      'Only the other players submit answers during writing.');
    const text=String(data.text || '').trim();
    requireThat(text && text.length<=180,'Enter an answer of 1–180 characters.');
    if (!t.answers.some(a=>a.author===p.id)) t.answers.push({id:id(),author:p.id,text});
    if (t.answers.length===t.members.length-1) startReview(r);
    return;
  }
  if (action === 'judge') {
    requireThat(r.phase==='judge' && t.id===data.turn && p?.id===t.seat,'Only the Hot Seat can choose after the review.');
    const chosen=t.answers.find(a=>a.id===data.choice);
    requireThat(chosen || data.choice==='none','Choose an answer or All wrong.');
    t.choice=chosen?.id || null;
    if (chosen) for (const a of t.answers) {
      if (normalized(a.text)===normalized(chosen.text)) t.gain[a.author]=1;
    }
    finish(r,chosen?'Closest answer':'All wrong');
    return;
  }
  requireThat(host,'Only the host can do that.');
  requireThat((t?.id || '') === (data.turn || '') && data.phase === r.phase,'The room has moved on.');
  switch (action) {
    case 'bots': {
      requireThat(r.phase === 'lobby' && r.players.length < 32,'Add practice bots in a lobby with space.');
      let number = 1;
      const count = Math.min(3,32-r.players.length);
      for (let i=0;i<count;i++) {
        while (r.players.some(p=>normalized(p.name) === 'practice bot '+number)) number++;
        r.players.push({id:id(),token:id(),name:'Practice Bot '+number++,bot:true,seen:Date.now(),order:(r.players.at(-1)?.order || 0)+1,score:0});
      }
      break;
    }
    case 'goal':
      requireThat(r.phase === 'lobby' && Number.isInteger(data.goal) && data.goal >= 1 && data.goal <= 250,'Choose a target from 1 to 250.');
      r.goal = data.goal; break;
    case 'start':
      requireThat(r.phase === 'lobby' && r.players.filter(online).length >= 3,'Three connected players are needed.');
      startRound(r); break;
    case 'next':
      requireThat(r.phase === 'reveal','Finish this round first.');
      startRound(r); break;
    case 'skip':
      requireThat(['question','write','review','judge','vote'].includes(r.phase),'There is no active round.');
      startRound(r); break;
    case 'remove':
      requireThat(r.phase !== 'final','Restart the game before removing a player.');
      requireThat(r.players.some(p=>p.id === data.player),'Player already left.');
      r.players = r.players.filter(p=>p.id !== data.player);
      if (['question','write','review','judge','vote'].includes(r.phase) && t.members.includes(data.player)) startRound(r);
      break;
    case 'restart':
      Object.assign(r,{phase:'lobby',number:0,lastSeat:0,turn:null});
      for (const p of r.players) p.score = 0;
      break;
    default: throw new Error('Unknown action.');
  }
}

export function view(r, token) {
  const host = r.host === token;
  const p = r.players.find(p=>p.token === token);
  requireThat(host || p,'Session ended. Join the room again.');
  const t = r.turn;
  const reveal = ['reveal','final'].includes(r.phase);
  const name = key => r.players.find(p=>p.id === key)?.name || t?.names?.[key] || 'Former player';
  return { host, me:p?.id, phase:r.phase, goal:r.goal, number:r.number,
    players:r.players.map(p=>({id:p.id,name:p.name,score:p.score,bot:!!p.bot,online:online(p)})),
    turn:t && {id:t.id, question:r.phase==='write' && (host || (t.members.includes(p?.id) && !t.answers.some(a=>a.author===p?.id))) ? t.question || '' : '', seat:t.seat, seatName:name(t.seat), playing:t.members.includes(p?.id),
      answered:t.answers.some(a=>a.author === p?.id),
      received:t.answers.length,total:t.members.length-1,reason:t.reason,
      position:t.index ?? 0, count:t.answers.length,
      answers:(r.phase==='review' ? [t.answers[t.index]] :
        (r.phase==='judge' && p?.id===t.seat) || reveal ? t.answers : [])
        .map(a=>({id:a.id,text:a.text,...(reveal ? {author:name(a.author),closest:!!t.gain[a.author]} : {})})),
      gain:reveal ? t.gain : {} } };
}


const samples = ['Road trip','Movie night','Chocolate cake','A quiet morning','Sunday brunch','Mini golf','The beach','A surprise party','A good book','Live music','Coffee','My dog','Tacos','Board games','Bowling','Karaoke','A nap','Pizza','A photo album','Camping','Ice cream','Dancing','A mountain cabin','A sunset','Pancakes','A long walk','A guitar','A backyard cookout','A picnic','My favorite hoodie','A scavenger hunt','Singing in the car'];

export function advanceRound(room) {
  const t=room.turn;
  if (!t) return false;
  // Reopen unfinished rounds saved under the previous guessing rules.
  if (!t.judgeMode && ['question','write','vote'].includes(room.phase)) {
    t.judgeMode=true;
    t.answers=t.answers.filter(a=>a.author!==t.seat);
    if (t.answers.length===t.members.length-1) startReview(room);
    return true;
  }
  if (room.phase==='review' && Date.now()>=t.advanceAt) {
    if (t.index+1<t.answers.length) {t.index++;scheduleAnswer(t);}
    else {room.phase='judge';t.botTime=Date.now()+4500;}
    return true;
  }
  if (!['write','judge'].includes(room.phase) || !t.botTime || Date.now()<t.botTime) return false;
  const bots=room.players.filter(p=>p.bot && t.members.includes(p.id));
  if (room.phase==='judge') {
    const judge=bots.find(p=>p.id===t.seat);
    if (!judge) return false;
    const choice=t.answers[Math.floor(Math.random()*t.answers.length)].id;
    update(room,judge.token,'judge',{turn:t.id,choice});
    return true;
  }
  const writers=bots.filter(p=>p.id!==t.seat);
  if (!writers.length) return false;
  const answers=shuffled([...samples]);
  t.botTime=0;
  for (const bot of writers) update(room,bot.token,'answer',{turn:t.id,text:answers.pop()});
  return true;
}
