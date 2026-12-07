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
  r.turn = { botTime:Date.now()+4500, id:id(), seat:seat.id, members:available.map(p=>p.id), names:Object.fromEntries(available.map(p=>[p.id,p.name])), answers:[], votes:{}, gain:{}, reason:'' };
}

function finish(r, reason) {
  const t = r.turn;
  for (const p of r.players) p.score += t.gain[p.id] || 0;
  t.reason = reason;
  r.phase = r.players.some(p=>p.score >= r.goal) ? 'final' : 'reveal';
}

function prepareBallot(r) {
  const t = r.turn;
  shuffled(t.answers);
  const original = t.answers.find(a=>a.author === t.seat);
  const groups = new Map();
  for (const a of t.answers) {
    const key = normalized(a.text);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  const matches = groups.get(normalized(original.text)).filter(a=>a !== original);
  if (matches.length) {
    for (const a of matches) t.gain[a.author] = 4;
    finish(r, 'Matching answer · no vote');
    return;
  }
  for (const group of groups.values()) {
    if (group.length > 1) for (const a of group) a.out = true;
  }
  r.phase = 'vote';
  t.botTime = Date.now()+4500;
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
  if (action === 'answer' || action === 'vote') {
    requireThat(p && t?.id === data.turn && t.members.includes(p.id), 'This round has changed.');
    if (action === 'answer') {
      const value = String(data.text || '').trim();
      requireThat(r.phase === 'write' && value && value.length <= 180, 'Enter an answer of 1–180 characters during writing.');
      if (!t.answers.some(a=>a.author === p.id)) t.answers.push({id:id(),author:p.id,text:value});
      if (t.answers.length === t.members.length) prepareBallot(r);
    } else {
      const a = t.answers.find(a=>a.id === data.choice);
      requireThat(r.phase === 'vote' && p.id !== t.seat && a && !a.out && a.author !== p.id, 'Choose an eligible answer.');
      t.votes[p.id] ??= a.id;
      if (Object.keys(t.votes).length === t.members.length - 1) {
        for (const [voter,choice] of Object.entries(t.votes)) {
          const author = t.answers.find(a=>a.id === choice).author;
          t.gain[author] = (t.gain[author] || 0) + 1;
          if (author === t.seat) t.gain[voter] = (t.gain[voter] || 0) + 2;
        }
        finish(r,'Votes are in');
      }
    }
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
      requireThat(['question','write','vote'].includes(r.phase),'There is no active round.');
      startRound(r); break;
    case 'remove':
      requireThat(r.phase !== 'final','Restart the game before removing a player.');
      requireThat(r.players.some(p=>p.id === data.player),'Player already left.');
      r.players = r.players.filter(p=>p.id !== data.player);
      if (['question','write','vote'].includes(r.phase) && t.members.includes(data.player)) startRound(r);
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
      answered:t.answers.some(a=>a.author === p?.id), voted:!!t.votes[p?.id],
      received:r.phase === 'vote' ? Object.keys(t.votes).length : t.answers.length,
      total:t.members.length - (r.phase === 'vote' ? 1 : 0),reason:t.reason,
      answers:r.phase === 'write' ? [] : t.answers.filter(a=>reveal || !a.out).map(a=>({
        id:a.id,text:a.text,own:a.author === p?.id,...(reveal ? {author:name(a.author),seat:a.author===t.seat,out:!!a.out}: {})})),
      gain:reveal ? t.gain : {} } };
}


const samples = ['Road trip','Movie night','Chocolate cake','A quiet morning','Sunday brunch','Mini golf','The beach','A surprise party','A good book','Live music','Coffee','My dog','Tacos','Board games','Bowling','Karaoke','A nap','Pizza','A photo album','Camping','Ice cream','Dancing','A mountain cabin','A sunset','Pancakes','A long walk','A guitar','A backyard cookout','A picnic','My favorite hoodie','A scavenger hunt','Singing in the car'];

export function playBots(room) {
  const t=room.turn;
  if (!t || !['write','vote'].includes(room.phase) || !t.botTime || Date.now()<t.botTime) return false;
  const bots=room.players.filter(p=>p.bot && t.members.includes(p.id));
  if (!bots.length) return false;
  const phase=room.phase;
  const answers=phase==='write' ? shuffled([...samples]) : [];
  t.botTime=0;
  for (const bot of bots) {
    if (phase==='write') update(room,bot.token,'answer',{turn:t.id,text:answers.pop()});
    else if (bot.id!==t.seat) {
      const choices=t.answers.filter(a=>!a.out && a.author!==bot.id);
      update(room,bot.token,'vote',{turn:t.id,choice:choices[Math.floor(Math.random()*choices.length)].id});
    }
  }
  return true;
}
