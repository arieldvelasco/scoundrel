'use strict';

/*
 * Pruebas del motor de reglas de Scoundrel.
 * Ejecutar:  node tests/engine.test.js
 */
const assert = require('assert');
const E = require('../js/engine.js');

const ALL = E.createDeck();
const BY_ID = new Map(ALL.map((c) => [c.id, c]));

function card(id) {
  const original = BY_ID.get(id);
  if (!original) throw new Error('Carta desconocida: ' + id);
  return Object.assign({}, original);
}

function orderedDeck(topIds) {
  const seen = new Set();
  const top = topIds.map((id) => {
    if (seen.has(id)) throw new Error('Carta repetida: ' + id);
    seen.add(id);
    return card(id);
  });
  return top.concat(ALL.filter((c) => !seen.has(c.id)).map((c) => Object.assign({}, c)));
}

/** Partida nueva cuyo mazo empieza por `topIds` (las 4 primeras forman la Habitación inicial). */
function gameWith(topIds, opts) {
  return E.newGame(Object.assign({ deck: orderedDeck(topIds) }, opts || {}));
}

/** Sustituye el estado por una situación de final de partida controlada. */
function setMiniState(state, overrides) {
  Object.assign(state, {
    deck: [],
    room: [],
    discard: [],
    weapon: null,
    weaponSlain: [],
    health: 20,
    turn: 10,
    resolvedThisTurn: 0,
    resolvesRequired: 0,
    potionsUsedThisTurn: 0,
    lastTurnAvoided: false,
    status: 'playing',
    lastResolved: null,
    lastMessage: null,
    result: null
  }, overrides);
  state.resolvesRequired = overrides.resolvesRequired != null
    ? overrides.resolvesRequired
    : Math.min(E.RESOLUTIONS_PER_TURN, state.room.length);
  return state;
}

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  ✓ ' + name);
  } catch (err) {
    failed += 1;
    console.error('  ✗ ' + name);
    console.error('    ' + (err && err.stack ? err.stack.split('\n').slice(0, 3).join('\n    ') : err));
  }
}

function section(name) {
  console.log('\n' + name);
}

function sumMonsterValues(cards) {
  return cards.filter((c) => c.type === 'monster').reduce((total, c) => total + c.value, 0);
}

function idList(cards) {
  return cards.map((c) => c.id);
}

// ---------------------------------------------------------------------------
section('Baraja y configuración');

test('la baraja tiene 44 cartas: 26 monstruos, 9 armas y 9 pociones', () => {
  const deck = E.createDeck();
  assert.strictEqual(deck.length, 44);
  const monsters = deck.filter((c) => c.type === 'monster');
  const weapons = deck.filter((c) => c.type === 'weapon');
  const potions = deck.filter((c) => c.type === 'potion');
  assert.strictEqual(monsters.length, 26);
  assert.strictEqual(weapons.length, 9);
  assert.strictEqual(potions.length, 9);
  assert(monsters.every((c) => c.suit === 'clubs' || c.suit === 'spades'));
  assert(monsters.some((c) => c.suit === 'clubs' && c.rank === 14 && c.value === 14));
  assert(monsters.some((c) => c.suit === 'spades' && c.rank === 13 && c.value === 13));
  assert(weapons.every((c) => c.suit === 'diamonds' && c.rank >= 2 && c.rank <= 10 && c.value === c.rank));
  assert(potions.every((c) => c.suit === 'hearts' && c.rank >= 2 && c.rank <= 10 && c.value === c.rank));
  assert.strictEqual(new Set(deck.map((c) => c.id)).size, 44, 'no debe haber cartas repetidas');
  // No hay figuras rojas (J/Q/K) ni ases rojos (A) de corazones o diamantes.
  assert(!deck.some((c) => (c.suit === 'hearts' || c.suit === 'diamonds') && c.rank >= 11));
});

test('nueva partida: 4 cartas en la Habitación, 40 en la Mazmorra, Salud 20, Turno 1', () => {
  const s = E.newGame({ deck: orderedDeck(['clubs-2', 'spades-3', 'hearts-4', 'diamonds-5']) });
  assert.deepStrictEqual(idList(s.room), ['clubs-2', 'spades-3', 'hearts-4', 'diamonds-5']);
  assert.strictEqual(s.deck.length, 40);
  assert.strictEqual(s.health, 20);
  assert.strictEqual(s.maxHealth, 20);
  assert.strictEqual(s.turn, 1);
  assert.strictEqual(s.resolvesRequired, 3);
  assert.strictEqual(s.resolvedThisTurn, 0);
  assert.strictEqual(s.status, 'playing');
  assert(s.lastMessage && s.lastMessage.text.length > 0);
  assert(s.log.length >= 1);
  assert.strictEqual(s.stats.turnsPlayed, 1);
});

test('newGame baraja de verdad cuando no se le da un mazo', () => {
  const a = E.newGame({ rng: () => 0.42 });
  const b = E.newGame({ rng: () => 0.42 });
  assert.deepStrictEqual(idList(a.room), idList(b.room));
  assert.strictEqual(a.room.length + a.deck.length, 44);
  assert.strictEqual(a.room.length, 4);
});

test('isValidState acepta partidas en curso válidas y rechaza terminadas o corruptas', () => {
  const s = gameWith(['diamonds-5', 'diamonds-8', 'clubs-3', 'hearts-4']);
  assert.strictEqual(E.isValidState(s), true);
  E.resolveCard(s, 'diamonds-5');
  assert.strictEqual(E.isValidState(s), true);
  const avoidState = gameWith(['diamonds-5', 'diamonds-8', 'clubs-3', 'hearts-4']);
  E.avoidRoom(avoidState);
  assert.strictEqual(E.isValidState(avoidState), true);
  s.status = 'dead';
  assert.strictEqual(E.isValidState(s), false);
  const broken = gameWith(['diamonds-5', 'diamonds-8', 'clubs-3', 'hearts-4']);
  broken.deck.pop();
  assert.strictEqual(E.isValidState(broken), false);
});

// ---------------------------------------------------------------------------
section('Armas');

test('elegir un arma la equipa obligatoriamente y reemplaza a la anterior', () => {
  const s = gameWith(['diamonds-5', 'diamonds-8', 'clubs-3', 'hearts-4']);
  let r = E.resolveCard(s, 'diamonds-5');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.kind, 'weapon');
  assert.strictEqual(r.turnEnded, false);
  assert.strictEqual(s.weapon.id, 'diamonds-5');
  assert.deepStrictEqual(s.weaponSlain, []);
  assert.strictEqual(s.room.length, 3);
  assert.strictEqual(s.resolvedThisTurn, 1);

  r = E.resolveCard(s, 'diamonds-8');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(s.weapon.id, 'diamonds-8');
  assert.deepStrictEqual(idList(s.discard), ['diamonds-5'], 'el arma anterior va a descartes');
  assert.strictEqual(s.room.length, 2);
  assert.strictEqual(s.resolvedThisTurn, 2);
  assert.strictEqual(s.turn, 1);
});

test('al reemplazar un arma se descartan también los monstruos que había abatido', () => {
  const s = gameWith(['diamonds-7', 'clubs-2', 'spades-3', 'hearts-4']);
  s.weapon = card('diamonds-4');
  s.weaponSlain = [card('clubs-9'), card('spades-6')];
  const r = E.resolveCard(s, 'diamonds-7');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(s.weapon.id, 'diamonds-7');
  assert.deepStrictEqual(s.weaponSlain, []);
  assert.deepStrictEqual(idList(s.discard), ['diamonds-4', 'clubs-9', 'spades-6']);
  assert(r.summary.includes('monstruos abatidos'));
});

test('un arma nueva no tiene umbral: puede atacar a cualquier monstruo', () => {
  const s = gameWith(['diamonds-5', 'spades-12', 'clubs-2', 'hearts-4']);
  s.weapon = card('diamonds-4');
  s.weaponSlain = [card('clubs-3')];
  E.resolveCard(s, 'diamonds-5');
  const preview = E.getCombatPreview(s, 'spades-12');
  assert.strictEqual(preview.weapon.allowed, true);
  assert.strictEqual(preview.weapon.limit, null);
  assert.strictEqual(preview.weapon.damage, 7);
});

// ---------------------------------------------------------------------------
section('Pociones');

test('la poción cura su valor sin pasar de 20 y la segunda del turno se descarta', () => {
  const s = gameWith(['hearts-7', 'hearts-9', 'clubs-2', 'spades-3'], { health: 15 });
  let r = E.resolveCard(s, 'hearts-7');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.kind, 'potion');
  assert.strictEqual(s.health, 20);
  assert.strictEqual(r.details.healed, 5);
  assert.strictEqual(s.potionsUsedThisTurn, 1);
  assert.deepStrictEqual(idList(s.discard), ['hearts-7']);

  r = E.resolveCard(s, 'hearts-9');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.kind, 'potion-wasted');
  assert.strictEqual(s.health, 20);
  assert.strictEqual(s.potionsUsedThisTurn, 2);
  assert.strictEqual(s.stats.potionsWasted, 1);
  assert.deepStrictEqual(idList(s.discard), ['hearts-7', 'hearts-9']);
  assert(r.summary.includes('sin efecto'));
});

test('beber a Salud máxima cuenta como usar la poción y la segunda se desperdicia', () => {
  const s = gameWith(['hearts-5', 'hearts-6', 'clubs-2', 'spades-3'], { health: 20 });
  let r = E.resolveCard(s, 'hearts-5');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.kind, 'potion');
  assert.strictEqual(r.details.healed, 0);
  assert.strictEqual(s.health, 20);
  assert.strictEqual(s.potionsUsedThisTurn, 1);
  assert(r.summary.includes('máximo'));
  r = E.resolveCard(s, 'hearts-6');
  assert.strictEqual(r.kind, 'potion-wasted');
  assert.strictEqual(s.potionsUsedThisTurn, 2);
});

test('el límite de una poción se reinicia en el turno siguiente', () => {
  const s = gameWith(['hearts-2', 'clubs-3', 'spades-4', 'clubs-5', 'hearts-6'], { health: 10 });
  E.resolveCard(s, 'hearts-2');
  assert.strictEqual(s.health, 12);
  E.resolveCard(s, 'clubs-3', 'bare');
  assert.strictEqual(s.health, 9);
  E.resolveCard(s, 'spades-4', 'bare');
  assert.strictEqual(s.health, 5);
  assert.strictEqual(s.turn, 2);
  assert.strictEqual(s.potionsUsedThisTurn, 0);
  assert.deepStrictEqual(idList(s.room.slice(0, 2)), ['clubs-5', 'hearts-6']);
  const r = E.resolveCard(s, 'hearts-6');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.kind, 'potion');
  assert.strictEqual(s.health, 11);
});

// ---------------------------------------------------------------------------
section('Monstruos y combate');

test('un monstruo pide elegir cómo combatirlo antes de resolverse', () => {
  const s = gameWith(['spades-11', 'clubs-2', 'hearts-3', 'diamonds-4']);
  const before = JSON.stringify(s);
  const r = E.resolveCard(s, 'spades-11');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'needs-combat');
  assert.strictEqual(JSON.stringify(s), before, 'el estado no cambia si falta el modo de combate');
});

test('combate a manos desnudas: resta el valor completo y descarta el monstruo', () => {
  const s = gameWith(['spades-11', 'clubs-2', 'hearts-3', 'diamonds-4']);
  const r = E.resolveCard(s, 'spades-11', 'bare');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(s.health, 9);
  assert.strictEqual(r.details.damage, 11);
  assert(r.summary.includes('Salud: 20 → 9'));
  assert.deepStrictEqual(idList(s.discard), ['spades-11']);
  assert.strictEqual(s.resolvedThisTurn, 1);
});

test('combate con arma: daño = valor del monstruo − valor del arma (nunca negativo)', () => {
  const s = gameWith(['spades-11', 'clubs-3', 'hearts-4', 'diamonds-5']);
  s.weapon = card('diamonds-5');
  let r = E.resolveCard(s, 'spades-11', 'weapon');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.kind, 'monster-weapon');
  assert.strictEqual(s.health, 14);
  assert.strictEqual(r.details.damage, 6);
  assert.deepStrictEqual(idList(s.weaponSlain), ['spades-11']);
  assert.strictEqual(s.discard.length, 0);

  r = E.resolveCard(s, 'clubs-3', 'weapon');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(s.health, 14, '3 − 5 ≤ 0: no recibe daño');
  assert.strictEqual(r.details.damage, 0);
  assert.deepStrictEqual(idList(s.weaponSlain), ['spades-11', 'clubs-3']);
  assert(r.summary.includes('absorbe todo el daño'));
});

test('un arma usada solo puede atacar monstruos de valor menor o igual al último abatido', () => {
  const s = gameWith(['spades-12', 'clubs-2', 'hearts-3', 'diamonds-4']);
  s.weapon = card('diamonds-5');
  s.weaponSlain = [card('clubs-6')];

  // 12 > 6: el arma no puede usarse; el estado queda intacto.
  const locked = E.resolveCard(s, 'spades-12', 'weapon');
  assert.strictEqual(locked.ok, false);
  assert.strictEqual(locked.reason, 'weapon-locked');
  assert.strictEqual(locked.limit, 6);
  assert.strictEqual(s.health, 20);
  assert.deepStrictEqual(idList(s.weaponSlain), ['clubs-6']);

  // A manos desnudas sí se puede.
  const bare = E.resolveCard(s, 'spades-12', 'bare');
  assert.strictEqual(bare.ok, true);
  assert.strictEqual(s.health, 8);
  assert.deepStrictEqual(idList(s.weaponSlain), ['clubs-6'], 'el arma no cambia si se lucha a mano');
});

test('el umbral del arma permite valores iguales al último monstruo abatido', () => {
  const s = gameWith(['spades-6', 'clubs-2', 'hearts-3', 'diamonds-4']);
  s.weapon = card('diamonds-5');
  s.weaponSlain = [card('clubs-6')];
  const r = E.resolveCard(s, 'spades-6', 'weapon');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.details.damage, 1);
  assert.strictEqual(s.health, 19);
  assert.deepStrictEqual(idList(s.weaponSlain), ['clubs-6', 'spades-6']);
});

test('el umbral del arma pasa a ser el valor del último monstruo abatido', () => {
  const s = gameWith(['spades-6', 'spades-7', 'hearts-3', 'diamonds-4']);
  s.weapon = card('diamonds-5');
  s.weaponSlain = [card('clubs-12')]; // p. ej. una Reina
  let r = E.resolveCard(s, 'spades-6', 'weapon'); // 6 ≤ 12: permitido
  assert.strictEqual(r.ok, true);
  assert.strictEqual(s.weaponSlain[s.weaponSlain.length - 1].value, 6);
  // Ahora un 7 (≤ 12 pero > 6) ya no puede ser atacado con el arma.
  r = E.resolveCard(s, 'spades-7', 'weapon');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'weapon-locked');
  assert.strictEqual(r.limit, 6);
});

test('getCombatPreview calcula daño, salud resultante y bloqueo del arma', () => {
  const s = gameWith(['spades-12', 'clubs-2', 'hearts-3', 'diamonds-4'], { health: 10 });
  let p = E.getCombatPreview(s, 'spades-12');
  assert.strictEqual(p.weapon, null);
  assert.strictEqual(p.bare.damage, 12);
  assert.strictEqual(p.bare.healthAfter, 0);
  assert.strictEqual(p.bare.lethal, true);

  s.weapon = card('diamonds-5');
  s.weaponSlain = [card('clubs-6')];
  p = E.getCombatPreview(s, 'spades-12');
  assert.strictEqual(p.weapon.allowed, false);
  assert.strictEqual(p.weapon.limit, 6);
  assert.strictEqual(p.weapon.damage, null);

  s.weaponSlain = [card('clubs-12')];
  p = E.getCombatPreview(s, 'spades-12');
  assert.strictEqual(p.weapon.allowed, true);
  assert.strictEqual(p.weapon.damage, 7);
  assert.strictEqual(p.weapon.healthAfter, 3);
  assert.strictEqual(p.weapon.lethal, false);
  assert.strictEqual(p.weapon.newThreshold, 12);
});

// ---------------------------------------------------------------------------
section('Evitar la Habitación');

test('evitar manda las cuatro cartas al fondo de la Mazmorra y reparte otra Habitación', () => {
  const s = gameWith(['clubs-2', 'spades-3', 'hearts-4', 'diamonds-5']);
  const firstRoom = idList(s.room);
  const deckBefore = s.deck.length;
  assert.strictEqual(E.canAvoid(s).ok, true);
  const r = E.avoidRoom(s);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(s.turn, 2);
  assert.strictEqual(s.room.length, 4);
  assert.strictEqual(s.deck.length, deckBefore);
  assert.strictEqual(s.lastTurnAvoided, true);
  assert.strictEqual(s.stats.roomsAvoided, 1);
  assert.deepStrictEqual(idList(s.deck.slice(-4)), firstRoom, 'las 4 cartas pasan al fondo en orden');
  assert(r.summary.includes('fondo de la Mazmorra'));
});

test('no se puede evitar dos Habitaciones seguidas', () => {
  const s = gameWith(['clubs-2', 'spades-3', 'hearts-4', 'diamonds-5']);
  E.avoidRoom(s);
  const secondTry = E.avoidRoom(s);
  assert.strictEqual(secondTry.ok, false);
  assert.strictEqual(secondTry.reason, 'cannot-avoid');
  const check = E.canAvoid(s);
  assert.strictEqual(check.ok, false);
  assert(check.message.includes('dos Habitaciones seguidas'));
  assert.strictEqual(s.turn, 2, 'un intento fallido no cambia el estado');

  // Si se resuelve al menos una carta de esta Habitación, se rompe la cadena.
  const next = s.room[0];
  const res = E.resolveCard(s, next.id, next.type === 'monster' ? 'bare' : undefined);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(s.lastTurnAvoided, false);
  assert.strictEqual(E.canAvoid(s).ok, false, 'tampoco se puede evitar a mitad de Habitación');
});

test('no se puede evitar después de empezar a resolver la Habitación', () => {
  const s = gameWith(['diamonds-5', 'clubs-2', 'hearts-3', 'spades-4']);
  E.resolveCard(s, 'diamonds-5');
  const check = E.canAvoid(s);
  assert.strictEqual(check.ok, false);
  assert(check.message.includes('empezado'));
  assert.strictEqual(E.avoidRoom(s).ok, false);
});

test('tras evitar una Habitación y resolver la siguiente, se vuelve a poder evitar', () => {
  const s = gameWith(['clubs-2', 'spades-3', 'hearts-4', 'diamonds-5'], { health: 20 });
  E.avoidRoom(s);
  // La nueva Habitación es [clubs-3, clubs-4, clubs-5, clubs-6]: se resuelven tres a mano.
  assert.deepStrictEqual(idList(s.room), ['clubs-3', 'clubs-4', 'clubs-5', 'clubs-6']);
  assert.strictEqual(E.resolveCard(s, 'clubs-3', 'bare').ok, true);
  assert.strictEqual(E.resolveCard(s, 'clubs-4', 'bare').ok, true);
  assert.strictEqual(E.resolveCard(s, 'clubs-5', 'bare').ok, true);
  assert.strictEqual(s.health, 8);
  assert.strictEqual(s.turn, 3);
  assert.strictEqual(s.lastTurnAvoided, false);
  assert.strictEqual(E.canAvoid(s).ok, true, 'la Habitación siguiente a una resuelta sí se puede evitar');
});

// ---------------------------------------------------------------------------
section('Turnos y Habitación final');

test('tras resolver 3 de las 4 cartas, la cuarta se queda y se roban 3 nuevas', () => {
  const s = gameWith(['clubs-2', 'spades-3', 'hearts-4', 'diamonds-5']);
  assert.strictEqual(E.resolveCard(s, 'hearts-4').ok, true);
  assert.strictEqual(E.resolveCard(s, 'diamonds-5').ok, true);
  const last = E.resolveCard(s, 'clubs-2', 'weapon');
  assert.strictEqual(last.ok, true);
  assert.strictEqual(last.turnEnded, true);
  assert.strictEqual(s.turn, 2);
  assert.deepStrictEqual(idList(s.room), ['spades-3', 'clubs-3', 'clubs-4', 'clubs-5'],
    'la carta sobrante (spades-3) se une a las 3 nuevas');
  assert.strictEqual(s.deck.length, 37);
  assert.strictEqual(s.resolvedThisTurn, 0);
  assert.strictEqual(s.resolvesRequired, 3);
  assert.strictEqual(s.stats.cardsResolved, 3);
  assert.strictEqual(s.weapon.id, 'diamonds-5');
  assert.deepStrictEqual(idList(s.weaponSlain), ['clubs-2']);
});

test('la Habitación final (Mazmorra incompleta) no se puede evitar y se resuelven todas sus cartas', () => {
  const s = gameWith(['clubs-3', 'clubs-4', 'spades-9', 'hearts-2'], { health: 20 });
  // Situación de final de Mazmorra: quedan 2 cartas en la Habitación y 1 en la Mazmorra.
  setMiniState(s, {
    room: [card('clubs-4'), card('clubs-3')].reverse(), // clubs-3, clubs-4
    deck: [card('spades-9')],
    health: 20,
    turn: 14,
    resolvedThisTurn: 2,
    resolvesRequired: 3
  });
  // Se resuelve la 3.ª carta del turno: clubs-3. Queda clubs-4; se roba la última (spades-9).
  let r = E.resolveCard(s, 'clubs-3', 'bare');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.turnEnded, true);
  assert.strictEqual(s.turn, 15);
  assert.strictEqual(s.health, 17);
  assert.deepStrictEqual(idList(s.room), ['clubs-4', 'spades-9']);
  assert.strictEqual(s.deck.length, 0);
  assert.strictEqual(s.resolvesRequired, 2, 'en la Habitación final se resuelven todas las cartas');
  assert.strictEqual(s.resolvedThisTurn, 0);
  assert(s.log.some((e) => e.text.includes('Habitación final')));

  const check = E.canAvoid(s);
  assert.strictEqual(check.ok, false);
  assert(check.message.includes('final'));
  assert.strictEqual(E.avoidRoom(s).ok, false);

  r = E.resolveCard(s, 'clubs-4', 'bare');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.turnEnded, false);
  assert.strictEqual(s.health, 13);
  assert.strictEqual(s.resolvedThisTurn, 1);

  r = E.resolveCard(s, 'spades-9', 'bare');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.turnEnded, true);
  assert.strictEqual(s.status, 'won');
  assert.strictEqual(s.health, 4);
  assert.strictEqual(s.result.score, 4);
  assert.strictEqual(s.result.bonus, 0);
});

// ---------------------------------------------------------------------------
section('Muerte y puntuación');

test('al llegar a 0 de Salud se pierde y se restan los monstruos que quedan en Mazmorra y Habitación', () => {
  const s = gameWith(['spades-4', 'clubs-5', 'hearts-3', 'diamonds-2'], { health: 4 });
  const remaining = s.room.filter((c) => c.id !== 'spades-4' && c.type === 'monster').concat(s.deck.filter((c) => c.type === 'monster'));
  const expectedSum = sumMonsterValues(remaining);

  const r = E.resolveCard(s, 'spades-4', 'bare');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.status, 'dead');
  assert.strictEqual(s.status, 'dead');
  assert.strictEqual(s.health, 0);
  assert.strictEqual(s.result.status, 'dead');
  assert.strictEqual(s.result.remainingSum, expectedSum);
  assert.strictEqual(s.result.score, -expectedSum);
  assert.strictEqual(s.result.remainingMonsters.length, remaining.length);
  assert(!s.result.remainingMonsters.some((c) => c.id === 'spades-4'), 'el monstruo que te mata no cuenta');
  assert(s.result.remainingMonsters.some((c) => c.id === 'clubs-5'), 'un monstruo de la Habitación sí cuenta');
  assert(s.result.remainingMonsters.every((c) => c.type === 'monster'));
  assert.strictEqual(E.getResult(s).score, -expectedSum);
  assert(s.log.some((e) => e.kind === 'death'));
  assert.strictEqual(E.resolveCard(s, 'clubs-5', 'bare').ok, false, 'no se puede seguir jugando');
  assert.strictEqual(E.avoidRoom(s).ok, false);
});

test('el daño excesivo no baja la Salud de 0 (no hay penalización extra)', () => {
  const s = gameWith(['spades-14', 'clubs-5', 'hearts-3', 'diamonds-2'], { health: 2 });
  E.resolveCard(s, 'spades-14', 'bare');
  assert.strictEqual(s.health, 0);
  assert.strictEqual(s.status, 'dead');
  const remainingSum = sumMonsterValues(s.room.concat(s.deck));
  assert.strictEqual(s.result.score, -remainingSum);
});

test('si la última carta de la Mazmorra te mata, la muerte tiene prioridad sobre la victoria', () => {
  const s = gameWith(['spades-14', 'clubs-2', 'hearts-3', 'diamonds-4'], { health: 10 });
  setMiniState(s, {
    room: [card('spades-14')],
    health: 10,
    resolvesRequired: 1
  });
  const r = E.resolveCard(s, 'spades-14', 'bare');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(s.status, 'dead');
  assert.strictEqual(s.result.status, 'dead');
  assert.strictEqual(s.result.score, 0, 'no quedan monstruos: 0 − 0 = 0');
});

// ---------------------------------------------------------------------------
section('Victoria y puntuación');

test('recorrer toda la Mazmorra con vida da la Salud restante como puntuación', () => {
  const s = gameWith(['diamonds-5', 'hearts-4', 'clubs-2', 'spades-3'], { health: 12 });
  setMiniState(s, {
    room: [card('diamonds-5'), card('hearts-4'), card('clubs-2')],
    health: 12,
    resolvesRequired: 3
  });
  assert.strictEqual(E.resolveCard(s, 'diamonds-5').ok, true);
  assert.strictEqual(E.resolveCard(s, 'hearts-4').ok, true);
  assert.strictEqual(s.health, 16);
  const r = E.resolveCard(s, 'clubs-2', 'weapon');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.turnEnded, true);
  assert.strictEqual(s.status, 'won');
  assert.strictEqual(s.result.score, 16, 'la última carta fue un monstruo: sin bonus');
  assert.strictEqual(s.result.bonus, 0);
  assert.strictEqual(s.result.health, 16);
  assert(s.log.some((e) => e.kind === 'win'));
});

test('bonus de poción final: 20 de Salud y última carta una poción suman su valor (máximo 30)', () => {
  const s = gameWith(['clubs-2', 'hearts-10', 'spades-3', 'diamonds-4'], { health: 20 });
  setMiniState(s, {
    room: [card('clubs-2'), card('hearts-10')],
    health: 20,
    resolvesRequired: 2
  });
  let r = E.resolveCard(s, 'clubs-2', 'bare');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(s.health, 18);
  assert.strictEqual(r.turnEnded, false);
  r = E.resolveCard(s, 'hearts-10');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(s.health, 20);
  assert.strictEqual(r.turnEnded, true);
  assert.strictEqual(s.status, 'won');
  assert.strictEqual(s.result.health, 20);
  assert.strictEqual(s.result.bonus, 10);
  assert.strictEqual(s.result.bonusCard.id, 'hearts-10');
  assert.strictEqual(s.result.score, 30);
});

test('el bonus también se aplica si la poción final completa la Salud hasta 20', () => {
  const s = gameWith(['clubs-2', 'hearts-10', 'spades-3', 'diamonds-4'], { health: 12 });
  setMiniState(s, {
    room: [card('clubs-2'), card('hearts-10')],
    health: 12,
    resolvesRequired: 2
  });
  E.resolveCard(s, 'clubs-2', 'bare');
  assert.strictEqual(s.health, 10);
  E.resolveCard(s, 'hearts-10');
  assert.strictEqual(s.health, 20);
  assert.strictEqual(s.status, 'won');
  assert.strictEqual(s.result.score, 30);
});

test('sin 20 de Salud, una poción final no da bonus', () => {
  const s = gameWith(['clubs-2', 'hearts-3', 'spades-4', 'diamonds-5'], { health: 10 });
  setMiniState(s, {
    room: [card('clubs-2'), card('hearts-3')],
    health: 10,
    resolvesRequired: 2
  });
  E.resolveCard(s, 'clubs-2', 'bare');
  assert.strictEqual(s.health, 8);
  E.resolveCard(s, 'hearts-3');
  assert.strictEqual(s.health, 11);
  assert.strictEqual(s.status, 'won');
  assert.strictEqual(s.result.bonus, 0);
  assert.strictEqual(s.result.score, 11);
});

test('si la última carta es un monstruo, aunque te quedes a 20 de Salud no hay bonus', () => {
  const s = gameWith(['hearts-5', 'clubs-2', 'spades-4', 'diamonds-3'], { health: 20 });
  setMiniState(s, {
    room: [card('hearts-5'), card('clubs-2')],
    health: 20,
    resolvesRequired: 2
  });
  E.resolveCard(s, 'hearts-5');
  assert.strictEqual(s.health, 20);
  E.resolveCard(s, 'clubs-2', 'bare');
  assert.strictEqual(s.status, 'won');
  assert.strictEqual(s.health, 18);
  assert.strictEqual(s.result.bonus, 0);
  assert.strictEqual(s.result.score, 18);
});

// ---------------------------------------------------------------------------
console.log('\n' + passed + ' pruebas superadas, ' + failed + ' fallidas.');
if (failed > 0) process.exitCode = 1;
