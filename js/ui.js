/*
 * Zaton Poker — HTML-шаблоны интерфейса.
 * Чистые функции: получают данные и возвращают разметку. Никакого состояния.
 */
import { esc, avatarHTML, AVATAR_OPTIONS } from './avatars.js';
import { icon } from './icons.js';
import { formatChips, evaluate, RANKS, SUIT_SYMBOLS, cardRank, cardSuit } from './engine.js';

export { AVATAR_OPTIONS };

export function avatarSpan(member, size = 44) {
  return `<span class="avatar" style="--av:${size}px"><span class="avatar-pic">${avatarHTML(member)}</span></span>`;
}

// ─────────────────────────────── Карты ───────────────────────────────

export function cardHTML(card, size = 'board', isNew = false) {
  if (card === null || card === undefined) {
    return `<span class="card card-back card-${size}"></span>`;
  }
  const rank = RANKS[card % 13];
  const suit = cardSuit(card);
  const sym = SUIT_SYMBOLS[['s', 'h', 'd', 'c'][suit]] || '?';
  const red = suit === 1 || suit === 2;
  const isTen = rank === 'T';
  const label = isTen ? '10' : rank;
  return `<span class="card card-face card-${size}${red ? ' is-red' : ''}${isTen ? ' is-ten' : ''}${isNew ? ' is-new' : ''}">` +
    `<span class="c-corner"><b>${label}</b><i>${sym}</i></span><span class="c-pip">${sym}</span></span>`;
}

/** Короткая подсказка о руке героя: до флопа — нотация стартовой руки, после — комбинация. */
export function handHint(hole, community) {
  if (!Array.isArray(hole) || hole.length !== 2 || hole[0] === null || hole[1] === null) return '';
  if (Array.isArray(community) && community.length >= 3) {
    try {
      return evaluate([...hole, ...community]).title;
    } catch {
      return '';
    }
  }
  const [a, b] = hole.map(cardRank).sort((x, y) => y - x);
  const suited = cardSuit(hole[0]) === cardSuit(hole[1]);
  const notation = `${RANKS[a]}${RANKS[b]}${a === b ? '' : suited ? 's' : 'o'}`;
  const tail = a === b ? 'карманная пара' : suited ? 'одномастные' : 'разномастные';
  return `${notation} · ${tail}`;
}

// ─────────────────────────────── Места ───────────────────────────────

const RING = (cx, cy, r) =>
  `<svg class="ring" viewBox="0 0 ${cx * 2} ${cy * 2}" aria-hidden="true">` +
  `<circle class="ring-bg" cx="${cx}" cy="${cy}" r="${r}"/>` +
  `<circle class="ring-fg" cx="${cx}" cy="${cy}" r="${r}" pathLength="100"/></svg>`;

export function seatClasses({ member, player, slot, isTurn = false, isWinner = false }) {
  const cls = ['seat', slot === 0 ? 'seat-hero' : `seat-${slot}`];
  if (!member || !player) {
    cls.push('is-empty');
    return cls.join(' ');
  }
  if (isTurn) cls.push('is-turn');
  if (player.status === 'folded') cls.push('is-folded');
  if (player.status === 'out') cls.push('is-out');
  if (player.status === 'allin') cls.push('is-allin');
  if (isWinner) cls.push('is-winner');
  if (!member.isBot && member.connected === false) cls.push('is-offline');
  return cls.join(' ');
}

function pillFor(player, result) {
  const win = result?.winners?.find((w) => w.seat === player.seat && w.amount > 0);
  if (win) return `<span class="action-pill a-win">+${formatChips(win.amount)}</span>`;
  const la = player.lastAction;
  if (!la) return '';
  if (la.type === 'fold') return '<span class="action-pill a-fold">Фолд</span>';
  if (la.type === 'check') return '<span class="action-pill a-check">Чек</span>';
  if (la.type === 'call') {
    const text = la.allin ? 'Колл · олл-ин' : `Колл ${formatChips(la.amount)}`;
    return `<span class="action-pill a-call">${text}</span>`;
  }
  if (la.type === 'raise' || la.type === 'bet') {
    const text = la.allin
      ? `Олл-ин ${formatChips(la.amount)}`
      : `${la.type === 'bet' ? 'Бет' : 'Рейз'} ${formatChips(la.amount)}`;
    return `<span class="action-pill a-${la.type}">${text}</span>`;
  }
  return '';
}

export function opponentSeatHTML({ member, player, isButton = false, result = null }) {
  if (!member || !player) return '';
  const hole = Array.isArray(player.hole) ? player.hole : [];
  const showHand = hole.length > 0 && player.status !== 'folded' && player.status !== 'out';
  const hand = showHand
    ? `<div class="seat-hand">${cardHTML(hole[0], 'mini')}${cardHTML(hole[1], 'mini')}</div>`
    : '';
  const dealer = isButton ? '<span class="dealer-btn">D</span>' : '';
  return (
    `${hand}` +
    `<div class="avatar-ring">${RING(28, 28, 26.5)}${avatarSpan(member, 46)}${dealer}</div>` +
    `<div class="seat-plate"><span class="seat-name">${esc(member.name)}</span>` +
    `<span class="seat-stack">${formatChips(player.stack)}</span></div>` +
    pillFor(player, result)
  );
}

export function heroSeatHTML({ member, player, isButton = false, result = null }) {
  if (!member || !player) return '';
  const hole = Array.isArray(player.hole) ? player.hole : [];
  const cards = hole.length
    ? `<div class="hero-cards">${cardHTML(hole[0], 'hero')}${cardHTML(hole[1], 'hero')}</div>`
    : '';
  let note = '';
  let noteCls = '';
  const win = result?.winners?.find((w) => w.seat === player.seat && w.amount > 0);
  if (win) {
    note = `+${formatChips(win.amount)}`;
    noteCls = ' is-win';
  } else if (player.status === 'folded') {
    note = 'Фолд';
    noteCls = ' is-fold';
  } else if (player.status === 'allin') {
    note = 'Олл-ин';
  } else if (player.lastAction) {
    const la = player.lastAction;
    if (la.type === 'check') note = 'Чек';
    else if (la.type === 'call') note = `Колл ${formatChips(la.amount)}`;
    else if (la.type === 'raise' || la.type === 'bet') {
      note = `${la.type === 'bet' ? 'Бет' : 'Рейз'} ${formatChips(la.amount)}`;
    } else if (la.type === 'fold') {
      note = 'Фолд';
      noteCls = ' is-fold';
    }
  }
  const dealer = isButton ? '<span class="dealer-btn">D</span>' : '';
  return (
    `${cards}` +
    `<div class="hero-plate"><span class="hero-name">${esc(member.name)}</span>` +
    `<span class="hero-stack">${formatChips(player.stack)}</span>` +
    (note ? `<span class="hero-note${noteCls}">${note}</span>` : '') +
    `</div>` +
    `<div class="avatar-ring">${RING(32, 32, 30.2)}${avatarSpan(member, 52)}${dealer}</div>`
  );
}

// ─────────────────────────────── Центр стола ───────────────────────────────

export function potHTML(pot) {
  return `<span class="chip-ico chip-gold"></span>Банк <b>${formatChips(pot)}</b>`;
}

export function bannerHTML(game, members) {
  if (!game || game.stage !== 'complete' || !game.results) return { html: '', cls: '' };
  const r = game.results;
  const winners = Array.isArray(r.winners) ? r.winners : [];
  if (!winners.length) return { html: '', cls: '' };
  const nameOf = (seat) => members?.find((m) => m.seat === seat)?.name || `Игрок ${seat + 1}`;
  const heroSeat = game.viewerSeat;
  const heroWins = winners.some((w) => w.seat === heroSeat);
  let main;
  let sub = '';
  if (r.reason === 'fold') {
    main = `${nameOf(winners[0].seat)} забирает банк ${formatChips(winners[0].amount)}`;
    sub = 'Все соперники спасовали';
  } else if (winners.length === 1) {
    main = `${nameOf(winners[0].seat)} забирает ${formatChips(winners[0].amount)}`;
    sub = winners[0].handTitle || '';
  } else {
    const names = winners.map((w) => nameOf(w.seat)).join(' и ');
    main = `Банк делят: ${names}`;
    const titles = [...new Set(winners.map((w) => w.handTitle).filter(Boolean))];
    sub = titles.join(' · ');
  }
  return {
    html: `<div class="cb-msg"><b>${esc(main)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`,
    cls: `is-win${heroWins ? ' is-hero-win' : ''}`,
  };
}

// ─────────────────────────────── Главная ───────────────────────────────

export function profileCardHTML(profile) {
  return (
    `${avatarSpan(profile, 44)}` +
    `<span class="profile-text"><b>${esc(profile.name)}</b>` +
    `<small>${profile.tg ? 'Профиль из Telegram · изменить' : 'Профиль игрока · изменить'}</small></span>` +
    `<span class="profile-edit">${icon('edit', 18)}</span>`
  );
}

export function resumeHTML(session) {
  return (
    `<button class="resume-main" data-act="resume">` +
    `<span class="resume-ico">${icon('refresh', 18)}</span>` +
    `<span class="resume-text"><b>Стол ${esc(session.code)} ждёт вас</b><small>Вернуться в игру · место сохранено</small></span>` +
    `<span class="resume-go">${icon('arrowRight', 18)}</span></button>` +
    `<button class="resume-x" data-act="dismiss-resume" aria-label="Убрать">${icon('close', 16)}</button>`
  );
}

// ─────────────────────────────── Лобби ───────────────────────────────

export function lobbyHTML(room, link) {
  const members = Array.isArray(room.members) ? room.members : [];
  const me = room.you?.id;
  const isHost = !!room.you?.isHost;
  const max = room.maxPlayers || room.settings?.maxPlayers || 6;
  const humans = members.filter((m) => !m.isBot).length;
  const bots = members.filter((m) => m.isBot).length;

  const sorted = [...members].sort((a, b) => {
    if (a.id === me) return -1;
    if (b.id === me) return 1;
    return a.seat - b.seat;
  });

  const rows = sorted.map((m) => {
    const isMe = m.id === me;
    const sub = m.isHost
      ? 'Хозяин стола'
      : m.isBot
        ? `${m.role || 'Бот'} · бот`
        : isMe
          ? 'Это вы'
          : 'Готов к игре';
    const tags =
      (isMe ? '<span class="ls-tag you">Вы</span>' : '') +
      (m.isBot ? '<span class="ls-tag bot">Бот</span>' : '');
    const remove =
      isHost && m.isBot
        ? `<button class="ls-remove" data-act="remove-bot" data-id="${esc(m.id)}" aria-label="Убрать бота">${icon('close', 15)}</button>`
        : '';
    return (
      `<div class="lobby-seat${isMe ? ' is-me' : ''}">` +
      `<span class="ls-ava">${avatarSpan(m, 42)}${m.isHost ? `<span class="ls-crown">${icon('crown', 11)}</span>` : ''}</span>` +
      `<span class="ls-info"><span class="ls-name">${esc(m.name)}</span><span class="ls-sub">${esc(sub)}</span></span>` +
      `<span class="ls-right">${tags}${remove}</span></div>`
    );
  });

  for (let i = members.length; i < max; i++) {
    rows.push(
      `<div class="lobby-seat is-empty">` +
      `<span class="ls-empty-ava">${icon('plus', 16)}</span>` +
      `<span class="ls-info"><span class="ls-name">Свободное место</span>` +
      `<span class="ls-sub">${isHost ? 'Позовите друга или бота' : 'Ждём ещё игроков'}</span></span>` +
      (isHost ? `<span class="ls-right"><button class="ls-add" data-act="add-bot">${icon('bot', 15)} Бот</button></span>` : '') +
      `</div>`
    );
  }

  let cta;
  const hostName = members.find((m) => m.id === room.hostId)?.name || 'Хозяин';
  if (isHost) {
    const canStart = members.length >= 2;
    cta =
      `<button class="btn btn-primary btn-start" data-act="start-game"${canStart ? '' : ' disabled'}>${icon('spade', 18)} Начать игру</button>` +
      `<div class="lobby-note">${canStart
        ? 'Все готовы? Блайнды 10 / 20, у каждого по 2 000 фишек. До старта можно добавить ещё игроков и ботов.'
        : 'Нужно минимум 2 игрока — позовите друга по ссылке или добавьте бота.'}</div>`;
  } else {
    cta =
      `<div class="wait-box"><span class="spinner"></span><div><b>Ждём хозяина стола</b>` +
      `<small>${esc(hostName)} начнёт игру, как только все рассядутся. Место за вами уже закреплено.</small></div></div>`;
  }

  const sb = room.settings || {};
  return (
    `<div class="room-hero">` +
    `<div class="eyebrow">Код стола</div>` +
    `<div class="room-code-row"><div class="room-code">${esc(room.code)}</div>` +
    `<button class="copy-mini" data-act="copy-code" aria-label="Скопировать код">${icon('copy', 18)}</button></div>` +
    `<div class="room-meta">${icon('spade', 11)}<span>Блайнды ${formatChips(sb.smallBlind ?? 10)} / ${formatChips(sb.bigBlind ?? 20)}</span><i></i>` +
    `<span>Стек ${formatChips(sb.startStack ?? 2000)}</span><i></i><span>до ${max} игроков</span></div>` +
    `<div class="invite-row">` +
    `<button class="btn btn-primary btn-invite" data-act="copy-link">${icon('link', 17)} Скопировать ссылку</button>` +
    `<button class="btn btn-ghost btn-share" data-act="share">${icon('share', 17)} Поделиться</button>` +
    `</div>` +
    `<div class="invite-preview">${esc(link)}</div>` +
    `</div>` +
    `<div class="lobby-head"><span class="lobby-title">За столом</span>` +
    `<span class="lobby-count">${humans} ${plural(humans, 'игрок', 'игрока', 'игроков')}${bots ? ` · ${bots} ${plural(bots, 'бот', 'бота', 'ботов')}` : ''}</span></div>` +
    `<div class="lobby-seats">${rows.join('')}</div>` +
    `<div class="lobby-cta">${cta}</div>`
  );
}

export function plural(n, one, few, many) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

// ─────────────────────────────── Финал игры ───────────────────────────────

export function finishHTML(room) {
  const game = room.game;
  const members = room.members || [];
  const players = game?.players || [];
  const stackOf = (m) => players.find((p) => p.id === m.id)?.stack ?? m.stack ?? 0;
  const ranked = [...members].sort((a, b) => stackOf(b) - stackOf(a));
  const winner = members.find((m) => m.id === room.winnerId) || ranked[0];
  if (!winner) return '';
  const heroWon = winner.id === room.you?.id;
  const isHost = !!room.you?.isHost;

  const rows = ranked
    .map((m, i) => {
      const isMe = m.id === room.you?.id;
      return (
        `<div class="finish-row${isMe ? ' is-me' : ''}">` +
        `<span class="fr-place">${i + 1}</span>${avatarSpan(m, 28)}` +
        `<span class="fr-name">${esc(m.name)}${m.isBot ? ' · бот' : ''}${isMe ? ' · вы' : ''}</span>` +
        `<span class="fr-stack">${formatChips(stackOf(m))}</span></div>`
      );
    })
    .join('');

  const actions = isHost
    ? `<div class="finish-actions">` +
      `<button class="btn btn-primary" data-act="rematch">${icon('refresh', 18)} Реванш</button>` +
      `<div class="finish-actions-row">` +
      `<button class="btn btn-ghost" data-act="to-lobby">${icon('users', 17)} В лобби</button>` +
      `<button class="btn btn-ghost" data-act="exit-home">${icon('logout', 17)} На главную</button>` +
      `</div></div>`
    : `<div class="finish-actions">` +
      `<div class="finish-note"><span class="spinner"></span>Хозяин стола может запустить реванш</div>` +
      `<button class="btn btn-ghost" data-act="exit-home">${icon('logout', 17)} На главную</button>` +
      `</div>`;

  return (
    `<div class="finish">` +
    `<div class="finish-trophy${heroWon ? '' : ' is-loss'}">${icon(heroWon ? 'trophy' : 'spade', heroWon ? 32 : 28)}</div>` +
    `<div class="finish-title">${heroWon ? 'Победа за вами!' : 'Игра завершена'}</div>` +
    `<div class="finish-sub">${heroWon
      ? 'Вы собрали все фишки стола. Красивая партия — соперники оценят.'
      : 'Все фишки стола собрал один игрок. Сыграем ещё раз?'}</div>` +
    `<div class="finish-winner">${avatarSpan(winner, 38)}` +
    `<span><b>${esc(winner.name)}</b><small>Победитель · ${formatChips(stackOf(winner))} фишек</small></span></div>` +
    `<div class="finish-list">${rows}</div>` +
    actions +
    `</div>`
  );
}

export function rebuyHTML() {
  return (
    `<div class="finish">` +
    `<div class="finish-trophy is-loss">${icon('cards', 28)}</div>` +
    `<div class="finish-title">Фишки закончились</div>` +
    `<div class="finish-sub">Бывает! Возьмите новый стек за 2 000 и отыграйтесь — боты уже заждались реванша.</div>` +
    `<div class="finish-actions">` +
    `<button class="btn btn-primary" data-act="rebuy">${icon('refresh', 18)} Реванш · +2 000</button>` +
    `<button class="btn btn-ghost" data-act="exit-home">${icon('logout', 17)} В главное меню</button>` +
    `</div></div>`
  );
}

// ─────────────────────────────── Правила ───────────────────────────────

const COMBOS = [
  ['Стрит-флеш', 'Пять карт подряд одной масти. Старший — роял-флеш до туза.'],
  ['Каре', 'Четыре карты одного достоинства.'],
  ['Фулл-хаус', 'Тройка и пара — например, три дамы и две семёрки.'],
  ['Флеш', 'Пять карт одной масти, не подряд.'],
  ['Стрит', 'Пять карт подряд разных мастей. Туз может быть и старшим, и младшим.'],
  ['Тройка (сет)', 'Три карты одного достоинства.'],
  ['Две пары', 'Две разные пары.'],
  ['Пара', 'Две карты одного достоинства.'],
  ['Старшая карта', 'Если комбинации нет, сравнивают старшие карты по очереди.'],
];

export function rulesHTML() {
  return (
    `<div class="rules-lead">Техасский холдем — самый популярный вид покера. Цель проста: собрать сильнейшую комбинацию из пяти карт или заставить соперников сбросить карты до вскрытия.</div>` +
    `<div class="rules-section">Комбинации · от сильной к слабой</div>` +
    `<div class="rules-list">` +
    COMBOS.map(([name, desc], i) =>
      `<div class="rule-item"><span class="rule-rank">${i + 1}</span>` +
      `<span class="rule-text"><b>${name}</b><small>${desc}</small></span></div>`
    ).join('') +
    `</div>` +
    `<div class="rules-section">Как идёт раздача</div>` +
    `<ol class="rules-steps">` +
    `<li>Каждому раздают по <b>две закрытые карты</b>. Затем на стол выкладываются общие: <b>флоп</b> (3 карты), <b>тёрн</b> (1) и <b>ривер</b> (1).</li>` +
    `<li>Перед флопом и после каждой улицы идут торги. Доступны <b>чек</b>, <b>колл</b>, <b>рейз</b> или <b>фолд</b>.</li>` +
    `<li>На вскрытии комбинация собирается из любых <b>пяти из семи карт</b>: двух ваших и пяти общих.</li>` +
    `<li>На ход даётся <b>30 секунд</b>. Если время вышло, игра автоматически скажет «чек» или сбросит карты.</li>` +
    `</ol>` +
    `<div class="rules-section">За нашим столом</div>` +
    `<div class="rules-lead">Блайнды 10 / 20, стартовый стек 2 000, до 6 игроков. В онлайне хозяин стола добавляет ботов, пока есть свободные места. Если все люди выйдут из-за стола, игра встанет на паузу и продолжится, когда кто-нибудь вернётся. Один игрок забирает все фишки — и партия окончена.</div>`
  );
}
