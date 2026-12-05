// End-to-end check against a running dev server: two players play a whole game.
// Needs the ws package (npm i -D ws). Start `npx wrangler dev` in one terminal, then:
//   node tests/quintet-online.mjs [http://localhost:8787]
import assert from 'node:assert/strict';
const { default: WebSocket } = await import(process.env.WS || 'ws');

const base = process.argv[2] ?? 'http://localhost:8787';
const wsBase = base.replace(/^http/, 'ws');

function client(code, name, token) {
  const ws = new WebSocket(`${wsBase}/api/quintet/rooms/${code}/ws`);
  const c = { ws, name, state: null, you: null, errors: [], waiters: [] };
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, token })));
  ws.on('message', (data) => {
    const text = data.toString();
    if (text === 'pong') { c.pong = true; c.waiters = c.waiters.filter((w) => !w()); return; }
    const msg = JSON.parse(text);
    if (msg.t === 'state') { c.state = msg.s; c.you = msg.you; }
    if (msg.t === 'error') c.errors.push(msg);
    c.waiters = c.waiters.filter((w) => !w());
  });
  c.send = (m) => ws.send(JSON.stringify(m));
  c.until = (test, what = 'condition') => new Promise((resolve, reject) => {
    const check = () => { if (test()) { clearTimeout(timer); resolve(); return true; } return false; };
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${what} (${name})`)), 5000);
    if (!check()) c.waiters.push(check);
  });
  return c;
}

const res = await fetch(`${base}/api/quintet/rooms`, { method: 'POST' });
const { code } = await res.json();
assert.match(code, /^[A-Z]{4}$/);
console.log('room', code);

// A code nobody opened is refused.
const stray = client(code === 'ZZZZ' ? 'YYYY' : 'ZZZZ', 'Stray', 'token-stray-0001');
await stray.until(() => stray.errors.length, 'missing room error');
assert.equal(stray.errors[0].fatal, true);

const a = client(code, 'Ana', 'token-ana-00001');
await a.until(() => a.state?.players.length === 1, 'Ana joined');
const b = client(code, 'Ben', 'token-ben-00001');
await b.until(() => b.state?.players.length === 2, 'Ben joined');
await a.until(() => a.state.players.length === 2, 'Ana sees Ben');
assert.equal(a.state.hostId, a.you);
assert.ok(!JSON.stringify(a.state).includes('token-'), 'tokens stay on the server');

// Only the host starts.
b.send({ t: 'start' });
await b.until(() => b.errors.length === 1, 'non-host start refused');
a.send({ t: 'start' });
await b.until(() => b.state.phase === 'playing', 'game started');
await a.until(() => a.state.phase === 'playing', 'game started for Ana');
assert.equal(a.state.turnId, a.you);

// Out-of-turn moves are refused.
b.send({ t: 'roll' });
await b.until(() => b.errors.length === 2, 'out-of-turn roll refused');

// Keep-alive.
a.ws.send('ping');
await a.until(() => a.pong, 'pong');

// Holds stick across a roll.
a.send({ t: 'roll' });
await a.until(() => a.state.dice && a.state.rollsLeft === 2, 'first roll');
assert.equal(a.state.rolled.length, 5);
a.send({ t: 'hold', i: 0 });
a.send({ t: 'hold', i: 3 });
await b.until(() => b.state.held[0] && b.state.held[3], 'Ben sees holds');
const kept = [a.state.dice[0], a.state.dice[3]];
a.send({ t: 'roll' });
await a.until(() => a.state.rollsLeft === 1, 'second roll');
assert.deepEqual([a.state.dice[0], a.state.dice[3]], kept);
assert.deepEqual(a.state.rolled, [1, 2, 4]);

// Ana drops and comes back to the same seat mid-turn.
a.ws.close();
await b.until(() => b.state.players[0].connected === false, 'Ben sees Ana offline');
const a2 = client(code, 'Ana', 'token-ana-00001');
await a2.until(() => a2.state?.players[0].connected, 'Ana back');
assert.equal(a2.you, a.you);
assert.equal(a2.state.rollsLeft, 1);
assert.deepEqual([a2.state.dice[0], a2.state.dice[3]], kept);

// A stranger cannot join a running game.
const late = client(code, 'Late', 'token-late-0001');
await late.until(() => late.errors.length, 'late join refused');

// Play it out: each turn, roll once and take the best open box.
const seats = { [a2.you]: a2, [b.you]: b };
const expected = { [a2.you]: 0, [b.you]: 0 };
let turns = 0;
while (b.state.phase === 'playing') {
  const cur = seats[b.state.turnId];
  await cur.until(() => cur.state.turnId === cur.you || cur.state.phase === 'over', 'turn sync');
  if (cur.state.phase === 'over') break;
  if (!cur.state.dice) {
    const seq = cur.state.rollSeq;
    cur.send({ t: 'roll' });
    await cur.until(() => cur.state.rollSeq === seq + 1, 'roll');
  }
  const cells = Object.entries(cur.state.options.cells).filter(([, c]) => c.allowed);
  assert.ok(cells.length > 0);
  const [cat, cell] = cells.sort((x, y) => y[1].score - x[1].score)[0];
  const lastSeq = cur.state.last?.seq ?? 0;
  cur.send({ t: 'score', cat });
  for (const c of [a2, b]) await c.until(() => (c.state.last?.seq ?? 0) === lastSeq + 1, 'score');
  assert.equal(cur.state.last.score, cell.score);
  turns++;
}
await a2.until(() => a2.state.phase === 'over', 'Ana sees game over');
assert.equal(turns, 26);
for (const p of b.state.players) {
  assert.equal(Object.keys(p.scores).length, 13);
  const sum = Object.values(p.scores).reduce((x, y) => x + y, 0);
  assert.equal(p.totals.total, sum + p.totals.upperBonus + p.totals.quintetBonus);
}
console.log('final', b.state.players.map((p) => `${p.name} ${p.totals.total}`).join(', '));

// Rematch: the other player opens.
b.send({ t: 'again' });
await a2.until(() => a2.state.phase === 'playing', 'rematch');
assert.equal(a2.state.turnId, b.you);
assert.deepEqual(a2.state.players[0].scores, {});

// Ben drops on his turn; Ana removes him and the turn passes to her.
b.ws.close();
await a2.until(() => a2.state.players[1].connected === false, 'Ben offline');
a2.send({ t: 'remove', id: b.you });
await a2.until(() => a2.state.players.length === 1, 'Ben removed');
assert.equal(a2.state.turnId, a2.you);

for (const c of [a2, stray, late]) c.ws.close();
console.log('online test passed');
process.exit(0);
