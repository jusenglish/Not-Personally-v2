const $ = selector => document.querySelector(selector);
const screenEl = $('#screen');
const escapeText = text => String(text ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const params = new URLSearchParams(location.search);
let code = (params.get('room') || '').toUpperCase();
let role = params.get('host') === '1' ? 'host' : 'player';
const key = () => 'hotseat:'+role+':'+code;
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(24)),v=>v.toString(16).padStart(2,'0')).join('');
let token = localStorage.getItem(key()) || newToken();
let state, previous='', busy=false, joinBase=location.origin;
let polling=false;
const btn = (action,label,classes='secondary',attrs='') => '<button class="'+classes+'" data-action="'+action+'" '+attrs+'>'+escapeText(label)+'</button>';
let wakeLock=null, requestingWake=false, retryWakeAt=0;
const awakeStatus=$('#awake');
async function keepScreenAwake() {
  awakeStatus.hidden=!state;
  if (!state || document.visibilityState!=='visible' || wakeLock || requestingWake || Date.now()<retryWakeAt) return;
  if (!navigator.wakeLock) {
    awakeStatus.textContent='Screen may sleep on this browser.';
    return;
  }
  requestingWake=true;
  try {
    const lock=await navigator.wakeLock.request('screen');
    if (!state || document.visibilityState!=='visible') {await lock.release();return;}
    wakeLock=lock;
    awakeStatus.textContent='Keeping screen awake';
    lock.addEventListener('release',()=>{
      if(wakeLock!==lock) return;
      wakeLock=null;
      awakeStatus.textContent='Screen may sleep';
    });
  } catch {
    retryWakeAt=Date.now()+30000;
    awakeStatus.textContent='Screen may sleep · check device power settings.';
  } finally {requestingWake=false;}
}
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible') {retryWakeAt=0;keepScreenAwake();}
});
window.addEventListener('pageshow',keepScreenAwake);
function landing(joinOnly=false) {
  awakeStatus.hidden=true;
  if(wakeLock) wakeLock.release().catch(()=>{});
  screenEl.innerHTML = '<section class="hero"><div class="hero-copy"><span class="eyebrow">Physical card companion</span><h1>Hot Seat</h1><p>Read a physical card, answer on your phone, and see who knows the Hot Seat player best.</p><div class="actions">'+(joinOnly?'':btn('create','Host a game','primary'))+btn('focus','Join a room')+'</div></div><div class="stage-art" aria-hidden="true"><div class="chair"></div></div></section><form id="join" class="panel"><h2>Join a room</h2><label>Room code<input name="room" maxlength="5" pattern="[a-zA-Z2-9]{5}" required autocapitalize="characters" value="'+escapeText(code)+'"></label><label>Your name<input name="name" maxlength="22" required autocomplete="nickname"></label><button class="primary">Join game</button></form>';
}
function board(s) {
  const entries=[...s.players].sort((a,b)=>b.score-a.score || a.name.localeCompare(b.name));
  return '<section class="board"><span class="eyebrow">First to '+s.goal+'</span><h2>Leaderboard</h2>'+entries.map((p,i)=>'<div class="rank"><b>'+escapeText(p.name)+'</b> · '+p.score+' pts '+(s.turn?.gain[p.id]?' (+'+s.turn.gain[p.id]+')':'')+'</div>').join('')+'</section>';
}
function controls(s) {
  if (!s.host) return '';
  const adjustments=s.players.length?'<form id="scoreAdjustment"><h3>Adjust score</h3><label>Player to adjust<select name="scorePlayer">'+s.players.map(p=>'<option value="'+p.id+'">'+escapeText(p.name)+' ('+p.score+' pts)</option>').join('')+'</select></label><label>Points<input type="number" name="amount" min="1" step="1" value="1" required></label><div class="actions"><button value="add">Add points</button><button value="remove">Remove points</button></div><p role="status" id="scoreStatus"></p></form>':'';
  const management=s.phase==='final'?'':'<div class="actions">'+(['question','write','review','judge','vote'].includes(s.phase)?btn('skip','Skip round'):'')+btn('restart','Restart game')+'</div><h3>Remove a player</h3><p>Removing a current participant voids the active round.</p>'+s.players.map(p=>btn('remove',p.name,'secondary','data-player="'+p.id+'"')).join(' ');
  return '<details class="panel" id="controls"><summary>Host controls</summary>'+adjustments+management+'</details>';
}
function reviewForm(answers) {
  const first=new Map();
  const rows=answers.map((a,i)=>{
    const key=a.text.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
    const same=first.get(key);
    if (same===undefined) first.set(key,i);
    const options=answers.slice(0,i).map((other,j)=>'<option value="'+j+'" '+(same===j?'selected':'')+'>Matches #'+other.number+'</option>').join('');
    return '<label>#'+a.number+' '+escapeText(a.text)+(a.real?' (your answer)':'')+'<select class="match-group" '+(same!==undefined?'disabled':'')+'><option value="'+i+'">Separate answer</option>'+options+'</select></label>';
  });
  return '<form id="matches"><p>Identical answers are grouped automatically. For equivalent wording, choose the earlier answer it matches.</p>'+rows.join('')+'<button class="primary">Confirm matches</button></form>';
}
function render(s) {
  state=s;
  keepScreenAwake();
  const signature=JSON.stringify(s);
  if (previous===signature) return;
  previous=signature;
  const focus=document.activeElement;
  const field=focus?.name;
  const draft=$('[name=answer]')?.value;
  const promptDraft=$('[name=question]')?.value;
  const typing=$('#typeQuestion')?.open;
  const goal=$('[name=goal]')?.value;
  const oldTurn=screenEl.dataset.turn;
  const groups=Array.from(document.querySelectorAll('.match-group'),el=>el.value);
  const classic=s.mode==='classic';
  const open=$('#controls')?.open;
  const scorePlayer=$('[name=scorePlayer]')?.value;
  const amount=$('[name=amount]')?.value;
  const t=s.turn;
  const h=escapeText;
  let body='';
  if (s.phase==='lobby') {
    const joinUrl=joinBase+'/?room='+code;
    body='<div class="split"><section class="panel"><span class="eyebrow">Room code</span><div class="code">'+code+'</div>'+(s.host?'<img width="180" height="180" src="/qr.svg?link='+encodeURIComponent(joinUrl)+'" alt="Scan to join room '+code+'"><p><a href="'+h(joinUrl)+'">'+h(joinUrl)+'</a></p>':'<p>Waiting for the host to start.</p>')+'</section><section class="panel"><span class="eyebrow">Players · '+s.players.length+'/32</span><h2>Green room</h2><div class="roster">'+s.players.map(p=>'<span class="pill">'+h(p.name)+(p.online?'':' · offline')+'</span>').join('')+'</div>'+(s.host?'<form id="target"><label>Winning score<input type="number" name="goal" min="1" max="250" value="'+s.goal+'" required></label><button>Save target</button></form><div class="actions">'+btn('bots','Add practice bots','secondary',s.players.length>=32?'disabled':'')+btn('start','Start game','primary',s.players.filter(p=>p.online).length<3?'disabled':'')+'</div><p class="muted">Add up to 3 bots per click to watch a practice round, or join on your phone to play. Bots use sample answers.</p>':'')+'</section></div>';
    body+='<section class="panel"><h2>Game mode</h2><p>'+(classic?'Classic &middot; Guess which answer the Hot Seat wrote.':'Closest Answer &middot; The Hot Seat chooses the closest guess.')+'</p>'+(s.host?btn('mode',classic?'Switch to Closest Answer':'Switch to Classic','secondary','data-mode="'+(classic?'closest':'classic')+'"'):'')+'</section>';
  } else {
    const waiting=s.phase==='write' && t.answered;
    const seatName=h(t.seatName);
    const botSeat=s.players.some(p=>p.id===t.seat && p.bot);
    const titles={question:seatName+' is in the Hot Seat',write:waiting?'Waiting on other players…':seatName+' is in the Hot Seat',
      judge:s.host?'All answers':s.me===t.seat?'Which answer is closest?':'Look at the TV',
      review:s.me===t.seat?'Check matching answers':'The Hot Seat is checking matches',vote:t.voted?'Vote received':'Which answer did '+seatName+' write?',
      reveal:t.reason,final:t.reason};
    body='<section class="panel'+(waiting?' waiting':'')+'"><span class="eyebrow">Room '+code+' · Round '+s.number+'</span><h1>'+titles[s.phase]+'</h1>';
    if (s.phase==='question') {
      if(classic) body+='<p>Use a card passed to you last round, or draw three physical cards and choose one to read. You may pass one to another player for their next turn.</p>';
      if (s.me===t.seat || (s.host && botSeat)) {
        body+='<p>Read your physical card aloud. You can also share its question on everyone’s screen.</p><details id="typeQuestion"><summary>Type the question</summary><form id="questionForm"><label>Card question<textarea name="question" maxlength="300" required></textarea></label><button class="primary">Share &amp; start round</button></form></details>';
      } else body+='<p>Waiting for '+seatName+' to read the card.</p>';
      if(s.host || s.me===t.seat) body+=btn('openAnswers','Read aloud & start round');
    } else if (s.phase==='write') {
      if(waiting) body+='<p>Your answer is in.</p>';
      else if(t.question) body+='<p class="card-question">'+h(t.question)+'</p>';
      else body+='<p>Listen to the card and answer as '+seatName+'.</p>';
      if (classic && s.me===t.seat && !waiting) body+='<p>Write your real answer. Your friends will try to spot it.</p>';
      if (!classic && s.me===t.seat) body+='<p>You’re the judge. Keep your answer to yourself until the reveal.</p>';
      if (t.playing && !t.answered && (classic || s.me!==t.seat)) body+='<form id="write"><label>Your private answer<textarea name="answer" maxlength="180" required></textarea></label><button class="primary">Submit answer</button></form>';

    } else if (s.phase==='review') {
      if(s.me===t.seat) body+=reviewForm(t.answers);
      else body+='<p>Answers are in. Watch the TV for the next step.</p>';
    } else if (s.phase==='vote') {
      if (s.host) body+='<p>'+seatName+', read the answers aloud. Everyone else votes on their phone.</p>';
      else if(t.playing && s.me!==t.seat && !t.voted) {
        for(const a of t.answers) body+=btn('vote','#'+a.number+' '+a.text+(a.own?' (yours)':''),'answer','data-choice="'+a.id+'" '+(a.own?'disabled':''));
      } else body+='<p>Waiting for the other players to vote.</p>';
      body+='<p>'+t.voteCount+' / '+(t.total-1)+' votes received</p>';
    } else if (s.phase==='judge') {
      if (s.me===t.seat) {
        body+='<p>Read the TV board and choose the number of the closest answer.</p>';
        for(const a of t.answers) body+=btn('judge','Answer '+a.number,'answer','data-choice="'+a.id+'"');
        body+=btn('judge','All wrong','secondary','data-choice="none"');
      } else body+='<p>The Hot Seat is choosing the closest answer.</p>';
    } else {
      if(s.phase==='final') {const top=Math.max(...s.players.map(p=>p.score));body+='<h2>Winner · '+s.players.filter(p=>p.score===top).map(p=>h(p.name)).join(' &amp; ')+'</h2>';}
      body+='<p class="status">'+seatName+', say your correct answer out loud.</p>';
      if (s.host) body+=s.phase==='final'?btn('restart','Play again','primary'):btn('next','Next round','primary');
    }
    if(s.host && ['vote','judge','reveal','final'].includes(s.phase)) {
      body+='<ol class="tv-answers">'+t.answers.map(a=>'<li><b>'+a.number+'</b><span>'+h(a.text)+(a.real?' <strong>(real answer)</strong>':'')+(a.excluded?' (duplicate decoy)':'')+(a.author?' <span class="answer-author">&mdash; '+h(a.author)+(a.points?' <strong>(+'+a.points+' this round)</strong>':a.closest?' <strong>(+1)</strong>':'')+'</span>':'')+'</span></li>').join('')+'</ol>';
    }
    if(s.phase==='write' && !waiting) body+='<p class="status">'+t.received+' / '+t.total+' answers received</p>';
    body+='</section>'+(!waiting && !['review','judge'].includes(s.phase)?board(s):'');
  }
  screenEl.innerHTML=body+controls(s);
  screenEl.dataset.turn=t?.id || '';
  if (oldTurn===t?.id) document.querySelectorAll('.match-group').forEach((el,i)=>{if(groups[i]!==undefined) el.value=groups[i];});
  if (oldTurn===t?.id && $('#typeQuestion')) {
    $('#typeQuestion').open=!!typing;
    $('[name=question]').value=promptDraft || '';
  }
  if (draft!=null && oldTurn===t?.id && $('[name=answer]')) $('[name=answer]').value=draft;
  if (goal && field==='goal' && $('[name=goal]')) $('[name=goal]').value=goal;
  if (scorePlayer && s.players.some(p=>p.id===scorePlayer) && $('[name=scorePlayer]')) {
    $('[name=scorePlayer]').value=scorePlayer;
    $('[name=amount]').value=amount;
  }
  if (field) {const next=document.getElementsByName(field)[0];if(next) next.focus({preventScroll:true});}
  if (open && $('#controls')) $('#controls').open=true;
}
async function request(path, data) {
  const res=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(data)});
  const result=await res.json();
  if (!res.ok) throw new Error(result.error || 'Connection interrupted.');
  return result;
}
function remember() {
  localStorage.setItem(key(),token);
  history.replaceState(null,'','/?room='+code+(role==='host'?'&host=1':''));
}
async function act(action,values={}) {
  if (busy) return;
  busy=true;
  try {
    let result;
    if (action==='create') {role='host';token=newToken();result=await request('create',{});code=result.code;remember();}
    else {
      if (action==='join') {code=values.room.trim().toUpperCase();role='player';token=localStorage.getItem(key())||newToken();}
      result=await request(code,{action,phase:state?.phase,turn:state?.turn?.id,...values});
      if(action==='join') remember();
    }
    $('#notice').textContent='';render(result.state);
    if(action==='adjustScore') {
      const player=result.state.players.find(p=>p.id===values.player);
      $('#scoreStatus').textContent=player.name+' now has '+player.score+' points.';
    }
  } catch(e) {$('#notice').textContent=e.message;}
  finally {busy=false;}
}
screenEl.addEventListener('submit',e=>{
  e.preventDefault();
  const values=Object.fromEntries(new FormData(e.target));
  if(e.target.id==='join') act('join',values);
  if(e.target.id==='questionForm' && values.question.trim()) act('openAnswers',{question:values.question.trim()});
  if(e.target.id==='scoreAdjustment') {
    const player=state.players.find(p=>p.id===values.scorePlayer);
    const delta=Number(values.amount)*(e.submitter?.value==='remove'?-1:1);
    act('adjustScore',{player:player.id,expected:player.score,delta});
  }
  if(e.target.id==='matches') act('review',{groups:Array.from(e.target.querySelectorAll('select'),el=>Number(el.value))});
  if(e.target.id==='write') act('answer',{text:values.answer});
  if(e.target.id==='target') act('goal',{goal:Number(values.goal)});
});
screenEl.addEventListener('click',e=>{
  const b=e.target.closest('[data-action]');if(!b) return;
  const {action,...data}=b.dataset;
  if(action==='focus') return $('[name='+ (code?'name':'room') +']').focus();
  if(['remove','restart','skip'].includes(action) && !confirm(({remove:'Remove this player? An active round involving them will be skipped.',restart:'Clear scores and return everyone to the lobby?',skip:'Skip this round without awarding points?'})[action])) return;
  act(action,data);
});
$('#fullscreen').onclick=async()=>{try {if(document.fullscreenElement) await document.exitFullscreen();else await document.documentElement.requestFullscreen();} catch {$('#notice').textContent='Use your browser’s full-screen control.';}};
async function refresh() {
  if (!code || !localStorage.getItem(key()) || busy || polling) return;
  polling=true;
  const before=state;
  try {
    const result=await request(code,{action:'state'});
    if(!busy && before===state){render(result.state);if($('#notice').dataset.network==='1'){$('#notice').textContent='';delete $('#notice').dataset.network;}}
  } catch(e) {
    if (/Session ended|Room not found/.test(e.message)) {localStorage.removeItem(key());state=null;previous='';landing(true);}
    $('#notice').dataset.network='1';$('#notice').textContent=e.message;
  } finally {polling=false;}
}
landing(!!code);
fetch('/join-origin').then(r=>r.json()).then(v=>{if(v.origin){joinBase=v.origin;previous='';if(state)render(state);}}).catch(()=>{});
refresh();setInterval(refresh,2200);window.addEventListener('online',refresh);

