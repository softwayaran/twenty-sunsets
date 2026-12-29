// Twenty Sunsets: THE RULES
//
// This file is the referee. It knows every rule, and nothing about screens.
// The phone uses it now. Later, the server will use this same file for real rooms.
//
// How to use it:
//   const game = TwentySunsets.newGame([{ name: 'Captain Mango' }, { name: 'Sandy Crab', bot: true }]);
//   TwentySunsets.act(game, 0, 'roll');            // player 0 rolls
//   TwentySunsets.act(game, 0, 'build', 'fence');  // player 0 tries to build a Fence
//
// act() answers { ok: true }, or { ok: false, why: '...' } if the rules say no.
// When the answer is no, nothing in the game changes.

globalThis.TwentySunsets = (() => {
'use strict';

const LAST_DAY = 20;
const MAX_HEALTH = 10;
const MATERIALS = ['wood', 'rock', 'fish', 'coconut'];
const DIE = ['wood', 'wood', 'rock', 'rock', 'fish', 'coconut'];   // the 6 sides of the die

const START = { health: 10, wood: 3, rock: 2, fish: 2, coconut: 2, fire: 1, spear: 1 };

const COST = {
  water:   { wood: 4, rock: 2 },
  pot:     { rock: 4 },
  fire:    { wood: 4, rock: 2 },
  shelter: { wood: 6, rock: 1 },
  fence:   { wood: 5, rock: 1 },
  spear:   { wood: 1, rock: 1 },
  signal:  { wood: 10, rock: 2 },
};

// What the words on each card mean:
//   gain      you get these
//   give      you give these up. If you can't, you lose 1 health instead
//   alsoLose  health you lose as well
//   lose      health you lose
//   choose    give these up OR lose this much health
//   unless    nothing happens if you have this
//   special   the card has its own rule, in playCard() below
const CARDS = [
  // Good luck
  { name: 'Fresh Catch!', type: 'good', text: 'You catch some fish. Gain 3 fish.', gain: { fish: 3 } },
  { name: 'Coconut Paradise', type: 'good', text: 'You discover a palm tree full of coconuts. Gain 3 coconuts.', gain: { coconut: 3 } },
  { name: 'Rocky Shore', type: 'good', text: 'You find some useful rocks. Gain 2 rocks.', gain: { rock: 2 } },
  { name: 'Lucky Day', type: 'good', text: 'Everything goes your way! Gain 1 wood, 1 rock and 1 fish.', gain: { wood: 1, rock: 1, fish: 1 } },
  { name: 'Hidden Food', type: 'good', text: 'You find an abandoned food stash. Gain 2 coconuts and 1 fish.', gain: { coconut: 2, fish: 1 } },
  { name: 'Peaceful Night', type: 'good', text: 'You get a good night’s sleep. Gain 2 health.', gain: { health: 2 } },
  { name: 'Useful Discovery', type: 'good', text: 'You find an old survival tool. Gain 1 spear.', gain: { spear: 1 } },
  { name: 'Giant Coconut Tree!', type: 'good', text: 'You discover a huge coconut tree. Gain 4 coconuts.', gain: { coconut: 4 } },
  { name: 'Perfect Fishing Spot!', type: 'good', text: 'You find a great place to fish. Gain 3 fish.', gain: { fish: 3 } },
  { name: 'Hidden Treasure!', type: 'good', text: 'You find some useful supplies buried in the sand. Gain 2 wood and 2 rocks.', gain: { wood: 2, rock: 2 } },
  { name: 'Fresh Water!', type: 'good', text: 'You discover a freshwater spring. Gain 2 coconuts.', gain: { coconut: 2 } },
  { name: 'Natural Medicine!', type: 'good', text: 'You find healing plants. Gain 3 health.', gain: { health: 3 } },
  { name: 'Resource Discovery!', type: 'good', text: 'You find useful materials. Choose any 2 materials to gain.', special: 'pickTwo' },
  { name: 'Abandoned Treasure Chest!', type: 'good', text: 'You discover a chest full of supplies. Gain 3 wood and 2 rocks.', gain: { wood: 3, rock: 2 } },
  { name: 'Second Chance!', type: 'good', text: 'You get lucky! Gain 2 health.', gain: { health: 2 } },
  { name: 'Animal Friend!', type: 'good', text: 'A friendly animal leads you to food. Gain 2 fish.', gain: { fish: 2 } },
  { name: 'Double Resources!', type: 'good', text: 'On your next turn, whatever you collect from the die is doubled!', special: 'double' },
  { name: 'Lucky Shell', type: 'good', text: 'Keep this card. Use it once to cancel a Bad Luck card you draw. Then discard it.', special: 'shell' },
  { name: 'Master Builder', type: 'good', text: 'You’re getting good at this! The next thing you build costs 2 less wood.', special: 'builder' },
  // Bad luck
  { name: 'Huge Storm!', type: 'bad', text: 'A bad storm hits! Give up 2 wood.', give: { wood: 2 } },
  { name: 'Fire Goes Out', type: 'bad', text: 'Rain puts out your fire. Give up 1 fire.', give: { fire: 1 } },
  { name: 'Lost Supplies', type: 'bad', text: 'You accidentally lose some supplies. Give up 2 random materials.', special: 'loseTwo' },
  { name: 'Bad Fishing Day', type: 'bad', text: 'The fish aren’t biting. Give up 1 fish.', give: { fish: 1 } },
  { name: 'Falling Tree', type: 'bad', text: 'A tree falls and damages your supplies. Give up 2 wood.', give: { wood: 2 } },
  { name: 'Rockslide', type: 'bad', text: 'Rocks tumble down the hill! Lose 1 rock and 1 health.', give: { rock: 1 }, alsoLose: 1 },
  { name: 'Food Poisoning', type: 'bad', text: 'Something you ate made you sick. Lose 2 health.', lose: 2 },
  { name: 'Strong Winds', type: 'bad', text: 'The wind blows away your supplies. Give up 2 coconuts.', give: { coconut: 2 } },
  { name: 'Injury', type: 'bad', text: 'You trip and hurt yourself. Lose 2 health.', lose: 2 },
  { name: 'Shark Attack!', type: 'bad', text: 'A shark damages your fishing supplies. Give up 1 fish and 1 wood.', give: { fish: 1, wood: 1 } },
  { name: 'Exhausted', type: 'bad', text: 'You worked too hard today. Lose 1 health.', lose: 1 },
  { name: 'Lightning Strike!', type: 'bad', text: 'Lightning strikes nearby! Give up 1 wood and 1 fire.', give: { wood: 1, fire: 1 } },
  { name: 'Broken Spear!', type: 'bad', text: 'Your spear breaks. Give up 1 spear.', give: { spear: 1 } },
  { name: 'Massive Waves!', type: 'bad', text: 'Huge waves wash away your supplies. Give up 2 random materials.', special: 'loseTwo' },
  { name: 'Dangerous Snake!', type: 'bad', text: 'A snake bites you! Lose 3 health.', lose: 3 },
  { name: 'Mosquito Attack!', type: 'bad', text: 'Mosquitoes keep you awake all night. Lose 1 health.', lose: 1 },
  { name: 'Seagull Swoop!', type: 'bad', text: 'Seagulls grab your lunch. Give up 1 fish and 1 coconut.', give: { fish: 1, coconut: 1 } },
  // Survival challenge
  { name: 'Wild Animal Attack!', type: 'challenge', text: 'An animal attacks! Give up 2 spears or lose 3 health.', unless: 'fence', choose: { give: { spear: 2 }, lose: 3 } },
  { name: 'Nighttime Visitor', type: 'challenge', text: 'An animal visits your camp! Give up 1 spear or lose 2 health.', unless: 'fence', choose: { give: { spear: 1 }, lose: 2 } },
  { name: 'Wild Boar Charge!', type: 'challenge', text: 'A wild boar charges through your camp! Lose 2 health unless you have a fence.', unless: 'fence', lose: 2 },
  { name: 'Monkey Raid!', type: 'challenge', text: 'Sneaky monkeys are after your coconuts. Give up 2 coconuts unless you have a fence.', unless: 'fence', give: { coconut: 2 } },
  { name: 'Fish Thief!', type: 'challenge', text: 'A hungry animal sniffs out your dinner. Give up 1 fish unless you have a fence.', unless: 'fence', give: { fish: 1 } },
  { name: 'Prowling Big Cat!', type: 'challenge', text: 'Something is growling in the dark. Lose 3 health unless you have a fence.', unless: 'fence', lose: 3 },
  { name: 'Cold Night', type: 'challenge', text: 'You spend a freezing night outside. Lose 2 health unless you have a shelter.', unless: 'shelter', lose: 2 },
  { name: 'Exhausting Journey!', type: 'challenge', text: 'You travel across the island. Lose 2 health unless you have a shelter.', unless: 'shelter', lose: 2 },
  { name: 'Infected Wound', type: 'challenge', text: 'An old injury gets worse. Lose 2 health unless you have a fire.', unless: 'fire', lose: 2 },
  { name: 'Broken Shelter', type: 'challenge', text: 'Your shelter gets damaged. Give up 2 wood to repair it or lose 2 health.', needsShelter: true, choose: { give: { wood: 2 }, lose: 2 } },
  { name: 'Collapsed Shelter!', type: 'challenge', text: 'Your shelter collapses! Give up 3 wood or lose 2 health.', needsShelter: true, choose: { give: { wood: 3 }, lose: 2 } },
  { name: 'Thirsty!', type: 'challenge', text: 'You need something to drink. Give up 2 coconuts or lose 2 health.', choose: { give: { coconut: 2 }, lose: 2 } },
  { name: 'Very Thirsty!', type: 'challenge', text: 'You are extremely thirsty. Give up 3 coconuts or lose 3 health.', choose: { give: { coconut: 3 }, lose: 3 } },
  { name: 'Hungry Day!', type: 'challenge', text: 'You can’t find enough food. Give up 2 fish or lose 2 health.', choose: { give: { fish: 2 }, lose: 2 } },
  { name: 'Smoke in Your Eyes', type: 'challenge', text: 'Your fire gets out of control. Give up 1 wood or lose 1 health.', choose: { give: { wood: 1 }, lose: 1 } },
  { name: 'Extinguished Fire!', type: 'challenge', text: 'Your fire goes out overnight. Give up 1 fire or lose 2 health.', choose: { give: { fire: 1 }, lose: 2 } },
  { name: 'Dangerous Waves', type: 'challenge', text: 'The waves are too rough to fish. Give up 1 fish or lose 1 health.', choose: { give: { fish: 1 }, lose: 1 } },
  { name: 'Exposed to the Sun', type: 'challenge', text: 'You get sunburned. Give up 1 coconut or lose 1 health.', choose: { give: { coconut: 1 }, lose: 1 } },
  { name: 'Weird Mushrooms', type: 'challenge', text: 'These taste funny! Lose 2 health unless you have a pot to cook them in.', unless: 'pot', lose: 2 },
  // Surprise
  { name: 'Mysterious Footprints', type: 'surprise', text: 'You find footprints in the sand. Choose another player. They give you 1 material of their choice.', special: 'footprints' },
  { name: 'Abandoned Camp', type: 'surprise', text: 'You discover an old campsite! Gain 2 wood and 1 rock.', gain: { wood: 2, rock: 1 } },
  { name: 'A Helping Hand', type: 'surprise', text: 'Another survivor helps you. Gain 2 health.', gain: { health: 2 } },
  { name: 'Perfect Weather', type: 'surprise', text: 'The weather is beautiful! On your next turn, roll the die 3 times instead of 2.', special: 'extraRoll' },
  { name: 'Message in a Bottle', type: 'surprise', text: 'Look at the top 3 event cards. Put them back in any order you want.', special: 'bottle' },
  { name: 'Treasure Map', type: 'surprise', text: 'X marks the spot! Roll the die 1 time and gain 3 of whatever you roll.', special: 'treasure' },
  { name: 'Volcano Rumble!', type: 'surprise', text: 'The island shakes! Everyone loses 1 health unless they have a shelter.', special: 'volcano' },
];

const MAGIC = [
  { name: 'Warm Breeze', type: 'blessing', text: 'Gain 1 health' },
  { name: 'Lucky Tide', type: 'blessing', text: '1 extra roll today' },
  { name: 'Safe Path', type: 'blessing', text: 'No event card today' },
  { name: 'Island Feast', type: 'blessing', text: 'Gain 2 fish and 2 coconuts' },
  { name: 'Driftwood', type: 'blessing', text: 'Gain 3 wood' },
  { name: 'Ghostly Chill', type: 'curse', text: 'Lose 1 health' },
  { name: 'Thick Fog', type: 'curse', text: '1 fewer roll today' },
  { name: 'Termites', type: 'curse', text: 'Lose all your wood' },
  { name: 'Dark Night', type: 'curse', text: 'Lose your Fire' },
  { name: 'Quicksand', type: 'curse', text: 'No building today' },
];
const MAGIC_USES = 5, MAX_OF_EACH = 3;

const SHELL = CARDS.findIndex(c => c.special === 'shell');
const BUILDER = CARDS.findIndex(c => c.special === 'builder');

// ---------- little helpers ----------
let random = Math.random;   // the tests swap this for a loaded die
const pick = list => list[Math.floor(random() * list.length)];
const shuffle = list => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
};
const has = (p, cost) => Object.keys(cost).every(k => p[k] >= cost[k]);
const pay = (p, cost) => { for (const k in cost) p[k] -= cost[k]; };
const gain = (p, stuff) => {
  for (const k in stuff) p[k] += stuff[k];
  p.health = Math.min(MAX_HEALTH, p.health);
};
const alive = game => game.players.filter(p => !p.dead);
const aliveSeats = game => game.players.map((_, i) => i).filter(i => !game.players[i].dead);

// What something costs this player right now. Master Builder takes off 2 wood.
function costOf(p, item) {
  const cost = { ...COST[item] };
  if (p.builder && cost.wood) {
    cost.wood -= 2;
    if (cost.wood < 1) delete cost.wood;
  }
  return cost;
}

// A Water Collector starts working the day after you build it.
const hasFreeWater = (game, p) => p.water > 0 && p.waterDay < game.day;
const canMakeSoup = (p, food) => (food === 'fish' || food === 'coconut') && p.pot > 0 && p.fire > 0 && p[food] >= 3;

// Can this ghost use this magic?
const canUseMagic = (game, p, m) => Number.isInteger(m) && !!MAGIC[m] && p.dead && p.magic < MAGIC_USES && !game.magicUsed.includes(m)
  && (MAGIC[m].type === 'blessing' ? p.blessings : p.curses) < MAX_OF_EACH;

function hurt(game, p, amount) {
  p.health = Math.max(0, p.health - amount);
  if (p.health > 0 || p.dead) return;
  // Out of hearts! Everything goes back, and this player becomes a ghost.
  p.dead = true;
  p.diedDay = game.day;
  p.ghostOrder = ++game.deaths;
  p.extraRolls = 0;
  p.doubleNext = p.skipCard = p.noBuild = false;
  for (const k of [...MATERIALS, ...Object.keys(COST)]) p[k] = 0;
  if (p.shell) { p.shell = false; game.used.push(SHELL); }
  if (p.builder) { p.builder = false; game.used.push(BUILDER); }
  game.justDied.push(game.players.indexOf(p));
}

// ---------- starting and ending ----------
function newGame(people, rng = Math.random) {
  random = rng;
  if (people.length < 2 || people.length > 4) throw new Error('Twenty Sunsets needs 2 to 4 players');
  const game = {
    players: people.map(({ name, bot = false }) => ({
      name, bot, ...START, water: 0, pot: 0, shelter: 0, fence: 0, signal: 0,
      waterDay: 0,         // the day the Water Collector was built
      extraRolls: 0,       // for the next turn. Thick Fog makes this -1
      doubleNext: false,   // Double Resources!
      shell: false,        // holding the Lucky Shell
      builder: false,      // holding Master Builder
      skipCard: false,     // Safe Path
      noBuild: false,      // Quicksand
      dead: false, diedDay: 0, ghostOrder: 0,
      guard: -1,           // the survivor this ghost is secretly guarding
      magic: 0, blessings: 0, curses: 0,   // magic used so far
    })),
    day: 1,
    turn: -1,              // whose turn it is, or -1 between days
    step: '',              // roll, build, card, eat, night, announce, guard, haunt, race or over
    deck: shuffle(CARDS.map((_, i) => i)),
    used: [],              // used event cards, shuffled again when the deck runs out
    card: null,
    magicUsed: [],
    race: null,
    ghost: -1, ghostQueue: [],
    justDied: [], announce: [], needGuard: [], deaths: 0,
  };
  nextTurn(game);
  return game;
}

function isOver(game) {
  if (alive(game).length > 1 && game.day <= LAST_DAY) return false;
  game.step = 'over';
  game.card = null;
  return true;
}

function nextTurn(game) {
  game.card = null;
  if (isOver(game)) return;
  do {
    game.turn++;
    if (game.turn >= game.players.length) {
      game.turn = -1;
      game.day++;
      if (!isOver(game)) startDay(game);
      return;
    }
  } while (game.players[game.turn].dead);

  const p = game.players[game.turn];
  game.rolls = Math.max(0, 2 + p.extraRolls);
  game.double = p.doubleNext;
  game.skipCard = p.skipCard;
  game.noBuild = p.noBuild;
  p.extraRolls = 0;
  p.doubleNext = p.skipCard = p.noBuild = false;
  game.rolled = [];
  game.built = 0;
  game.soup = 0;
  game.meal = null;
  game.step = game.rolls ? 'roll' : 'build';
}

// Safe Path means there is no card to draw.
const afterBuilding = game => { game.step = game.skipCard ? 'eat' : 'card'; };

// If anyone just ran out of hearts, stop and tell everybody.
function announceDeaths(game) {
  if (!game.justDied.length) return false;
  game.announce = game.justDied;
  game.justDied = [];
  game.card = null;
  game.step = 'announce';
  return true;
}
function afterAnnounce(game) {
  if (isOver(game)) return;
  game.needGuard = game.players.map((_, i) => i).filter(i => game.players[i].dead && game.players[i].guard < 0);
  if (game.needGuard.length) game.step = 'guard';
  else carryOn(game);
}
function carryOn(game) {
  if (game.players[game.turn].dead) nextTurn(game);
  else game.step = 'eat';
}

// ---------- event cards ----------
function drawCard(game) {
  if (!game.deck.length) { game.deck = shuffle(game.used); game.used = []; }
  const id = game.deck.pop();
  // Lucky Shell and Master Builder stay with the player until they are used.
  if (id !== SHELL && id !== BUILDER) game.used.push(id);
  // ask = the question a player has to answer, who = the player who answers it
  game.card = { id, ask: null, who: game.turn, result: null };
}
const ask = (game, question, who = game.turn) => { game.card.ask = question; game.card.who = who; };
const finish = (game, result) => { game.card.ask = null; game.card.result = result; };
function loseHealth(game, p, amount, why) {
  hurt(game, p, amount);
  finish(game, { type: 'lost', amount, why });
}

function playCard(game) {
  const p = game.players[game.turn], card = CARDS[game.card.id];
  if (card.unless && p[card.unless]) return finish(game, { type: 'safe', item: card.unless });
  if (card.needsShelter && !p.shelter) return finish(game, { type: 'noShelter' });
  if (card.gain) { gain(p, card.gain); return finish(game, { type: 'gain', stuff: card.gain }); }
  if (card.give) {
    if (!has(p, card.give)) return loseHealth(game, p, 1, 'cantDo');
    pay(p, card.give);
    if (card.alsoLose) hurt(game, p, card.alsoLose);
    return finish(game, { type: 'gave', stuff: card.give, health: card.alsoLose || 0 });
  }
  if (card.choose) {
    if (!has(p, card.choose.give)) return loseHealth(game, p, card.choose.lose, 'cantPay');
    return ask(game, 'choose');
  }
  if (card.lose) return loseHealth(game, p, card.lose);

  switch (card.special) {
    case 'double': p.doubleNext = true; return finish(game, { type: 'double' });
    case 'extraRoll': p.extraRolls++; return finish(game, { type: 'extraRoll' });
    case 'shell': p.shell = true; return finish(game, { type: 'keepShell' });
    case 'builder': p.builder = true; return finish(game, { type: 'keepBuilder' });
    case 'treasure': return ask(game, 'treasure');
    case 'pickTwo': game.card.picked = []; return ask(game, 'pickTwo');
    case 'loseTwo': {
      const pile = MATERIALS.flatMap(k => Array(p[k]).fill(k));
      if (pile.length < 2) return loseHealth(game, p, 1, 'cantDo');
      const stuff = {};
      for (const k of shuffle(pile).slice(0, 2)) stuff[k] = (stuff[k] || 0) + 1;
      pay(p, stuff);
      return finish(game, { type: 'gave', stuff, health: 0 });
    }
    case 'volcano': {
      const seats = aliveSeats(game).filter(i => !game.players[i].shelter);
      for (const i of seats) hurt(game, game.players[i], 1);
      return finish(game, { type: 'volcano', seats });
    }
    case 'bottle': {
      if (game.deck.length < 3) {   // not enough cards left, so shuffle the used ones in underneath
        const now = game.card.id;
        game.deck = shuffle(game.used.filter(id => id !== now)).concat(game.deck);
        game.used = [now];
      }
      game.card.top = game.deck.splice(-3).reverse();
      game.card.order = [];
      return ask(game, 'bottle');
    }
    case 'footprints': {
      const someone = game.players.some((q, i) => i !== game.turn && canGive(q));
      return someone ? ask(game, 'footprints') : finish(game, { type: 'nobody' });
    }
  }
}
const canGive = p => !p.dead && MATERIALS.some(k => p[k] > 0);

// ---------- ghosts ----------
function startDay(game) {
  // The newest ghost goes first.
  game.ghostQueue = game.players.map((_, i) => i)
    .filter(i => game.players[i].dead && game.players[i].magic < MAGIC_USES)
    .sort((a, b) => game.players[b].ghostOrder - game.players[a].ghostOrder);
  nextGhost(game);
}
function nextGhost(game) {
  game.race = null;
  game.ghost = game.ghostQueue.length ? game.ghostQueue.shift() : -1;
  if (game.ghost >= 0) game.step = 'haunt';
  else nextTurn(game);
}

// One round of the fish race: everybody still racing rolls at the same time.
function rollRace(game) {
  const race = game.race;
  for (const i of race.pool) race.faces[i] = pick(DIE);
  const fish = race.pool.filter(i => race.faces[i] === 'fish');
  const noFish = race.pool.filter(i => race.faces[i] !== 'fish');
  if (MAGIC[race.magic].type === 'blessing') {
    if (fish.length === 1) race.winner = fish[0];       // the first fish gets it
    else if (fish.length) { race.pool = fish; race.news = 'tie'; }
    else race.news = 'noFish';
  } else {
    if (noFish.length === 1) race.winner = noFish[0];   // the last one without a fish gets it
    else if (!noFish.length) race.news = 'allFish';
    else { race.pool = noFish; race.news = fish.length ? 'someSafe' : 'noFish'; }
  }
  if (race.winner >= 0) race.result = castMagic(game.players[race.winner], MAGIC[race.magic].name);
}

function castMagic(p, name) {
  // A curse can never take the last heart.
  const loseOne = missing => {
    const lost = p.health > 1 ? 1 : 0;
    p.health -= lost;
    return { missing, lost };
  };
  switch (name) {
    case 'Warm Breeze': gain(p, { health: 1 }); return {};
    case 'Lucky Tide': p.extraRolls++; return {};
    case 'Safe Path': p.skipCard = true; return {};
    case 'Island Feast': gain(p, { fish: 2, coconut: 2 }); return {};
    case 'Driftwood': gain(p, { wood: 3 }); return {};
    case 'Ghostly Chill': return loseOne(false);
    case 'Thick Fog': p.extraRolls--; return {};
    case 'Termites': { if (!p.wood) return loseOne(true); const wood = p.wood; p.wood = 0; return { wood }; }
    case 'Dark Night': if (!p.fire) return loseOne(true); p.fire = 0; return {};
    case 'Quicksand': p.noBuild = true; return {};
  }
}

// ---------- everything a player can do ----------
// Each one gives back a reason if it isn't allowed, or nothing if it worked.
const notNow = (game, who, step) =>
  game.turn !== who ? 'It’s not your turn' : game.step !== step ? 'You can’t do that right now' : '';
const notAsked = (game, who, question) =>
  game.step !== 'card' || !game.card || game.card.ask !== question ? 'You can’t do that right now'
  : game.card.who !== who ? 'That’s not your choice' : '';

const ACTIONS = {
  // 1. Roll
  roll(game, who) {
    const no = notNow(game, who, 'roll');
    if (no) return no;
    const face = pick(DIE);
    game.players[who][face] += game.double ? 2 : 1;
    game.rolled.push(face);
    if (--game.rolls === 0) game.step = 'build';
  },

  // 2. Build
  build(game, who, item) {
    const no = notNow(game, who, 'build');
    if (no) return no;
    const p = game.players[who];
    if (!Object.hasOwn(COST, item)) return 'You can’t build that';
    if (game.noBuild) return 'Quicksand! No building today';
    if (item !== 'spear' && p[item]) return 'You already have one';
    const cost = costOf(p, item);
    if (!has(p, cost)) return 'You don’t have enough';
    pay(p, cost);
    p[item]++;
    if (item === 'water') p.waterDay = game.day;
    if (p.builder) { p.builder = false; game.used.push(BUILDER); }
    if (++game.built === 2) afterBuilding(game);
  },
  doneBuilding(game, who) {
    const no = notNow(game, who, 'build');
    if (no) return no;
    afterBuilding(game);
  },

  // 3. Draw a card, and answer its question if it has one
  draw(game, who) {
    const no = notNow(game, who, 'card');
    if (no) return no;
    if (game.card) return 'You already drew a card';
    drawCard(game);
    if (CARDS[game.card.id].type === 'bad' && game.players[who].shell) ask(game, 'shell');
    else playCard(game);
  },
  shell(game, who, useIt) {
    const no = notAsked(game, who, 'shell');
    if (no) return no;
    if (useIt !== true) { game.card.ask = null; playCard(game); return; }
    game.players[who].shell = false;
    game.used.push(SHELL);
    finish(game, { type: 'usedShell' });
  },
  choose(game, who, giveUp) {
    const no = notAsked(game, who, 'choose');
    if (no) return no;
    const p = game.players[who], { give, lose } = CARDS[game.card.id].choose;
    if (giveUp !== true) return loseHealth(game, p, lose);
    pay(p, give);
    finish(game, { type: 'gave', stuff: give, health: 0 });
  },
  treasure(game, who) {
    const no = notAsked(game, who, 'treasure');
    if (no) return no;
    const face = pick(DIE);
    game.players[who][face] += 3;
    finish(game, { type: 'treasure', face });
  },
  pickMaterial(game, who, material) {
    const no = notAsked(game, who, 'pickTwo');
    if (no) return no;
    if (!MATERIALS.includes(material)) return 'Pick wood, rock, fish or coconut';
    game.players[who][material]++;
    game.card.picked.push(material);
    if (game.card.picked.length < 2) return;
    const stuff = {};
    for (const k of game.card.picked) stuff[k] = (stuff[k] || 0) + 1;
    finish(game, { type: 'gain', stuff });
  },
  nextOnTop(game, who, id) {
    const no = notAsked(game, who, 'bottle');
    if (no) return no;
    if (!game.card.top.includes(id)) return 'Pick one of the 3 cards';
    game.card.top = game.card.top.filter(x => x !== id);
    game.card.order.push(id);
    if (game.card.top.length) return;
    game.deck.push(...game.card.order.reverse());   // the first one you picked ends up on top
    game.card.order = [];
    finish(game, { type: 'ordered' });
  },
  choosePlayer(game, who, seat) {
    const no = notAsked(game, who, 'footprints');
    if (no) return no;
    if (!Number.isInteger(seat) || seat === who || !game.players[seat] || !canGive(game.players[seat])) return 'Pick a player who has something to give';
    ask(game, 'give', seat);
  },
  give(game, who, material) {
    const no = notAsked(game, who, 'give');
    if (no) return no;
    if (!MATERIALS.includes(material) || !game.players[who][material]) return 'You don’t have that';
    game.players[who][material]--;
    game.players[game.turn][material]++;
    finish(game, { type: 'given', material, from: who });
  },
  ok(game, who) {
    const no = notNow(game, who, 'card');
    if (no) return no;
    if (!game.card || !game.card.result) return 'Finish the card first';
    game.card = null;
    if (!announceDeaths(game)) game.step = 'eat';
  },

  // 4. Eat and drink
  soup(game, who, food) {
    const no = notNow(game, who, 'eat');
    if (no) return no;
    const p = game.players[who];
    if (!canMakeSoup(p, food)) return 'You need a Pot, a Fire, and 3 fish or 3 coconuts';
    p[food] -= 3;
    gain(p, { health: 2 });
    game.soup++;
  },
  eat(game, who) {
    const no = notNow(game, who, 'eat');
    if (no) return no;
    const p = game.players[who];
    if (game.soup) game.meal = { soup: true, lost: 0 };   // soup is the meal and the drink
    else {
      const ate = p.fish > 0, drink = hasFreeWater(game, p) ? 'water' : p.coconut ? 'coconut' : '';
      if (ate) p.fish--;
      if (drink === 'coconut') p.coconut--;
      const lost = (ate ? 0 : 1) + (drink ? 0 : 1);
      if (lost) hurt(game, p, lost);
      game.meal = { soup: false, ate, drink, lost };
    }
    game.step = 'night';
  },
  endTurn(game, who) {
    const no = notNow(game, who, 'night');
    if (no) return no;
    if (!announceDeaths(game)) nextTurn(game);
  },

  // Moving on after everyone has seen the big news. Anyone can do this one.
  goOn(game) {
    if (game.step === 'announce') return afterAnnounce(game);
    if (game.step === 'race' && game.race.winner >= 0) return nextGhost(game);
    return 'You can’t do that right now';
  },

  // Ghosts
  guard(game, who, seat) {
    if (game.step !== 'guard' || !game.needGuard.includes(who)) return 'You can’t do that right now';
    if (!Number.isInteger(seat) || !game.players[seat] || game.players[seat].dead) return 'Pick a survivor';
    game.players[who].guard = seat;
    game.needGuard = game.needGuard.filter(i => i !== who);
    if (!game.needGuard.length) carryOn(game);
  },
  useMagic(game, who, magic) {
    if (game.step !== 'haunt' || game.ghost !== who) return 'You can’t do that right now';
    const p = game.players[who];
    if (!canUseMagic(game, p, magic)) return 'You can’t use that one';
    p.magic++;
    if (MAGIC[magic].type === 'blessing') p.blessings++; else p.curses++;
    game.magicUsed.push(magic);
    if (game.magicUsed.length === MAGIC.length) game.magicUsed = [];   // all 10 used, so they all come back
    const racers = aliveSeats(game);
    game.race = { ghost: who, magic, racers, pool: racers.slice(), faces: {}, news: 'start', winner: -1, result: null };
    game.step = 'race';
  },
  skipMagic(game, who) {
    if (game.step !== 'haunt' || game.ghost !== who) return 'You can’t do that right now';
    nextGhost(game);
  },
  rollRace(game, who) {
    if (game.step !== 'race' || game.race.winner >= 0) return 'You can’t do that right now';
    if (!game.race.pool.includes(who)) return 'You’re not rolling this time';
    rollRace(game);
  },
};

function act(game, who, action, choice, rng = Math.random) {
  random = rng;
  if (!Number.isInteger(who) || !game.players[who]) return { ok: false, why: 'Who is that?' };
  if (!Object.hasOwn(ACTIONS, action)) return { ok: false, why: 'That’s not something you can do' };
  const why = ACTIONS[action](game, who, choice);
  return why ? { ok: false, why } : { ok: true };
}

return { LAST_DAY, MAX_HEALTH, MATERIALS, DIE, COST, CARDS, MAGIC, MAGIC_USES, MAX_OF_EACH,
  newGame, act, alive, has, costOf, hasFreeWater, canMakeSoup, canGive, canUseMagic };
})();
