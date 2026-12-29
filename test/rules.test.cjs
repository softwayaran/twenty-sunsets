// These tests check the rules without any screens. Run them with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
require('../public/rules.js');
require('../public/bots.js');
const R = globalThis.TwentySunsets, Bots = globalThis.TwentySunsetsBots;

// ---------- helpers ----------
const card = name => {
  const id = R.CARDS.findIndex(c => c.name === name);
  assert.ok(id >= 0, 'no card called ' + name);
  return id;
};
const magic = name => R.MAGIC.findIndex(m => m.name === name);
// A game with 3 players, where player 0 has whatever the test needs
const setUp = (stuff = {}, people = 3) => {
  const game = R.newGame(['Ann', 'Bo', 'Cy', 'Di'].slice(0, people).map(name => ({ name })));
  Object.assign(game.players[0], stuff);
  return game;
};
const must = (game, who, action, choice, rng) => {
  const answer = R.act(game, who, action, choice, rng);
  assert.ok(answer.ok, `${action} said no: ${answer.why}`);
};
const mustNot = (game, who, action, choice) => {
  const before = structuredClone(game), answer = R.act(game, who, action, choice);
  assert.equal(answer.ok, false, `${action} should not be allowed`);
  assert.deepEqual(game, before, 'a "no" must not change the game');
};
// A loaded die. Sides 0 and 1 are wood, 2 and 3 rock, 4 fish, 5 coconut.
const loaded = (...sides) => { let i = 0; return () => (sides[i++ % sides.length] + .5) / 6; };
const WOOD = 0, ROCK = 2, FISH = 4, COCONUT = 5;
// Put a card on top of the deck, and go straight to drawing it
const drawThis = (game, name) => {
  const id = card(name);
  game.deck = game.deck.filter(x => x !== id).concat(id);
  game.step = 'card';
  must(game, game.turn, 'draw');
  return game.card;
};
const finishTurn = game => {
  const who = game.turn;
  if (game.step === 'roll') while (game.step === 'roll') must(game, who, 'roll');
  if (game.step === 'build') must(game, who, 'doneBuilding');
  if (game.step === 'card') { drawThis(game, 'Rocky Shore'); must(game, who, 'ok'); }
  must(game, who, 'eat');
  must(game, who, 'endTurn');
};
const kill = (game, seat) => {   // Ghost for a test: out of hearts on an earlier day
  const p = game.players[seat];
  Object.assign(p, { dead: true, health: 0, ghostOrder: ++game.deaths, guard: game.players.findIndex((q, i) => i !== seat && !q.dead) });
};

// ---------- setting up ----------
test('everyone starts with the supplies in the rulebook', () => {
  for (const p of setUp().players) {
    const { health, wood, rock, fish, coconut, fire, spear, water, pot, shelter, fence, signal } = p;
    assert.deepEqual({ health, wood, rock, fish, coconut, fire, spear, water, pot, shelter, fence, signal },
      { health: 10, wood: 3, rock: 2, fish: 2, coconut: 2, fire: 1, spear: 1, water: 0, pot: 0, shelter: 0, fence: 0, signal: 0 });
  }
});
test('there are 62 event cards: 19 good, 17 bad, 19 challenges and 7 surprises', () => {
  const count = type => R.CARDS.filter(c => c.type === type).length;
  assert.deepEqual([R.CARDS.length, count('good'), count('bad'), count('challenge'), count('surprise')], [62, 19, 17, 19, 7]);
  assert.equal(new Set(R.CARDS.map(c => c.name)).size, 62);
});
test('the numbers in the code match the words on every card', () => {
  const word = { wood: 'wood', rock: 'rocks?', fish: 'fish', coconut: 'coconuts?', spear: 'spears?', fire: 'fire', health: 'health' };
  for (const c of R.CARDS) {
    const says = (n, k) => assert.match(c.text, new RegExp(`\\b${n} ${word[k]}\\b`), `${c.name}: ${n} ${k}`);
    for (const group of [c.gain, c.give, c.choose?.give]) for (const k in group) says(group[k], k);
    for (const n of [c.lose, c.alsoLose, c.choose?.lose]) if (n) assert.match(c.text, new RegExp(`lose[^.]* ${n} health`, 'i'), c.name);
    if (['fence', 'shelter', 'fire', 'pot'].some(k => c.text.includes(`unless you have a ${k}`))) assert.ok(c.unless, c.name);
  }
});
test('you need 2 to 4 players', () => {
  assert.throws(() => setUp({}, 1));
  assert.throws(() => R.newGame(Array(5).fill({ name: 'x' })));
});

// ---------- taking turns ----------
test('a turn goes roll, roll, build, card, eat, night', () => {
  const game = setUp();
  must(game, 0, 'roll', null, loaded(WOOD));
  assert.equal(game.players[0].wood, 4);
  must(game, 0, 'roll', null, loaded(COCONUT));
  assert.equal(game.players[0].coconut, 3);
  assert.equal(game.step, 'build');
  must(game, 0, 'doneBuilding');
  drawThis(game, 'Rocky Shore');
  must(game, 0, 'ok');
  must(game, 0, 'eat');
  assert.equal(game.step, 'night');
  must(game, 0, 'endTurn');
  assert.equal(game.turn, 1);
});
test('you can’t play on someone else’s turn, or skip ahead', () => {
  const game = setUp();
  mustNot(game, 1, 'roll');
  mustNot(game, 0, 'draw');
  mustNot(game, 0, 'eat');
  mustNot(game, 0, 'build', 'spear');
  mustNot(game, 7, 'roll');
  mustNot(game, 0, 'fly');
  mustNot(game, 0, 'constructor');
});
test('the day ends when everyone has had a turn', () => {
  const game = setUp();
  finishTurn(game); finishTurn(game);
  assert.equal(game.day, 1);
  finishTurn(game);
  assert.equal(game.day, 2);
  assert.equal(game.turn, 0);
});

// ---------- building ----------
test('everything costs what the rulebook says', () => {
  assert.deepEqual(R.COST, {
    water: { wood: 4, rock: 2 }, pot: { rock: 4 }, fire: { wood: 4, rock: 2 }, shelter: { wood: 6, rock: 1 },
    fence: { wood: 5, rock: 1 }, spear: { wood: 1, rock: 1 }, signal: { wood: 10, rock: 2 },
  });
});
test('building uses up the materials, and you can build 2 things at most', () => {
  const game = setUp({ wood: 12, rock: 5 });
  game.step = 'build';
  must(game, 0, 'build', 'fence');
  must(game, 0, 'build', 'shelter');
  assert.equal(game.players[0].wood, 1);
  assert.equal(game.players[0].rock, 3);
  assert.equal(game.step, 'card');
  mustNot(game, 0, 'build', 'spear');
});
test('you can’t build without enough materials, or build a second Fire', () => {
  const game = setUp({ wood: 9, rock: 0 });
  game.step = 'build';
  mustNot(game, 0, 'build', 'spear');
  game.players[0].rock = 9;
  mustNot(game, 0, 'build', 'fire');
  mustNot(game, 0, 'build', 'castle');
  mustNot(game, 0, 'build', 'signal');
  must(game, 0, 'build', 'spear');
  assert.equal(game.players[0].spear, 2);
});
test('Master Builder takes 2 wood off the next thing you build, once', () => {
  const game = setUp({ wood: 6, rock: 2 });
  drawThis(game, 'Master Builder');
  game.card = null; game.step = 'build';
  must(game, 0, 'build', 'shelter');
  assert.equal(game.players[0].wood, 2);
  assert.equal(game.players[0].builder, false);
  assert.ok(game.used.includes(card('Master Builder')));
});

// ---------- eating and drinking ----------
test('missing a meal or a drink costs 1 heart each', () => {
  for (const [fish, coconut, health] of [[1, 1, 10], [0, 1, 9], [1, 0, 9], [0, 0, 8]]) {
    const game = setUp({ fish, coconut });
    game.step = 'eat';
    must(game, 0, 'eat');
    assert.equal(game.players[0].health, health);
  }
});
test('a Water Collector starts working the day after you build it', () => {
  const game = setUp({ wood: 4, rock: 2, coconut: 2 });
  game.step = 'build';
  must(game, 0, 'build', 'water');
  assert.equal(R.hasFreeWater(game, game.players[0]), false);
  game.step = 'eat';
  must(game, 0, 'eat');
  assert.equal(game.players[0].coconut, 1);
  game.day++; game.step = 'eat';
  must(game, 0, 'eat');
  assert.equal(game.players[0].coconut, 1);
});
test('soup needs a Pot and a Fire, is your meal and drink, and gives 2 hearts', () => {
  const game = setUp({ fish: 3, coconut: 0, health: 5 });
  game.step = 'eat';
  mustNot(game, 0, 'soup', 'fish');
  game.players[0].pot = 1;
  mustNot(game, 0, 'soup', 'coconut');
  mustNot(game, 0, 'soup', 'wood');
  must(game, 0, 'soup', 'fish');
  must(game, 0, 'eat');
  const p = game.players[0];
  assert.deepEqual([p.health, p.fish, p.coconut, p.pot, p.fire], [7, 0, 0, 1, 1]);
});
test('you can never have more than 10 hearts', () => {
  const game = setUp({ health: 9 });
  drawThis(game, 'Natural Medicine!');
  assert.equal(game.players[0].health, 10);
});

// ---------- event cards ----------
test('a Fence stops every animal card, but not the snake', () => {
  const animals = R.CARDS.filter(c => c.unless === 'fence').map(c => c.name);
  assert.deepEqual(animals.sort(), ['Fish Thief!', 'Monkey Raid!', 'Nighttime Visitor', 'Prowling Big Cat!', 'Wild Animal Attack!', 'Wild Boar Charge!']);
  for (const name of animals) {
    const game = setUp({ fence: 1 }), before = structuredClone(game.players[0]);
    drawThis(game, name);
    assert.deepEqual(game.players[0], before, name);
  }
  const game = setUp({ fence: 1 });
  drawThis(game, 'Dangerous Snake!');
  assert.equal(game.players[0].health, 7);
});
test('a Shelter, Fire or Pot keeps you safe from the right cards', () => {
  for (const [name, item] of [['Cold Night', 'shelter'], ['Exhausting Journey!', 'shelter'], ['Infected Wound', 'fire'], ['Weird Mushrooms', 'pot']]) {
    const safe = setUp({ [item]: 1 });
    drawThis(safe, name);
    assert.equal(safe.players[0].health, 10, name);
    const hurt = setUp({ [item]: 0 });
    drawThis(hurt, name);
    assert.equal(hurt.players[0].health, 8, name);
  }
});
test('if you can’t give up everything, you keep it and lose 1 heart', () => {
  const game = setUp({ wood: 1 });
  drawThis(game, 'Huge Storm!');
  assert.deepEqual([game.players[0].wood, game.players[0].health], [1, 9]);
});
test('Rockslide takes 1 rock and 1 heart, or just 1 heart if you have no rocks', () => {
  const rich = setUp({ rock: 2 });
  drawThis(rich, 'Rockslide');
  assert.deepEqual([rich.players[0].rock, rich.players[0].health], [1, 9]);
  const poor = setUp({ rock: 0 });
  drawThis(poor, 'Rockslide');
  assert.deepEqual([poor.players[0].rock, poor.players[0].health], [0, 9]);
});
test('“give up or lose” cards let you choose, unless you can’t pay', () => {
  for (const [giveUp, spear, health] of [[true, 0, 10], [false, 2, 7]]) {
    const game = setUp({ spear: 2 });
    drawThis(game, 'Wild Animal Attack!');
    mustNot(game, 0, 'ok');
    mustNot(game, 1, 'choose', true);
    must(game, 0, 'choose', giveUp);
    assert.deepEqual([game.players[0].spear, game.players[0].health], [spear, health]);
  }
  const game = setUp({ spear: 1 });
  drawThis(game, 'Wild Animal Attack!');
  assert.deepEqual([game.players[0].spear, game.players[0].health], [1, 7]);
});
test('shelter damage cards do nothing without a Shelter, and you keep yours', () => {
  for (const name of ['Broken Shelter', 'Collapsed Shelter!']) {
    const none = setUp({ wood: 5 });
    drawThis(none, name);
    assert.deepEqual([none.players[0].wood, none.players[0].health], [5, 10]);
    const game = setUp({ wood: 5, shelter: 1 });
    drawThis(game, name);
    must(game, 0, 'choose', false);
    assert.deepEqual([game.players[0].shelter, game.players[0].health], [1, 8]);
  }
});
test('Lucky Shell cancels a Bad Luck card, but not a Survival Challenge', () => {
  const game = setUp();
  drawThis(game, 'Lucky Shell');
  must(game, 0, 'ok');
  drawThis(game, 'Dangerous Snake!');
  must(game, 0, 'shell', true);
  assert.deepEqual([game.players[0].health, game.players[0].shell], [10, false]);

  const other = setUp({ shell: true });
  drawThis(other, 'Prowling Big Cat!');
  assert.deepEqual([other.players[0].health, other.players[0].shell], [7, true]);
});
test('Volcano Rumble! hurts everyone without a Shelter, except ghosts', () => {
  const game = setUp({}, 4);
  game.players[1].shelter = 1;
  kill(game, 3);
  drawThis(game, 'Volcano Rumble!');
  assert.deepEqual(game.players.map(p => p.health), [9, 10, 9, 0]);
});
test('Mysterious Footprints: the other player picks what to give', () => {
  const game = setUp();
  drawThis(game, 'Mysterious Footprints');
  mustNot(game, 0, 'choosePlayer', 0);
  must(game, 0, 'choosePlayer', 2);
  mustNot(game, 0, 'give', 'wood');
  must(game, 2, 'give', 'fish');
  assert.deepEqual([game.players[0].fish, game.players[2].fish], [3, 1]);
});
test('Message in a Bottle puts the next 3 cards in your order', () => {
  const game = setUp();
  const { top } = drawThis(game, 'Message in a Bottle'), order = [top[2], top[0], top[1]];
  for (const id of order) must(game, 0, 'nextOnTop', id);
  assert.deepEqual(game.deck.slice(-3).reverse(), order);
});
test('Message in a Bottle works when the deck is almost empty', () => {
  const game = setUp();
  const bottle = card('Message in a Bottle');
  game.used = game.deck.filter(id => id !== bottle);
  game.deck = [game.used.pop(), bottle];
  game.step = 'card';
  must(game, 0, 'draw');
  assert.equal(game.card.top.length, 3);
  assert.ok(!game.card.top.includes(bottle));
});
test('Double Resources!, Perfect Weather and Treasure Map', () => {
  const next = setUp();
  drawThis(next, 'Double Resources!'); must(next, 0, 'ok'); must(next, 0, 'eat'); must(next, 0, 'endTurn');
  finishTurn(next); finishTurn(next);
  const wood = next.players[0].wood;
  must(next, 0, 'roll', null, loaded(WOOD));
  assert.equal(next.players[0].wood, wood + 2);

  const sunny = setUp();
  drawThis(sunny, 'Perfect Weather'); must(sunny, 0, 'ok'); must(sunny, 0, 'eat'); must(sunny, 0, 'endTurn');
  finishTurn(sunny); finishTurn(sunny);
  assert.equal(sunny.rolls, 3);

  const map = setUp({ rock: 0 });
  drawThis(map, 'Treasure Map');
  must(map, 0, 'treasure', null, loaded(ROCK));
  assert.equal(map.players[0].rock, 3);
});

// ---------- ghosts ----------
test('with 0 hearts you become a ghost, everyone is told, and you pick someone to guard', () => {
  const game = setUp({ health: 1 });
  drawThis(game, 'Exhausted');
  must(game, 0, 'ok');
  assert.equal(game.step, 'announce');
  assert.deepEqual(game.announce, [0]);
  must(game, 1, 'goOn');
  assert.equal(game.step, 'guard');
  mustNot(game, 0, 'guard', 0);
  mustNot(game, 1, 'guard', 2);
  must(game, 0, 'guard', 2);
  assert.equal(game.turn, 1);
  assert.deepEqual([game.players[0].wood, game.players[0].fire, game.players[0].guard], [0, 0, 2]);
});
test('a ghost can use magic once a day, at the start of the day', () => {
  const game = setUp({}, 4);
  kill(game, 3);
  finishTurn(game); finishTurn(game); finishTurn(game);
  assert.deepEqual([game.day, game.step, game.ghost], [2, 'haunt', 3]);
  mustNot(game, 0, 'useMagic', 0);
  must(game, 3, 'skipMagic');
  assert.equal(game.step, 'roll');
});
test('the newest ghost goes first', () => {
  const game = setUp({}, 4);
  kill(game, 3); kill(game, 1);
  finishTurn(game); finishTurn(game);
  assert.equal(game.ghost, 1);
  must(game, 1, 'skipMagic');
  assert.equal(game.ghost, 3);
});
const haunting = () => {
  const game = setUp({}, 4);
  kill(game, 3);
  finishTurn(game); finishTurn(game); finishTurn(game);
  return game;
};
test('a ghost gets 5 magic, with at most 3 blessings and 3 curses', () => {
  const game = haunting(), ghost = game.players[3];
  Object.assign(ghost, { magic: 3, blessings: 3 });
  mustNot(game, 3, 'useMagic', magic('Warm Breeze'));
  assert.ok(R.canUseMagic(game, ghost, magic('Termites')));
  ghost.magic = 5;
  mustNot(game, 3, 'useMagic', magic('Termites'));
});
test('used magic can’t be used again until all 10 are used', () => {
  const game = haunting();
  game.magicUsed = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  mustNot(game, 3, 'useMagic', 4);
  must(game, 3, 'useMagic', 9);
  assert.deepEqual(game.magicUsed, []);
});
test('the first fish gets a blessing, and a tie rolls again', () => {
  const game = haunting();
  must(game, 3, 'useMagic', magic('Driftwood'));
  mustNot(game, 3, 'rollRace');
  const wood = game.players[1].wood;
  must(game, 0, 'rollRace', null, loaded(FISH, FISH, WOOD));
  assert.deepEqual(game.race.pool, [0, 1]);
  mustNot(game, 2, 'rollRace');
  must(game, 0, 'rollRace', null, loaded(WOOD, FISH));
  assert.equal(game.race.winner, 1);
  assert.equal(game.players[1].wood, wood + 3);
  must(game, 0, 'goOn');
  assert.equal(game.step, 'roll');
});
test('the last player without a fish gets the curse', () => {
  const game = haunting();
  must(game, 3, 'useMagic', magic('Dark Night'));
  must(game, 0, 'rollRace', null, loaded(FISH));             // everyone gets a fish
  assert.equal(game.race.pool.length, 3);
  must(game, 0, 'rollRace', null, loaded(FISH, WOOD, ROCK)); // player 0 is safe
  must(game, 1, 'rollRace', null, loaded(WOOD, FISH));       // player 2 is safe
  assert.equal(game.race.winner, 1);
  assert.equal(game.players[1].fire, 0);
});
const curse = (name, stuff) => {   // player 0 gets this curse or blessing
  const game = haunting();
  Object.assign(game.players[0], stuff);
  const good = R.MAGIC[magic(name)].type === 'blessing';
  must(game, 3, 'useMagic', magic(name));
  must(game, 0, 'rollRace', null, good ? loaded(FISH, WOOD, WOOD) : loaded(WOOD, FISH, FISH));
  assert.equal(game.race.winner, 0);
  return game;
};
test('a curse can’t take your last heart', () => {
  assert.equal(curse('Ghostly Chill', { health: 1 }).players[0].health, 1);
  assert.equal(curse('Ghostly Chill', { health: 4 }).players[0].health, 3);
});
test('if you don’t have what a curse takes, you lose 1 heart. It can’t take a Signal Fire', () => {
  assert.equal(curse('Termites', { wood: 0, health: 5 }).players[0].health, 4);
  assert.equal(curse('Termites', { wood: 7, health: 5 }).players[0].health, 5);
  const p = curse('Dark Night', { fire: 0, signal: 1, health: 5 }).players[0];
  assert.deepEqual([p.signal, p.health], [1, 4]);
});
test('magic that changes your next turn', () => {
  const go = (name, stuff) => { const game = curse(name, stuff); must(game, 1, 'goOn'); return game; };
  assert.equal(go('Lucky Tide').rolls, 3);
  assert.equal(go('Thick Fog').rolls, 1);
  const stuck = go('Quicksand', { wood: 9, rock: 9 });
  must(stuck, 0, 'roll'); must(stuck, 0, 'roll');
  mustNot(stuck, 0, 'build', 'spear');
  const safe = go('Safe Path');
  must(safe, 0, 'roll'); must(safe, 0, 'roll'); must(safe, 0, 'doneBuilding');
  assert.equal(safe.step, 'eat');
});

test('silly choices from a broken or cheating phone are refused', () => {
  const silly = ['length', '__proto__', 'constructor', '0', -1, 1.5, 99, null, undefined, {}, [], true];
  const ghost = haunting();
  for (const x of silly) mustNot(ghost, 3, 'useMagic', x);
  const prints = setUp();
  drawThis(prints, 'Mysterious Footprints');
  for (const x of silly) mustNot(prints, 0, 'choosePlayer', x);
  const guard = setUp({ health: 1 });
  drawThis(guard, 'Exhausted'); must(guard, 0, 'ok'); must(guard, 0, 'goOn');
  for (const x of silly) mustNot(guard, 0, 'guard', x);
  const build = setUp({ wood: 9, rock: 9 });
  build.step = 'build';
  for (const x of silly) mustNot(build, 0, 'build', x);
  for (const x of silly.filter(x => x !== 0)) assert.equal(R.act(build, x, 'doneBuilding').ok, false);
});

// ---------- the end ----------
test('the last survivor wins right away', () => {
  const game = setUp({ health: 1 }, 2);
  drawThis(game, 'Injury');
  must(game, 0, 'ok');
  must(game, 1, 'goOn');
  assert.equal(game.step, 'over');
  assert.deepEqual(R.alive(game).map(p => p.name), ['Bo']);
});
test('the game ends after Day 20', () => {
  const game = setUp();
  game.day = 20;
  for (const p of game.players) Object.assign(p, { fish: 9, coconut: 9 });
  finishTurn(game); finishTurn(game);
  assert.notEqual(game.step, 'over');
  finishTurn(game);
  assert.equal(game.step, 'over');
});

// ---------- lots of whole games ----------
test('2,000 bot games all finish, and never break a rule', () => {
  let seed = 7;   // the same "random" games every time, so a failure can be repeated
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const seen = new Set(), ends = { last: 0, day20: 0, nobody: 0 };
  for (let n = 0; n < 2000; n++) {
    let game = R.newGame(['a', 'b', 'c', 'd'].slice(0, 2 + n % 3).map(name => ({ name, bot: true })), rng);
    const go = (who, ...x) => { const a = R.act(game, who, x[0], x[1], rng); assert.ok(a.ok, `${x[0]}: ${a.why}`); };
    for (let moves = 0; game.step !== 'over'; moves++) {
      assert.ok(moves < 5000, 'stuck at ' + game.step);
      const t = game.turn;
      if (game.step === 'roll') go(t, 'roll');
      else if (game.step === 'build') { const item = Bots.build(game); item ? go(t, 'build', item) : go(t, 'doneBuilding'); }
      else if (game.step === 'card') {
        if (!game.card) { go(t, 'draw'); seen.add(game.card.id); }
        else if (game.card.ask) go(game.card.who, ...Bots.answer(game));
        else go(t, 'ok');
      }
      else if (game.step === 'eat') { const food = Bots.soup(game); if (food) go(t, 'soup', food); go(t, 'eat'); }
      else if (game.step === 'night') go(t, 'endTurn');
      else if (game.step === 'announce') go(0, 'goOn');
      else if (game.step === 'guard') go(game.needGuard[0], 'guard', Bots.guard(game, rng));
      else if (game.step === 'haunt') { const m = Bots.magic(game, game.ghost, rng); m === null ? go(game.ghost, 'skipMagic') : go(game.ghost, 'useMagic', m); }
      else if (game.step === 'race') game.race.winner < 0 ? go(game.race.pool[0], 'rollRace') : go(0, 'goOn');

      // Nothing below 0, never more than 10 hearts, and no lost or copied cards
      for (const p of game.players) {
        for (const k of [...R.MATERIALS, ...Object.keys(R.COST), 'health']) assert.ok(p[k] >= 0 && Number.isInteger(p[k]), k + ' is ' + p[k]);
        assert.ok(p.health <= 10 && p.dead === (p.health === 0));
        assert.ok(p.magic === p.blessings + p.curses && p.magic <= 5);
      }
      const cards = [...game.deck, ...game.used, ...(game.card?.top || []), ...(game.card?.order || [])];
      const held = game.players.reduce((sum, p) => sum + p.shell + p.builder, 0);
      assert.equal(new Set(cards).size, cards.length, 'a card was copied');
      assert.ok(cards.length + held >= 62, 'a card was lost');
    }
    game = JSON.parse(JSON.stringify(game));   // the server has to be able to save a game
    const left = R.alive(game).length;
    ends[left === 0 ? 'nobody' : game.day > 20 ? 'day20' : 'last']++;
  }
  assert.equal(seen.size, 62, 'every card should come up');
  assert.ok(ends.last && ends.day20, JSON.stringify(ends));
});
