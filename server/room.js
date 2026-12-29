// Twenty Sunsets: ONE ROOM
//
// This is everything a room does: who is in it, whose turn it is, and the turn timer.
// It doesn't know about the internet, so the tests can check it by themselves.
// worker.js is the part that talks to the phones.
//
// Times are in milliseconds, so 1000 is one second.

import '../public/rules.js';
import '../public/bots.js';
const R = globalThis.TwentySunsets, Bots = globalThis.TwentySunsetsBots;

export const TIMES = {
  turn: 120_000,         // 2 minutes for a turn
  extra: 60_000,         // "I'm still here!" adds 1 minute, once a turn
  awayTurn: 10_000,      // if you missed your last turn and still aren't back
  ask: 45_000,           // a question for someone else, like which ghost magic to use
  awayAsk: 5_000,
  afterAsk: 30_000,      // you always get at least this long after waiting for someone else
  race: 10_000,          // to tap Roll! in the fish race
  news: 4_500,           // how long the big announcements stay up
  autoStep: 1_500,       // when the game plays for you, one step at a time so everyone can watch
  countdown: 4_000,
  startAnyway: 60_000,   // when the room maker can start without someone
};
const MOST_PLAYERS = 4, MOST_WAITING = 6;

// ---------- people ----------
// Letters, numbers, spaces and simple marks only, and 18 at most.
export function cleanName(name) {
  if (typeof name !== 'string') return '';
  return name.normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .'’-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 18).trim();
}
const find = (room, id) => room.people.find(p => p.id === id);
const players = room => room.people.filter(p => p.in);
const isHost = (room, id) => room.host === id;
const seatOf = (room, id) => room.seats.indexOf(id);
const personAt = (room, seat) => find(room, room.seats[seat]);

function addPerson(room, name, key, isIn) {
  const person = { id: room.nextId++, key, name, in: isIn, ready: false, turned: false, online: false, away: false, left: false };
  room.people.push(person);
  return person;
}

export function createRoom(code, name, key) {
  name = cleanName(name);
  if (!name) return { error: 'Pick a name first!' };
  const room = {
    code, stage: 'waiting',   // waiting, turning, counting, playing or over
    people: [], nextId: 1, host: 1,
    seats: [],                // which person sits in which seat of the game
    game: null,
    clock: null,              // what happens next by itself: { kind, at }
    turnKey: '', turnAt: 0, extended: false, auto: false,
    tapped: [],               // who has tapped Roll! in the fish race
    turningSince: 0,
    closed: false,
  };
  addPerson(room, name, key, true);
  return { room };
}

// Someone typed in the code. They wait until the room maker lets them in.
export function askToJoin(room, name, key) {
  name = cleanName(name);
  if (!name) return { error: 'Pick a name first!' };
  if (room.stage !== 'waiting') return { error: 'That game has already started.' };
  if (players(room).length >= MOST_PLAYERS) return { error: 'That room is full.' };
  if (room.people.length - players(room).length >= MOST_WAITING) return { error: 'Too many people are waiting to join. Try again soon.' };
  if (room.people.some(p => p.name.toLowerCase() === name.toLowerCase())) return { error: 'Someone already has that name. Try another!' };
  return { person: addPerson(room, name, key, false) };
}

export function setOnline(room, id, online, now) {
  const p = find(room, id);
  if (!p) return;
  const nobodyWasHere = !players(room).some(q => q.online);
  p.online = online;
  if (online) p.away = false;
  if (!online && !p.in) removePerson(room, id, now);        // gave up waiting
  // With nobody here, the clock stops. It starts fresh when someone comes back.
  if (!players(room).some(q => q.online)) room.clock = null;
  else if (online && nobodyWasHere) {
    if (room.stage === 'counting') room.clock = { kind: 'countdown', at: now + TIMES.countdown };
    if (room.stage === 'playing') { room.turnKey = ''; setClock(room, now); }
  }
}

function removePerson(room, id, now) {
  room.people = room.people.filter(p => p.id !== id);
  if (!players(room).length) { room.closed = true; return; }
  if (room.host === id) room.host = players(room)[0].id;
  if (room.stage === 'turning' || room.stage === 'counting') {
    if (players(room).length < 2) backToWaiting(room);
    else checkTurned(room, now);
  }
}
function backToWaiting(room) {
  room.stage = 'waiting';
  room.game = room.clock = null;
  room.seats = [];
  for (const p of room.people) p.ready = p.turned = p.away = false;
}

// ---------- starting ----------
function checkTurned(room, now, anyway = false) {
  if (room.stage !== 'turning') return;
  if (!anyway && !players(room).every(p => p.turned)) return;
  room.stage = 'counting';
  room.clock = { kind: 'countdown', at: now + TIMES.countdown };
}
function startGame(room, now, rng) {
  room.stage = 'playing';
  room.seats = players(room).map(p => p.id);
  for (const p of players(room)) p.away = !p.turned;
  room.game = R.newGame(players(room).map(p => ({ name: p.name })), rng);
  room.turnKey = '';
  setClock(room, now);
}

// ---------- the clock ----------
// Work out what happens next if nobody does anything.
function setClock(room, now) {
  const game = room.game, was = room.clock?.kind;
  if (game.step === 'over') { room.stage = 'over'; room.clock = null; return; }
  if (!players(room).some(p => p.online)) { room.clock = null; return; }
  const away = seat => personAt(room, seat).away;
  const askTime = seats => seats.every(away) ? TIMES.awayAsk : TIMES.ask;

  if (game.step === 'announce') room.clock = { kind: 'news', at: now + TIMES.news };
  else if (game.step === 'race') {
    room.tapped = [];
    room.clock = game.race.winner >= 0 ? { kind: 'news', at: now + TIMES.news } : { kind: 'race', at: now + TIMES.race };
  }
  else if (game.step === 'guard') room.clock = { kind: 'ask', at: now + askTime(game.needGuard) };
  else if (game.step === 'haunt') room.clock = { kind: 'ask', at: now + askTime([game.ghost]) };
  else if (game.card?.ask && game.card.who !== game.turn) room.clock = { kind: 'ask', at: now + askTime([game.card.who]) };
  else {
    const key = game.day + '/' + game.turn;
    if (room.turnKey !== key) {
      Object.assign(room, { turnKey: key, extended: false, auto: false });
      room.turnAt = now + (away(game.turn) ? TIMES.awayTurn : TIMES.turn);
    } else if (was !== 'turn') room.turnAt = Math.max(room.turnAt, now + TIMES.afterAsk);
    room.clock = { kind: 'turn', at: room.auto ? now + TIMES.autoStep : room.turnAt };
  }
}

// Time is up! Do whatever comes next.
export function tick(room, now, rng) {
  if (!room.clock || now < room.clock.at) return false;
  const { kind } = room.clock, game = room.game;
  const go = (seat, action, choice) => R.act(game, seat, action, choice, rng);
  if (kind === 'countdown') { startGame(room, now, rng); return true; }
  if (kind === 'news') go(0, 'goOn');
  if (kind === 'race') go(game.race.pool[0], 'rollRace');
  if (kind === 'ask') {
    if (game.step === 'guard') for (const seat of game.needGuard.slice()) { personAt(room, seat).away = true; go(seat, 'guard', Bots.guard(game, rng)); }
    else if (game.step === 'haunt') { personAt(room, game.ghost).away = true; go(game.ghost, 'skipMagic'); }
    else { personAt(room, game.card.who).away = true; go(game.card.who, ...Bots.answer(game)); }
  }
  if (kind === 'turn') {
    room.auto = true;
    personAt(room, game.turn).away = true;
    playForThem(game, go);
  }
  setClock(room, now);
  return true;
}

// One step of a missed turn. It never builds, because you should decide that,
// and it gives up materials when it can, so you keep your hearts.
function playForThem(game, go) {
  const seat = game.turn;
  if (game.step === 'roll') go(seat, 'roll');
  else if (game.step === 'build') go(seat, 'doneBuilding');
  else if (game.step === 'eat') go(seat, 'eat');
  else if (game.step === 'night') go(seat, 'endTurn');
  else if (!game.card) go(seat, 'draw');
  else if (!game.card.ask) go(seat, 'ok');
  else if (game.card.ask === 'choose') go(seat, 'choose', true);
  else go(seat, ...Bots.answer(game));
}

// ---------- what a phone can ask for ----------
// Each one gives back a reason if it isn't allowed, or nothing if it worked.
const MOVES = ['roll', 'build', 'doneBuilding', 'draw', 'shell', 'choose', 'treasure', 'pickMaterial', 'nextOnTop',
  'choosePlayer', 'give', 'ok', 'soup', 'eat', 'endTurn', 'guard', 'useMagic', 'skipMagic', 'rollRace'];

const REQUESTS = {
  // The room maker
  letIn(room, id, msg) {
    const p = find(room, msg.id);
    if (!isHost(room, id)) return 'Only the room maker can do that';
    if (room.stage !== 'waiting' || !p || p.in) return 'You can’t do that right now';
    if (players(room).length >= MOST_PLAYERS) return 'The room is full';
    p.in = true;
  },
  turnAway(room, id, msg) {
    if (!isHost(room, id)) return 'Only the room maker can do that';
    if (room.stage !== 'waiting' || msg.id === id || !find(room, msg.id)) return 'You can’t do that right now';
    room.people = room.people.filter(p => p.id !== msg.id);
  },
  start(room, id, msg, now) {
    if (!isHost(room, id)) return 'Only the room maker can do that';
    if (room.stage !== 'waiting') return 'You can’t do that right now';
    if (players(room).length < 2) return 'You need at least 2 players';
    room.people = players(room);   // anyone still waiting can’t join this game
    room.stage = 'turning';
    room.turningSince = now;
    for (const p of room.people) p.turned = false;
  },
  startAnyway(room, id, msg, now) {
    if (!isHost(room, id)) return 'Only the room maker can do that';
    if (room.stage !== 'turning' || now - room.turningSince < TIMES.startAnyway) return 'Give them a little longer';
    checkTurned(room, now, true);
  },
  again(room, id) {
    if (!isHost(room, id)) return 'Only the room maker can do that';
    if (room.stage !== 'over') return 'You can’t do that right now';
    room.people = room.people.filter(p => !p.left);
    backToWaiting(room);
  },

  // Everyone
  ready(room, id) {
    if (room.stage !== 'waiting') return 'You can’t do that right now';
    find(room, id).ready = true;
  },
  turned(room, id, msg, now) {
    if (room.stage !== 'turning') return 'You can’t do that right now';
    find(room, id).turned = true;
    checkTurned(room, now);
  },
  play(room, id, msg, now, rng) {
    if (room.stage !== 'playing' || !MOVES.includes(msg.action)) return 'You can’t do that right now';
    const seat = seatOf(room, id), game = room.game;
    if (msg.action === 'rollRace') {
      // Everyone rolls together, once they have all tapped (or time runs out).
      if (game.step !== 'race' || game.race.winner >= 0 || !game.race.pool.includes(seat)) return 'You’re not rolling this time';
      if (!room.tapped.includes(seat)) room.tapped.push(seat);
      const waitingFor = game.race.pool.filter(s => !room.tapped.includes(s) && !personAt(room, s).away && personAt(room, s).online);
      if (waitingFor.length) return;
    } else if (room.auto && seat === game.turn && room.clock?.kind === 'turn') return 'Time ran out, so the game is finishing this turn for you';
    const answer = R.act(game, seat, msg.action, msg.choice, rng);
    if (!answer.ok) return answer.why;
    setClock(room, now);
  },
  stillHere(room, id) {
    const mine = room.stage === 'playing' && room.clock?.kind === 'turn' && seatOf(room, id) === room.game.turn;
    if (!mine || room.auto || room.extended) return 'You can’t do that right now';
    room.extended = true;
    room.turnAt += TIMES.extra;
    room.clock.at = room.turnAt;
  },
  leave(room, id, msg, now) {
    const p = find(room, id);
    if (room.stage !== 'playing' && room.stage !== 'over') return void removePerson(room, id, now);
    Object.assign(p, { left: true, away: true, online: false });
    const here = players(room).filter(q => !q.left);
    if (!here.length) { room.closed = true; return; }
    if (room.host === id) room.host = here[0].id;
    // Don't make everyone wait 2 minutes for someone who has gone.
    if (room.stage === 'playing' && room.clock?.kind === 'turn' && seatOf(room, id) === room.game.turn && !room.auto) {
      room.turnAt = Math.min(room.turnAt, now + TIMES.awayTurn);
      room.clock.at = room.turnAt;
    }
    if (!here.some(q => q.online)) room.clock = null;
  },
};

export function request(room, id, msg, now, rng) {
  const p = find(room, id);
  if (!p || p.left) return 'You’re not in this room';
  if (!msg || typeof msg !== 'object' || !Object.hasOwn(REQUESTS, msg.type)) return 'That’s not something you can do';
  if (!p.in && msg.type !== 'leave') return 'Wait for the room maker to let you in';
  p.away = false;
  return REQUESTS[msg.type](room, id, msg, now, rng) || '';
}

// ---------- what each phone is allowed to see ----------
export function viewFor(room, id, now) {
  const you = find(room, id);
  if (!you || you.left) return null;
  const seat = seatOf(room, id);
  const view = {
    code: room.code, stage: room.stage, you: id, host: room.host, seat,
    people: !you.in ? [] : room.people.map(({ id, name, in: isIn, ready, turned, online, left }) => ({ id, name, in: isIn, ready, turned, online, left })),
    letIn: you.in,
    clock: room.clock && { kind: room.clock.kind, left: Math.max(0, room.clock.at - now) },
    canStartAnywayIn: room.stage === 'turning' ? Math.max(0, room.turningSince + TIMES.startAnyway - now) : null,
    extended: room.extended, auto: room.auto, tapped: room.tapped,
    game: null,
  };
  if (room.game && you.in) {
    const game = structuredClone(room.game);
    game.cardsLeft = game.deck.length;
    delete game.deck;                    // nobody gets to peek at the deck
    delete game.used;
    if (game.card?.top && game.card.who !== seat) { delete game.card.top; delete game.card.order; }
    if (game.step !== 'over') game.players.forEach((p, i) => { if (i !== seat && p.guard >= 0) p.guard = -2; });   // -2 means "it's a secret"
    view.game = game;
  }
  return view;
}
