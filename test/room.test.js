// These tests check a room without any internet: joining, starting, the turn timer and secrets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TIMES, createRoom, askToJoin, cleanName, setOnline, request, tick, viewFor } from '../server/room.js';
const R = globalThis.TwentySunsets;

let now = 1000;
const rng = Math.random;
const ok = (room, id, type, more = {}) => assert.equal(request(room, id, { type, ...more }, now, rng), '', type);
const no = (room, id, type, more = {}) => assert.notEqual(request(room, id, { type, ...more }, now, rng), '', type + ' should be refused');
const play = (room, id, action, choice) => ok(room, id, 'play', { action, choice });
const wait = (room, ms) => {   // let time go by, ringing the alarm whenever it is due
  const end = now + ms;
  while (room.clock && room.clock.at <= end) { now = Math.max(now, room.clock.at); assert.ok(tick(room, now, rng)); }
  now = end;
};
const NAMES = ['Ann', 'Bo', 'Cy', 'Di'];
const waiting = (n = 3) => {
  const { room } = createRoom('PALM-1234', NAMES[0], 'key1');
  setOnline(room, 1, true, now);
  for (let i = 1; i < n; i++) {
    const { person } = askToJoin(room, NAMES[i], 'key' + (i + 1));
    setOnline(room, person.id, true, now);
    ok(room, 1, 'letIn', { id: person.id });
  }
  return room;
};
const playing = (n = 3) => {
  const room = waiting(n);
  ok(room, 1, 'start');
  for (const p of room.people) ok(room, p.id, 'turned');
  wait(room, TIMES.countdown);
  assert.equal(room.stage, 'playing');
  return room;
};
const draw = (room, name) => {   // put a card on top, and have the player whose turn it is draw it
  const id = R.CARDS.findIndex(c => c.name === name), game = room.game;
  game.deck = game.deck.filter(x => x !== id).concat(id);
  game.step = 'card';
  play(room, room.seats[game.turn], 'draw');
};

// ---------- joining ----------
test('names are tidied up, short, and can’t be empty', () => {
  assert.equal(cleanName('  Captain   Coconut '), 'Captain Coconut');
  assert.equal(cleanName('<b>Zed</b>'), 'bZedb');
  assert.equal(cleanName('x'.repeat(50)).length, 18);
  for (const bad of ['', '   ', '<>', null, 7, {}]) assert.equal(cleanName(bad), '');
  assert.ok(createRoom('X', ' ', 'k').error);
});
test('nobody gets in until the room maker lets them', () => {
  const { room } = createRoom('PALM-1234', 'Ann', 'a');
  setOnline(room, 1, true, now);
  const { person } = askToJoin(room, 'Stranger', 'b');
  setOnline(room, person.id, true, now);
  no(room, person.id, 'letIn', { id: person.id });
  no(room, person.id, 'ready');
  no(room, 1, 'start');
  assert.deepEqual(viewFor(room, person.id, now).people, [], 'they can’t see who is inside');
  ok(room, 1, 'letIn', { id: person.id });
  assert.equal(viewFor(room, person.id, now).people.length, 2);
});
test('the room maker can turn someone away', () => {
  const { room } = createRoom('PALM-1234', 'Ann', 'a');
  const { person } = askToJoin(room, 'Stranger', 'b');
  ok(room, 1, 'turnAway', { id: person.id });
  assert.equal(viewFor(room, person.id, now), null);
  no(room, 1, 'turnAway', { id: 1 });
});
test('no two people can have the same name', () => {
  assert.match(askToJoin(waiting(2), 'BO', 'x').error, /already has that name/);
});
test('4 players at most, and nobody can join after the start', () => {
  assert.match(askToJoin(waiting(4), 'Ed', 'x').error, /full/);
  const room = waiting(2);
  askToJoin(room, 'Late', 'x');
  ok(room, 1, 'start');
  assert.equal(room.people.length, 2);
  assert.match(askToJoin(room, 'Later', 'x').error, /already started/);
});
test('strangers can’t fill up the waiting list forever', () => {
  const room = waiting(2);
  for (let i = 0; i < 6; i++) assert.ok(askToJoin(room, 'Guest ' + i, 'g' + i).person);
  assert.ok(askToJoin(room, 'Guest 7', 'g7').error);
});

// ---------- starting ----------
test('the countdown waits until everyone has turned their phone', () => {
  const room = waiting(3);
  no(room, 2, 'start');
  ok(room, 1, 'start');
  ok(room, 1, 'turned'); ok(room, 2, 'turned');
  wait(room, 30_000);
  assert.equal(room.stage, 'turning');
  ok(room, 3, 'turned');
  assert.equal(room.stage, 'counting');
  wait(room, TIMES.countdown);
  assert.equal(room.stage, 'playing');
});
test('after 1 minute, the room maker can start without someone', () => {
  const room = waiting(3);
  ok(room, 1, 'start');
  ok(room, 1, 'turned');
  no(room, 1, 'startAnyway');
  wait(room, TIMES.startAnyway);
  no(room, 2, 'startAnyway');
  ok(room, 1, 'startAnyway');
  wait(room, TIMES.countdown);
  assert.equal(room.stage, 'playing');
  assert.equal(room.game.players.length, 3, 'they are still in the game');
});

// ---------- playing ----------
test('you can only play on your turn, and only for yourself', () => {
  const room = playing();
  no(room, 2, 'play', { action: 'roll' });
  play(room, 1, 'roll');
  no(room, 1, 'play', { action: 'goOn' });
  no(room, 1, 'play', { action: 'constructor' });
  no(room, 9, 'play', { action: 'roll' });
  for (const bad of [null, 5, 'roll', { type: '__proto__' }, { type: 'constructor' }, {}]) assert.notEqual(request(room, 1, bad, now, rng), '');
});
test('Mysterious Footprints asks the other player', () => {
  const room = playing();
  draw(room, 'Mysterious Footprints');
  play(room, 1, 'choosePlayer', 2);
  assert.equal(room.clock.kind, 'ask');
  play(room, 3, 'give', 'wood');
  assert.equal(room.game.players[0].wood, 4);
  assert.equal(room.clock.kind, 'turn');
});
test('big news stays up, then the game goes on by itself', () => {
  const room = playing();
  room.game.players[0].health = 1;
  draw(room, 'Exhausted');
  play(room, 1, 'ok');
  assert.equal(room.game.step, 'announce');
  wait(room, TIMES.news);
  assert.equal(room.game.step, 'guard');
  play(room, 1, 'guard', 1);
  assert.equal(room.game.turn, 1);
});
test('in the fish race, everyone rolls together', () => {
  const room = playing(4), game = room.game;
  Object.assign(game.players[3], { dead: true, health: 0, guard: 0 });
  Object.assign(game, { step: 'haunt', ghost: 3, turn: -1 });
  play(room, 4, 'useMagic', 4);
  no(room, 4, 'play', { action: 'rollRace' });
  play(room, 1, 'rollRace'); play(room, 2, 'rollRace');
  assert.deepEqual(game.race.faces, {}, 'still waiting for player 3');
  play(room, 3, 'rollRace');
  assert.equal(Object.keys(game.race.faces).length, 3);
});

// ---------- the turn timer ----------
test('you get 2 minutes, then the game finishes your turn without building', () => {
  const room = playing();
  Object.assign(room.game.players[0], { wood: 12, rock: 12, fish: 5, coconut: 5 });
  wait(room, TIMES.turn - 1);
  assert.equal(room.game.step, 'roll');
  wait(room, 1);
  no(room, 1, 'play', { action: 'roll' });
  wait(room, 60_000);
  const p = room.game.players[0];
  assert.equal(room.game.turn, 1);
  assert.deepEqual([p.water, p.pot, p.fence, p.shelter, p.signal], [0, 0, 0, 0, 0]);
  assert.equal(p.dead, false);
});
test('“I’m still here!” adds 1 minute, once a turn', () => {
  const room = playing();
  wait(room, TIMES.turn - 5000);
  no(room, 2, 'stillHere');
  ok(room, 1, 'stillHere');
  no(room, 1, 'stillHere');
  wait(room, 60_000);
  assert.equal(room.game.step, 'roll');
  wait(room, 5000);
  assert.equal(room.auto, true);
});
test('when time runs out, you give up materials to keep your hearts', () => {
  const room = playing();
  room.game.players[0].coconut = 5;
  draw(room, 'Thirsty!');
  wait(room, TIMES.turn);
  assert.deepEqual([room.game.players[0].coconut, room.game.players[0].health], [3, 10]);
});
test('if you missed a turn and aren’t back, the next wait is short. Doing anything brings you back', () => {
  const room = playing(2);
  const finish = id => { while (room.game.turn === room.seats.indexOf(id) && room.stage === 'playing') wait(room, 1000); };
  finish(1);
  assert.equal(room.people[0].away, true);
  finish(2);
  if (room.stage !== 'playing' || room.game.turn !== 0) return;
  assert.equal(room.clock.at - now <= TIMES.awayTurn, true);
  no(room, 1, 'play', { action: 'draw' });   // even a move that isn't allowed shows you're here
  assert.equal(room.people[0].away, false);
});
test('someone who leaves doesn’t hold up the game', () => {
  const room = playing();
  ok(room, 1, 'leave');
  assert.ok(room.clock.at - now <= TIMES.awayTurn);
  assert.equal(room.host, 2, 'someone else becomes the room maker');
  assert.equal(viewFor(room, 1, now), null);
});
test('the clock stops when nobody is there, and starts fresh when someone comes back', () => {
  const room = playing();
  for (const id of [1, 2, 3]) setOnline(room, id, false, now);
  assert.equal(room.clock, null);
  now += 30 * 60_000;
  setOnline(room, 2, true, now);
  assert.equal(room.clock.at, now + TIMES.turn);
  assert.equal(room.game.step, 'roll');
});
test('the room closes when everyone has left', () => {
  const room = waiting(2);
  ok(room, 1, 'leave');
  assert.equal(room.closed, false);
  ok(room, 2, 'leave');
  assert.equal(room.closed, true);
});

// ---------- secrets ----------
test('phones can’t see the deck, secret guards, secret keys, or someone else’s bottle', () => {
  const room = playing();
  draw(room, 'Message in a Bottle');
  Object.assign(room.game.players[1], { dead: true, health: 0, guard: 0 });
  const mine = viewFor(room, 1, now), theirs = viewFor(room, 2, now), other = viewFor(room, 3, now);
  assert.equal(mine.game.card.top.length, 3);
  assert.equal(other.game.card.top, undefined);
  assert.equal(theirs.game.players[1].guard, 0);
  assert.equal(other.game.players[1].guard, -2);
  for (const v of [mine, theirs, other]) {
    assert.equal(v.game.deck, undefined);
    assert.equal(typeof v.game.cardsLeft, 'number');
    assert.ok(!/key\d/.test(JSON.stringify(v)), 'a secret key got out');
  }
  assert.ok(room.game.deck.length, 'looking must not change the real game');
});

// ---------- whole games ----------
test('games finish even if nobody ever touches their phone', () => {
  for (let i = 0; i < 40; i++) {
    let room = playing(2 + i % 3);
    for (let n = 0; room.stage === 'playing'; n++) {
      assert.ok(n < 20_000 && room.clock, 'stuck at ' + room.game.step);
      now = room.clock.at;
      tick(room, now, rng);
      if (n % 50 === 0) room = JSON.parse(JSON.stringify(room));   // Cloudflare can put a room to sleep at any time
    }
    ok(room, room.host, 'again');
    assert.equal(room.stage, 'waiting');
    assert.equal(room.game, null);
  }
});
