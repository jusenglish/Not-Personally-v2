import {createRoom, update, view, advanceRound} from './game.mjs';

const lifetime = 24 * 60 * 60 * 1000;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const json = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)),n=>alphabet[n % alphabet.length]).join('');

export async function api(req,db) {
  const url = new URL(req.url);
  if (req.method !== 'POST' || !req.headers.get('content-type')?.includes('application/json')) return json({error:'Use a JSON POST.'},405);
  if (req.headers.get('origin') && req.headers.get('origin') !== url.origin) return json({error:'Origin mismatch.'},403);
  const token = req.headers.get('authorization')?.replace(/^Bearer /,'');
  if (!/^[a-f0-9]{48}$/.test(token || '')) return json({error:'Missing session.'},401);
  const raw = await req.text();
  if (raw.length > 3000) return json({error:'Request too large.'},413);
  let data;
  try {data=JSON.parse(raw);} catch {return json({error:'Invalid request.'},400);}
  if (!data || typeof data !== 'object') return json({error:'Invalid request.'},400);
  const cutoff = Date.now() - lifetime;
  if (url.pathname === '/api/create') {
    await db.prepare('DELETE FROM rooms WHERE touched < ?').bind(cutoff).run();
    for (let attempt=0;attempt<6;attempt++) {
      const code=makeCode();
      const room=createRoom(token);
      const result=await db.prepare('INSERT OR IGNORE INTO rooms (code,state,revision,touched) VALUES (?,?,0,?)').bind(code,JSON.stringify(room),Date.now()).run();
      if (result.meta.changes) return json({code,state:view(room,token)});
    }
    return json({error:'Try creating again.'},503);
  }
  const match=/^\/api\/([A-Z2-9]{5})$/.exec(url.pathname);
  if (!match) return json({error:'Enter a five-character room code.'},404);
  for (let attempt=0;attempt<40;attempt++) {
    const row=await db.prepare('SELECT state,revision FROM rooms WHERE code=? AND touched>=?').bind(match[1],cutoff).first();
    if (!row) return json({error:'Room not found or expired.'},404);
    const room=JSON.parse(row.state);
    const player=room.players.find(p=>p.token===token);
    const heartbeatDue=player && Date.now()-player.seen>18000;
    try {
      const roundAdvanced=data.action === 'state' && (player || room.host===token) && advanceRound(room);
      if (data.action === 'state' && !heartbeatDue && !roundAdvanced) return json({state:view(room,token)});
      update(room,token,data.action === 'state'?'pulse':data.action,data);
    } catch (e) {return json({error:e.message},400);}
    const result=await db.prepare('UPDATE rooms SET state=?,revision=revision+1,touched=? WHERE code=? AND revision=?').bind(JSON.stringify(room),Date.now(),match[1],row.revision).run();
    if (result.meta.changes) return json({state:view(room,token)});
    await new Promise(resolve=>setTimeout(resolve,10+Math.random()*55));
  }
  return json({error:'Room is busy. Please retry.'},503);
}

