import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HoldemGame,
  cardFromCode,
  cardCode,
  evaluate,
  compareHands,
  fullDeck,
  handTitle,
} from '../js/engine.js';

const c = (code) => cardFromCode(code);

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Собирает колоду так, чтобы карты пришли в нужном порядке (снимаются с конца). */
function rigDeck({ dealOrder, holes, board }) {
  const used = new Set([...Object.values(holes).flat(), ...board]);
  const rest = fullDeck().filter((x) => !used.has(x));
  const popOrder = [
    ...dealOrder.map((s) => holes[s][0]),
    ...dealOrder.map((s) => holes[s][1]),
    ...board,
  ];
  return [...rest, ...[...popOrder].reverse()];
}

/** Добавляет нужные карты борда в конец текущей колоды. */
function rigBoard(game, board) {
  game.deck = [...game.deck, ...[...board].reverse()];
}

test('evaluator: категории, кикеры и колесо', () => {
  const royal = evaluate([c('As'), c('Ks'), c('Qs'), c('Js'), c('Ts')]);
  assert.equal(royal.key, 'straight_flush');
  assert.equal(royal.title, 'Стрит-флеш до туза');

  const wheelFlush = evaluate([c('As'), c('2s'), c('3s'), c('4s'), c('5s')]);
  assert.equal(wheelFlush.key, 'straight_flush');
  assert.equal(wheelFlush.tiebreak[0], 3);

  const wheel = evaluate([c('As'), c('2h'), c('3d'), c('4c'), c('5s')]);
  const sixHigh = evaluate([c('2h'), c('3d'), c('4c'), c('5s'), c('6h')]);
  assert.equal(wheel.key, 'straight');
  assert.ok(compareHands(sixHigh, wheel) > 0);

  const quads = evaluate([c('7s'), c('7h'), c('7d'), c('7c'), c('2s'), c('3h'), c('Ad')]);
  assert.equal(quads.key, 'four_of_a_kind');
  assert.deepEqual(quads.tiebreak, [5, 12]);
  assert.equal(quads.best.length, 5);

  const full = evaluate([c('Ks'), c('Kh'), c('Kd'), c('2c'), c('2s'), c('Ad'), c('Qh')]);
  assert.equal(full.key, 'full_house');
  assert.equal(full.title, 'Фулл-хаус: короли и двойки');

  const flush = evaluate([c('As'), c('Js'), c('9s'), c('5s'), c('3s'), c('2h'), c('Kd')]);
  assert.equal(flush.key, 'flush');
  assert.equal(flush.title, 'Флеш до туза');

  const twoPair = evaluate([c('As'), c('Ah'), c('Ks'), c('Kh'), c('Qd'), c('2c'), c('3s')]);
  assert.equal(twoPair.key, 'two_pair');
  assert.deepEqual(twoPair.tiebreak, [12, 11, 10]);

  const pair = evaluate([c('9s'), c('9h'), c('Ad'), c('Kc'), c('7s'), c('2h'), c('3d')]);
  assert.equal(pair.key, 'pair');
  assert.deepEqual(pair.tiebreak, [7, 12, 11, 5]);

  const high = evaluate([c('As'), c('Kh'), c('Qd'), c('9c'), c('7s'), c('2h'), c('3d')]);
  assert.equal(high.key, 'high_card');
  assert.equal(high.title, 'Старшая карта — туз');

  // Кикер решает исход
  const pairA = evaluate([c('9s'), c('9h'), c('Ad'), c('Kc'), c('7s')]);
  const pairB = evaluate([c('9s'), c('9h'), c('Ad'), c('Qc'), c('7s')]);
  assert.ok(compareHands(pairA, pairB) > 0);
  assert.equal(compareHands(pairA, pairA), 0);

  // Флеш старше стрита, фулл-хаус старше флеша
  assert.ok(compareHands(flush, sixHigh) > 0);
  assert.ok(compareHands(full, flush) > 0);

  // Колесо в оценке 7 карт
  const boardWheel = evaluate([c('As'), c('2h'), c('3d'), c('4c'), c('5s'), c('Kh'), c('Qd')]);
  assert.equal(boardWheel.key, 'straight');
  assert.equal(boardWheel.tiebreak[0], 3);
  assert.equal(handTitle(4, [3]), 'Стрит до пятёрки');
});

test('хедз-ап: баттон = малый блайнд, порядок ходов до и после флопа', () => {
  const g = new HoldemGame({
    players: [
      { id: 'a', name: 'A', stack: 1000 },
      { id: 'b', name: 'B', stack: 1000 },
    ],
    smallBlind: 10,
    bigBlind: 20,
    button: 0,
    rng: mulberry32(1),
  });
  assert.equal(g.startHand(), true);
  assert.equal(g.button, 0);
  assert.equal(g.sbSeat, 0);
  assert.equal(g.bbSeat, 1);
  assert.equal(g.turn, 0, 'префлоп первым ходит малый блайнд');
  const la = g.legalActions(0);
  assert.equal(la.toCall, 10);
  assert.equal(la.canCall, true);
  assert.equal(la.canCheck, false);
  assert.equal(la.canRaise, true);
  assert.equal(la.minRaiseTo, 40);
  assert.equal(la.maxRaiseTo, 1000);

  g.act(0, { type: 'call' });
  assert.equal(g.turn, 1, 'BB получает опцию');
  g.act(1, { type: 'check' });
  assert.equal(g.stage, 'flop');
  assert.equal(g.community.length, 3);
  assert.equal(g.turn, 1, 'после флопа первым ходит BB');
  assert.equal(g.legalActions(1).canCheck, true);
  assert.equal(g.legalActions(1).minRaiseTo, 20);

  g.act(1, { type: 'check' });
  assert.equal(g.turn, 0);
  g.act(0, { type: 'check' });
  assert.equal(g.stage, 'turn');
  assert.equal(g.community.length, 4);
  assert.equal(g.turn, 1);
  g.act(1, { type: 'check' });
  g.act(0, { type: 'check' });
  assert.equal(g.stage, 'river');
  assert.equal(g.community.length, 5);
  assert.equal(g.turn, 1);
  g.act(1, { type: 'check' });
  g.act(0, { type: 'check' });
  assert.equal(g.stage, 'complete');
  assert.ok(g.results);
  assert.equal(g.players[0].stack + g.players[1].stack, 2000);
  assert.equal(g.results.pot, 40);
});

test('хедз-ап: BB рейзит после колла SB — слово возвращается SB', () => {
  const g = new HoldemGame({
    players: [
      { id: 'a', stack: 1000 },
      { id: 'b', stack: 1000 },
    ],
    smallBlind: 10,
    bigBlind: 20,
    button: 0,
    rng: mulberry32(2),
  });
  g.startHand();
  g.act(0, { type: 'call' });
  g.act(1, { type: 'raise', amount: 60 });
  assert.equal(g.turn, 0);
  assert.equal(g.currentBet, 60);
  assert.equal(g.legalActions(0).toCall, 40);
  g.act(0, { type: 'fold' });
  assert.equal(g.stage, 'complete');
  // SB успел уравнять до 20 и сбросил; BB забрал банк 80, из которых 60 — его же ставка.
  assert.equal(g.players[0].stack, 980);
  assert.equal(g.players[1].stack, 1020);
  assert.equal(g.results.winners[0].seat, 1);
  assert.equal(g.results.pot, 80);
});

test('3-макс: префлоп и постфлоп порядок ходов, фолд до флопа', () => {
  const g = new HoldemGame({
    players: [
      { id: 'a', stack: 1000 },
      { id: 'b', stack: 1000 },
      { id: 'c', stack: 1000 },
    ],
    button: 0,
    rng: mulberry32(3),
  });
  g.startHand();
  assert.equal(g.sbSeat, 1);
  assert.equal(g.bbSeat, 2);
  assert.equal(g.turn, 0, 'первым ходит баттон');
  g.act(0, { type: 'fold' });
  assert.equal(g.turn, 1);
  g.act(1, { type: 'fold' });
  assert.equal(g.stage, 'complete');
  assert.equal(g.players[2].stack, 1010, 'BB забирает 30, вложив 20');
  assert.equal(g.players[0].stack, 1000);
  assert.equal(g.players[1].stack, 990);
  assert.equal(g.results.pot, 30);
  assert.equal(g.results.reason, 'fold');

  // Новая раздача: баттон сдвигается
  assert.equal(g.startHand(), true);
  assert.equal(g.button, 1);
  assert.equal(g.sbSeat, 2);
  assert.equal(g.bbSeat, 0);
  assert.equal(g.turn, 1);
  g.act(1, { type: 'call' });
  g.act(2, { type: 'call' });
  g.act(0, { type: 'check' });
  assert.equal(g.stage, 'flop');
  assert.equal(g.turn, 2, 'первый после баттона');
});

test('полный рейз переоткрывает торги, короткий олл-ин — нет', () => {
  const g = new HoldemGame({
    players: [
      { id: 'a', stack: 1000 },
      { id: 'b', stack: 1000 },
      { id: 'c', stack: 55 },
    ],
    smallBlind: 10,
    bigBlind: 20,
    button: 0,
    rng: mulberry32(4),
  });
  g.startHand();
  assert.equal(g.turn, 0);
  g.act(0, { type: 'call' });
  g.act(1, { type: 'call' });
  assert.equal(g.turn, 2);
  g.act(2, { type: 'check' });
  assert.equal(g.stage, 'flop');
  assert.equal(g.turn, 1);
  assert.equal(g.totalPot(), 60);

  // B ставит 20, C идёт в олл-ин 35 (короткое повышение)
  g.act(1, { type: 'raise', amount: 20 });
  const lc = g.legalActions(2);
  assert.equal(lc.canRaise, true);
  assert.equal(lc.minRaiseTo, 35, 'минимум упирается в олл-ин');
  assert.equal(lc.maxRaiseTo, 35);
  g.act(2, { type: 'raise', amount: 35 });
  assert.equal(g.players[2].status, 'allin');
  assert.equal(g.currentBet, 35);
  assert.equal(g.minRaise, 20);

  assert.equal(g.turn, 0);
  const la = g.legalActions(0);
  assert.equal(la.canRaise, true, 'A ещё не действовал после ставки B');
  g.act(0, { type: 'call' });

  assert.equal(g.turn, 1);
  const lb = g.legalActions(1);
  assert.equal(lb.canCall, true);
  assert.equal(lb.callAmount, 15);
  assert.equal(lb.canRaise, false, 'короткий олл-ин не переоткрывает рейз для B');
  g.act(1, { type: 'call' });
  assert.equal(g.stage, 'turn');
  assert.equal(g.turn, 1);
  assert.equal(g.totalPot(), 165);
});

test('побочные банки и возврат невыкупленной ставки', () => {
  // Основной банк 300 забирает A (AA), побочный 200 — B (KK), C остаётся со 100.
  const g = new HoldemGame({
    players: [
      { id: 'a', stack: 100 },
      { id: 'b', stack: 200 },
      { id: 'c', stack: 300 },
    ],
    smallBlind: 10,
    bigBlind: 20,
    button: 0,
    rng: mulberry32(5),
  });
  const holes = { 0: [c('As'), c('Ah')], 1: [c('Ks'), c('Kh')], 2: [c('Qs'), c('Qh')] };
  const board = [c('2s'), c('7h'), c('9d'), c('3c'), c('4s')];
  g.startHand(rigDeck({ dealOrder: [1, 2, 0], holes, board }));
  g.players.forEach((p, i) => (p.hole = holes[i].slice()));
  g.act(0, { type: 'raise', amount: 100 });
  g.act(1, { type: 'raise', amount: 200 });
  assert.equal(g.turn, 2);
  g.act(2, { type: 'call' });
  assert.equal(g.stage, 'complete');
  assert.equal(g.community.length, 5);
  assert.equal(g.results.reason, 'showdown');
  assert.deepEqual(g.results.pots.map((p) => p.amount), [300, 200]);
  assert.equal(g.results.pots[0].winners[0].seat, 0);
  assert.equal(g.results.pots[1].winners[0].seat, 1);
  assert.equal(g.players[0].stack, 300);
  assert.equal(g.players[1].stack, 200);
  assert.equal(g.players[2].stack, 100);
  assert.equal(g.players.reduce((s, p) => s + p.stack, 0), 600);

  // Хедз-ап: A рейзит до 500, B идёт в олл-ин на 200. Лишние 300 возвращаются A.
  const h = new HoldemGame({
    players: [
      { id: 'a', stack: 1000 },
      { id: 'b', stack: 200 },
    ],
    smallBlind: 10,
    bigBlind: 20,
    button: 0,
    rng: mulberry32(6),
  });
  const holes2 = { 0: [c('Ks'), c('Kh')], 1: [c('As'), c('Ah')] };
  const board2 = [c('2s'), c('7h'), c('9d'), c('3c'), c('4s')];
  h.startHand(rigDeck({ dealOrder: [1, 0], holes: holes2, board: board2 }));
  h.players.forEach((p, i) => (p.hole = holes2[i].slice()));
  h.act(0, { type: 'raise', amount: 500 });
  h.act(1, { type: 'call' });
  assert.equal(h.stage, 'complete');
  assert.equal(h.results.pots.length, 2);
  assert.equal(h.players[1].stack, 400, 'AA забирает основной банк 400');
  assert.equal(h.players[0].stack, 800, 'A возвращаются 300 невыкупленных');
  assert.equal(h.players.reduce((s, p) => s + p.stack, 0), 1200);
});

test('деление банка при ничьей и нечётный чип', () => {
  // Борд играет всем: стрит A-2-3-4-5 на борде, у обоих одинаковые руки.
  const g = new HoldemGame({
    players: [
      { id: 'a', stack: 1000 },
      { id: 'b', stack: 1000 },
    ],
    smallBlind: 10,
    bigBlind: 20,
    button: 0,
    rng: mulberry32(7),
  });
  const holes = { 0: [c('Kd'), c('Qh')], 1: [c('Kc'), c('Jh')] };
  const board = [c('As'), c('2h'), c('3d'), c('4c'), c('5s')];
  g.startHand(rigDeck({ dealOrder: [1, 0], holes, board }));
  g.players.forEach((p, i) => (p.hole = holes[i].slice()));
  g.act(0, { type: 'call' });
  g.act(1, { type: 'check' });
  // Флоп, тёрн и ривер — чек-чек: банк 40 делится по 20.
  g.act(1, { type: 'check' });
  g.act(0, { type: 'check' });
  g.act(1, { type: 'check' });
  g.act(0, { type: 'check' });
  g.act(1, { type: 'check' });
  g.act(0, { type: 'check' });
  assert.equal(g.stage, 'complete');
  assert.equal(g.results.pot, 40);
  assert.equal(g.results.reason, 'showdown');
  assert.equal(g.players[0].stack, 1000);
  assert.equal(g.players[1].stack, 1000);

  // Нечётный банк: бет 21 / колл 21 при банке 40 => 82, банк 82/2 = 41 каждому.
  const h = new HoldemGame({
    players: [
      { id: 'a', stack: 1000 },
      { id: 'b', stack: 1000 },
    ],
    smallBlind: 10,
    bigBlind: 20,
    button: 0,
    rng: mulberry32(8),
  });
  const hHoles = { 0: [c('Kd'), c('Qh')], 1: [c('Kc'), c('Jh')] };
  const hBoard = [c('As'), c('2h'), c('3d'), c('4c'), c('5s')];
  h.startHand(rigDeck({ dealOrder: [1, 0], holes: hHoles, board: hBoard }));
  h.players.forEach((p, i) => (p.hole = hHoles[i].slice()));
  h.act(0, { type: 'call' });
  h.act(1, { type: 'check' });
  h.act(1, { type: 'raise', amount: 21 });
  h.act(0, { type: 'call' });
  h.act(1, { type: 'check' });
  h.act(0, { type: 'check' });
  h.act(1, { type: 'check' });
  h.act(0, { type: 'check' });
  assert.equal(h.results.pot, 82);
  assert.equal(h.players[0].stack, 1000);
  assert.equal(h.players[1].stack, 1000);
  assert.deepEqual(h.results.pots[0].winners.map((w) => w.amount).sort((a, b) => a - b), [41, 41]);

  // Нечётный банк 83: 3 бет 21, колл 21, но на терне один бет 1 и колл 1? Проще: банк 82 + 1 = 83.
  // Проверим распределение остатка вручную через боковой банк: A 100, B 100, C 51 (все в олл-ине).
  // A и B делят основной банк 153 => 77 и 76; первый после баттона (seat 1) получает лишний чип.
  const s = new HoldemGame({
    players: [
      { id: 'a', stack: 100 },
      { id: 'b', stack: 100 },
      { id: 'c', stack: 51 },
    ],
    smallBlind: 10,
    bigBlind: 20,
    button: 0,
    rng: mulberry32(9),
  });
  // A (btn) и B (SB) собирают одинаковый стрит K-high, C (BB) — младше.
  const sHoles = { 0: [c('Td'), c('9h')], 1: [c('Tc'), c('9d')], 2: [c('7c'), c('8d')] };
  const sBoard = [c('Ks'), c('Qd'), c('Jh'), c('2c'), c('3s')];
  s.startHand(rigDeck({ dealOrder: [1, 2, 0], holes: sHoles, board: sBoard }));
  s.players.forEach((p, i) => (p.hole = sHoles[i].slice()));
  s.act(0, { type: 'raise', amount: 100 });
  s.act(1, { type: 'call' });
  s.act(2, { type: 'call' });
  assert.equal(s.stage, 'complete');
  // Банк: основной 153 (51*3) + побочный 98 (49*2) = 251.
  // Итог: A и B делят оба банка: 153 => 76/77 (лишний чип — B, первый после баттона), 98 => 49/49.
  assert.equal(s.players[0].stack, 125);
  assert.equal(s.players[1].stack, 126);
  assert.equal(s.players[2].stack, 0);
  assert.equal(s.players.reduce((sum, p) => sum + p.stack, 0), 251);
});

test('олл-ин на блайндах и короткий стек', () => {
  const g = new HoldemGame({
    players: [
      { id: 'a', stack: 1000 },
      { id: 'b', stack: 10 },
      { id: 'c', stack: 15 },
    ],
    smallBlind: 10,
    bigBlind: 20,
    button: 0,
    rng: mulberry32(10),
  });
  g.startHand();
  // B (SB) поставил 10 и всё, C (BB) поставил 15 и всё. A должен уравнять полный ББ — 20.
  assert.equal(g.players[1].status, 'allin');
  assert.equal(g.players[2].status, 'allin');
  assert.equal(g.turn, 0);
  const legal = g.legalActions(0);
  assert.equal(legal.toCall, 20);
  assert.equal(legal.canCall, true);
  assert.equal(legal.canRaise, false, 'нельзя повышать, когда все остальные уже в олл-ине');
  g.act(0, { type: 'call' });
  assert.equal(g.stage, 'complete');
  assert.equal(g.community.length, 5);
  assert.equal(g.totalPot(), 45);
  assert.equal(g.players.reduce((s, p) => s + p.stack, 0), 1025);
});

test('случайные раздачи: инварианты, легальность ходов, сохранение фишек', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rng = mulberry32(seed * 7919);
    const n = 2 + (seed % 5);
    const players = Array.from({ length: n }, (_, i) => ({
      id: `p${i}`,
      name: `Игрок ${i}`,
      stack: 200 + Math.floor(rng() * 1800),
    }));
    const total = players.reduce((s, p) => s + p.stack, 0);
    const g = new HoldemGame({ players, smallBlind: 10, bigBlind: 20, button: seed % n, rng });

    for (let h = 0; h < 12; h++) {
      if (g.players.filter((p) => p.stack > 0).length < 2) break;
      const started = g.startHand();
      assert.equal(started, true);
      assert.equal(g.totalPot() + g.players.reduce((s, p) => s + p.stack, 0), total, 'баланс после раздачи карт');
      let guard = 0;
      while (g.isHandInProgress()) {
        assert.ok(guard++ < 500, 'раздача не зависает');
        assert.notEqual(g.turn, null);
        const seat = g.turn;
        const legal = g.legalActions(seat);
        assert.ok(legal, 'ходящий игрок имеет легальные действия');
        if (legal.canRaise) assert.ok(g._countActive() > 1, 'нельзя рейзить без соперников со стеком');

        const roll = rng();
        let action;
        if (roll < 0.12) action = { type: 'fold' };
        else if (legal.canRaise && roll < 0.36) {
          const span = legal.maxRaiseTo - legal.minRaiseTo;
          let amount = legal.minRaiseTo + Math.floor(rng() * (span + 1));
          if (rng() < 0.25) amount = legal.minRaiseTo;
          if (rng() < 0.15) amount = legal.maxRaiseTo;
          // Иногда короткий олл-ин, чтобы проверить нетривиальные ветки
          action = { type: 'raise', amount };
        } else if (legal.canCheck && rng() < 0.75) action = { type: 'check' };
        else if (legal.canCall) action = { type: 'call' };
        else action = { type: 'check' };

        if (action.type === 'raise') {
          assert.ok(action.amount >= legal.minRaiseTo && action.amount <= legal.maxRaiseTo);
        }
        g.act(seat, action);

        for (const p of g.players) {
          assert.ok(p.stack >= 0, 'стек не может быть отрицательным');
          assert.ok(p.bet >= 0);
          assert.ok(p.hole.length === 2 || p.status === 'out');
        }
        if (g.stage !== 'complete') {
          assert.equal(g.totalPot() + g.players.reduce((s, p) => s + p.stack, 0), total, 'фишки сохраняются в ходе раздачи');
        }
      }
      assert.equal(g.stage, 'complete');
      assert.ok(g.results);
      assert.equal(g.players.reduce((s, p) => s + p.stack, 0), total, 'фишки сохраняются после расчёта');
      assert.equal(g.totalPot(), g.results.pot);
      if (g.results.reason === 'showdown') {
        for (const p of g.players) {
          if (p.status === 'active' || p.status === 'allin') {
            assert.ok(p.revealed);
            assert.ok(p.handTitle);
          }
        }
      }
    }
  }
});
