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
  screenEl.innerHTML = '<section class="hero"><div class="hero-copy"><span class="eyebrow">Physical card companion</span><h1>Hot Seat</h1><p>One friend reads a card. Everyone answers as them. Can you pick their answer?</p><div class="actions">'+(joinOnly?'':btn('create','Host a game','primary'))+btn('focus','Join a room')+'</div></div><div class="stage-art" aria-hidden="true"><div class="chair"></div></div></section><form id="join" class="panel"><h2>Join a room</h2><label>Room code<input name="room" maxlength="5" pattern="[a-zA-Z2-9]{5}" required autocapitalize="characters" value="'+escapeText(code)+'"></label><label>Your name<input name="name" maxlength="22" required autocomplete="nickname"></label><button class="primary">Join game</button></form>';
}
function board(s) {
  const entries=[...s.players].sort((a,b)=>b.score-a.score || a.name.localeCompare(b.name));
  return '<section class="board"><span class="eyebrow">First to '+s.goal+'</span><h2>Leaderboard</h2>'+entries.map((p,i)=>'<div class="rank"><b>'+escapeText(p.name)+'</b> · '+p.score+' pts '+(s.turn?.gain[p.id]?' (+'+s.turn.gain[p.id]+')':'')+'</div>').join('')+'</section>';
}
function controls(s) {
  if (!s.host || s.phase==='final') return '';
  return '<details class="panel" id="controls"><summary>Host controls</summary><div class="actions">'+(['question','write','vote'].includes(s.phase)?btn('skip','Skip round'):'')+btn('restart','Restart game')+'</div><h3>Remove a player</h3><p>Removing a current participant voids the active round.</p>'+s.players.map(p=>btn('remove',p.name,'secondary','data-player="'+p.id+'"')).join(' ')+'</details>';
}
let ballotTurn='', showBallot=true;
function render(s) {
  if(s.phase==='vote' && ballotTurn!==s.turn.id) {
    ballotTurn=s.turn.id;
    showBallot=false;
    setTimeout(()=>{
      if(state?.phase==='vote' && state.turn.id===s.turn.id) {showBallot=true;previous='';render(state);}
    },2300);
  }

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
  const open=$('#controls')?.open;
  const t=s.turn;
  const h=escapeText;
  let body='';
  if (s.phase==='lobby') {
    const joinUrl=joinBase+'/?room='+code;
    body='<div class="split"><section class="panel"><span class="eyebrow">Room code</span><div class="code">'+code+'</div>'+(s.host?'<img width="180" height="180" src="/qr.svg?link='+encodeURIComponent(joinUrl)+'" alt="Scan to join room '+code+'"><p><a href="'+h(joinUrl)+'">'+h(joinUrl)+'</a></p>':'<p>Waiting for the host to start.</p>')+'</section><section class="panel"><span class="eyebrow">Players · '+s.players.length+'/32</span><h2>Green room</h2><div class="roster">'+s.players.map(p=>'<span class="pill">'+h(p.name)+(p.online?'':' · offline')+'</span>').join('')+'</div>'+(s.host?'<form id="target"><label>Winning score<input type="number" name="goal" min="1" max="250" value="'+s.goal+'" required></label><button>Save target</button></form><div class="actions">'+btn('bots','Add practice bots','secondary',s.players.length>=32?'disabled':'')+btn('start','Start game','primary',s.players.filter(p=>p.online).length<3?'disabled':'')+'</div><p class="muted">Add up to 3 bots per click to watch a practice round, or join on your phone to play. Bots use sample answers.</p>':'')+'</section></div>';
  } else {
    const waiting=s.phase==='write' && t.answered;
    const seatName=h(t.seatName);
    const botSeat=s.players.some(p=>p.id===t.seat && p.bot);
    const matched=t.reason.startsWith('Matching answer');
    const titles={question:seatName+' is in the Hot Seat',write:waiting?'Waiting on other players…':seatName+' is in the Hot Seat',
      vote:showBallot?'Which answer is theirs?':'Answers are in!',reveal:matched?'We have a match!':'Time for the reveal!',
      final:matched?'We have a match!':'Time for the reveal!'};
    body='<section class="panel'+(waiting?' waiting':'')+'"><span class="eyebrow">Room '+code+' · Round '+s.number+'</span><h1>'+titles[s.phase]+'</h1>';
    if (s.phase==='question') {
      if (s.me===t.seat || (s.host && botSeat)) {
        body+='<p>Read your physical card aloud. You can also share its question on everyone’s screen.</p><details id="typeQuestion"><summary>Type the question</summary><form id="questionForm"><label>Card question<textarea name="question" maxlength="300" required></textarea></label><button class="primary">Share &amp; start round</button></form></details>';
      } else body+='<p>Waiting for '+seatName+' to read the card.</p>';
      if(s.host || s.me===t.seat) body+=btn('openAnswers','Read aloud & start round');
    } else if (s.phase==='write') {
      if(waiting) body+='<p>Your answer is in.</p>';
      else if(t.question) body+='<p class="card-question">'+h(t.question)+'</p>';
      else body+='<p>Listen to the card and answer as '+seatName+'.</p>';
      if (t.playing && !t.answered) body+='<form id="write"><label>Your private answer<textarea name="answer" maxlength="180" required></textarea></label><button class="primary">Submit answer</button></form>';

    } else if (s.phase==='vote' && !showBallot) {
      body+='<p>'+(s.me===t.seat?'Let’s see who knows you best.':'Which answer did '+seatName+' write?')+'</p>';
    } else if (s.phase==='vote') {
      body+='<p>Pick the answer written by '+h(t.seatName)+'.</p>';
      for (const a of t.answers) body+=t.playing && !t.voted && s.me!==t.seat?btn('vote',a.text+(a.own?' · Yours':''),'answer','data-choice="'+a.id+'" '+(a.own?'disabled':'')):'<div class="answer">'+h(a.text)+'</div>';
      if (t.voted) body+='<p class="status">Vote locked in.</p>';
    } else {
      if(s.phase==='final') {const top=Math.max(...s.players.map(p=>p.score));body+='<h2>Winner · '+s.players.filter(p=>p.score===top).map(p=>h(p.name)).join(' &amp; ')+'</h2>';}
      body+='<p class="status">'+h(t.reason)+'</p>'+t.answers.map(a=>'<div class="answer"><b>'+h(a.text)+'</b> · '+h(a.author)+(a.seat?' · Hot Seat':'')+(a.out?' · duplicate removed':'')+'</div>').join('');
      if (s.host) body+=s.phase==='final'?btn('restart','Play again','primary'):btn('next','Next round','primary');
    }
    if (['write','vote'].includes(s.phase) && !waiting && (s.phase!=='vote'||showBallot)) body+='<p class="status">'+t.received+' / '+t.total+(s.phase==='write'?' answers':' votes')+' received</p>'+(!s.host&&!t.playing?'<p>You’ll play next round.</p>':'');
    body+='</section>'+(waiting?'':board(s));
  }
  screenEl.innerHTML=body+controls(s);
  screenEl.dataset.turn=t?.id || '';
  if (oldTurn===t?.id && $('#typeQuestion')) {
    $('#typeQuestion').open=!!typing;
    $('[name=question]').value=promptDraft || '';
  }
  if (draft!=null && oldTurn===t?.id && $('[name=answer]')) $('[name=answer]').value=draft;
  if (goal && field==='goal' && $('[name=goal]')) $('[name=goal]').value=goal;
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
  } catch(e) {$('#notice').textContent=e.message;}
  finally {busy=false;}
}
screenEl.addEventListener('submit',e=>{
  e.preventDefault();
  const values=Object.fromEntries(new FormData(e.target));
  if(e.target.id==='join') act('join',values);
  if(e.target.id==='questionForm' && values.question.trim()) act('openAnswers',{question:values.question.trim()});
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

