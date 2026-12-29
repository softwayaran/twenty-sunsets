// Twenty Sunsets: HOW THE PRETEND FRIENDS THINK
//
// The bots only decide what to do. Then they ask the referee in rules.js, just
// like a real player, so a bot can never break a rule.

globalThis.TwentySunsetsBots = (() => {
'use strict';
const R = globalThis.TwentySunsets;
const pick = (list, random) => list[Math.floor(random() * list.length)];
const total = p => R.MATERIALS.reduce((sum, k) => sum + p[k], 0);
const mostOf = p => R.MATERIALS.slice().sort((a, b) => p[b] - p[a])[0];

// What to build next, or null to stop.
function build(game) {
  const p = game.players[game.turn], canPay = item => R.has(p, R.costOf(p, item));
  if (game.noBuild) return null;
  let want = ['water', 'pot', 'fire', 'fence', 'shelter', 'signal'].find(item => !p[item] && canPay(item));
  if (!want && p.spear < 2 && p.wood > 6 && canPay('spear')) want = 'spear';
  if (!want) return null;
  const savingForWater = !p.water && want !== 'water' && want !== 'pot' && p.wood < 8;
  return savingForWater ? null : want;
}

// How to answer the card's question: [action, choice]
function answer(game) {
  const card = game.card, p = game.players[card.who];
  switch (card.ask) {
    case 'shell': return ['shell', true];
    case 'choose': {
      const { give, lose } = R.CARDS[card.id].choose;
      return ['choose', p.health <= lose || lose > 1 || !!give.spear];
    }
    case 'treasure': return ['treasure'];
    case 'pickTwo': return ['pickMaterial', p.fish < 2 ? 'fish' : p.coconut < 2 && !p.water ? 'coconut' : 'wood'];
    case 'bottle': return ['nextOnTop', card.top[0]];
    case 'footprints': {   // ask whoever has the most
      const seats = game.players.map((_, i) => i).filter(i => i !== card.who && R.canGive(game.players[i]));
      return ['choosePlayer', seats.sort((a, b) => total(game.players[b]) - total(game.players[a]))[0]];
    }
    case 'give': return ['give', mostOf(p)];
  }
}

// Which food to make soup with, or null for a normal meal.
function soup(game) {
  const p = game.players[game.turn];
  if (R.canMakeSoup(p, 'fish') && p.fish > 3) return 'fish';
  if (R.canMakeSoup(p, 'coconut') && (p.health < 9 || p.water)) return 'coconut';
  if (R.canMakeSoup(p, 'fish') && p.health < 9) return 'fish';
  return null;
}

const guard = (game, random = Math.random) =>
  pick(game.players.map((_, i) => i).filter(i => !game.players[i].dead), random);

// Which magic to use today, or null to wait.
function magic(game, who, random = Math.random) {
  const options = R.MAGIC.map((_, m) => m).filter(m => R.canUseMagic(game, game.players[who], m));
  return options.length && random() < .55 ? pick(options, random) : null;
}

return { build, answer, soup, guard, magic };
})();
