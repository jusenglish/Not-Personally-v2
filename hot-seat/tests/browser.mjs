/* Run with Playwright installed and a local server on port 3125. */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL || undefined});
const base=process.env.TEST_URL || 'http://127.0.0.1:3125';
try {
  const host=await browser.newPage();
  await host.goto(base);
  await host.getByRole('button',{name:'Host a game'}).click();
  await host.getByRole('button',{name:'Switch to Closest Answer'}).click();
  await host.getByRole('button',{name:'Switch to Classic'}).waitFor();
  const code=await host.locator('.code').innerText();
  const players=await Promise.all(Array.from({length:20},async(_,i)=>{
    const context=await browser.newContext({viewport:{width:390,height:844}});
    const p=await context.newPage();
    await p.goto(base+'/?room='+code);
    await p.getByLabel('Your name').fill('Guest '+i);
    await p.getByRole('button',{name:'Join game'}).click();
    await p.getByText('Waiting for the host to start.').waitFor();
    return p;
  }));
  const other=await browser.newPage();await other.goto(base);await other.getByText('Host a game').click();
  assert.notEqual(await other.locator('.code').innerText(),code);
  assert.equal(await other.locator('.pill').count(),0);
  await host.getByText('Players · 20/32').waitFor();
  await host.getByRole('button',{name:'Start game'}).click();
  const title=await host.getByRole('heading',{name:/is in the Hot Seat/}).innerText();
  const seat=Number(title.match(/Guest (\d+)/)[1]);
  await players[seat].getByText('Type the question',{exact:true}).click();
  await players[seat].getByLabel('Card question').fill('Where would I go?');
  await players[seat].getByRole('button',{name:'Share & start round'}).click();
  await host.getByText('Where would I go?',{exact:true}).waitFor();
  assert.equal(await players[seat].getByLabel('Your private answer').count(),0);
  await Promise.all(players.map(async(p,i)=>{
    if(i===seat) return;
    await p.getByText('Where would I go?',{exact:true}).waitFor();
    await p.getByLabel('Your private answer').fill('Entry '+i);
    await p.getByRole('button',{name:'Submit answer'}).click();
  }));
  await host.getByRole('heading',{name:'All answers',exact:true}).waitFor();
  await players[seat].reload();
  await players[seat].getByRole('heading',{name:'Which answer is closest?'}).waitFor({timeout:260000});
  const winner=(seat+1)%20;
  assert.equal(await host.getByRole('button',{name:'All wrong'}).count(),0);
  const board=host.locator('.tv-answers li');
  assert.equal(await board.count(),19);
  const number=await board.filter({hasText:new RegExp('Entry '+winner+'$')}).locator('b').innerText();
  assert.equal(await players[winner].locator('.tv-answers li').count(),0);
  await players[seat].getByRole('button',{name:'Answer '+number,exact:true}).click();
  await host.getByRole('heading',{name:'Closest answer',exact:true}).waitFor();
  for (let i=0;i<20;i++) {
    if(i===seat) continue;
    const row=board.filter({hasText:new RegExp('Entry '+i+'(?![0-9])')});
    assert.equal(await row.locator('.answer-author').innerText(),'— Guest '+i+(i===winner?' (+1)':''));
  }
  assert.match(await host.locator('.rank').first().innerText(),/1 pts/);
  await host.getByText('Next round').click();
  await host.getByText('Room '+code+' · Round 2').waitFor();
  assert.notEqual(await host.getByRole('heading',{name:/is in the Hot Seat/}).innerText(),title);
  await host.getByRole('button',{name:'Read aloud & start round'}).click();
  await players[seat].getByLabel('Your private answer').waitFor();
  assert.equal(await players[seat].getByText('Where would I go?',{exact:true}).count(),0);
  const classicCode=await other.locator('.code').innerText();
  const trio=players.slice(0,3);
  for (const [i,phone] of trio.entries()) {
    await phone.goto(base+'/?room='+classicCode);
    await phone.getByLabel('Your name').fill('Classic '+i);
    await phone.getByRole('button',{name:'Join game'}).click();
    await phone.getByText('Waiting for the host to start.').waitFor();
  }
  await other.getByRole('button',{name:'Start game'}).click();
  await trio[0].getByRole('button',{name:'Read aloud & start round'}).click();
  for (const [i,phone] of trio.entries()) {
    await phone.getByLabel('Your private answer').fill(['Pizza','Tacos','Soup'][i]);
    await phone.getByRole('button',{name:'Submit answer'}).click();
  }
  await trio[0].getByRole('button',{name:'Confirm matches'}).click();
  await other.locator('.tv-answers li').first().waitFor();
  assert.equal(await other.locator('.answer-author').count(),0);
  assert.ok(await trio[1].getByRole('button',{name:/Tacos/}).isDisabled());
  await trio[1].getByRole('button',{name:/Pizza/}).click();
  await trio[1].reload();
  await trio[1].getByRole('heading',{name:'Vote received'}).waitFor();
  await trio[2].getByRole('button',{name:/Tacos/}).click();
  await other.getByRole('heading',{name:'The real answer'}).waitFor();
  assert.equal(await other.locator('.answer-author').count(),3);
  assert.match(await other.locator('.rank').first().innerText(),/Classic 1.*3 pts/);
  assert.equal(await trio[1].getByRole('button',{name:'Add points'}).count(),0);
  await other.getByText('Host controls',{exact:true}).click();
  await other.getByLabel('Player to adjust').selectOption({label:'Classic 1 (3 pts)'});
  const adjustment=other.locator('#scoreAdjustment');
  await adjustment.getByLabel('Points',{exact:true}).fill('22');
  await adjustment.getByRole('button',{name:'Add points'}).click();
  await other.getByRole('heading',{name:/Winner.*Classic 1/}).waitFor();
  await trio[0].getByRole('heading',{name:/Winner.*Classic 1/}).waitFor();
  await adjustment.getByLabel('Points',{exact:true}).fill('2');
  await adjustment.getByRole('button',{name:'Remove points'}).click();
  await other.getByRole('button',{name:'Next round'}).waitFor();
  assert.match(await other.locator('.rank').first().innerText(),/Classic 1.*23 pts/);
  console.log('PASS · 20 isolated phone contexts, 2 independent hosts, join/write/vote/reconnect/reveal/rotate');
} finally {await browser.close();}
