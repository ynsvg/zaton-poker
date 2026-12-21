/*
 * Zaton Poker — боты и оценка силы руки.
 * Используется и в офлайн-тренировке (в браузере), и на сервере для онлайн-столов.
 */
import { evaluate, fullDeck, cardRank, cardSuit } from './engine.js';

export const BOT_PRESETS = [
  { key: 'fox', name: 'Мирон', avatar: 'fox', role: 'Хитрюга', aggression: 0.74, bluff: 0.15, tight: 0.92, sims: 120 },
  { key: 'panda', name: 'Соня', avatar: 'panda', role: 'Осторожная', aggression: 0.38, bluff: 0.05, tight: 1.1, sims: 120 },
  { key: 'owl', name: 'Тимур', avatar: 'owl', role: 'Математик', aggression: 0.52, bluff: 0.07, tight: 1.0, sims: 170 },
  { key: 'cat', name: 'Лера', avatar: 'cat', role: 'Лузовая', aggression: 0.64, bluff: 0.22, tight: 0.88, sims: 120 },
  { key: 'bear', name: 'Даник', avatar: 'bear', role: 'Колл-машина', aggression: 0.3, bluff: 0.04, tight: 0.84, sims: 120 },
  { key: 'wolf', name: 'Стас', avatar: 'wolf', role: 'Хищник', aggression: 0.84, bluff: 0.2, tight: 0.96, sims: 130 },
];

/**
 * Монте-Карло оценка эквити руки против `opponents` случайных рук.
 * @returns {number} 0..1 — ожидаемая доля банка.
 */
export function estimateEquity(hole, board, opponents, sims = 120, rng = Math.random) {
  if (!hole || hole.length !== 2 || opponents < 1) return 0;
  const known = new Set([...hole, ...board]);
  const available = fullDeck().filter((c) => !known.has(c));
  const missingBoard = 5 - board.length;
  const need = opponents * 2 + missingBoard;
  if (need > available.length) return 0;

  let equity = 0;
  const pool = new Array(available.length);
  for (let s = 0; s < sims; s++) {
    for (let i = 0; i < available.length; i++) pool[i] = available[i];
    // Частичная тасовка Фишера — только нужные `need` карт.
    for (let k = 0; k < need; k++) {
      const j = k + Math.floor(rng() * (pool.length - k));
      const tmp = pool[k];
      pool[k] = pool[j];
      pool[j] = tmp;
    }
    const fullBoard = board.slice();
    const boardStart = opponents * 2;
    for (let i = 0; i < missingBoard; i++) fullBoard.push(pool[boardStart + i]);

    const heroScore = evaluate([...hole, ...fullBoard]).score;
    let better = 0;
    let tied = 0;
    for (let o = 0; o < opponents; o++) {
      const oppScore = evaluate([pool[o * 2], pool[o * 2 + 1], ...fullBoard]).score;
      if (oppScore > heroScore) better++;
      else if (oppScore === heroScore) tied++;
    }
    if (better === 0) equity += 1 / (1 + tied);
  }
  return equity / sims;
}

/** Быстрая оценка стартовой руки до флопа (0..1), чтобы боты меньше зависели от дисперсии. */
export function preflopStrength(hole) {
  const [a, b] = hole.map(cardRank).sort((x, y) => y - x);
  const suited = cardSuit(hole[0]) === cardSuit(hole[1]);
  const gap = a - b;
  let s = (a + b) / 24; // базово от рангов
  if (a === b) s = 0.5 + a * 0.045;
  if (suited) s += 0.07;
  if (gap === 1) s += 0.05;
  else if (gap === 2) s += 0.025;
  if (a >= 10 && b >= 8) s += 0.08;
  if (gap > 4 && a < 12) s -= 0.08;
  return Math.max(0, Math.min(1, s));
}

/**
 * Выбрать действие бота. Возвращает легальное действие для game.act().
 */
export function chooseBotAction(game, seat, profile = BOT_PRESETS[0]) {
  const legal = game.legalActions(seat);
  if (!legal) return null;
  const p = game.players[seat];
  if (!p || p.hole.length !== 2) return legal.canCheck ? { type: 'check' } : { type: 'fold' };

  const opponents = game.players.filter((o) => o.seat !== seat && (o.status === 'active' || o.status === 'allin')).length;
  const board = game.community;
  const preflop = board.length === 0;
  const sims = preflop ? Math.min(profile.sims || 120, 130) : profile.sims || 120;
  const mc = estimateEquity(p.hole, board, Math.max(1, opponents), sims);
  // На префлопе слегка смешиваем Монте-Карло с оценкой стартовой руки — меньше шума.
  const eq = preflop ? mc * 0.72 + preflopStrength(p.hole) * 0.28 : mc;

  const pot = game.totalPot();
  const toCall = legal.toCall;
  const bigBlind = game.bigBlind;
  const stack = p.stack;
  const aggression = profile.aggression ?? 0.5;
  const bluff = profile.bluff ?? 0.1;
  const tight = profile.tight ?? 1;
  const rnd = Math.random();
  const rnd2 = Math.random();

  const raiseSize = (fraction) => {
    const base = pot + toCall;
    let raw = game.currentBet === 0
      ? fraction * base
      : game.currentBet + fraction * base;
    // Округляем до 5, чтобы ставки выглядели по-человечески.
    let target = Math.round(raw / 5) * 5;
    if (target < legal.minRaiseTo) target = legal.minRaiseTo;
    if (target > legal.maxRaiseTo) target = legal.maxRaiseTo;
    // Если до олл-ина осталось меньше 15% стека — пушим.
    if (legal.maxRaiseTo - target < Math.max(bigBlind, legal.maxRaiseTo * 0.08)) target = legal.maxRaiseTo;
    return Math.round(target);
  };

  const tryRaise = (fraction) => {
    if (!legal.canRaise) return null;
    return { type: 'raise', amount: raiseSize(fraction) };
  };

  // ── Без ставки: чек или бет ──────────────────────────────────────────────
  if (toCall === 0) {
    if (!legal.canRaise) return { type: 'check' };

    if (eq >= 0.8) {
      // Сильная рука: обычно ставим, иногда слоу-плеим
      if (rnd < 0.78 + aggression * 0.12) return tryRaise(0.6 + rnd2 * 0.3);
      return { type: 'check' };
    }
    if (eq >= 0.63) {
      if (rnd < 0.34 + aggression * 0.48) return tryRaise(0.45 + rnd2 * 0.2);
      return { type: 'check' };
    }
    if (eq >= 0.5) {
      if (rnd < aggression * 0.55) return tryRaise(0.35 + rnd2 * 0.2);
      return { type: 'check' };
    }
    // Блеф: чем меньше соперников, тем чаще имеет смысл
    const bluffChance = bluff * (opponents <= 1 ? 1 : opponents === 2 ? 0.55 : 0.25);
    if (rnd < bluffChance) return tryRaise(0.45 + rnd2 * 0.25);
    return { type: 'check' };
  }

  // ── Перед нами ставка ────────────────────────────────────────────────────
  const potOdds = toCall / (pot + toCall);
  const allInCall = toCall >= stack;
  const stackPressure = toCall / Math.max(1, stack);
  const callThreshold = potOdds * (0.88 + 0.14 * tight) + (tight - 1) * 0.03;
  const strongRaiseChance = Math.min(0.9, 0.42 + aggression * 0.45);
  const mediumRaiseChance = aggression * 0.32;

  // Очень сильная рука
  if (eq >= 0.82) {
    if (legal.canRaise && rnd < strongRaiseChance) return tryRaise(0.65 + rnd2 * 0.3);
    if (legal.canCall) return { type: 'call' };
    return { type: 'fold' };
  }

  // Сильная рука
  if (eq >= 0.66) {
    if (legal.canRaise && rnd < mediumRaiseChance + 0.18) return tryRaise(0.5 + rnd2 * 0.22);
    if (legal.canCall) return { type: 'call' };
    return { type: 'fold' };
  }

  // Большая ставка / олл-ин: меньше блефа и шире фолды
  if (allInCall) {
    if (legal.canRaise && eq > potOdds + 0.18 && rnd < aggression * 0.4) return tryRaise(0.8);
    if (eq >= Math.max(callThreshold, potOdds + 0.045)) return { type: 'call' };
    return { type: 'fold' };
  }

  // Средняя рука: колл по шансам банка, иногда блеф-рейз
  if (eq >= callThreshold) {
    if (legal.canRaise && rnd < bluff * 0.75 && toCall <= pot * 0.35 && eq >= potOdds + 0.08) {
      return tryRaise(0.55 + rnd2 * 0.15);
    }
    if (stackPressure > 0.42 && eq < callThreshold + 0.09) return { type: 'fold' };
    return { type: 'call' };
  }

  // Маргинальная рука: дёшево посмотреть флоп/карту
  if (eq >= potOdds * 0.72) {
    const cheap = toCall <= bigBlind * 1.5 || toCall <= pot * 0.12;
    if (cheap && rnd < 0.68) {
      if (legal.canRaise && rnd2 < bluff * 0.35) return tryRaise(0.5);
      return { type: 'call' };
    }
  }

  // Чистый блеф-рейз (редко)
  if (legal.canRaise && rnd < bluff * 0.22 && toCall <= pot * 0.3 && stackPressure < 0.2) {
    return tryRaise(0.6);
  }

  return { type: 'fold' };
}
