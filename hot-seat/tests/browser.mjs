/* Run with Playwright installed and a local server on port 3125. */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL || undefined});
const base=process.env.TEST_URL || 'http://127.0.0.1:3125';
try {
  const host=await browser.newPage();
  await host.goto(base);
  await host.getByRole('button',{name:'Host a game'}).click();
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
  await players[seat].getByLabel('Your private answer').fill('Entry '+seat);
  await players[seat].getByRole('button',{name:'Submit answer'}).click();
  await players[seat].getByRole('heading',{name:'Waiting on other players…'}).waitFor();
  assert.equal(await players[seat].getByText('Where would I go?',{exact:true}).count(),0);
  await Promise.all(players.map(async(p,i)=>{
    if(i===seat) return;
    await p.getByText('Where would I go?',{exact:true}).waitFor();
    await p.getByLabel('Your private answer').fill('Entry '+i);
    await p.getByRole('button',{name:'Submit answer'}).click();
  }));
  await host.getByRole('heading',{name:'Which answer is theirs?'}).waitFor();
  const rejoin=players[(seat+1)%20];await rejoin.reload();
  await Promise.all(players.map(async(p,i)=>{
    if(i===seat) return;
    assert.ok(await p.getByRole('button',{name:'Entry '+i+' · Yours',exact:true}).isDisabled());
    await p.getByRole('button',{name:'Entry '+seat,exact:true}).click();
  }));
  await host.getByRole('heading',{name:'Time for the reveal!'}).waitFor();
  assert.match(await host.locator('.rank').first().innerText(),/19 pts/);
  await host.getByText('Next round').click();
  await host.getByText('Room '+code+' · Round 2').waitFor();
  assert.notEqual(await host.getByRole('heading',{name:/is in the Hot Seat/}).innerText(),title);
  await host.getByRole('button',{name:'Read aloud & start round'}).click();
  await players[seat].getByLabel('Your private answer').waitFor();
  assert.equal(await players[seat].getByText('Where would I go?',{exact:true}).count(),0);
  console.log('PASS · 20 isolated phone contexts, 2 independent hosts, join/write/vote/reconnect/reveal/rotate');
} finally {await browser.close();}
