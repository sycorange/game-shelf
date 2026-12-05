// Quintet client. The server owns the game; this file draws whatever state it sends
// and turns clicks into requests (roll, hold, score).
(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch {} },
    del(key) { try { localStorage.removeItem(key); } catch {} },
  };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const UPPER_ROWS = [
    ['ones', 'Ones', '1 point each'], ['twos', 'Twos', '2 points each'], ['threes', 'Threes', '3 points each'],
    ['fours', 'Fours', '4 points each'], ['fives', 'Fives', '5 points each'], ['sixes', 'Sixes', '6 points each'],
  ];
  const LOWER_ROWS = [
    ['three', 'Three of a kind', 'Total of all dice'], ['four', 'Four of a kind', 'Total of all dice'],
    ['house', 'Full house', 'Three and a pair · 25'], ['small', 'Small straight', 'Four in a row · 30'],
    ['large', 'Large straight', 'Five in a row · 40'], ['quintet', 'Quintet', 'Five of a kind · 50'],
    ['chance', 'Chance', 'Total of all dice'],
  ];
  const LABEL = Object.fromEntries([...UPPER_ROWS, ...LOWER_ROWS].map(([id, label]) => [id, label]));
  const BOXES = UPPER_ROWS.length + LOWER_ROWS.length;

  // ---- state ---------------------------------------------------------------

  let S = null;          // latest game state from the server
  let me = null;         // my player id
  let ws = null;
  let room = null;       // room code while connected or reconnecting
  let retry = 0;
  let pingTimer = null;
  let selected = null;   // box picked but not yet confirmed
  let rolling = false;   // dice animation in progress
  let rollTimers = [];
  const spinning = new Set();
  let freshAt = 0;       // when the latest score was written, for the highlight
  let overDismissed = false;

  let token = store.get('quintet.token');
  if (!token) {
    token = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`.replace('.', '')).slice(0, 36);
    store.set('quintet.token', token);
  }

  // ---- sound (Web Audio, no files) -------------------------------------------

  const sfx = (() => {
    let ctx = null;
    let on = store.get('quintet.sound') !== 'off';
    const audio = () => {
      if (!on) return null;
      try {
        ctx ??= new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();
        return ctx;
      } catch { return null; }
    };
    const tone = (freq, dur, delay = 0, type = 'triangle', vol = 0.09) => {
      const a = audio();
      if (!a) return;
      const t = a.currentTime + delay;
      const osc = a.createOscillator();
      const gain = a.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(a.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };
    const clack = (delay = 0, vol = 0.3) => {
      const a = audio();
      if (!a) return;
      const t = a.currentTime + delay;
      const len = Math.floor(a.sampleRate * 0.03);
      const buf = a.createBuffer(1, len, a.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
      const src = a.createBufferSource();
      src.buffer = buf;
      const filter = a.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1800 + Math.random() * 1600;
      const gain = a.createGain();
      gain.gain.value = vol;
      src.connect(filter).connect(gain).connect(a.destination);
      src.start(t);
    };
    return {
      get on() { return on; },
      toggle() { on = !on; store.set('quintet.sound', on ? 'on' : 'off'); if (on) tone(660, 0.08); },
      prime() { audio(); },
      roll() { for (let i = 0; i < 7; i++) clack(Math.random() * 0.42, 0.18); },
      land() { clack(0, 0.32); },
      hold() { tone(420, 0.05, 0, 'square', 0.04); },
      score() { tone(660, 0.09); tone(880, 0.14, 0.09); },
      zero() { tone(196, 0.22, 0, 'sawtooth', 0.05); },
      turn() { tone(523, 0.1); tone(784, 0.2, 0.11); },
      quintet() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.2, i * 0.09, 'square', 0.06)); },
      win() { [392, 523, 659, 784].forEach((f, i) => tone(f, 0.28, i * 0.14)); },
    };
  })();
  document.addEventListener('pointerdown', () => sfx.prime(), { once: true });

  // ---- small helpers -------------------------------------------------------

  const screens = ['home', 'lobby', 'game'];
  function show(id) {
    for (const s of screens) $(`#${s}`).hidden = s !== id;
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), 2600);
  }

  function dieHTML(tag, value, attrs = '') {
    return `<${tag} class="die" data-v="${value}" ${attrs}>${'<span class="pip"></span>'.repeat(9)}</${tag}>`;
  }

  const player = (id) => S.players.find((p) => p.id === id);
  const send = (msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };

  // ---- connection ----------------------------------------------------------

  function connect(code) {
    room = code;
    const sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/quintet/rooms/${code}/ws`);
    ws = sock;
    let fatal = false;

    sock.onopen = () => {
      retry = 0;
      $('#offline').hidden = true;
      send({ t: 'join', name: store.get('quintet.name') ?? '', token });
      clearInterval(pingTimer);
      pingTimer = setInterval(() => { if (sock.readyState === 1) sock.send('ping'); }, 25000);
    };

    sock.onmessage = (event) => {
      if (event.data === 'pong') return;
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (msg.t === 'state') onState(msg);
      else if (msg.t === 'error') {
        if (msg.fatal) {
          fatal = true;
          goHome(msg.msg);
        } else toast(msg.msg);
      }
    };

    sock.onclose = () => {
      if (sock !== ws) return;
      clearInterval(pingTimer);
      if (fatal || !room) return;
      $('#offline').hidden = false;
      setTimeout(() => { if (room === code && sock === ws) connect(code); }, Math.min(5000, 400 * 2 ** retry++));
    };
  }

  function goHome(message = '') {
    room = null;
    S = null;
    me = null;
    selected = null;
    stopRollAnimation();
    try { ws?.close(); } catch {}
    ws = null;
    store.del('quintet.room');
    history.replaceState(null, '', location.pathname);
    $('#offline').hidden = true;
    $('#home-msg').textContent = message;
    setBusy(false);
    show('home');
  }

  // ---- incoming state ------------------------------------------------------

  function onState(msg) {
    const prev = S;
    S = msg.s;
    me = msg.you;
    setBusy(false);

    if (!prev) {
      history.replaceState(null, '', `?room=${S.code}`);
      store.set('quintet.room', S.code);
    }

    const rolled = prev && S.rollSeq !== prev.rollSeq && S.dice && S.phase === 'playing';
    const myTurn = S.turnId === me;
    if (rolled || !myTurn || !S.options?.cells[selected]?.allowed) selected = null;

    if (prev && S.last && S.last.seq !== prev.last?.seq) onScored(S.last);
    if (prev && prev.phase === 'lobby' && S.phase === 'playing') $('#feed').textContent = '';
    if (prev && prev.phase === 'over' && S.phase === 'playing') $('#feed').textContent = 'New game. Good luck.';
    if (S.phase !== 'over') overDismissed = false;
    if (prev && prev.phase === 'playing' && S.phase === 'over') setTimeout(() => sfx.win(), 500);
    else if (prev && prev.turnId !== S.turnId && myTurn && S.players.length > 1) setTimeout(() => sfx.turn(), 350);

    if (rolled) animateRoll(S.rolled);
    render();
  }

  function onScored(last) {
    const who = player(last.id);
    const name = last.id === me ? 'You' : esc(who?.name ?? 'Someone');
    const hand = last.dice.join(' ');
    const bonus = last.bonus ? ' Plus a 100 point bonus for another Quintet.' : '';
    $('#feed').innerHTML = `<b>${name}</b> scored <b>${last.score}</b> in ${LABEL[last.cat]} with <span class="hand">${hand}</span>.${bonus}`;
    freshAt = Date.now();

    if ((last.cat === 'quintet' && last.score === 50) || last.bonus) {
      sfx.quintet();
      const stamp = $('#stamp');
      stamp.classList.remove('is-on');
      void stamp.offsetWidth; // restart the animation
      stamp.classList.add('is-on');
    } else if (last.score === 0) sfx.zero();
    else sfx.score();
  }

  // ---- dice ----------------------------------------------------------------

  const diceEls = [];
  $('#dice').innerHTML = Array.from({ length: 5 }, (_, i) => dieHTML('button', 0, `type="button" data-i="${i}"`)).join('');
  diceEls.push(...$('#dice').children);
  $('#hero-dice').innerHTML = Array.from({ length: 5 }, () => dieHTML('div', 5)).join('');

  function stopRollAnimation() {
    for (const t of rollTimers) { clearTimeout(t); clearInterval(t); }
    rollTimers = [];
    spinning.clear();
    for (const el of diceEls) el.classList.remove('is-rolling');
    rolling = false;
  }

  function animateRoll(indices) {
    stopRollAnimation();
    if (reducedMotion || !indices.length) return;
    rolling = true;
    sfx.roll();
    indices.forEach((i, k) => {
      const el = diceEls[i];
      el.classList.remove('is-landed');
      el.classList.add('is-rolling');
      spinning.add(i);
      const flicker = setInterval(() => { el.dataset.v = 1 + Math.floor(Math.random() * 6); }, 70);
      const land = setTimeout(() => {
        clearInterval(flicker);
        spinning.delete(i);
        el.classList.remove('is-rolling');
        el.classList.add('is-landed');
        el.dataset.v = S?.dice ? S.dice[i] : 0;
        sfx.land();
        if (k === indices.length - 1) {
          rolling = false;
          render();
        }
      }, 480 + k * 90);
      rollTimers.push(flicker, land);
    });
  }

  function renderDice() {
    const canHold = S.phase === 'playing' && S.turnId === me && S.dice && S.rollsLeft > 0 && !rolling;
    diceEls.forEach((el, i) => {
      const value = S.dice ? S.dice[i] : 0;
      const held = Boolean(S.dice) && S.held[i];
      if (!spinning.has(i)) el.dataset.v = value;
      el.classList.toggle('is-held', held);
      el.disabled = !canHold;
      el.setAttribute('aria-pressed', String(held));
      el.setAttribute('aria-label', value ? `Die ${i + 1} shows ${value}${held ? ', held' : ''}` : `Die ${i + 1}, not rolled yet`);
    });
  }

  // ---- rendering -----------------------------------------------------------

  function render() {
    if (!S) return;
    if (S.phase === 'lobby') {
      renderLobby();
      show('lobby');
      return;
    }
    renderSeats();
    renderTurn();
    renderDice();
    renderActions();
    renderCard();
    renderOver();
    $('#game-code').textContent = S.code;
    show('game');
  }

  function renderLobby() {
    const host = player(S.hostId);
    const amHost = S.hostId === me;
    $('#lobby-code').textContent = S.code;
    const rows = S.players.map((p) => `<li>
        <span>${esc(p.name)}</span>
        ${p.id === me ? '<span class="tag">you</span>' : ''}
        ${p.id === S.hostId ? '<span class="tag">host</span>' : ''}
        ${p.connected ? '' : `<span class="gone">lost connection</span><button type="button" class="link" data-remove="${p.id}">Remove</button>`}
      </li>`);
    for (let i = S.players.length; i < 4; i++) rows.push('<li class="empty">Open seat</li>');
    $('#lobby-players').innerHTML = rows.join('');
    $('#start').hidden = !amHost;
    $('#lobby-note').textContent = amHost
      ? (S.players.length === 1
        ? 'Send your friend the code or the invite link. You can also start alone to practice.'
        : 'Start when everyone is here.')
      : `Waiting for ${host?.name ?? 'the host'} to start.`;
  }

  function renderSeats() {
    $('#players').innerHTML = S.players.map((p) => `<li class="seat${p.id === S.turnId ? ' is-turn' : ''}${p.connected ? '' : ' is-away'}">
        <span>${esc(p.name)}${p.id === me ? ' (you)' : ''}</span>
        <span class="pts">${p.totals.total}</span>
        ${p.connected ? '' : `<span class="away">offline</span><button type="button" class="link" data-remove="${p.id}">Remove</button>`}
      </li>`).join('');
  }

  function renderTurn() {
    const el = $('#turn');
    if (S.phase === 'over') {
      el.innerHTML = 'Game over<small>The score pad shows the final scores.</small>';
      return;
    }
    const current = player(S.turnId);
    let title;
    let sub;
    if (current.id === me) {
      title = rolling ? 'Rolling…' : 'Your turn';
      if (!S.dice) sub = 'Roll the dice to start.';
      else if (rolling) sub = '';
      else if (S.options.joker) sub = `Five of a kind again! ${S.options.bonus ? 'That is a 100 point bonus. ' : ''}Pick one of the boxes that shows a score.`;
      else if (S.rollsLeft > 0) sub = 'Tap dice to hold them, then roll again. Or pick a box on the score pad.';
      else sub = 'No rolls left. Pick a box on the score pad.';
    } else {
      title = `${esc(current.name)} is up`;
      if (!current.connected) sub = `${esc(current.name)} lost connection. Wait for them, or remove them above to keep playing.`;
      else if (!S.dice) sub = 'Waiting for the first roll.';
      else sub = `Roll ${3 - S.rollsLeft} of 3.`;
    }
    el.innerHTML = `${title}<small>${sub}</small>`;
  }

  function renderActions() {
    const roll = $('#roll');
    const confirm = $('#confirm');
    const pips = $('#roll-pips');

    if (S.phase === 'over') {
      $('#roll-label').textContent = 'Play again';
      pips.hidden = true;
      roll.disabled = false;
      confirm.hidden = true;
      return;
    }

    const myTurn = S.turnId === me;
    const allHeld = S.dice && S.held.every(Boolean);
    let label;
    if (!myTurn) label = `${player(S.turnId).name}'s roll`;
    else if (!S.dice) label = 'Roll the dice';
    else if (S.rollsLeft === 0) label = 'No rolls left';
    else if (allHeld) label = 'All dice held';
    else label = 'Roll again';
    $('#roll-label').textContent = label;
    roll.disabled = !myTurn || rolling || S.rollsLeft === 0 || allHeld;
    pips.hidden = false;
    [...pips.children].forEach((pip, i) => pip.classList.toggle('used', i >= S.rollsLeft));

    const cell = myTurn && selected ? S.options?.cells[selected] : null;
    confirm.hidden = !cell;
    if (cell) confirm.textContent = `Score ${cell.score} in ${LABEL[selected]}`;
  }

  function renderCard() {
    const players = S.players;
    const myTurn = S.turnId === me;
    const preview = S.phase === 'playing' && S.options && !rolling;
    const freshFor = Date.now() - freshAt;

    const cell = (p, cat) => {
      const turnCol = p.id === S.turnId ? ' is-turn-col' : '';
      if (cat in p.scores) {
        const fresh = S.last && S.last.id === p.id && S.last.cat === cat && freshFor < 1600;
        return `<td class="${fresh ? 'is-fresh' : ''}"${fresh ? ` style="animation-delay:-${freshFor}ms"` : ''}>${p.scores[cat]}</td>`;
      }
      if (preview && p.id === S.turnId) {
        const option = S.options.cells[cat];
        if (!option.allowed) return `<td class="${turnCol}"><span class="peek is-blocked">–</span></td>`;
        if (!myTurn) return `<td class="${turnCol}"><span class="peek">${option.score}</span></td>`;
        const cls = `pick${selected === cat ? ' is-selected' : ''}${option.score === 0 ? ' is-zero' : ''}`;
        return `<td class="${turnCol}"><button type="button" class="${cls}" data-cat="${cat}" aria-label="Score ${option.score} in ${LABEL[cat]}">${option.score}</button></td>`;
      }
      return `<td class="${turnCol}"></td>`;
    };

    const boxRow = ([cat, label, hint]) => `<tr><th scope="row">${label}<small>${hint}</small></th>${players.map((p) => cell(p, cat)).join('')}</tr>`;
    const sumRow = (label, hint, value, cls = 'sum') => `<tr class="${cls}"><th scope="row">${label}${hint ? `<small>${hint}</small>` : ''}</th>${players.map((p) => `<td>${value(p.totals)}</td>`).join('')}</tr>`;

    $('#card').innerHTML = `
      <colgroup><col class="c-label">${players.map(() => '<col>').join('')}</colgroup>
      <thead><tr><th scope="col">Box</th>${players.map((p) => `<th scope="col" class="${p.id === S.turnId ? 'is-turn' : ''}" title="${esc(p.name)}">${esc(p.name)}</th>`).join('')}</tr></thead>
      <tbody>
        ${UPPER_ROWS.map(boxRow).join('')}
        ${sumRow('Upper total', '63 or more earns the bonus', (t) => `${t.upper}<small> / 63</small>`)}
        ${sumRow('Bonus', '35 points', (t) => (t.upperBonus ? `+${t.upperBonus}` : t.upperDone ? '0' : ''))}
        ${LOWER_ROWS.map(boxRow).join('')}
        ${sumRow('Extra Quintets', '100 points each', (t) => (t.quintetBonus ? `+${t.quintetBonus}` : ''))}
        ${sumRow('Total', '', (t) => t.total, 'sum total')}
      </tbody>`;

    const filled = Math.min(...players.map((p) => Object.keys(p.scores).length));
    $('#pad-round').textContent = S.phase === 'over' ? 'Final' : `Round ${Math.min(filled + 1, BOXES)} of ${BOXES}`;
  }

  function renderOver() {
    const over = $('#over');
    if (S.phase !== 'over' || overDismissed) {
      over.hidden = true;
      return;
    }
    const ranked = [...S.players].sort((a, b) => b.totals.total - a.totals.total);
    const top = ranked[0].totals.total;
    const winners = ranked.filter((p) => p.totals.total === top);
    let title;
    if (ranked.length === 1) title = `You scored ${top}`;
    else if (winners.length > 1) title = `It is a tie at ${top}`;
    else if (winners[0].id === me) title = 'You win!';
    else title = `${esc(winners[0].name)} wins`;
    $('#over-title').innerHTML = title;
    $('#over-list').innerHTML = ranked.map((p) => `<li><span>${esc(p.name)}${p.id === me ? ' (you)' : ''}</span><b>${p.totals.total}</b></li>`).join('');
    over.hidden = false;
  }

  // ---- input ---------------------------------------------------------------

  function setBusy(busy) {
    $('#create').disabled = busy;
    $('#join').disabled = busy;
  }

  function readName() {
    const name = $('#name').value.replace(/\s+/g, ' ').trim().slice(0, 14);
    if (!name) {
      $('#home-msg').textContent = 'Enter your name first.';
      $('#name').focus();
      return null;
    }
    store.set('quintet.name', name);
    return name;
  }

  $('#create').addEventListener('click', async () => {
    if (!readName()) return;
    $('#home-msg').textContent = '';
    setBusy(true);
    try {
      const res = await fetch('/api/quintet/rooms', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      connect(data.code);
    } catch (err) {
      setBusy(false);
      $('#home-msg').textContent = err?.message || 'Could not reach the server. Check your connection and try again.';
    }
  });

  $('#entry').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!readName()) return;
    const code = $('#code').value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) {
      $('#home-msg').textContent = 'Room codes are four letters, like KTRM.';
      $('#code').focus();
      return;
    }
    $('#home-msg').textContent = '';
    setBusy(true);
    connect(code);
  });

  $('#start').addEventListener('click', () => send({ t: 'start' }));
  $('#again').addEventListener('click', () => send({ t: 'again' }));

  $('#roll').addEventListener('click', () => {
    if (S?.phase === 'over') send({ t: 'again' });
    else send({ t: 'roll' });
  });

  $('#dice').addEventListener('click', (event) => {
    const die = event.target.closest('.die');
    if (!die || die.disabled) return;
    sfx.hold();
    send({ t: 'hold', i: Number(die.dataset.i) });
  });

  // First tap on a box selects it; the yellow button (or a second tap) writes it down.
  $('#card').addEventListener('click', (event) => {
    const pick = event.target.closest('.pick');
    if (!pick) return;
    const cat = pick.dataset.cat;
    if (selected === cat) return confirmScore();
    selected = cat;
    renderActions();
    renderCard();
  });
  $('#confirm').addEventListener('click', confirmScore);
  function confirmScore() {
    if (!selected) return;
    send({ t: 'score', cat: selected });
    selected = null;
  }

  $('#over').addEventListener('click', (event) => {
    if (event.target !== event.currentTarget) return; // only the dimmed backdrop closes it
    overDismissed = true;
    renderOver();
  });

  $('#sound').addEventListener('click', () => {
    sfx.toggle();
    paintSound();
  });
  function paintSound() {
    $('#sound').textContent = sfx.on ? 'Sound on' : 'Sound off';
    $('#sound').setAttribute('aria-pressed', String(sfx.on));
  }

  let leaveArmed = null;
  document.addEventListener('click', async (event) => {
    const remove = event.target.closest('[data-remove]');
    if (remove) return send({ t: 'remove', id: remove.dataset.remove });

    const action = event.target.closest('[data-action]');
    if (!action) return;

    if (action.dataset.action === 'copy' && S) {
      const link = `${location.origin}${location.pathname}?room=${S.code}`;
      try {
        await navigator.clipboard.writeText(link);
        toast('Invite link copied. Send it to your friend.');
      } catch {
        toast(`Share this link: ${link}`);
      }
    }

    if (action.dataset.action === 'leave') {
      // Leaving gives up your seat, so ask for a second tap once a game is running.
      if (S?.phase === 'playing' && leaveArmed !== action) {
        leaveArmed = action;
        const label = action.textContent;
        action.textContent = 'Tap again to leave the game';
        setTimeout(() => {
          if (leaveArmed === action) leaveArmed = null;
          action.textContent = label;
        }, 3000);
        return;
      }
      leaveArmed = null;
      send({ t: 'leave' });
      goHome();
    }
  });

  // ---- start ---------------------------------------------------------------

  paintSound();
  $('#name').value = store.get('quintet.name') ?? '';
  const invited = new URLSearchParams(location.search).get('room')?.toUpperCase() ?? '';
  if (/^[A-Z]{4}$/.test(invited)) {
    $('#code').value = invited;
    // Coming back to a room you were already in (a refresh, a dropped tab): rejoin.
    if (store.get('quintet.room') === invited && store.get('quintet.name')) connect(invited);
    else $('#home-msg').textContent = `Enter your name and press Join to enter room ${invited}.`;
  }
})();
