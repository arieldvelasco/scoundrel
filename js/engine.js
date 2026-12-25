/*
 * Scoundrel — motor de reglas
 * Traducción y adaptación de las reglas de Zach Gage y Kurt Bieg (2011).
 *
 * El estado es un objeto plano serializable en JSON. Las funciones mutan el
 * estado recibido y devuelven un resultado describiendo lo ocurrido, de modo
 * que la interfaz pueda mostrar mensajes y registrar la partida.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScoundrelEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MAX_HEALTH = 20;
  var HAND_SIZE = 4;
  var RESOLUTIONS_PER_TURN = 3;

  var SUITS = {
    clubs: { symbol: '♣', name: 'tréboles', color: 'black' },
    spades: { symbol: '♠', name: 'picas', color: 'black' },
    diamonds: { symbol: '♦', name: 'diamantes', color: 'red' },
    hearts: { symbol: '♥', name: 'corazones', color: 'red' }
  };

  var RANK_SHORT = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
  var RANK_NAMES = { 11: 'Jota', 12: 'Reina', 13: 'Rey', 14: 'As' };

  function rankShort(rank) {
    return rank <= 10 ? String(rank) : RANK_SHORT[rank];
  }

  function rankName(rank) {
    return rank <= 10 ? String(rank) : RANK_NAMES[rank];
  }

  function cardTypeForSuit(suit) {
    if (suit === 'clubs' || suit === 'spades') return 'monster';
    if (suit === 'diamonds') return 'weapon';
    return 'potion';
  }

  /** Etiqueta corta con palo: «J♠», «5♦», «9♥». */
  function shortLabel(card) {
    return rankShort(card.rank) + SUITS[card.suit].symbol;
  }

  /** Etiqueta con valor para monstruos: «J♠ (11)». */
  function cardLabel(card) {
    return card.type === 'monster' ? shortLabel(card) + ' (' + card.value + ')' : shortLabel(card);
  }

  /** Nombre hablado: «Jota de picas». */
  function cardName(card) {
    return rankName(card.rank) + ' de ' + SUITS[card.suit].name;
  }

  function plural(n, one, many) {
    return n + ' ' + (n === 1 ? one : many);
  }

  /** Baraja completa de Scoundrel: 44 cartas (26 monstruos, 9 armas, 9 pociones). */
  function createDeck() {
    var deck = [];
    ['clubs', 'spades', 'diamonds', 'hearts'].forEach(function (suit) {
      var type = cardTypeForSuit(suit);
      var maxRank = type === 'monster' ? 14 : 10;
      for (var rank = 2; rank <= maxRank; rank++) {
        deck.push({
          id: suit + '-' + rank,
          suit: suit,
          rank: rank,
          value: rank,
          type: type
        });
      }
    });
    return deck;
  }

  /** Barajado Fisher-Yates; devuelve una copia. */
  function shuffle(array, rng) {
    var random = typeof rng === 'function' ? rng : Math.random;
    var copy = array.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function defaultStats() {
    return {
      turnsPlayed: 0,
      roomsAvoided: 0,
      cardsResolved: 0,
      monstersSlain: 0,
      damageTaken: 0,
      potionsDrunk: 0,
      potionsWasted: 0,
      weaponsEquipped: 0,
      weaponKills: 0
    };
  }

  function addLog(state, kind, text) {
    state.log.push({ turn: state.turn, kind: kind, text: text });
    if (state.log.length > 200) state.log.splice(0, state.log.length - 200);
  }

  function setMessage(state, kind, text) {
    state.lastMessage = { kind: kind, text: text };
  }

  function beginTurn(state) {
    state.stats.turnsPlayed += 1;
    while (state.room.length < HAND_SIZE && state.deck.length > 0) {
      state.room.push(state.deck.shift());
    }
    state.resolvedThisTurn = 0;
    state.potionsUsedThisTurn = 0;
    state.resolvesRequired = state.room.length >= HAND_SIZE ? RESOLUTIONS_PER_TURN : state.room.length;
    if (state.room.length > 0 && state.deck.length === 0 && state.room.length < HAND_SIZE) {
      addLog(
        state,
        'info',
        'La Mazmorra se queda sin cartas: esta es la Habitación final. No se puede evitar y debes resolver todas las cartas que quedan.'
      );
    }
  }

  /** Crea una partida nueva. `opts.deck` (opcional) fija el orden de la Mazmorra (principio = arriba). */
  function newGame(opts) {
    opts = opts || {};
    var deck = opts.deck
      ? opts.deck.map(function (card) { return Object.assign({}, card); })
      : shuffle(createDeck(), opts.rng);

    var state = {
      version: 1,
      deck: deck,
      room: [],
      discard: [],
      weapon: null,
      weaponSlain: [],
      health: typeof opts.health === 'number' ? opts.health : MAX_HEALTH,
      maxHealth: MAX_HEALTH,
      turn: 1,
      resolvedThisTurn: 0,
      resolvesRequired: 0,
      potionsUsedThisTurn: 0,
      lastTurnAvoided: false,
      status: 'playing',
      lastResolved: null,
      lastMessage: null,
      log: [],
      stats: defaultStats(),
      result: null
    };

    addLog(state, 'info', 'Comienza la partida. Salud inicial: ' + state.health + '. Mazmorra: ' + state.deck.length + ' cartas.');
    beginTurn(state);
    setMessage(
      state,
      'info',
      'Turno 1 · Elige una carta de la Habitación. Debes resolver ' + state.resolvesRequired +
        ' de sus ' + state.room.length + ' cartas; el resto pasa a la siguiente Habitación.'
    );
    return state;
  }

  /** ¿Se puede evitar la Habitación actual? Devuelve { ok, message }. */
  function canAvoid(state) {
    if (state.status !== 'playing') {
      return { ok: false, message: 'La partida ha terminado.' };
    }
    if (state.resolvedThisTurn > 0) {
      return { ok: false, message: 'Ya has empezado a resolver esta Habitación.' };
    }
    if (state.room.length !== HAND_SIZE) {
      return { ok: false, message: 'La Habitación final no se puede evitar: resuelve las cartas que quedan.' };
    }
    if (state.lastTurnAvoided) {
      return { ok: false, message: 'No puedes evitar dos Habitaciones seguidas.' };
    }
    return { ok: true, message: 'Envía las cuatro cartas al fondo de la Mazmorra y reparte una Habitación nueva.' };
  }

  /**
   * Evita la Habitación: las cuatro cartas van al fondo de la Mazmorra y se
   * reparte automáticamente la siguiente Habitación (nuevo turno).
   */
  function avoidRoom(state) {
    var check = canAvoid(state);
    if (!check.ok) return { ok: false, reason: 'cannot-avoid', message: check.message };

    var moved = state.room.splice(0, state.room.length);
    Array.prototype.push.apply(state.deck, moved);
    state.lastTurnAvoided = true;
    state.stats.roomsAvoided += 1;
    state.potionsUsedThisTurn = 0;
    state.resolvedThisTurn = 0;

    var summary = 'Evitas la Habitación: ' + moved.map(shortLabel).join(', ') + ' van al fondo de la Mazmorra.';
    addLog(state, 'avoid', summary);
    state.turn += 1;
    addLog(state, 'turn', 'Turno ' + state.turn + '.');
    beginTurn(state);
    setMessage(state, 'avoid', summary);
    return { ok: true, kind: 'avoid', summary: summary, moved: moved, turnEnded: true };
  }

  /**
   * Información para el diálogo de combate de un monstruo de la Habitación.
   * Devuelve null si la carta no es un monstruo de la Habitación.
   */
  function getCombatPreview(state, cardId) {
    var card = state.room.find(function (c) { return c.id === cardId; });
    if (!card || card.type !== 'monster') return null;
    var weapon = state.weapon;
    var limit = weapon && state.weaponSlain.length
      ? state.weaponSlain[state.weaponSlain.length - 1].value
      : null;
    var bareDamage = card.value;
    var preview = {
      card: card,
      health: state.health,
      bare: {
        damage: bareDamage,
        healthAfter: Math.max(0, state.health - bareDamage),
        lethal: state.health - bareDamage <= 0
      },
      weapon: null
    };
    if (weapon) {
      var allowed = limit === null || card.value <= limit;
      var weaponDamage = allowed ? Math.max(0, card.value - weapon.value) : null;
      preview.weapon = {
        card: weapon,
        label: shortLabel(weapon),
        value: weapon.value,
        allowed: allowed,
        limit: limit,
        damage: weaponDamage,
        healthAfter: allowed ? Math.max(0, state.health - weaponDamage) : null,
        lethal: allowed ? state.health - weaponDamage <= 0 : false,
        newThreshold: card.value
      };
    }
    return preview;
  }

  function finish(state, status, extra) {
    state.status = status;
    var result = computeResult(state);
    state.result = result;
    if (extra) Object.assign(result, extra);
    return result;
  }

  /**
   * Resuelve una carta de la Habitación.
   * `mode`: para monstruos, 'bare' (manos desnudas) o 'weapon' (arma equipada).
   * Para armas y pociones no hace falta.
   */
  function resolveCard(state, cardId, mode) {
    if (state.status !== 'playing') return { ok: false, reason: 'game-over', message: 'La partida ha terminado.' };

    var idx = state.room.findIndex(function (c) { return c.id === cardId; });
    if (idx < 0) return { ok: false, reason: 'not-in-room', message: 'Esa carta no está en la Habitación.' };
    var card = state.room[idx];

    if (card.type === 'monster' && mode !== 'bare' && mode !== 'weapon') {
      return { ok: false, reason: 'needs-combat', card: card };
    }
    if (card.type === 'monster' && mode === 'weapon') {
      if (!state.weapon) return { ok: false, reason: 'no-weapon', message: 'No tienes ningún arma equipada.' };
      if (state.weaponSlain.length > 0) {
        var limit = state.weaponSlain[state.weaponSlain.length - 1].value;
        if (card.value > limit) {
          return {
            ok: false,
            reason: 'weapon-locked',
            limit: limit,
            message: 'Tu ' + shortLabel(state.weapon) + ' ya abatió a un Monstruo de valor ' + limit +
              '; ahora solo puede usarse contra Monstruos de valor ≤ ' + limit + '.'
          };
        }
      }
    }

    // Validado: la carta sale de la Habitación y se resuelve.
    state.room.splice(idx, 1);
    state.lastTurnAvoided = false;

    var summary = '';
    var kind = 'info';
    var before = state.health;
    var details = {};

    if (card.type === 'weapon') {
      var oldWeapon = state.weapon;
      var oldSlain = state.weaponSlain;
      if (oldWeapon) {
        state.discard.push(oldWeapon);
        Array.prototype.push.apply(state.discard, oldSlain);
        summary = 'Equipas ' + cardLabel(card) + ' como arma y descartas tu arma anterior (' +
          shortLabel(oldWeapon) + (oldSlain.length ? ' junto con ' + plural(oldSlain.length, 'monstruo abatido', 'monstruos abatidos') : '') + ').';
      } else {
        summary = 'Equipas ' + cardLabel(card) + ' como arma.';
      }
      state.weapon = card;
      state.weaponSlain = [];
      state.stats.weaponsEquipped += 1;
      kind = 'weapon';
    } else if (card.type === 'potion') {
      if (state.potionsUsedThisTurn >= 1) {
        state.potionsUsedThisTurn += 1;
        state.discard.push(card);
        state.stats.potionsWasted += 1;
        summary = 'Ya has usado una poción en este turno: ' + cardLabel(card) + ' se descarta sin efecto.';
        kind = 'potion-wasted';
      } else {
        state.potionsUsedThisTurn += 1;
        state.health = Math.min(state.maxHealth, state.health + card.value);
        var healed = state.health - before;
        state.discard.push(card);
        state.stats.potionsDrunk += 1;
        if (healed > 0) {
          summary = 'Bebes ' + cardLabel(card) + ': recuperas ' + healed + ' de Salud (' + before + ' → ' + state.health + ').';
        } else {
          summary = 'Bebes ' + cardLabel(card) + ', pero tu Salud ya está al máximo (' + state.health + '/' + state.maxHealth + ').';
        }
        kind = 'potion';
        details.healed = healed;
      }
      details.potionsUsedThisTurn = state.potionsUsedThisTurn;
    } else if (card.type === 'monster') {
      if (mode === 'bare') {
        var bareDamage = card.value;
        state.health = Math.max(0, before - bareDamage);
        var bareLost = before - state.health;
        state.discard.push(card);
        state.stats.monstersSlain += 1;
        state.stats.damageTaken += bareLost;
        summary = 'Luchas a manos desnudas contra ' + cardLabel(card) + ': recibes ' + bareDamage +
          ' de daño. Salud: ' + before + ' → ' + state.health + '.';
        kind = bareLost > 0 ? 'monster-bare' : 'monster-bare';
        details.damage = bareDamage;
        details.healthLost = bareLost;
      } else {
        var weapon = state.weapon;
        var weaponDamage = Math.max(0, card.value - weapon.value);
        state.health = Math.max(0, before - weaponDamage);
        var weaponLost = before - state.health;
        state.weaponSlain.push(card);
        state.stats.monstersSlain += 1;
        state.stats.weaponKills += 1;
        state.stats.damageTaken += weaponLost;
        var calculation = weaponDamage === 0
          ? card.value + ' − ' + weapon.value + ' ≤ 0: el arma absorbe todo el daño'
          : card.value + ' − ' + weapon.value + ' = ' + weaponDamage + ' de daño';
        summary = 'Luchas con ' + shortLabel(weapon) + ' contra ' + cardLabel(card) + ': ' + calculation +
          '. Salud: ' + before + ' → ' + state.health + '.';
        kind = 'monster-weapon';
        details.damage = weaponDamage;
        details.healthLost = weaponLost;
        details.weaponLimit = card.value;
      }
    }

    state.resolvedThisTurn += 1;
    state.stats.cardsResolved += 1;
    state.lastResolved = card;
    addLog(state, kind, summary);

    // 1) La muerte tiene prioridad, aunque fuera la última carta de la Mazmorra.
    if (state.health <= 0) {
      state.health = 0;
      addLog(state, 'death', 'Tu Salud llega a 0. Has caído en la Mazmorra.');
      finish(state, 'dead');
      setMessage(state, 'death', summary + ' Tu Salud llega a 0: has caído en la Mazmorra.');
      return { ok: true, kind: kind, summary: summary, turnEnded: true, status: 'dead', result: state.result, details: details };
    }

    // 2) ¿Se ha recorrido toda la Mazmorra?
    if (state.resolvedThisTurn >= state.resolvesRequired) {
      if (state.deck.length === 0 && state.room.length === 0) {
        finish(state, 'won');
        addLog(state, 'win', '¡Has salido de la Mazmorra con ' + state.health + ' de Salud! Puntuación: ' + state.result.score + '.');
        var winText = summary + ' ¡Has recorrido toda la Mazmorra!';
        if (state.result.bonus > 0) {
          winText += ' Bonus de poción final: +' + state.result.bonus + '. Puntuación: ' + state.result.score + '.';
        }
        setMessage(state, 'win', winText);
        return { ok: true, kind: kind, summary: summary, turnEnded: true, status: 'won', result: state.result, details: details };
      }

      // Turno completado: la carta sobrante pasa a la siguiente Habitación.
      state.turn += 1;
      state.resolvedThisTurn = 0;
      state.potionsUsedThisTurn = 0;
      addLog(state, 'turn', 'Turno ' + state.turn + '.');
      beginTurn(state);
      setMessage(state, kind, summary);
      return { ok: true, kind: kind, summary: summary, turnEnded: true, details: details, turn: state.turn };
    }

    setMessage(state, kind, summary);
    return { ok: true, kind: kind, summary: summary, turnEnded: false, details: details };
  }

  function computeResult(state) {
    if (state.status === 'dead') {
      var remaining = state.room.concat(state.deck).filter(function (c) { return c.type === 'monster'; });
      var remainingSum = remaining.reduce(function (total, c) { return total + c.value; }, 0);
      return {
        status: 'dead',
        score: state.health - remainingSum,
        health: state.health,
        remainingMonsters: remaining.map(function (c) { return { id: c.id, suit: c.suit, rank: c.rank, value: c.value, type: c.type }; }),
        remainingSum: remainingSum
      };
    }
    if (state.status === 'won') {
      var bonus = 0;
      var bonusCard = null;
      if (state.health === state.maxHealth && state.lastResolved && state.lastResolved.type === 'potion') {
        bonus = state.lastResolved.value;
        bonusCard = state.lastResolved;
      }
      return {
        status: 'won',
        score: state.health + bonus,
        health: state.health,
        bonus: bonus,
        bonusCard: bonusCard
      };
    }
    return null;
  }

  /** Resultado de la partida (o null si sigue en curso). */
  function getResult(state) {
    if (state.status === 'playing') return null;
    return state.result || computeResult(state);
  }

  /** Validación básica para restaurar una partida guardada. */
  function isValidState(state) {
    if (!state || typeof state !== 'object') return false;
    if (state.version !== 1 || state.status !== 'playing') return false;
    if (!Array.isArray(state.deck) || !Array.isArray(state.room) || !Array.isArray(state.discard) || !Array.isArray(state.weaponSlain)) return false;
    if (!state.stats || typeof state.stats !== 'object') return false;
    if (!Array.isArray(state.log)) return false;
    if (typeof state.health !== 'number' || typeof state.turn !== 'number' || typeof state.resolvesRequired !== 'number') return false;
    if (state.resolvesRequired < 1 || state.room.length === 0 || state.room.length > HAND_SIZE) return false;
    if (state.room.length + state.deck.length + state.discard.length + (state.weapon ? 1 : 0) + state.weaponSlain.length !== 44) return false;
    if (state.resolvedThisTurn < 0 || state.resolvedThisTurn >= state.resolvesRequired) return false;
    var allCards = state.room.concat(state.deck, state.discard, state.weaponSlain, state.weapon ? [state.weapon] : []);
    var valid = allCards.every(function (c) {
      return c && typeof c.id === 'string' && typeof c.type === 'string' && typeof c.value === 'number' &&
        c.suit && Object.prototype.hasOwnProperty.call(SUITS, c.suit);
    });
    return valid;
  }

  return {
    MAX_HEALTH: MAX_HEALTH,
    HAND_SIZE: HAND_SIZE,
    RESOLUTIONS_PER_TURN: RESOLUTIONS_PER_TURN,
    SUITS: SUITS,
    createDeck: createDeck,
    shuffle: shuffle,
    shortLabel: shortLabel,
    cardLabel: cardLabel,
    cardName: cardName,
    newGame: newGame,
    canAvoid: canAvoid,
    avoidRoom: avoidRoom,
    getCombatPreview: getCombatPreview,
    resolveCard: resolveCard,
    getResult: getResult,
    computeResult: computeResult,
    isValidState: isValidState
  };
});
