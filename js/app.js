/*
 * Scoundrel — interfaz web
 * Depende de js/engine.js (window.ScoundrelEngine).
 */
(function () {
  'use strict';

  var E = window.ScoundrelEngine;
  if (!E) {
    throw new Error('No se encontró el motor de reglas (js/engine.js).');
  }

  var SAVE_KEY = 'scoundrel-web.save.v1';
  var BEST_KEY = 'scoundrel-web.best.v1';
  var THEME_KEY = 'scoundrel-web.theme.v1';

  var SUIT_INFO = {
    clubs: { symbol: '♣', name: 'tréboles', red: false },
    spades: { symbol: '♠', name: 'picas', red: false },
    diamonds: { symbol: '♦', name: 'diamantes', red: true },
    hearts: { symbol: '♥', name: 'corazones', red: true }
  };
  var RANK_SHORT = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
  var RANK_NAME = { 11: 'Jota', 12: 'Reina', 13: 'Rey', 14: 'As' };
  var TYPE_LABEL = { monster: 'Monstruo', weapon: 'Arma', potion: 'Poción' };

  function $(id) {
    return document.getElementById(id);
  }

  var els = {
    html: document.documentElement,
    healthValue: $('healthValue'),
    healthBar: $('healthBar'),
    healthFill: $('healthFill'),
    healthDelta: $('healthDelta'),
    turnValue: $('turnValue'),
    deckValue: $('deckValue'),
    discardValue: $('discardValue'),
    bestValue: $('bestValue'),
    messageBar: $('messageBar'),
    messageTurn: $('messageTurn'),
    messageText: $('messageText'),
    roomCards: $('roomCards'),
    roomHint: $('roomHint'),
    deckPile: $('deckPile'),
    deckCount: $('deckCount'),
    discardPile: $('discardPile'),
    discardCount: $('discardCount'),
    weaponSlot: $('weaponSlot'),
    weaponStatus: $('weaponStatus'),
    slainCount: $('slainCount'),
    slainCards: $('slainCards'),
    avoidBtn: $('avoidBtn'),
    avoidHint: $('avoidHint'),
    logList: $('logList'),
    logCount: $('logCount'),
    rulesBtn: $('rulesBtn'),
    rulesBtn2: $('rulesBtn2'),
    newGameBtn: $('newGameBtn'),
    themeToggle: $('themeToggle'),
    rulesDialog: $('rulesDialog'),
    rulesTitle: $('rulesTitle'),
    rulesClose: $('rulesClose'),
    discardDialog: $('discardDialog'),
    discardTitle: $('discardTitle'),
    discardSummary: $('discardSummary'),
    discardList: $('discardList'),
    discardClose: $('discardClose'),
    confirmDialog: $('confirmDialog'),
    confirmYes: $('confirmYes'),
    confirmNo: $('confirmNo'),
    combatDialog: $('combatDialog'),
    combatTitle: $('combatTitle'),
    combatIntro: $('combatIntro'),
    fightBare: $('fightBare'),
    fightWeapon: $('fightWeapon'),
    fightWeaponTitle: $('fightWeaponTitle'),
    bareDetail: $('bareDetail'),
    weaponDetail: $('weaponDetail'),
    combatCancel: $('combatCancel'),
    endDialog: $('endDialog'),
    endKicker: $('endKicker'),
    endTitle: $('endTitle'),
    endLead: $('endLead'),
    endScore: $('endScore'),
    recordBadge: $('recordBadge'),
    endBreakdown: $('endBreakdown'),
    endStats: $('endStats'),
    playAgainBtn: $('playAgainBtn'),
    endCloseBtn: $('endCloseBtn')
  };

  var state = null;
  var best = readBest();
  var pendingCardId = null;
  var lastRenderedRoomIds = new Set();
  var lastHealthShown = null;

  // -------------------------------------------------------------------------
  // Utilidades
  // -------------------------------------------------------------------------

  function randomFloat() {
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      var buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return buf[0] / 4294967296;
    }
    return Math.random();
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function formatScore(n) {
    n = Number(n) || 0;
    if (n > 0) return '+' + n;
    if (n < 0) return '−' + Math.abs(n);
    return '0';
  }

  function rankShort(card) {
    return card.rank <= 10 ? String(card.rank) : RANK_SHORT[card.rank];
  }

  function rankName(card) {
    return card.rank <= 10 ? String(card.rank) : RANK_NAME[card.rank];
  }

  function fullName(card) {
    return rankName(card) + ' de ' + SUIT_INFO[card.suit].name;
  }

  function fullNameWithValue(card) {
    return fullName(card) + (card.type === 'monster' ? ' (' + card.value + ')' : '');
  }

  function shortName(card) {
    return rankShort(card) + SUIT_INFO[card.suit].symbol;
  }

  function readBest() {
    try {
      var raw = window.localStorage.getItem(BEST_KEY);
      if (raw === null) return null;
      var n = Number(raw);
      return Number.isFinite(n) ? n : null;
    } catch (err) {
      return null;
    }
  }

  function writeBest(value) {
    try {
      window.localStorage.setItem(BEST_KEY, String(value));
    } catch (err) { /* sin almacenamiento disponible */ }
  }

  function loadSavedGame() {
    try {
      var raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      var saved = JSON.parse(raw);
      return E.isValidState(saved) ? saved : null;
    } catch (err) {
      return null;
    }
  }

  function persist() {
    try {
      if (state && state.status === 'playing') {
        window.localStorage.setItem(SAVE_KEY, JSON.stringify(state));
      } else {
        window.localStorage.removeItem(SAVE_KEY);
      }
    } catch (err) { /* sin almacenamiento disponible */ }
  }

  // -------------------------------------------------------------------------
  // Tema claro / oscuro
  // -------------------------------------------------------------------------

  function getStoredTheme() {
    try {
      var saved = window.localStorage.getItem(THEME_KEY);
      return saved === 'light' || saved === 'dark' ? saved : null;
    } catch (err) {
      return null;
    }
  }

  function storeTheme(theme) {
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch (err) { /* sin almacenamiento disponible */ }
  }

  function getTheme() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function applyTheme(theme, persistChoice) {
    var next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    if (persistChoice) storeTheme(next);
    if (els.themeToggle) {
      var action = next === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
      els.themeToggle.setAttribute('aria-label', action);
      els.themeToggle.setAttribute('title', action);
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? '#15160f' : '#79ae3d');
  }

  function toggleTheme() {
    applyTheme(getTheme() === 'dark' ? 'light' : 'dark', true);
  }

  function bindSystemTheme() {
    if (!window.matchMedia) return;
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onChange = function (event) {
      // Si el usuario nunca eligió un tema, seguir la preferencia del sistema.
      if (!getStoredTheme()) applyTheme(event.matches ? 'dark' : 'light', false);
    };
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onChange);
    else if (typeof mq.addListener === 'function') mq.addListener(onChange);
  }

  // -------------------------------------------------------------------------
  // Plantillas de cartas y montones
  // -------------------------------------------------------------------------

  function cardBaseClass(card, extra) {
    return 'card card--' + card.type + (SUIT_INFO[card.suit].red ? ' is-red' : ' is-black') + (extra ? ' ' + extra : '');
  }

  function cardInner(card, mini) {
    var suit = SUIT_INFO[card.suit];
    var rank = rankShort(card);
    var badge = mini
      ? '<span class="mini-value" aria-hidden="true">' + card.value + '</span>'
      : '<span class="card-type" aria-hidden="true">' + TYPE_LABEL[card.type] + ' · ' + card.value + '</span>';
    return '<span class="card-corner" aria-hidden="true"><span class="card-rank">' + rank +
      '</span><span class="card-suit">' + suit.symbol + '</span></span>' +
      '<span class="card-center" aria-hidden="true">' + suit.symbol + '</span>' + badge;
  }

  function roomCardAria(card) {
    var base = fullName(card) + ', ' + TYPE_LABEL[card.type] + ' de valor ' + card.value + '.';
    if (state.status !== 'playing') return base;
    if (card.type === 'monster') {
      return base + ' Púlsala para elegir cómo combatirla.';
    }
    if (card.type === 'weapon') {
      return base + (state.weapon ? ' Si la eliges, debes equiparla y descartar tu arma actual.' : ' Si la eliges, debes equiparla.');
    }
    if (state.potionsUsedThisTurn > 0) {
      return base + ' Ya has usado una poción este turno: esta se descartaría sin efecto.';
    }
    return base + ' Púlsala para beberla: recuperas hasta ' + card.value + ' de Salud, sin pasar de 20.';
  }

  function roomCardTitle(card) {
    if (card.type === 'monster') {
      return shortName(card) + ' · Monstruo ' + card.value + ' — a manos desnudas recibirías ' + card.value + ' de daño';
    }
    if (card.type === 'weapon') {
      return shortName(card) + ' · Arma ' + card.value + ' — al elegirla se equipa y se descarta el arma anterior';
    }
    if (state.potionsUsedThisTurn > 0) {
      return shortName(card) + ' · Poción ' + card.value + ' — ya usaste una poción este turno: se descartaría sin efecto';
    }
    return shortName(card) + ' · Poción ' + card.value + ' — cura hasta ' + card.value + ' de Salud (máximo 20)';
  }

  function pileBacks(count) {
    if (count <= 0) return '<span class="pile-empty" aria-hidden="true"></span>';
    var positions = {
      1: [[13, 8]],
      2: [[6, 14], [20, 2]],
      3: [[4, 16], [12, 9], [20, 2]]
    }[Math.min(3, count)];
    return positions.map(function (pos) {
      return '<span class="pile-back" style="left:' + pos[0] + '%;top:' + pos[1] + '%" aria-hidden="true"></span>';
    }).join('');
  }

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  function render() {
    if (!state) return;
    renderHud();
    renderMessage();
    renderRoom();
    renderPiles();
    renderWeapon();
    renderRoomHint();
    renderControls();
    renderLog();
    updateDocumentTitle();
    persist();
  }

  function showHealthDelta(diff) {
    if (!diff) return;
    els.healthDelta.textContent = diff > 0 ? '+' + diff : '−' + Math.abs(diff);
    els.healthDelta.classList.remove('show', 'is-heal', 'is-hurt');
    // Reinicia la animación.
    void els.healthDelta.offsetWidth;
    els.healthDelta.classList.add(diff > 0 ? 'is-heal' : 'is-hurt', 'show');
  }

  function renderHud() {
    els.healthValue.textContent = state.health;
    els.healthBar.setAttribute('aria-valuenow', String(state.health));
    var pct = Math.max(0, Math.min(100, (state.health / state.maxHealth) * 100));
    els.healthFill.style.width = pct + '%';
    els.healthBar.dataset.level = state.health <= 5 ? 'low' : state.health <= 10 ? 'mid' : 'ok';
    els.turnValue.textContent = state.turn;
    els.bestValue.textContent = best === null ? '—' : formatScore(best);

    if (typeof lastHealthShown === 'number' && state.health !== lastHealthShown) {
      showHealthDelta(state.health - lastHealthShown);
    }
    lastHealthShown = state.health;
  }

  function renderMessage() {
    var msg = state.lastMessage;
    if (!msg) {
      msg = { kind: 'info', text: 'Elige una carta de la Habitación.' };
    }
    els.messageBar.dataset.kind = msg.kind || 'info';
    els.messageText.textContent = msg.text;
    els.messageTurn.textContent = 'T' + state.turn;
  }

  function renderRoom() {
    var html = state.room.map(function (card, index) {
      var isNew = !lastRenderedRoomIds.has(card.id);
      var classes = cardBaseClass(card, 'room-card' + (isNew ? ' deal-in' : ''));
      var disabled = state.status === 'playing' ? '' : ' disabled';
      return '<button type="button" class="' + classes + '" data-card-id="' + card.id + '"' +
        ' style="--i:' + Math.min(index, 5) + '"' +
        ' aria-label="' + escapeHtml(roomCardAria(card)) + '"' +
        ' title="' + escapeHtml(roomCardTitle(card)) + '"' + disabled + '>' +
        cardInner(card, false) + '</button>';
    });
    for (var i = html.length; i < E.HAND_SIZE; i++) {
      html.push('<div class="card-slot" aria-hidden="true"></div>');
    }
    els.roomCards.innerHTML = html.join('');
    lastRenderedRoomIds = new Set(state.room.map(function (card) { return card.id; }));
  }

  function renderPiles() {
    var deckCount = state.deck.length;
    els.deckPile.innerHTML = pileBacks(deckCount);
    els.deckPile.setAttribute('aria-label', 'Mazmorra: ' + deckCount + ' ' + (deckCount === 1 ? 'carta' : 'cartas') + ' boca abajo');
    els.deckCount.textContent = deckCount;
    els.deckValue.textContent = deckCount;

    var discardCount = state.discard.length;
    els.discardPile.innerHTML = pileBacks(discardCount);
    els.discardPile.disabled = discardCount === 0;
    els.discardPile.setAttribute('aria-label', discardCount
      ? 'Ver las ' + discardCount + ' cartas descartadas'
      : 'Descartes: 0 cartas');
    els.discardPile.title = discardCount ? 'Ver el montón de descartes' : 'Aún no hay cartas descartadas';
    els.discardCount.textContent = discardCount;
    els.discardValue.textContent = discardCount;
  }

  function renderWeapon() {
    var weapon = state.weapon;
    if (weapon) {
      els.weaponSlot.innerHTML = '<div class="' + cardBaseClass(weapon, 'card--static') + '" role="img" aria-label="' +
        escapeHtml('Arma equipada: ' + fullName(weapon)) + '">' + cardInner(weapon, false) + '</div>';
      if (state.weaponSlain.length === 0) {
        els.weaponStatus.textContent = shortName(weapon) + ' · sin estrenar. Absorbe hasta ' + weapon.value +
          ' de daño y puede atacar a cualquier Monstruo.';
      } else {
        var last = state.weaponSlain[state.weaponSlain.length - 1];
        els.weaponStatus.textContent = shortName(weapon) + ' · último Monstruo abatido: ' + shortName(last) +
          ' (' + last.value + '). Su umbral actual es ≤ ' + last.value +
          ': solo puede atacar Monstruos de valor ≤ ' + last.value + '; a los demás, a manos desnudas.';
      }
    } else {
      els.weaponSlot.innerHTML = '<div class="card-placeholder" aria-hidden="true"><span>♦</span><small>Sin arma</small></div>';
      els.weaponStatus.textContent = 'Ninguna. Elige un ♦ de la Habitación para equiparla; recuerda que es vinculante.';
    }

    var slain = state.weaponSlain;
    els.slainCount.textContent = slain.length;
    els.slainCount.setAttribute('aria-label', slain.length + ' ' + (slain.length === 1 ? 'monstruo abatido' : 'monstruos abatidos'));
    if (slain.length === 0) {
      els.slainCards.innerHTML = '<span class="slain-empty">Aún no hay monstruos abatidos con esta arma.</span>';
    } else {
      els.slainCards.innerHTML = slain.map(function (card, index) {
        return '<div class="' + cardBaseClass(card, 'card--mini card--static') + '" style="--i:' + index + '" role="img" aria-label="' +
          escapeHtml(fullNameWithValue(card) + ', abatido por el arma') + '" title="' +
          escapeHtml(fullNameWithValue(card)) + '">' + cardInner(card, true) + '</div>';
      }).join('');
    }
  }

  function renderRoomHint() {
    if (state.status === 'won') {
      els.roomHint.textContent = '¡Mazmorra completada!';
      return;
    }
    if (state.status === 'dead') {
      els.roomHint.textContent = 'Has caído en la Mazmorra.';
      return;
    }
    var left = state.resolvesRequired - state.resolvedThisTurn;
    var text;
    if (state.room.length < E.HAND_SIZE && state.deck.length === 0) {
      text = left === 1
        ? 'Habitación final · queda 1 carta por resolver.'
        : 'Habitación final · quedan ' + left + ' cartas por resolver.';
    } else {
      text = left === 1
        ? 'Te queda 1 carta por resolver en esta Habitación.'
        : 'Te quedan ' + left + ' cartas por resolver en esta Habitación.';
    }
    if (state.potionsUsedThisTurn > 0) {
      text += ' Poción ya usada este turno.';
    }
    els.roomHint.textContent = text;
  }

  function renderControls() {
    var check = E.canAvoid(state);
    els.avoidBtn.disabled = !check.ok;
    els.avoidHint.textContent = check.message;
  }

  function renderLog() {
    var entries = state.log.slice().reverse();
    els.logList.innerHTML = entries.map(function (entry) {
      return '<li class="log-entry log-entry--' + entry.kind + '">' +
        '<span class="log-turn">T' + entry.turn + '</span>' +
        '<span class="log-text">' + escapeHtml(entry.text) + '</span></li>';
    }).join('');
    els.logCount.textContent = state.log.length + (state.log.length === 1 ? ' evento' : ' eventos');
  }

  function updateDocumentTitle() {
    if (state.status === 'playing') {
      document.title = 'Scoundrel · Turno ' + state.turn + ' · Salud ' + state.health;
    } else if (state.result) {
      document.title = 'Scoundrel · ' + (state.status === 'won' ? 'Victoria' : 'Derrota') + ' · Puntuación ' + formatScore(state.result.score);
    } else {
      document.title = 'Scoundrel · Fin de la partida';
    }
  }

  // -------------------------------------------------------------------------
  // Foco
  // -------------------------------------------------------------------------

  function focusFirstCard() {
    if (state.status !== 'playing') return;
    var first = els.roomCards.querySelector('button[data-card-id]');
    if (first) first.focus({ preventScroll: true });
  }

  function focusCard(cardId) {
    if (!cardId) return;
    var btn = els.roomCards.querySelector('button[data-card-id="' + cardId + '"]');
    if (btn) btn.focus({ preventScroll: true });
  }

  // -------------------------------------------------------------------------
  // Acciones de juego
  // -------------------------------------------------------------------------

  function flashError(message) {
    els.messageBar.dataset.kind = 'death';
    els.messageText.textContent = message || 'Esa jugada no es válida.';
  }

  function updateBest(score) {
    if (best === null || score > best) {
      best = score;
      writeBest(best);
      return true;
    }
    return false;
  }

  function afterAction() {
    var isRecord = false;
    if (state.status !== 'playing') {
      if (!state.result) state.result = E.getResult(state);
      var result = state.result;
      isRecord = updateBest(result.score);
      var banner = result.status === 'won'
        ? 'Partida terminada · ¡Victoria! Puntuación: ' + formatScore(result.score) + '. Pulsa «Nueva partida» o «Jugar otra vez» para empezar de nuevo.'
        : 'Partida terminada · Derrota. Puntuación: ' + formatScore(result.score) + '. Pulsa «Nueva partida» o «Jugar otra vez» para empezar de nuevo.';
      state.lastMessage = { kind: result.status === 'won' ? 'win' : 'death', text: banner };
    }
    render();
    if (state.status !== 'playing') {
      openEndDialog(isRecord);
    } else {
      focusFirstCard();
    }
  }

  function resolveAndAfter(cardId, mode) {
    var res = E.resolveCard(state, cardId, mode);
    if (!res.ok) {
      flashError(res.message || 'Esa jugada no es válida.');
      return res;
    }
    afterAction();
    return res;
  }

  function openCombat(cardId) {
    var preview = E.getCombatPreview(state, cardId);
    if (!preview) return;
    pendingCardId = cardId;
    var card = preview.card;
    var health = preview.health;

    els.combatTitle.textContent = 'Monstruo: ' + fullNameWithValue(card);
    els.combatIntro.textContent = 'Tu Salud es ' + health + '. ¿Cómo quieres enfrentarlo?';

    // Manos desnudas
    var bare = preview.bare;
    els.bareDetail.textContent = bare.damage + ' de daño. Salud: ' + health + ' → ' + bare.healthAfter + '.' +
      (bare.lethal ? ' Te dejaría a 0 de Salud: morirías.' : '');
    els.fightBare.classList.toggle('is-lethal', bare.lethal);
    els.fightBare.disabled = false;

    // Con arma
    var weapon = preview.weapon;
    els.fightWeapon.classList.remove('is-weapon-ok', 'is-lethal');
    if (!weapon) {
      els.fightWeaponTitle.textContent = 'Con tu arma';
      els.weaponDetail.textContent = 'No tienes ningún arma equipada.';
      els.fightWeapon.disabled = true;
    } else if (!weapon.allowed) {
      els.fightWeaponTitle.textContent = 'Con tu arma: ' + weapon.label;
      els.weaponDetail.textContent = 'Bloqueado: tu ' + weapon.label + ' ya abatió a un Monstruo de valor ' +
        weapon.limit + '; ahora solo puede usarse contra Monstruos de valor ≤ ' + weapon.limit + '.';
      els.fightWeapon.disabled = true;
    } else {
      els.fightWeaponTitle.textContent = 'Con tu arma: ' + weapon.label;
      var detail = weapon.damage === 0
        ? 'El arma absorbe todo el daño (' + card.value + ' − ' + weapon.value + ' ≤ 0). Salud: ' + health + ' → ' + weapon.healthAfter + '.'
        : card.value + ' − ' + weapon.value + ' = ' + weapon.damage + ' de daño. Salud: ' + health + ' → ' + weapon.healthAfter + '.';
      detail += ' Después el arma solo podrá atacar Monstruos de valor ≤ ' + weapon.newThreshold + '.';
      if (weapon.lethal) detail += ' Te dejaría a 0 de Salud: morirías.';
      els.weaponDetail.textContent = detail;
      els.fightWeapon.disabled = false;
      els.fightWeapon.classList.add('is-weapon-ok');
      els.fightWeapon.classList.toggle('is-lethal', weapon.lethal);
    }

    els.combatDialog.showModal();
  }

  function commitCombat(mode) {
    var cardId = pendingCardId;
    pendingCardId = null;
    if (els.combatDialog.open) els.combatDialog.close(mode);
    if (!cardId) return;
    resolveAndAfter(cardId, mode);
  }

  function startNewGame() {
    pendingCardId = null;
    closeAllDialogs();
    lastRenderedRoomIds = new Set();
    lastHealthShown = null;
    state = E.newGame({ rng: randomFloat });
    render();
    focusFirstCard();
  }

  function requestNewGame() {
    if (state && state.status === 'playing' && (state.stats.cardsResolved > 0 || state.turn > 1)) {
      els.confirmDialog.showModal();
    } else {
      startNewGame();
    }
  }

  function closeAllDialogs() {
    [els.combatDialog, els.rulesDialog, els.discardDialog, els.confirmDialog, els.endDialog].forEach(function (dialog) {
      if (dialog && dialog.open) dialog.close('dismiss');
    });
  }

  // -------------------------------------------------------------------------
  // Diálogo de fin de partida
  // -------------------------------------------------------------------------

  function openEndDialog(isRecord) {
    var result = state.result;
    if (!result) return;
    var won = result.status === 'won';

    els.endDialog.dataset.status = result.status;
    els.endKicker.textContent = won ? 'Victoria' : 'Derrota';
    els.endTitle.textContent = won
      ? (result.bonus > 0 ? '¡Has salido de la Mazmorra con bonus de poción!' : '¡Has salido de la Mazmorra!')
      : 'Has caído en la Mazmorra';
    els.endLead.textContent = won
      ? 'Has recorrido las 44 cartas de la Mazmorra y sigues en pie. Tu puntuación es tu Salud restante; si terminas con 20 de Salud y una poción como última carta, suma su valor.'
      : 'Tu Salud ha llegado a 0. La puntuación es tu Salud final menos el valor de todos los monstruos que quedaban en la Mazmorra y en la Habitación.';

    els.endScore.textContent = formatScore(result.score);
    els.endScore.classList.toggle('is-positive', result.score > 0);
    els.endScore.classList.toggle('is-negative', result.score < 0);
    els.recordBadge.hidden = !isRecord;

    var rows = '';
    if (won) {
      rows += '<div class="row"><span>Salud restante</span><span>' + result.health + '</span></div>';
      if (result.bonus > 0 && result.bonusCard) {
        rows += '<div class="row"><span>Bonus de poción final (' + escapeHtml(shortName(result.bonusCard) + ' = ' + result.bonusCard.value) +
          ')</span><span>+' + result.bonus + '</span></div>';
      }
      rows += '<div class="row row--total"><span>Puntuación final</span><span>' + formatScore(result.score) + '</span></div>';
    } else {
      rows += '<div class="row"><span>Salud final</span><span>' + result.health + '</span></div>';
      var count = result.remainingMonsters.length;
      var chips = count
        ? result.remainingMonsters.map(function (card) {
          var red = SUIT_INFO[card.suit].red;
          return '<span class="monster-chip ' + (red ? 'is-red' : 'is-black') + '">' +
            shortName(card) + '<small>' + card.value + '</small></span>';
        }).join('')
        : '<span class="muted">Ninguno</span>';
      rows += '<div class="row row--stack"><div><span>Monstruos restantes (' + count + ')</span>' +
        '<div class="monster-chips">' + chips + '</div></div>' +
        '<span>' + (count ? '−' + result.remainingSum : '0') + '</span></div>';
      rows += '<div class="row row--total"><span>Puntuación final</span><span>' + formatScore(result.score) + '</span></div>';
    }
    els.endBreakdown.innerHTML = rows;

    var stats = state.stats;
    var cells = [
      ['Turnos', stats.turnsPlayed],
      ['Monstruos combatidos', stats.monstersSlain],
      ['Salud perdida', stats.damageTaken],
      ['Habitaciones evitadas', stats.roomsAvoided]
    ];
    els.endStats.innerHTML = cells.map(function (cell) {
      return '<div><dt>' + cell[0] + '</dt><dd>' + cell[1] + '</dd></div>';
    }).join('');

    els.endDialog.showModal();
    els.endDialog.scrollTop = 0;
    els.endTitle.focus({ preventScroll: true });
  }

  function openRules() {
    els.rulesDialog.showModal();
    els.rulesDialog.scrollTop = 0;
    els.rulesTitle.focus({ preventScroll: true });
  }

  // -------------------------------------------------------------------------
  // Diálogo de descartes
  // -------------------------------------------------------------------------

  function openDiscardDialog() {
    if (!state.discard.length) return;
    els.discardSummary.textContent = state.discard.length +
      (state.discard.length === 1 ? ' carta descartada.' : ' cartas descartadas.') +
      ' En la mesa están boca abajo; aquí aparecen de la más reciente a la más antigua.';
    els.discardList.innerHTML = '<ul class="discard-grid">' + state.discard.slice().reverse().map(function (card) {
      return '<li class="discard-item"><div class="' + cardBaseClass(card, 'card--mini card--static') + '">' +
        cardInner(card, true) + '</div><span>' + escapeHtml(fullNameWithValue(card)) + '</span></li>';
    }).join('') + '</ul>';
    els.discardDialog.showModal();
    els.discardDialog.scrollTop = 0;
    els.discardTitle.focus({ preventScroll: true });
  }

  // -------------------------------------------------------------------------
  // Eventos
  // -------------------------------------------------------------------------

  function bindEvents() {
    // Tema claro / oscuro
    if (els.themeToggle) els.themeToggle.addEventListener('click', toggleTheme);

    // Cartas de la Habitación (delegación: las cartas se vuelven a dibujar).
    els.roomCards.addEventListener('click', function (event) {
      var target = event.target && event.target.closest ? event.target.closest('button[data-card-id]') : null;
      if (!target || target.disabled) return;
      if (state.status !== 'playing') return;
      var cardId = target.dataset.cardId;
      var card = state.room.find(function (c) { return c.id === cardId; });
      if (!card) return;
      if (card.type === 'monster') {
        openCombat(cardId);
      } else {
        resolveAndAfter(cardId);
      }
    });

    // Combate
    els.fightBare.addEventListener('click', function () { commitCombat('bare'); });
    els.fightWeapon.addEventListener('click', function () { commitCombat('weapon'); });
    els.combatCancel.addEventListener('click', function () { els.combatDialog.close('cancel'); });
    els.combatDialog.addEventListener('close', function () {
      if (pendingCardId) {
        var cardId = pendingCardId;
        pendingCardId = null;
        focusCard(cardId);
      }
    });

    // Evitar Habitación
    els.avoidBtn.addEventListener('click', function () {
      var res = E.avoidRoom(state);
      if (!res.ok) {
        flashError(res.message);
        return;
      }
      afterAction();
    });

    // Nueva partida
    els.newGameBtn.addEventListener('click', requestNewGame);
    els.confirmYes.addEventListener('click', function () {
      els.confirmDialog.close('yes');
      startNewGame();
    });
    els.confirmNo.addEventListener('click', function () {
      els.confirmDialog.close('no');
    });

    // Reglas
    els.rulesBtn.addEventListener('click', openRules);
    els.rulesBtn2.addEventListener('click', openRules);
    els.rulesClose.addEventListener('click', function () { els.rulesDialog.close('close'); });

    // Descartes
    els.discardPile.addEventListener('click', openDiscardDialog);
    els.discardClose.addEventListener('click', function () { els.discardDialog.close('close'); });

    // Fin de partida
    els.playAgainBtn.addEventListener('click', function () {
      els.endDialog.close('again');
      startNewGame();
    });
    els.endCloseBtn.addEventListener('click', function () {
      els.endDialog.close('board');
    });
    els.endDialog.addEventListener('close', function () {
      if (state && state.status !== 'playing') {
        els.newGameBtn.focus({ preventScroll: true });
      }
    });
  }

  // -------------------------------------------------------------------------
  // Inicio
  // -------------------------------------------------------------------------

  function init() {
    applyTheme(getTheme(), false);
    bindSystemTheme();
    bindEvents();
    var saved = loadSavedGame();
    state = saved || E.newGame({ rng: randomFloat });
    lastHealthShown = null;
    lastRenderedRoomIds = new Set();
    render();

    // Pequeña ayuda para depuración y pruebas automatizadas.
    window.__scoundrel = {
      engine: E,
      getState: function () { return state; },
      newGame: startNewGame,
      render: render,
      getTheme: getTheme,
      setTheme: function (theme) { applyTheme(theme, true); },
      playCard: function (cardId, mode) { return resolveAndAfter(cardId, mode); },
      avoid: function () {
        var res = E.avoidRoom(state);
        if (res.ok) afterAction();
        return res;
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
