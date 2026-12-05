// Quintet (public/quintet/): hands out room codes and runs one Durable Object per room.
// Everything lives under /api/quintet/ so it stays clear of the Lantern Lake API.
// The room owns the game. Clients only send intents (roll, hold, score); the room rolls
// the dice, applies the rules and sends everyone the same state.

import { CATS, options, totals } from './quintet-scoring.js';

const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L or O
const MAX_PLAYERS = 4;
const ROOM_TTL_MS = 24 * 60 * 60 * 1000; // rooms are deleted a day after the last move

function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map((b) => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
}

function rollDie() {
  const b = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(b);
    if (b[0] < 252) return (b[0] % 6) + 1; // 252 = 6 * 42, so every face is equally likely
  }
}

const newId = () => crypto.randomUUID().slice(0, 8);

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

// Called by src/worker.js for every /api/quintet/* request.
export async function handleQuintet(request, env, url) {
  if (!env.QUINTET) return json({ error: 'Quintet rooms are not set up on this server.' }, 503);

  if (url.pathname === '/api/quintet/rooms' && request.method === 'POST') {
    for (let attempt = 0; attempt < 6; attempt++) {
      const code = randomCode();
      const room = env.QUINTET.get(env.QUINTET.idFromName(code));
      const res = await room.fetch(`https://room/create?code=${code}`, { method: 'POST' });
      if (res.ok) return json({ code });
    }
    return json({ error: 'Could not open a room. Try again.' }, 503);
  }

  const match = url.pathname.match(/^\/api\/quintet\/rooms\/([A-Za-z]{4})\/ws$/);
  if (match) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    const code = match[1].toUpperCase();
    return env.QUINTET.get(env.QUINTET.idFromName(code)).fetch(request);
  }

  return json({ error: 'not-found' }, 404);
}

export class QuintetRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.state = null;
    // Keep-alive pings are answered without waking the room.
    try { ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); } catch {}
  }

  // ---- storage -------------------------------------------------------------

  async load() {
    if (!this.state) this.state = (await this.ctx.storage.get('state')) ?? null;
    return this.state;
  }

  async save() {
    await this.ctx.storage.put('state', this.state);
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
  }

  async alarm() {
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.close(4008, 'room expired'); } catch {}
    }
    await this.ctx.storage.deleteAll();
    this.state = null;
  }

  // ---- connections ---------------------------------------------------------

  async fetch(request) {
    const url = new URL(request.url);
    await this.load();

    if (url.pathname === '/create') {
      if (this.state) return new Response('taken', { status: 409 });
      this.state = {
        code: url.searchParams.get('code'),
        phase: 'lobby', // lobby | playing | over
        hostId: null,
        players: [], // { id, name, connected, scores, bonus }
        seats: {}, // secret browser token -> player id, never sent to clients
        turn: 0,
        dice: null,
        held: [false, false, false, false, false],
        rollsLeft: 3,
        rollSeq: 0,
        rolled: [],
        last: null,
        games: 0,
      };
      await this.save();
      return new Response('ok');
    }

    const [client, server] = Object.values(new WebSocketPair());
    if (!this.state) {
      server.accept();
      server.send(JSON.stringify({ t: 'error', fatal: true, msg: 'No room has that code. Check it and try again.' }));
      server.close(4004, 'no such room');
    } else {
      this.ctx.acceptWebSocket(server);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 2000) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    const s = await this.load();
    if (!s) return this.fail(ws, 'This room has closed.', true);

    if (msg.t === 'join') return this.join(ws, msg);

    const pid = ws.deserializeAttachment()?.pid;
    const me = s.players.find((p) => p.id === pid);
    if (!me) return this.fail(ws, 'You are not in this room.', true);

    switch (msg.t) {
      case 'start': return this.start(ws, me);
      case 'roll': return this.roll(ws, me);
      case 'hold': return this.hold(ws, me, msg.i);
      case 'score': return this.score(ws, me, msg.cat);
      case 'again': return this.playAgain(ws);
      case 'remove': return this.remove(ws, me, msg.id);
      case 'leave': return this.remove(ws, me, me.id);
    }
  }

  async webSocketClose(ws, code, reason) {
    try { ws.close(code, reason); } catch {}
    await this.dropped(ws);
  }

  async webSocketError(ws) {
    await this.dropped(ws);
  }

  async dropped(ws) {
    if (!(await this.load())) return;
    if (this.syncPresence(ws)) {
      await this.save();
      this.broadcast();
    }
  }

  // A player is connected while at least one of their sockets is open.
  syncPresence(closing = null) {
    const live = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === closing || ws.readyState !== 1) continue;
      const pid = ws.deserializeAttachment()?.pid;
      if (pid) live.add(pid);
    }
    let changed = false;
    for (const p of this.state.players) {
      const connected = live.has(p.id);
      if (p.connected !== connected) {
        p.connected = connected;
        changed = true;
      }
    }
    return changed;
  }

  fail(ws, msg, fatal = false) {
    try {
      ws.send(JSON.stringify({ t: 'error', msg, fatal }));
      if (fatal) ws.close(4001, 'closed');
    } catch {}
  }

  view() {
    const s = this.state;
    const current = s.phase === 'playing' ? s.players[s.turn] : null;
    return {
      code: s.code,
      phase: s.phase,
      hostId: s.hostId,
      players: s.players.map((p) => ({
        id: p.id,
        name: p.name,
        connected: p.connected,
        scores: p.scores,
        totals: totals(p.scores, p.bonus),
      })),
      turnId: current?.id ?? null,
      dice: s.dice,
      held: s.held,
      rollsLeft: s.rollsLeft,
      rollSeq: s.rollSeq,
      rolled: s.rolled,
      options: current && s.dice ? options(s.dice, current.scores) : null,
      last: s.last,
    };
  }

  broadcast() {
    const view = this.view();
    for (const ws of this.ctx.getWebSockets()) {
      const pid = ws.deserializeAttachment()?.pid;
      if (!pid) continue;
      try { ws.send(JSON.stringify({ t: 'state', you: pid, s: view })); } catch {}
    }
  }

  async commit() {
    await this.save();
    this.broadcast();
  }

  // ---- lobby ---------------------------------------------------------------

  async join(ws, msg) {
    const s = this.state;
    const token = typeof msg.token === 'string' ? msg.token : '';
    if (token.length < 8 || token.length > 64) return this.fail(ws, 'Could not join. Reload the page and try again.', true);

    let name = String(msg.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Player';
    let player = s.players.find((p) => p.id === s.seats[token]);

    if (!player) {
      if (s.phase !== 'lobby') return this.fail(ws, 'That game has already started.', true);
      if (s.players.length >= MAX_PLAYERS) return this.fail(ws, `That room is full (${MAX_PLAYERS} players).`, true);
      const taken = new Set(s.players.map((p) => p.name.toLowerCase()));
      if (taken.has(name.toLowerCase())) {
        let n = 2;
        while (taken.has(`${name} ${n}`.toLowerCase())) n++;
        name = `${name} ${n}`;
      }
      player = { id: newId(), name, connected: true, scores: {}, bonus: 0 };
      s.players.push(player);
      s.seats[token] = player.id;
      if (!s.hostId) s.hostId = player.id;
    }

    ws.serializeAttachment({ pid: player.id });
    this.syncPresence();
    await this.commit();
  }

  async start(ws, me) {
    const s = this.state;
    if (s.phase !== 'lobby') return;
    if (me.id !== s.hostId) return this.fail(ws, 'Only the host can start the game.');
    this.newGame();
    await this.commit();
  }

  async playAgain(ws) {
    if (this.state.phase !== 'over') return;
    this.newGame();
    await this.commit();
  }

  newGame() {
    const s = this.state;
    for (const p of s.players) {
      p.scores = {};
      p.bonus = 0;
    }
    s.phase = 'playing';
    s.last = null;
    s.turn = s.games % s.players.length; // a different player opens each game
    s.games++;
    this.resetDice();
  }

  // ---- play ----------------------------------------------------------------

  resetDice() {
    const s = this.state;
    s.dice = null;
    s.held = [false, false, false, false, false];
    s.rollsLeft = 3;
    s.rolled = [];
  }

  isTurn(ws, me) {
    const s = this.state;
    if (s.phase !== 'playing') return false;
    if (s.players[s.turn].id !== me.id) {
      this.fail(ws, 'It is not your turn.');
      return false;
    }
    return true;
  }

  async roll(ws, me) {
    const s = this.state;
    if (!this.isTurn(ws, me)) return;
    if (s.rollsLeft <= 0) return this.fail(ws, 'No rolls left. Pick a box.');
    const first = !s.dice;
    if (first) s.dice = [0, 0, 0, 0, 0];
    s.rolled = [];
    for (let i = 0; i < 5; i++) {
      if (first || !s.held[i]) {
        s.dice[i] = rollDie();
        s.rolled.push(i);
      }
    }
    s.rollsLeft--;
    s.rollSeq++;
    await this.commit();
  }

  async hold(ws, me, i) {
    const s = this.state;
    if (!this.isTurn(ws, me)) return;
    if (!s.dice || s.rollsLeft <= 0 || !Number.isInteger(i) || i < 0 || i > 4) return;
    s.held[i] = !s.held[i];
    await this.commit();
  }

  async score(ws, me, cat) {
    const s = this.state;
    if (!this.isTurn(ws, me)) return;
    if (!s.dice) return this.fail(ws, 'Roll first.');
    if (!CATS.includes(cat) || cat in me.scores) return this.fail(ws, 'That box is already filled.');
    const hand = options(s.dice, me.scores);
    const cell = hand.cells[cat];
    if (!cell.allowed) return this.fail(ws, 'Five of a kind has to go in a highlighted box.');

    me.scores[cat] = cell.score;
    if (hand.bonus) me.bonus++;
    s.last = { seq: (s.last?.seq ?? 0) + 1, id: me.id, cat, score: cell.score, bonus: hand.bonus, dice: [...s.dice] };
    this.beginTurnFrom((s.turn + 1) % s.players.length);
    await this.commit();
  }

  // Give the turn to the first player at or after `index` who still has open boxes.
  beginTurnFrom(index) {
    const s = this.state;
    const n = s.players.length;
    for (let k = 0; k < n; k++) {
      const i = (index + k) % n;
      if (Object.keys(s.players[i].scores).length < CATS.length) {
        s.turn = i;
        this.resetDice();
        return;
      }
    }
    s.phase = 'over';
    this.resetDice();
  }

  // Leave the room yourself, or clear out a player who has lost connection.
  async remove(ws, me, targetId) {
    const s = this.state;
    const index = s.players.findIndex((p) => p.id === targetId);
    if (index < 0) return;
    const target = s.players[index];
    if (target.id !== me.id && target.connected) return this.fail(ws, `${target.name} is still connected.`);

    const wasCurrent = s.phase === 'playing' && index === s.turn;
    s.players.splice(index, 1);
    for (const [token, id] of Object.entries(s.seats)) if (id === targetId) delete s.seats[token];
    if (s.hostId === targetId) s.hostId = (s.players.find((p) => p.connected) ?? s.players[0])?.id ?? null;

    for (const sock of this.ctx.getWebSockets()) {
      if (sock.deserializeAttachment()?.pid !== targetId) continue;
      sock.serializeAttachment({});
      if (targetId !== me.id) this.fail(sock, 'You were removed from the room.', true);
      else try { sock.close(4000, 'left'); } catch {}
    }

    if (s.players.length === 0) {
      s.phase = 'lobby';
      s.last = null;
      this.resetDice();
    } else if (s.phase === 'playing') {
      if (index < s.turn) s.turn--;
      else if (wasCurrent) this.beginTurnFrom(s.turn % s.players.length);
    }
    await this.commit();
  }
}
