/*
 * Zaton Poker — точка входа приложения.
 * Связывает интерфейс, офлайн-игру с ботами, онлайн-комнаты и Telegram Mini App.
 */
import { formatChips } from './engine.js';
import { LocalGame } from './offline.js';
import { OnlineClient } from './online.js';
import { SoundEngine } from './audio.js';
import { icon, zMark } from './icons.js';
import { esc } from './avatars.js';
import * as UI from './ui.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const LS = {
  profile: 'zaton.profile.v1',
  session: 'zaton.session.v1',
  sound: 'zaton.sound.v1',
};

const REACTIONS = ['😂', '🔥', '😎', '😱', '👏', '🤝', '🍀', '💎', '🤔', '🃏', '🥳', '😤'];
const SESSION_TTL = 30 * 60 * 1000;

const state = {
  config: { online: false, botUsername: null, webappUrl: null, turnSeconds: 30 },
  tg: null,
  tgPhoto: null,
  profile: null,
  sound: null,
  soundOn: true,
  screen: 'home',
  mode: null, // null | offline | online
  room: null,
  local: null,
  client: null,
  conn: 'idle', // idle | connecting | reconnecting
  clockOffset: 0,
  turnMs: 30000,
  session: null,
  sheet: null,
  sheetCtx: null,
  editing: null,
  tray: null,
  pendingAction: null,
  reactionBarOpen: false,
  prevGameRef: null,
  prevSig: null,
  activeRing: null,
  suppressEvents: false,
  creating: false,
  joining: null,
  restartPending: false,
  reconnectAttempts: 0,
  createTimer: null,
  joinTimer: null,
  pendingTimer: null,
  reconnectTimer: null,
  heartbeatTimer: null,
  toasts: [],
};

// ─────────────────────────────── Утилиты ───────────────────────────────

function setHTML(el, html) {
  if (!el) return false;
  if (el._html === html) return false;
  el._html = html;
  el.innerHTML = html;
  return true;
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* приватный режим — просто не сохраняем */
  }
}

function makeId() {
  try {
    if (crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    /* ignore */
  }
  return `p-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

function normalizeCode(raw) {
  let s = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  s = s.replace(/^ROOM[_-]/, '');
  if (s.startsWith('ROOM') && s.length > 4) s = s.slice(4);
  return s.slice(0, 8);
}

function haptic(kind = 'light') {
  const hf = state.tg?.HapticFeedback;
  if (!hf) return;
  try {
    if (kind === 'success' || kind === 'warning' || kind === 'error') hf.notificationOccurred(kind);
    else hf.impactOccurred(kind);
  } catch {
    /* ignore */
  }
}

// ─────────────────────────────── Уведомления ───────────────────────────────

function pushToast(message, tone = '', ms = 2800) {
  const wrap = $('#toasts');
  if (!wrap || !message) return;
  const el = document.createElement('div');
  el.className = `toast${tone ? ` is-${tone}` : ''}`;
  el.textContent = message;
  wrap.appendChild(el);
  while (wrap.children.length > 3) wrap.firstElementChild.remove();
  const timer = setTimeout(() => {
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 240);
  }, ms);
  el._timer = timer;
}

const toast = pushToast;

// ─────────────────────────────── Загрузка ───────────────────────────────

function showBoot(text = 'Зажигаем огни клуба…') {
  const boot = $('#boot');
  const label = $('#boot-text');
  if (label) label.textContent = text;
  if (boot) boot.hidden = false;
}

function hideBoot() {
  const boot = $('#boot');
  if (boot) boot.hidden = true;
}

function hydrateStatic() {
  $$('[data-ico]').forEach((el) => {
    el.innerHTML = icon(el.dataset.ico, Number(el.dataset.size) || 20);
  });
  $$('[data-zmark]').forEach((el) => {
    el.innerHTML = zMark(Number(el.dataset.zmark) || 40);
  });
  const board = $('#board');
  if (board && board.children.length !== 5) {
    board.innerHTML = '<div class="board-slot"></div>'.repeat(5);
  }
}

// ─────────────────────────────── Telegram и профиль ───────────────────────────────

function initTelegram() {
  const tg = window.Telegram?.WebApp;
  if (!tg) return;
  state.tg = tg;
  try {
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.('#041a1c');
    tg.setBackgroundColor?.('#021012');
    tg.disableVerticalSwipes?.();
    tg.BackButton?.onClick(() => handleBack());
  } catch {
    /* ignore */
  }
}

function initProfile() {
  const tgUser = state.tg?.initDataUnsafe?.user || null;
  state.tgPhoto = tgUser?.photo_url || null;
  const tgName = tgUser ? [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').slice(0, 20) : '';

  let saved = loadJSON(LS.profile, null);
  if (!saved || !saved.id) {
    saved = {
      id: makeId(),
      name: tgName || `Игрок ${Math.floor(100 + Math.random() * 900)}`,
      avatar: 'hero',
      photo: state.tgPhoto,
      tg: !!tgUser,
    };
  } else if (tgUser) {
    saved.tg = true;
    if (/^Игрок \d+$/.test(saved.name || '') && tgName) saved.name = tgName;
    if ((!saved.avatar || saved.avatar === 'hero') && !saved.photo && state.tgPhoto) saved.photo = state.tgPhoto;
  }
  saved.name = String(saved.name || 'Игрок').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 20) || 'Игрок';
  saved.avatar = saved.avatar || 'hero';
  saved.photo = saved.photo || null;
  state.profile = saved;
  saveJSON(LS.profile, saved);
}

function publicProfile() {
  return {
    id: state.profile.id,
    name: state.profile.name,
    avatar: state.profile.avatar,
    photo: state.profile.photo || null,
  };
}

function handleBack() {
  if (state.sheet) {
    if (isSheetClosable(state.sheet)) closeSheet();
    return;
  }
  if (state.screen === 'lobby' || state.screen === 'game') requestExit();
}

function updateBackButton() {
  const bb = state.tg?.BackButton;
  if (!bb) return;
  try {
    const visible = !!state.sheet || state.screen !== 'home';
    if (visible) bb.show();
    else bb.hide();
  } catch {
    /* ignore */
  }
}

// ─────────────────────────────── Звук ───────────────────────────────

function renderSoundButtons() {
  $$('[data-sound-btn]').forEach((btn) => {
    btn.innerHTML = icon(state.soundOn ? 'sound' : 'mute', 20);
    btn.setAttribute('aria-label', state.soundOn ? 'Выключить звук' : 'Включить звук');
  });
}

function toggleSound() {
  state.soundOn = !state.soundOn;
  try {
    localStorage.setItem(LS.sound, state.soundOn ? '1' : '0');
  } catch {
    /* ignore */
  }
  state.sound?.setEnabled(state.soundOn);
  renderSoundButtons();
  if (state.sheet === 'menu') rerenderSheet();
  toast(state.soundOn ? 'Звук включён' : 'Звук выключен');
  haptic('light');
}

// ─────────────────────────────── Шторки ───────────────────────────────

function isSheetClosable(name) {
  return name !== 'finish' && name !== 'rebuy';
}

function sheetHead(title, eyebrow = '', closable = true) {
  return (
    `<div class="sheet-handle"></div>` +
    `<div class="sheet-head"><div>${eyebrow ? `<div class="eyebrow">${esc(eyebrow)}</div>` : ''}` +
    `<h2 class="sheet-title">${esc(title)}</h2></div>` +
    (closable ? `<button class="icon-btn sheet-close" data-act="close-sheet" aria-label="Закрыть">${icon('close', 18)}</button>` : '') +
    `</div>`
  );
}

function menuButton(act, ico, title, sub, right = '', danger = false) {
  return (
    `<button class="sheet-btn${danger ? ' is-danger' : ''}" data-act="${act}">` +
    `<span class="sb-ico">${icon(ico, 18)}</span>` +
    `<span class="sb-text"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>` +
    (right ? `<span class="sb-right">${right}</span>` : '') +
    `</button>`
  );
}

function buildSheetHTML(name, ctx = {}) {
  const room = state.room;
  const online = state.mode === 'online' && !!room;

  switch (name) {
    case 'menu': {
      const items = [];
      items.push(menuButton('close-sheet', 'arrowLeft', 'Продолжить игру', 'Вернуться за стол'));
      if (online) {
        items.push(menuButton('invite', 'users', 'Пригласить друзей', `Ссылка и код стола ${room.code}`, icon('chevronRight', 16)));
      }
      items.push(menuButton('rules', 'cards', 'Правила и комбинации', 'Покерные комбинации и порядок ходов', icon('chevronRight', 16)));
      items.push(menuButton('sound', state.soundOn ? 'sound' : 'mute', 'Звук', 'Звуки карт, фишек и победы', state.soundOn ? 'Вкл' : 'Выкл'));
      if (online && room.status === 'playing') {
        items.push(menuButton('exit-request', 'logout', 'Покинуть стол', 'Раздача продолжится без вас', '', true));
      } else if (online && room.status === 'lobby') {
        items.push(menuButton('exit-request', 'logout', 'Выйти из лобби', 'Освободить место за столом', '', true));
      } else if (state.mode === 'offline') {
        items.push(menuButton('exit-request', 'logout', 'Выйти в главное меню', 'Текущая игра будет потеряна', '', true));
      }
      const title = state.mode === 'offline' ? 'Тренировка' : online ? `Стол ${room.code}` : 'Меню';
      return sheetHead(title, 'Zaton Poker', true) + `<div class="sheet-body"><div class="sheet-list">${items.join('')}</div></div>`;
    }

    case 'rules':
      return sheetHead('Правила игры', 'Zaton Poker', true) + `<div class="sheet-body">${UI.rulesHTML()}</div>`;

    case 'invite': {
      if (!room?.code) return null;
      const link = inviteLink(room.code);
      const isTgLink = /^https:\/\/t\.me\//i.test(link);
      const hint = isTgLink
        ? 'Ссылка откроет Telegram и сразу запустит Zaton Poker за этим столом.'
        : 'Друзья могут зайти по ссылке или ввести код вручную. Чтобы ссылка открывала Telegram, укажите BOT_USERNAME и HTTPS-адрес в настройках сервера.';
      return (
        sheetHead('Пригласить друзей', 'Zaton Poker', true) +
        `<div class="sheet-body">` +
        `<div class="invite-code">${esc(room.code)}</div>` +
        `<div class="invite-link">${esc(link)}</div>` +
        `<div class="invite-actions">` +
        `<button class="btn btn-primary" data-act="copy-link">${icon('copy', 17)} Скопировать</button>` +
        `<button class="btn btn-ghost" data-act="share">${icon('share', 17)} Поделиться</button>` +
        `</div>` +
        `<div class="invite-hint">${esc(hint)}</div>` +
        `</div>`
      );
    }

    case 'profile': {
      const e = state.editing || { name: state.profile.name, avatar: state.profile.avatar };
      state.editing = e;
      const grid = UI.AVATAR_OPTIONS.map((o) => {
        const selected = o.key === e.avatar;
        return (
          `<button type="button" class="avatar-choice${selected ? ' is-selected' : ''}" data-act="pick-avatar" data-avatar="${o.key}" aria-pressed="${selected}">` +
          `${UI.avatarSpan({ avatar: o.key, name: '?' }, 46)}<span class="ac-label">${o.label}</span></button>`
        );
      }).join('');
      return (
        sheetHead('Профиль игрока', 'Как вас видят соперники', true) +
        `<form class="sheet-body" id="profile-form" autocomplete="off">` +
        `<div class="field"><label class="field-label" for="profile-name">Ваше имя</label>` +
        `<input class="text-input" id="profile-name" maxlength="20" placeholder="Имя за столом" value="${esc(e.name)}" autocomplete="off">` +
        `<div class="field-hint">До 20 символов. Имя увидят другие игроки за столом.</div></div>` +
        `<div class="field"><span class="field-label">Аватар</span>` +
        `<div class="avatar-grid">${grid}</div>` +
        `<div class="field-hint">${state.tg ? 'Персонаж заменяет фото из Telegram. «Игрок» вернёт ваше фото.' : 'Выберите персонажа или оставьте стандартный аватар.'}</div></div>` +
        `<button class="btn btn-primary sheet-cta" type="submit">${icon('check', 18)} Сохранить</button>` +
        `</form>`
      );
    }

    case 'join': {
      const code = normalizeCode(ctx.code || '');
      const error = ctx.error || '';
      return (
        sheetHead('Войти по коду', 'Zaton Poker', true) +
        `<form class="sheet-body" id="join-form" autocomplete="off">` +
        `<div class="field"><label class="field-label" for="join-code">Код стола</label>` +
        `<input class="code-input" id="join-code" name="code" maxlength="6" placeholder="КОД" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(code)}">` +
        `</div>` +
        `<div class="form-error" id="join-error">${esc(error)}</div>` +
        `<button class="btn btn-primary sheet-cta" type="submit">${icon('arrowRight', 18)} Занять место</button>` +
        `<div class="field-hint" style="text-align:center">Код из 4 символов показывает хозяин стола. Его можно скопировать из приглашения.</div>` +
        `</form>`
      );
    }

    case 'finish':
      if (!room || room.status !== 'finished') return null;
      return `<div class="sheet-handle"></div>${UI.finishHTML(room)}`;

    case 'rebuy':
      return `${`<div class="sheet-handle"></div>`}${UI.rebuyHTML()}`;

    case 'confirm-exit': {
      const kind = ctx.kind || 'offline';
      const map = {
        offline: {
          title: 'Выйти в меню?',
          text: 'Текущая раздача и стек в тренировке будут потеряны. Начать заново можно в любой момент.',
          confirm: 'Выйти',
        },
        lobby: {
          title: 'Покинуть лобби?',
          text: 'Вы освободите своё место за столом. Вернуться можно будет по новой ссылке или коду.',
          confirm: 'Покинуть лобби',
        },
        table: {
          title: 'Покинуть стол?',
          text: 'Раздача продолжится без вас — при необходимости карты сбросятся автоматически. Вернуться за стол можно по ссылке или из главного меню, пока игра идёт.',
          confirm: 'Покинуть стол',
        },
      };
      const info = map[kind] || map.offline;
      return (
        sheetHead(info.title, 'Подтверждение', true) +
        `<div class="sheet-body">` +
        `<div class="confirm-text">${esc(info.text)}</div>` +
        `<div class="confirm-actions">` +
        `<button class="btn btn-ghost" data-act="close-sheet">Остаться</button>` +
        `<button class="btn ${kind === 'table' ? 'btn-danger-soft' : 'btn-gold'}" data-act="confirm-exit">${esc(info.confirm)}</button>` +
        `</div>` +
        `</div>`
      );
    }

    default:
      return null;
  }
}

function openSheet(name, ctx = {}) {
  if (name === 'profile') state.editing = { name: state.profile.name, avatar: state.profile.avatar };
  const html = buildSheetHTML(name, ctx);
  if (html === null) return;
  state.sheet = name;
  state.sheetCtx = ctx;
  const sheet = $('#sheet');
  const backdrop = $('#sheet-backdrop');
  const wasHidden = sheet.hidden;
  sheet.innerHTML = html;
  sheet.hidden = false;
  backdrop.hidden = false;
  if (wasHidden) sheet.scrollTop = 0;
  state.reactionBarOpen = false;
  renderReactionBar();
  updateBackButton();
  if (name === 'join') {
    setTimeout(() => {
      const input = $('#join-code');
      if (input && state.sheet === 'join') input.focus();
    }, 260);
  }
}

function rerenderSheet() {
  if (!state.sheet) return;
  const html = buildSheetHTML(state.sheet, state.sheetCtx || {});
  if (html === null) {
    closeSheet();
    return;
  }
  const sheet = $('#sheet');
  const top = sheet.scrollTop;
  sheet.innerHTML = html;
  sheet.scrollTop = top;
}

function closeSheet() {
  if (!state.sheet) return;
  const name = state.sheet;
  state.sheet = null;
  state.sheetCtx = null;
  state.editing = null;
  const sheet = $('#sheet');
  sheet.hidden = true;
  sheet.innerHTML = '';
  $('#sheet-backdrop').hidden = true;
  try {
    if (document.activeElement && sheet.contains(document.activeElement)) document.activeElement.blur();
  } catch {
    /* ignore */
  }
  updateBackButton();
}

function pickAvatar(key) {
  if (!state.editing) return;
  state.editing.avatar = key;
  $$('#sheet .avatar-choice').forEach((btn) => {
    const selected = btn.dataset.avatar === key;
    btn.classList.toggle('is-selected', selected);
    btn.setAttribute('aria-pressed', String(selected));
  });
  haptic('light');
}

function saveProfile() {
  const input = $('#profile-name');
  const raw = String(input?.value || '').replace(/\s+/g, ' ').trim().slice(0, 20);
  const name = raw || state.profile.name || 'Игрок';
  const avatar = state.editing?.avatar || state.profile.avatar || 'hero';
  const photo = avatar === 'hero' ? state.tgPhoto || null : null;
  state.profile = { ...state.profile, name, avatar, photo, tg: !!state.tg };
  saveJSON(LS.profile, state.profile);
  if (state.mode === 'online' && state.room) {
    sendOnline({ type: 'update_profile', profile: { name, avatar, photo } });
  }
  if (state.mode === 'offline' && state.local) {
    state.local.updateHero({ name, avatar, photo });
  }
  closeSheet();
  renderHome();
  toast('Профиль сохранён', 'ok');
  haptic('light');
}

// ─────────────────────────────── Настройки и ссылки ───────────────────────────────

async function loadConfig() {
  try {
    const res = await fetch('/api/config', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data === 'object') state.config = { ...state.config, ...data };
    }
  } catch {
    /* офлайн-режим без сервера */
  }
  const secs = Number(state.config.turnSeconds);
  state.turnMs = Math.max(5000, (Number.isFinite(secs) && secs > 0 ? secs : 30) * 1000);
}

function inviteLink(code) {
  const c = state.config || {};
  if (c.botUsername && /^https:\/\//i.test(c.webappUrl || '')) {
    return `https://t.me/${c.botUsername}?startapp=${encodeURIComponent(code)}`;
  }
  return `${location.origin}/?room=${encodeURIComponent(code)}`;
}

async function copyText(text, okMessage = 'Скопировано') {
  let ok = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch {
    ok = false;
  }
  if (!ok) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      ok = document.execCommand('copy');
      ta.remove();
    } catch {
      ok = false;
    }
  }
  if (ok) {
    toast(okMessage, 'ok');
    haptic('light');
  } else {
    toast('Не удалось скопировать — выделите текст вручную', 'error');
  }
  return ok;
}

async function shareInvite(code) {
  const url = inviteLink(code);
  const text = `Залетай за стол Zaton Poker ♠ Код стола: ${code}`;
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'Zaton Poker', text, url });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  if (state.tg && /^https:\/\/t\.me\//i.test(url)) {
    try {
      state.tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
      return;
    } catch {
      /* fallback ниже */
    }
  }
  await copyText(`${text}\n${url}`, 'Ссылка скопирована — отправьте её друзьям');
}

// ─────────────────────────────── Сессия и экраны ───────────────────────────────

function saveSession(code) {
  if (!code) return;
  state.session = { code, at: Date.now() };
  saveJSON(LS.session, state.session);
}

function clearSession() {
  state.session = null;
  try {
    localStorage.removeItem(LS.session);
  } catch {
    /* ignore */
  }
}

function showScreen(name) {
  state.screen = name;
  for (const id of ['home', 'lobby', 'game']) {
    const el = $(`#screen-${id}`);
    if (el) el.classList.toggle('is-active', id === name);
  }
  if (name !== 'game') stopReactionBar();
  updateBackButton();
}

function renderHome() {
  const card = $('#profile-card');
  if (card) setHTML(card, UI.profileCardHTML(state.profile));
  const slot = $('#resume-slot');
  let hasResume = false;
  if (slot) {
    const s = state.session;
    const valid = s && s.code && Date.now() - (s.at || 0) < SESSION_TTL;
    hasResume = !!valid;
    setHTML(slot, valid ? `<div class="resume-card">${UI.resumeHTML(s)}</div>` : '');
  }
  const home = $('#screen-home');
  if (home) home.classList.toggle('has-resume', hasResume);
  renderSoundButtons();
}

// ─────────────────────────────── Онлайн: подключение ───────────────────────────────

function ensureClient() {
  if (state.client) return state.client;
  state.client = new OnlineClient({
    onMessage: handleServerMessage,
    onClose: handleSocketClosed,
  });
  return state.client;
}

async function connectClient() {
  const client = ensureClient();
  if (client.isOpen()) {
    state.conn = 'idle';
    return;
  }
  await client.connect();
  state.conn = 'idle';
  startHeartbeat();
}

function startHeartbeat() {
  stopHeartbeat();
  state.heartbeatTimer = setInterval(() => {
    if (state.client?.isOpen()) state.client.send({ type: 'ping' });
  }, 20000);
}

function stopHeartbeat() {
  clearInterval(state.heartbeatTimer);
  state.heartbeatTimer = null;
}

function resetOnline() {
  clearTimeout(state.reconnectTimer);
  clearTimeout(state.pendingTimer);
  clearTimeout(state.joinTimer);
  clearTimeout(state.createTimer);
  state.reconnectTimer = null;
  state.pendingTimer = null;
  state.joinTimer = null;
  state.createTimer = null;
  if (state.client) {
    state.client.close();
    state.client = null;
  }
  stopHeartbeat();
  state.room = null;
  state.mode = null;
  state.conn = 'idle';
  state.reconnectAttempts = 0;
  state.pendingAction = null;
  state.tray = null;
  state.restartPending = false;
  state.creating = false;
  state.joining = null;
  state.prevGameRef = null;
  hideConnBanner();
  hideBoot();
  stopReactionBar();
}

function sendOnline(payload) {
  if (state.mode !== 'online' || !state.client?.isOpen()) {
    toast('Нет связи с сервером. Подождите немного…', 'error');
    return false;
  }
  return state.client.send(payload);
}

// ─────────────────────────────── Онлайн: сообщения сервера ───────────────────────────────

function handleServerMessage(msg) {
  switch (msg.type) {
    case 'room': {
      const room = msg.room;
      if (!room) break;
      if (typeof room.now === 'number') state.clockOffset = room.now - Date.now();
      if (state.creating) {
        state.creating = false;
        clearTimeout(state.createTimer);
        hideBoot();
      }
      if (state.joining) {
        state.joining = null;
        clearTimeout(state.joinTimer);
        hideBoot();
      }
      if (state.conn === 'reconnecting') {
        state.suppressEvents = true;
      }
      state.conn = 'idle';
      state.reconnectAttempts = 0;
      onRoomUpdate(room);
      break;
    }

    case 'error': {
      const message = msg.message || 'Что-то пошло не так';
      if (state.joining) {
        const j = state.joining;
        state.joining = null;
        clearTimeout(state.joinTimer);
        hideBoot();
        resetOnline();
        if (j.fromResume) clearSession();
        showScreen('home');
        renderHome();
        if (j.fromLink) {
          clearDeepLinkParam();
          toast(message, 'error', 3400);
        } else if (j.fromResume) {
          toast(`Стол ${j.code} больше недоступен`, 'error', 3400);
        } else {
          openSheet('join', { code: j.code, error: message });
        }
        haptic('error');
        break;
      }
      if (state.creating) {
        state.creating = false;
        clearTimeout(state.createTimer);
        hideBoot();
      }
      if (state.conn === 'reconnecting' && state.mode === 'online') {
        clearTimeout(state.reconnectTimer);
        state.reconnectAttempts = 0;
        toast(message, 'error', 3400);
        resetOnline();
        clearSession();
        showScreen('home');
        renderHome();
        haptic('error');
        break;
      }
      if (state.pendingAction) {
        clearTimeout(state.pendingTimer);
        state.pendingAction = null;
        state.restartPending = false;
        if (state.screen === 'game') renderDock();
      }
      toast(message, 'error');
      haptic('error');
      break;
    }

    case 'reaction': {
      if (!msg.emoji) break;
      showReaction(msg.seat, msg.emoji);
      break;
    }

    case 'left':
    case 'pong':
    default:
      break;
  }
}

function onRoomUpdate(room) {
  const prevRoom = state.room;
  const prevScreen = state.screen;
  state.mode = 'online';
  state.room = room;
  clearTimeout(state.pendingTimer);
  state.pendingAction = null;
  saveSession(room.code);

  if (room.status === 'lobby') {
    state.prevGameRef = null;
    if (state.screen !== 'lobby') {
      if (state.sheet) closeSheet();
      showScreen('lobby');
    } else if (state.sheet && state.sheet !== 'rules' && state.sheet !== 'menu') {
      closeSheet();
    }
    renderLobby();
    if (state.restartPending && room.you?.isHost) {
      state.restartPending = false;
      if (room.members.length >= 2) {
        sendOnline({ type: 'start_game' });
      }
    }
    return;
  }

  // playing или finished
  const enteringGame = state.screen !== 'game';
  if (enteringGame) {
    state.tray = null;
    state.reactionBarOpen = false;
    state.suppressEvents = true;
    clearBoard();
    showScreen('game');
    if (state.sheet && !['rules', 'menu', 'confirm-exit'].includes(state.sheet)) closeSheet();
  }
  if (room.status === 'finished') {
    if (state.sheet !== 'finish') openSheet('finish');
    else if (prevRoom && prevRoom.status === 'finished') rerenderSheet();
  } else if (state.sheet === 'finish' || state.sheet === 'rebuy') {
    closeSheet();
  }
  renderGame();
  if (prevScreen !== 'game' && room.game) {
    // после входа в игру звук раздачи играем только в офлайне; в онлайне просто знакомимся со столом
  }
}

function handleSocketClosed() {
  if (state.mode !== 'online' || !state.room) {
    state.conn = 'idle';
    return;
  }
  state.conn = 'reconnecting';
  state.pendingAction = null;
  clearTimeout(state.pendingTimer);
  if (state.tray) {
    state.tray = null;
    if (state.screen === 'game') renderDock();
  }
  updateConnBanner(true, 'Связь потеряна. Переподключаемся…');
  scheduleReconnect();
}

function scheduleReconnect() {
  clearTimeout(state.reconnectTimer);
  const delay = Math.min(8000, 700 * Math.pow(1.6, state.reconnectAttempts || 0));
  state.reconnectAttempts = (state.reconnectAttempts || 0) + 1;
  state.reconnectTimer = setTimeout(attemptReconnect, delay);
}

async function attemptReconnect() {
  if (state.mode !== 'online' || !state.room) return;
  const code = state.room.code;
  try {
    await connectClient();
  } catch {
    if (state.mode === 'online' && state.room) {
      state.conn = 'reconnecting';
      scheduleReconnect();
    }
    return;
  }
  if (state.mode !== 'online' || !state.room) return;
  state.conn = 'reconnecting';
  state.client.send({ type: 'join_room', code, profile: publicProfile() });
}

function updateConnBanner(show, text) {
  const el = $('#conn-banner');
  if (!el) return;
  el.hidden = !show;
  if (show && text) {
    const t = $('#conn-text');
    if (t) t.textContent = text;
  }
}

// ─────────────────────────────── Онлайн: действия ───────────────────────────────

async function createRoom() {
  if (!state.config?.online) {
    toast('Онлайн-столы работают при запуске сервера: npm start', 'error', 3600);
    return;
  }
  if (state.creating) return;
  if (state.mode === 'offline') exitOffline();
  closeSheet();
  state.creating = true;
  showBoot('Накрываем стол и раскладываем фишки…');
  try {
    await connectClient();
  } catch (err) {
    state.creating = false;
    hideBoot();
    toast(err?.message || 'Не удалось подключиться к серверу', 'error', 3600);
    return;
  }
  state.client.send({ type: 'create_room', profile: publicProfile() });
  clearTimeout(state.createTimer);
  state.createTimer = setTimeout(() => {
    if (state.creating) {
      state.creating = false;
      hideBoot();
      toast('Сервер не отвечает. Попробуйте ещё раз.', 'error');
    }
  }, 8000);
}

async function enterRoom(rawCode, opts = {}) {
  const code = normalizeCode(rawCode);
  if (!code) return;
  if (!state.config?.online) {
    toast('Онлайн-столы работают при запуске сервера: npm start', 'error', 3600);
    if (opts.fromLink) clearDeepLinkParam();
    return;
  }
  if (state.joining) return;
  if (state.mode === 'offline') exitOffline();
  closeSheet();
  state.joining = { code, fromLink: !!opts.fromLink, fromResume: !!opts.fromResume };
  showBoot(`Подключаемся к столу ${code}…`);
  try {
    await connectClient();
  } catch (err) {
    const j = state.joining;
    state.joining = null;
    hideBoot();
    if (j) {
      resetOnline();
      if (j.fromResume) clearSession();
      showScreen('home');
      renderHome();
      if (j.fromLink) {
        clearDeepLinkParam();
        toast(err?.message || 'Сервер не отвечает', 'error', 3600);
      } else if (j.fromResume) {
        toast(err?.message || 'Сервер не отвечает', 'error', 3600);
      } else {
        openSheet('join', { code: j.code, error: 'Сервер не отвечает. Запустите его командой npm start.' });
      }
    }
    return;
  }
  if (!state.joining) return;
  state.client.send({ type: 'join_room', code, profile: publicProfile() });
  clearTimeout(state.joinTimer);
  state.joinTimer = setTimeout(() => {
    if (!state.joining) return;
    const j = state.joining;
    state.joining = null;
    resetOnline();
    if (j.fromResume) clearSession();
    showScreen('home');
    renderHome();
    if (j.fromLink || j.fromResume) {
      if (j.fromLink) clearDeepLinkParam();
      toast('Сервер не отвечает. Попробуйте ещё раз.', 'error');
    } else {
      openSheet('join', { code: j.code, error: 'Сервер не отвечает. Попробуйте ещё раз.' });
    }
  }, 8000);
}

function showHomeFromOnline() {
  resetOnline();
  showScreen('home');
  renderHome();
}

function leaveOnlineLobby() {
  if (state.client?.isOpen()) state.client.send({ type: 'leave_room' });
  clearSession();
  closeSheet();
  showHomeFromOnline();
}

function leaveOnlineTable() {
  // Место сохраняется: вернуться можно по ссылке или из главного меню.
  closeSheet();
  showHomeFromOnline();
}

function renderLobby() {
  const room = state.room;
  if (!room) return;
  const scroll = $('#lobby-scroll');
  if (!scroll) return;
  const top = scroll.scrollTop;
  setHTML(scroll, UI.lobbyHTML(room, inviteLink(room.code)));
  scroll.scrollTop = top;
}

// ─────────────────────────────── Офлайн-игра ───────────────────────────────

function exitOffline() {
  if (state.local) {
    state.local.destroy();
    state.local = null;
  }
  state.room = null;
  state.mode = null;
  state.tray = null;
  state.prevGameRef = null;
  state.suppressEvents = true;
  clearBoard();
  stopReactionBar();
}

function startOffline() {
  if (state.mode === 'online') resetOnline();
  closeSheet();
  clearBoard();
  state.mode = 'offline';
  state.room = null;
  state.tray = null;
  state.prevGameRef = null;
  state.reactionBarOpen = false;
  state.suppressEvents = false;
  state.turnMs = Math.max(10000, state.turnMs);
  showScreen('game');
  state.local = new LocalGame({
    hero: {
      id: state.profile.id,
      name: state.profile.name,
      avatar: state.profile.avatar,
      photo: state.profile.photo,
    },
    handDelayMs: 6500,
    turnSeconds: Math.round(state.turnMs / 1000),
    botMinMs: 800,
    botMaxMs: 1500,
    onUpdate: (snap) => onLocalUpdate(snap),
  });
  state.local.start();
}

function onLocalUpdate(snap) {
  if (state.mode !== 'offline') return;
  snap.now = Date.now();
  state.room = snap;
  state.clockOffset = 0;
  if (state.screen !== 'game') {
    state.suppressEvents = true;
    clearBoard();
    showScreen('game');
  }
  if (snap.awaitingRebuy) {
    if (state.sheet !== 'rebuy') openSheet('rebuy');
  } else if (state.sheet === 'rebuy') {
    closeSheet();
  }
  renderGame();
}

// ─────────────────────────────── Действия интерфейса ───────────────────────────────

function requestExit() {
  if (state.mode === 'offline') {
    openSheet('confirm-exit', { kind: 'offline' });
  } else if (state.mode === 'online' && state.room) {
    if (state.room.status === 'lobby') openSheet('confirm-exit', { kind: 'lobby' });
    else if (state.room.status === 'playing') openSheet('confirm-exit', { kind: 'table' });
    else exitToHome();
  } else {
    showScreen('home');
    renderHome();
  }
}

function confirmExit() {
  const kind = state.sheetCtx?.kind;
  if (kind === 'offline') {
    closeSheet();
    exitOffline();
    showScreen('home');
    renderHome();
  } else if (kind === 'lobby') {
    leaveOnlineLobby();
  } else if (kind === 'table') {
    leaveOnlineTable();
  }
}

function exitToHome() {
  if (state.mode === 'offline') {
    closeSheet();
    exitOffline();
    showScreen('home');
    renderHome();
  } else if (state.mode === 'online') {
    if (state.room?.status === 'lobby') leaveOnlineLobby();
    else leaveOnlineTable();
  } else {
    closeSheet();
    showScreen('home');
    renderHome();
  }
}

function handleAction(act, target) {
  switch (act) {
    case 'sound': toggleSound(); break;
    case 'profile': openSheet('profile'); haptic('light'); break;
    case 'create': createRoom(); haptic('light'); break;
    case 'join': openSheet('join', { code: '' }); haptic('light'); break;
    case 'offline': startOffline(); haptic('light'); break;
    case 'resume': if (state.session?.code) enterRoom(state.session.code, { fromResume: true }); break;
    case 'dismiss-resume': clearSession(); renderHome(); break;
    case 'close-sheet': closeSheet(); break;
    case 'backdrop-close': if (state.sheet && isSheetClosable(state.sheet)) closeSheet(); break;
    case 'invite': if (state.mode === 'online' && state.room?.code) openSheet('invite'); else openSheet('menu'); break;
    case 'rules': openSheet('rules'); break;
    case 'exit-request': requestExit(); break;
    case 'confirm-exit': confirmExit(); break;
    case 'pick-avatar': pickAvatar(target.dataset.avatar); break;
    case 'copy-code': if (state.room?.code) copyText(state.room.code, 'Код стола скопирован'); break;
    case 'copy-link': if (state.room?.code) copyText(inviteLink(state.room.code), 'Ссылка-приглашение скопирована'); break;
    case 'share': if (state.room?.code) shareInvite(state.room.code); break;
    case 'add-bot': sendOnline({ type: 'add_bot' }); haptic('light'); break;
    case 'remove-bot': sendOnline({ type: 'remove_bot', botId: target.dataset.id }); haptic('light'); break;
    case 'start-game': sendOnline({ type: 'start_game' }); haptic('medium'); break;
    case 'leave-lobby': requestExit(); break;
    case 'menu': if (state.screen === 'game') openSheet('menu'); haptic('light'); break;
    case 'reactions': toggleReactions(); break;
    case 'react': sendReaction(target.dataset.emoji); break;
    case 'fold': state.tray = null; renderDock(); sendAction({ type: 'fold' }); break;
    case 'check': state.tray = null; renderDock(); sendAction({ type: 'check' }); break;
    case 'call': state.tray = null; renderDock(); sendAction({ type: 'call' }); break;
    case 'raise': openTray(); break;
    case 'tray-quick': traySetValue(Number(target.dataset.value)); break;
    case 'tray-dec': trayStep(-1); break;
    case 'tray-inc': trayStep(1); break;
    case 'tray-cancel': state.tray = null; renderDock(); haptic('light'); break;
    case 'tray-confirm': {
      const tray = state.tray;
      if (!tray) break;
      const amount = tray.value;
      state.tray = null;
      renderDock();
      sendAction({ type: 'raise', amount });
      haptic('medium');
      break;
    }
    case 'rematch':
      if (sendOnline({ type: 'to_lobby' })) {
        state.restartPending = true;
        closeSheet();
        haptic('medium');
      }
      break;
    case 'to-lobby':
      if (sendOnline({ type: 'to_lobby' })) {
        closeSheet();
        haptic('light');
      }
      break;
    case 'exit-home': exitToHome(); break;
    case 'rebuy':
      if (state.local) {
        closeSheet();
        try {
          state.local.rebuy();
        } catch (err) {
          toast(err?.message || 'Не удалось начать новую раздачу', 'error');
        }
        haptic('medium');
      }
      break;
    default:
      break;
  }
}

function joinSubmit() {
  const input = $('#join-code');
  if (!input) return;
  const code = normalizeCode(input.value);
  if (code.length < 4) {
    const err = $('#join-error');
    if (err) err.textContent = 'Введите код из приглашения — обычно это 4 символа';
    try {
      input.focus();
    } catch {
      /* ignore */
    }
    haptic('error');
    return;
  }
  enterRoom(code, { fromLink: false });
}

// ─────────────────────────────── Слушатели ───────────────────────────────

function bindEvents() {
  document.addEventListener('click', (ev) => {
    const target = ev.target.closest('[data-act]');
    if (!target) return;
    if (target.disabled) return;
    ev.preventDefault();
    state.sound?.unlock();
    handleAction(target.dataset.act, target);
  });

  document.addEventListener('pointerdown', () => state.sound?.unlock(), { passive: true });

  document.addEventListener('submit', (ev) => {
    const form = ev.target;
    if (!form || !form.id) return;
    ev.preventDefault();
    if (form.id === 'join-form') joinSubmit();
    else if (form.id === 'profile-form') saveProfile();
  });

  document.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.id === 'join-code') {
      const clean = String(t.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      if (t.value !== clean) t.value = clean;
      const err = $('#join-error');
      if (err) err.textContent = '';
    } else if (t.id === 'raise-range' && state.tray) {
      const v = Number(t.value);
      if (Number.isFinite(v)) {
        state.tray.value = Math.min(state.tray.max, Math.max(state.tray.min, v));
        updateTrayDom();
      }
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.sheet && isSheetClosable(state.sheet)) closeSheet();
  });

  window.addEventListener('resize', () => {
    positionReactionBar();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      tick();
      if (state.mode === 'online' && state.room && state.conn !== 'reconnecting' && state.client && !state.client.isOpen()) {
        handleSocketClosed();
      }
    }
  });
}

// ─────────────────────────────── Запуск ───────────────────────────────
// ─────────────────────────────── Игровой стол: данные ───────────────────────────────

function buildView() {
  const room = state.room;
  const game = room?.game;
  if (!room || !game) return null;
  const viewerSeat = game.viewerSeat ?? room.you?.seat ?? 0;
  const memberBySeat = new Map();
  for (const m of room.members || []) memberBySeat.set(m.seat, m);
  const playerBySeat = new Map();
  for (const p of game.players || []) {
    if (memberBySeat.has(p.seat)) playerBySeat.set(p.seat, p);
  }
  const heroPlayer = playerBySeat.get(viewerSeat) || null;
  return { room, game, viewerSeat, memberBySeat, playerBySeat, heroPlayer };
}

function serverNow() {
  return Date.now() + state.clockOffset;
}

function turnLeftMs(room) {
  if (!room || room.status !== 'playing' || !room.turnDeadline) return 0;
  return Math.max(0, room.turnDeadline - serverNow());
}

function nextLeftMs(room) {
  if (!room || !room.nextHandAt) return 0;
  return Math.max(0, room.nextHandAt - serverNow());
}

function updateSeat(el, cls, html) {
  if (!el) return;
  if (el._cls !== cls) {
    el.className = cls;
    el._cls = cls;
  }
  setHTML(el, html);
}

function clearBoard() {
  const board = $('#board');
  if (board) {
    for (const slot of board.children) {
      slot.innerHTML = '';
      slot._html = '';
    }
  }
  const pot = $('#pot-pill');
  if (pot) {
    pot.innerHTML = '';
    pot._html = '';
    pot.className = 'pot-pill';
    pot._cls = 'pot-pill';
  }
  const banner = $('#center-banner');
  if (banner) {
    banner.innerHTML = '';
    banner._html = '';
    banner.className = 'center-banner';
    banner._cls = 'center-banner';
  }
  const bets = $('#bets-layer');
  if (bets) {
    bets.innerHTML = '';
    bets._html = '';
  }
  const dock = $('#dock');
  if (dock) {
    dock.innerHTML = '';
    dock._html = '';
  }
  const hero = $('#seat-hero');
  if (hero) {
    hero.innerHTML = '';
    hero._html = '';
    hero.className = 'seat seat-hero is-empty';
    hero._cls = 'seat seat-hero is-empty';
  }
  for (let s = 1; s <= 5; s++) {
    const el = $(`#seats-layer .seat-${s}`);
    if (!el) continue;
    const cls = `seat seat-${s} is-empty`;
    el.innerHTML = '';
    el._html = '';
    el.className = cls;
    el._cls = cls;
  }
  const fx = $('#fx-layer');
  if (fx) fx.innerHTML = '';
  state.prevSig = null;
  state.activeRing = null;
  state.tray = null;
}

// ─────────────────────────────── Игровой стол: рендер ───────────────────────────────

function renderTablePill(room) {
  const el = $('#table-pill');
  if (!el) return;
  const online = state.mode === 'online' && !!room.code;
  const html = online
    ? `<span class="pill-z">Z</span><span class="pill-text"><span class="pill-label">Стол </span><b>${esc(room.code)}</b></span><span class="pill-ico">${icon('users', 15)}</span>`
    : `<span class="pill-z">Z</span><span class="pill-text">Тренировка</span><span class="pill-ico">${icon('chevronRight', 15)}</span>`;
  setHTML(el, html);
}

function renderSeats(view) {
  const { game, viewerSeat, memberBySeat, playerBySeat } = view;
  const result = game.results;
  const inProgress = game.stage !== 'complete';
  const winnerSeats = new Set((result?.winners || []).filter((w) => w.amount > 0).map((w) => w.seat));
  const used = new Set();

  for (const [seat, member] of memberBySeat) {
    const slot = (seat - viewerSeat + 6) % 6;
    used.add(slot);
    const player = playerBySeat.get(seat) || null;
    const isTurn = inProgress && game.turn === seat;
    const isWinner = winnerSeats.has(seat);
    const isButton = game.button === seat;
    const cls = UI.seatClasses({ member, player, slot, isTurn, isWinner });
    const html =
      slot === 0
        ? UI.heroSeatHTML({ member, player, isButton, result })
        : UI.opponentSeatHTML({ member, player, isButton, result });
    const el = slot === 0 ? $('#seat-hero') : $(`#seats-layer .seat-${slot}`);
    updateSeat(el, cls, html);
  }

  for (let slot = 1; slot <= 5; slot++) {
    if (used.has(slot)) continue;
    updateSeat($(`#seats-layer .seat-${slot}`), `seat seat-${slot} is-empty`, '');
  }
  if (!used.has(0)) updateSeat($('#seat-hero'), 'seat seat-hero is-empty', '');
}

function renderBets(view) {
  const layer = $('#bets-layer');
  if (!layer) return;
  const { game, viewerSeat, memberBySeat, playerBySeat } = view;
  let html = '';
  if (game.stage !== 'complete') {
    for (const [seat] of memberBySeat) {
      const slot = (seat - viewerSeat + 6) % 6;
      if (slot === 0) continue;
      const p = playerBySeat.get(seat);
      if (!p || !(p.bet > 0) || p.status === 'folded' || p.status === 'out') continue;
      html += `<span class="bet-chip bet-slot-${slot}"><span class="chip-ico chip-gold"></span>${formatChips(p.bet)}</span>`;
    }
  }
  setHTML(layer, html);
}

function renderCenter(view) {
  const { game } = view;

  const pot = $('#pot-pill');
  if (pot) {
    const cls = `pot-pill${game.stage === 'complete' ? ' is-win' : ''}`;
    if (pot._cls !== cls) {
      pot.className = cls;
      pot._cls = cls;
    }
    setHTML(pot, game.pot > 0 ? UI.potHTML(game.pot) : '');
  }

  const board = $('#board');
  if (board) {
    for (let i = 0; i < 5; i++) {
      const slot = board.children[i];
      if (!slot) continue;
      const card = game.community[i];
      setHTML(slot, card === undefined || card === null ? '' : UI.cardHTML(card, 'board', true));
    }
  }

  const banner = $('#center-banner');
  if (banner) {
    const { html, cls } = UI.bannerHTML(game, view.room.members);
    const full = `center-banner${cls ? ` ${cls}` : ''}`;
    if (banner._cls !== full) {
      banner.className = full;
      banner._cls = full;
    }
    setHTML(banner, html);
  }
}

function renderGame() {
  const room = state.room;
  if (!room || !room.game) return;
  const view = buildView();
  if (!view) return;
  if (state.screen !== 'game') showScreen('game');
  processEvents(view);
  renderTablePill(room);
  renderSeats(view);
  renderBets(view);
  renderCenter(view);
  renderDock();
  tick();
}

// ─────────────────────────────── Док действий ───────────────────────────────

const GHOST_ACTIONS =
  `<div class="dock-actions is-ghost" aria-hidden="true">` +
  `<button class="act-btn act-fold" tabindex="-1"><b>Фолд</b></button>` +
  `<button class="act-btn act-check" tabindex="-1"><b>Чек</b></button>` +
  `<button class="act-btn act-raise" tabindex="-1"><b>Рейз</b></button>` +
  `</div>`;

function renderDock() {
  const dock = $('#dock');
  if (!dock) return;
  const view = buildView();
  if (!view) {
    state.tray = null;
    setHTML(dock, '');
    return;
  }

  const { room, game, viewerSeat, memberBySeat, heroPlayer } = view;
  const legal = game.turn === viewerSeat ? game.legal : null;
  const inProgress = game.stage !== 'complete';
  const isTurn = inProgress && game.turn === viewerSeat && !!legal;
  if (state.tray && !(isTurn && legal?.canRaise)) state.tray = null;

  let html = '';

  if (room.awaitingRebuy) {
    html =
      `<div class="dock-status">` +
      `<div class="ds-main"><span class="ds-dot gold"></span>Фишки закончились</div>` +
      `<span class="ds-hint">Возьмите реванш в окне</span>` +
      `</div>` +
      `<div class="dock-actions"><button class="act-btn act-confirm" data-act="rebuy"><b>Реванш</b><small>+2 000 фишек</small></button></div>`;
  } else if (!inProgress) {
    let main = 'Раздача завершена';
    const r = game.results;
    if (r?.winners?.length) {
      const heroWin = r.winners.find((w) => w.seat === viewerSeat);
      if (heroWin && heroWin.amount > 0) {
        main = `Вы забрали ${formatChips(heroWin.amount)}`;
      } else {
        const w = r.winners[0];
        const wm = memberBySeat.get(w.seat);
        main = `${wm?.name || 'Соперник'} забирает банк`;
      }
    }
    let hint = '';
    let waiting = false;
    if (room.status === 'finished') hint = 'Игра завершена';
    else if (room.paused) hint = 'Игра на паузе';
    else if (room.nextHandAt) {
      const secsNext = Math.max(0, Math.ceil(nextLeftMs(room) / 1000));
      if (secsNext > 0) {
        waiting = true;
        hint = `Дальше через <span data-next-left>${secsNext}</span> с`;
      } else hint = 'Готовим раздачу…';
    } else hint = 'Готовим раздачу…';
    html =
      `<div class="dock-status">` +
      `<div class="ds-main"><span class="ds-dot gold"></span>${esc(main)}</div>` +
      `<span class="ds-hint${waiting ? '' : ' is-muted'}">${waiting ? hint : esc(hint)}</span>` +
      `</div>` +
      GHOST_ACTIONS;
  } else if (isTurn && state.tray) {
    html = trayHTML(state.tray);
  } else if (isTurn) {
    const secs = Math.max(0, Math.ceil(turnLeftMs(room) / 1000));
    const hint = UI.handHint(heroPlayer?.hole, game.community);
    const callAllin = legal.callAmount >= legal.stack;
    const raiseLabel = legal.canRaise
      ? legal.minRaiseTo >= legal.maxRaiseTo
        ? 'Олл-ин'
        : legal.isBet
          ? 'Бет'
          : 'Рейз'
      : '';
    let raiseSub = '';
    if (legal.canRaise) {
      if (legal.minRaiseTo >= legal.maxRaiseTo) raiseSub = formatChips(legal.maxRaiseTo);
      else raiseSub = legal.isBet ? formatChips(legal.minRaiseTo) : `до ${formatChips(legal.minRaiseTo)}`;
    }
    let actions = `<button class="act-btn act-fold" data-act="fold"><b>Фолд</b></button>`;
    if (legal.canCheck) {
      actions += `<button class="act-btn act-check" data-act="check"><b>Чек</b></button>`;
    } else if (legal.canCall) {
      actions +=
        `<button class="act-btn act-call" data-act="call"><b>Колл</b>` +
        `<small>${formatChips(legal.callAmount)}${callAllin ? ' · олл-ин' : ''}</small></button>`;
    }
    if (legal.canRaise) {
      actions += `<button class="act-btn act-raise" data-act="raise"><b>${raiseLabel}</b><small>${raiseSub}</small></button>`;
    }
    html =
      `<div class="dock-status">` +
      `<div class="ds-main is-turn"><span class="ds-dot"></span>Ваш ход</div>` +
      `<span class="ds-timer" data-turn-left>${secs} с</span>` +
      (hint ? `<span class="ds-hint">${esc(hint)}</span>` : '') +
      `</div>` +
      `<div class="dock-actions">${actions}</div>`;
  } else {
    const secs = Math.max(0, Math.ceil(turnLeftMs(room) / 1000));
    const myStatus = heroPlayer?.status || 'active';
    const hint = UI.handHint(heroPlayer?.hole, game.community);
    let main;
    let showTimer = false;
    let hintText = hint;
    if (room.paused) {
      main = 'Игра на паузе';
      hintText = 'Ждём возвращения игроков…';
    } else if (game.turn === null || game.turn === undefined) {
      main = 'Раздача идёт';
    } else if (myStatus === 'folded') {
      main = 'Вы сбросили карты';
      hintText = 'Ждём завершения раздачи';
    } else if (myStatus === 'allin') {
      main = 'Вы в олл-ине';
      hintText = 'Раздача доигрывается…';
    } else if (myStatus === 'out') {
      main = 'Вне раздачи';
      hintText = 'Ждём следующую раздачу';
    } else {
      const turnMember = memberBySeat.get(game.turn);
      main = `Ход: ${turnMember?.name || 'соперник'}`;
      showTimer = true;
    }
    html =
      `<div class="dock-status">` +
      `<div class="ds-main${showTimer ? ' is-turn' : ''}">${showTimer ? '<span class="ds-dot"></span>' : ''}${esc(main)}</div>` +
      (showTimer ? `<span class="ds-timer" data-turn-left>${secs} с</span>` : '') +
      (hintText ? `<span class="ds-hint">${esc(hintText)}</span>` : '') +
      `</div>` +
      GHOST_ACTIONS;
  }

  const changed = setHTML(dock, html);
  positionReactionBar();
  return changed;
}

// ─────────────────────────────── Панель повышения ───────────────────────────────

function traySubText(tray) {
  if (tray.value >= tray.max || tray.isBet) return formatChips(tray.value);
  return `до ${formatChips(tray.value)}`;
}

function trayHTML(tray) {
  const isAllin = tray.value >= tray.max;
  const pct = tray.max > tray.min ? ((tray.value - tray.min) / (tray.max - tray.min)) * 100 : 100;
  const label = tray.isBet ? 'Ставка' : 'Рейз до';
  const quick = tray.quick
    .map(
      (q) =>
        `<button class="qbtn${q.value === tray.value ? ' is-active' : ''}" data-act="tray-quick" data-value="${q.value}">${esc(q.label)}</button>`
    )
    .join('');
  return (
    `<div class="raise-tray">` +
    `<div class="tray-top">` +
    `<div class="tray-label">${label}<b data-tray-value>${formatChips(tray.value)}</b></div>` +
    `<div class="tray-quick">${quick}</div>` +
    `</div>` +
    `<div class="tray-slider">` +
    `<button class="step-btn" data-act="tray-dec" aria-label="Уменьшить ставку"${tray.value <= tray.min ? ' disabled' : ''}>${icon('minus', 18)}</button>` +
    `<input type="range" id="raise-range" min="${tray.min}" max="${tray.max}" step="${tray.step}" value="${tray.value}" style="--pct:${pct.toFixed(1)}%" aria-label="Сумма ставки">` +
    `<button class="step-btn" data-act="tray-inc" aria-label="Увеличить ставку"${tray.value >= tray.max ? ' disabled' : ''}>${icon('plus', 18)}</button>` +
    `</div>` +
    `<div class="tray-btns">` +
    `<button class="act-btn act-cancel" data-act="tray-cancel"><b>Отмена</b></button>` +
    `<button class="act-btn act-confirm" data-act="tray-confirm"><b data-tray-cta>${isAllin ? 'Олл-ин' : tray.isBet ? 'Поставить' : 'Повысить'}</b>` +
    `<small data-tray-sub>${traySubText(tray)}</small></button>` +
    `</div>` +
    `</div>`
  );
}

function openTray() {
  const view = buildView();
  if (!view) return;
  const { game, viewerSeat } = view;
  const legal = game.turn === viewerSeat ? game.legal : null;
  if (!legal?.canRaise) return;
  const min = legal.minRaiseTo;
  const max = legal.maxRaiseTo;
  if (!(max > min)) return;

  const bb = game.bigBlind || 20;
  const step = Math.max(1, Math.min(100, Math.round(bb / 2) || 10));
  const round = (v) => {
    const snapped = min + Math.round((v - min) / step) * step;
    return Math.max(min, Math.min(max, snapped));
  };
  const potAfterCall = legal.pot + legal.toCall;
  const target = (frac) => round(legal.currentBet + potAfterCall * frac);

  const quick = [];
  const seen = new Set();
  for (const q of [
    { label: 'Мин', value: min },
    { label: '½ банка', value: target(0.5) },
    { label: 'Банк', value: target(1) },
  ]) {
    const v = Math.max(min, Math.min(max, q.value));
    if (seen.has(v)) continue;
    seen.add(v);
    quick.push({ label: q.label, value: v });
  }
  if (!seen.has(max)) quick.push({ label: 'Олл-ин', value: max });

  let value = target(1);
  if (value <= min && max > min) value = max > target(0.5) ? target(0.5) : max;

  state.tray = {
    min,
    max,
    value,
    step,
    isBet: !!legal.isBet,
    quick,
    currentBet: legal.currentBet,
    toCall: legal.toCall,
    pot: legal.pot,
  };
  state.sound?.click();
  haptic('light');
  renderDock();
}

function traySetValue(v, withSound = false) {
  const tray = state.tray;
  if (!tray || !Number.isFinite(v)) return;
  let next = Math.max(tray.min, Math.min(tray.max, v));
  if (next !== tray.max) {
    next = tray.min + Math.round((next - tray.min) / tray.step) * tray.step;
    next = Math.max(tray.min, Math.min(tray.max, next));
  }
  const changed = next !== tray.value;
  tray.value = next;
  updateTrayDom();
  if (withSound && changed) state.sound?.click();
}

function trayStep(dir) {
  const tray = state.tray;
  if (!tray) return;
  let next;
  if (dir > 0) {
    if (tray.value >= tray.max) return;
    next = tray.min + (Math.floor((tray.value - tray.min) / tray.step + 1e-9) + 1) * tray.step;
    if (next > tray.max) next = tray.max;
  } else {
    if (tray.value <= tray.min) return;
    next = tray.min + Math.floor((tray.value - tray.min - 1e-9) / tray.step) * tray.step;
    if (next < tray.min) next = tray.min;
  }
  traySetValue(next, true);
  haptic('light');
}

function updateTrayDom() {
  const tray = state.tray;
  if (!tray) return;
  const isAllin = tray.value >= tray.max;
  const range = $('#raise-range');
  if (range) {
    if (Number(range.value) !== tray.value) range.value = String(tray.value);
    const pct = tray.max > tray.min ? ((tray.value - tray.min) / (tray.max - tray.min)) * 100 : 100;
    range.style.setProperty('--pct', `${pct.toFixed(1)}%`);
  }
  const valEl = $('#dock [data-tray-value]');
  if (valEl) valEl.textContent = formatChips(tray.value);
  const cta = $('#dock [data-tray-cta]');
  if (cta) cta.textContent = isAllin ? 'Олл-ин' : tray.isBet ? 'Поставить' : 'Повысить';
  const sub = $('#dock [data-tray-sub]');
  if (sub) sub.textContent = traySubText(tray);
  $$('#dock .qbtn').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.value) === tray.value));
  const dec = $('#dock [data-act="tray-dec"]');
  const inc = $('#dock [data-act="tray-inc"]');
  if (dec) dec.disabled = tray.value <= tray.min;
  if (inc) inc.disabled = tray.value >= tray.max;
}

// ─────────────────────────────── Отправка хода ───────────────────────────────

function sendAction(action) {
  if (!action) return;
  state.tray = null;
  if (state.mode === 'offline') {
    if (!state.local) return;
    try {
      state.local.act(action);
      haptic('light');
    } catch (err) {
      toast(err?.message || 'Этот ход сейчас недоступен', 'error');
      haptic('error');
      renderDock();
    }
    return;
  }
  if (!sendOnline({ type: 'action', action })) {
    if (state.screen === 'game') renderDock();
    return;
  }
  // Блокируем кнопки, пока сервер не подтвердит ход, — защита от двойного нажатия.
  clearTimeout(state.pendingTimer);
  state.pendingAction = action;
  const actions = $('#dock .dock-actions');
  if (actions) actions.classList.add('is-busy');
  state.pendingTimer = setTimeout(() => {
    if (!state.pendingAction) return;
    state.pendingAction = null;
    if (state.screen === 'game') renderDock();
  }, 2600);
}

// ─────────────────────────────── Таймеры ───────────────────────────────

function tick() {
  const room = state.room;
  const game = room?.game;

  // Активное кольцо хода
  let activeRing = null;
  if (
    room &&
    game &&
    state.screen === 'game' &&
    game.stage !== 'complete' &&
    game.turn !== null &&
    game.turn !== undefined
  ) {
    const viewerSeat = game.viewerSeat ?? room.you?.seat ?? 0;
    const slot = (game.turn - viewerSeat + 6) % 6;
    const seatEl = slot === 0 ? $('#seat-hero') : $(`#seats-layer .seat-${slot}`);
    activeRing = seatEl?.querySelector('.ring-fg') || null;
  }

  if (state.activeRing && state.activeRing !== activeRing) {
    state.activeRing.style.strokeDashoffset = '100';
    state.activeRing.classList.remove('is-low');
  }
  state.activeRing = activeRing;

  if (activeRing && room && game) {
    const left = turnLeftMs(room);
    const frac = Math.max(0, Math.min(1, left / state.turnMs));
    activeRing.style.strokeDashoffset = (100 - frac * 100).toFixed(2);
    activeRing.classList.toggle('is-low', frac > 0 && frac <= 0.25);
  }

  // Секунды на таймере хода
  if (state.screen !== 'game') return;
  const turnSecs = room && game && game.stage !== 'complete' && room.turnDeadline
    ? Math.max(0, Math.ceil(turnLeftMs(room) / 1000))
    : 0;
  $$('#screen-game [data-turn-left]').forEach((el) => {
    const txt = `${turnSecs} с`;
    if (el._txt !== txt) {
      el.textContent = txt;
      el._txt = txt;
    }
    el.classList.toggle('is-low', turnSecs <= 5);
  });

  // Секунды до следующей раздачи
  const nextSecs = room?.nextHandAt ? Math.max(0, Math.ceil(nextLeftMs(room) / 1000)) : 0;
  $$('#screen-game [data-next-left]').forEach((el) => {
    const txt = String(nextSecs);
    if (el._txt !== txt) {
      el.textContent = txt;
      el._txt = txt;
    }
  });
}

// ─────────────────────────────── События раздачи: звук, вибро, конфетти ───────────────────────────────

function processEvents(view) {
  const { game, viewerSeat } = view;
  const sig = {
    handNo: game.handNo,
    logLen: Array.isArray(game.log) ? game.log.length : 0,
    communityLen: Array.isArray(game.community) ? game.community.length : 0,
    turn: game.turn ?? null,
    stage: game.stage,
  };
  const prev = state.prevSig;
  state.prevSig = sig;

  if (state.suppressEvents || !prev) {
    state.suppressEvents = false;
    return;
  }

  if (sig.handNo !== prev.handNo) {
    state.sound?.deal();
    haptic('light');
    return;
  }

  if (sig.communityLen > prev.communityLen) state.sound?.card();

  if (sig.logLen > prev.logLen && Array.isArray(game.log)) {
    const fresh = game.log.slice(prev.logLen);
    let played = false;
    for (const e of fresh) {
      if (!e || e.type !== 'action') continue;
      const t = e.action?.type;
      if (t === 'fold') {
        state.sound?.fold();
        played = true;
      } else if (t === 'check') {
        state.sound?.check();
        played = true;
      } else if (t === 'call' || t === 'bet' || t === 'raise') {
        state.sound?.chip();
        played = true;
      }
    }
    if (played) haptic('light');
  }

  if (sig.stage === 'complete' && prev.stage !== 'complete') {
    const winners = game.results?.winners || [];
    const heroWon = winners.some((w) => w.seat === viewerSeat && w.amount > 0);
    if (heroWon) {
      state.sound?.win();
      haptic('success');
      spawnConfetti();
    } else {
      state.sound?.alert();
    }
    return;
  }

  if (sig.turn !== prev.turn && sig.turn === viewerSeat && sig.stage !== 'complete') {
    state.sound?.turn();
    haptic('medium');
  }
}

function spawnConfetti() {
  const layer = $('#fx-layer');
  if (!layer) return;
  const colors = ['#63f0d4', '#f2cd7f', '#ffe9b8', '#ffa27a', '#7fd8ff', '#ffffff', '#2bc7b0'];
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 34; i++) {
    const p = document.createElement('span');
    p.className = 'confetti';
    const angle = Math.random() * Math.PI * 2;
    const dist = 80 + Math.random() * 190;
    p.style.setProperty('--dx', `${Math.round(Math.cos(angle) * dist)}px`);
    p.style.setProperty('--dy', `${Math.round(Math.sin(angle) * dist * 0.75 - 70)}px`);
    p.style.setProperty('--rot', `${Math.round(Math.random() * 720 - 360)}deg`);
    p.style.setProperty('--clr', colors[i % colors.length]);
    p.style.setProperty('--dur', `${(1.15 + Math.random() * 0.7).toFixed(2)}s`);
    p.style.setProperty('--delay', `${(Math.random() * 0.12).toFixed(2)}s`);
    frag.appendChild(p);
  }
  layer.appendChild(frag);
  setTimeout(() => {
    $$('.confetti', layer).forEach((el) => el.remove());
  }, 2800);
}

// ─────────────────────────────── Реакции ───────────────────────────────

function positionReactionBar() {
  const bar = $('#reaction-bar');
  const dock = $('#dock');
  if (!bar || !dock || bar.hidden) return;
  bar.style.bottom = `${dock.offsetHeight + 8}px`;
}

function renderReactionBar() {
  const bar = $('#reaction-bar');
  const btn = $('#reaction-toggle');
  if (!bar) return;
  const open = !!state.reactionBarOpen && state.screen === 'game';
  if (btn) btn.classList.toggle('is-on', open);
  bar.hidden = !open;
  if (!open) return;
  const html = REACTIONS.map(
    (e) => `<button class="react-btn" data-act="react" data-emoji="${e}" aria-label="Реакция ${e}">${e}</button>`
  ).join('');
  if (bar._html !== html) {
    bar._html = html;
    bar.innerHTML = html;
  }
  positionReactionBar();
}

function toggleReactions() {
  if (state.screen !== 'game') return;
  state.reactionBarOpen = !state.reactionBarOpen;
  renderReactionBar();
  haptic('light');
}

function stopReactionBar() {
  if (!state.reactionBarOpen) {
    const bar = $('#reaction-bar');
    if (bar) bar.hidden = true;
    const btn = $('#reaction-toggle');
    if (btn) btn.classList.remove('is-on');
    return;
  }
  state.reactionBarOpen = false;
  renderReactionBar();
}

function showReaction(seat, emoji) {
  const layer = $('#fx-layer');
  if (!layer || !emoji) return;
  const view = buildView();
  const viewerSeat = view?.viewerSeat ?? 0;
  const slot = ((Number(seat) || 0) - viewerSeat + 6) % 6;
  const seatEl = slot === 0 ? $('#seat-hero') : $(`#seats-layer .seat-${slot}`);
  const lr = layer.getBoundingClientRect();
  const sr = seatEl ? seatEl.getBoundingClientRect() : null;
  let x = lr.width / 2;
  let y = lr.height * 0.62;
  if (sr && sr.width > 0) {
    x = sr.left - lr.left + sr.width / 2;
    y = slot === 0 ? sr.top - lr.top - 4 : sr.top - lr.top + 6;
  }
  x = Math.max(28, Math.min(lr.width - 28, x));
  y = Math.max(40, y);
  const el = document.createElement('span');
  el.className = 'reaction-float';
  el.textContent = emoji;
  el.style.left = `${Math.round(x)}px`;
  el.style.top = `${Math.round(y)}px`;
  el.style.setProperty('--tilt', `${Math.round(Math.random() * 24 - 12)}deg`);
  layer.appendChild(el);
  setTimeout(() => el.remove(), 2900);
  state.sound?.click();
}

function sendReaction(emoji) {
  if (!emoji) return;
  state.reactionBarOpen = false;
  renderReactionBar();
  haptic('light');
  if (state.mode === 'offline') {
    const seat = state.room?.game?.viewerSeat ?? 0;
    showReaction(seat, emoji);
  } else if (state.mode === 'online') {
    sendOnline({ type: 'reaction', emoji });
  }
}

// ─────────────────────────────── Глубокие ссылки ───────────────────────────────

function readTgStartParam() {
  const sources = [location.hash.replace(/^#/, ''), location.search.replace(/^\?/, '')];
  for (const src of sources) {
    if (!src) continue;
    try {
      const p = new URLSearchParams(src);
      const v = p.get('tgWebAppStartParam');
      if (v) {
        const m = /room[_-]?([A-Za-z0-9]+)/.exec(v);
        return m ? m[1] : v;
      }
    } catch {
      /* ignore */
    }
  }
  return '';
}

function clearDeepLinkParam() {
  try {
    const url = new URL(location.href);
    url.searchParams.delete('room');
    url.searchParams.delete('demo');
    url.searchParams.delete('offline');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch {
    /* ignore */
  }
}

// ─────────────────────────────── Запуск приложения ───────────────────────────────

/**
 * Ждём официальный скрипт Telegram WebApp. Внутри Telegram (по параметрам в URL)
 * готовы подождать подольше, в обычном браузере — совсем чуть-чуть.
 */
function waitForTelegram(maxMs = 1500) {
  if (window.Telegram?.WebApp) return Promise.resolve();
  const inTg = /tgWebApp(Data|Platform|StartParam|Version|ThemeParams)/.test(location.hash + location.search);
  const limit = inTg ? Math.max(maxMs, 5000) : 350;
  return new Promise((resolve) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (window.Telegram?.WebApp || Date.now() - started >= limit) {
        clearInterval(timer);
        resolve();
      }
    }, 40);
  });
}

async function init() {
  hydrateStatic();
  initProfile();

  try {
    state.soundOn = localStorage.getItem(LS.sound) !== '0';
  } catch {
    state.soundOn = true;
  }
  state.sound = new SoundEngine(state.soundOn);

  const sess = loadJSON(LS.session, null);
  if (sess && sess.code && Date.now() - (sess.at || 0) < SESSION_TTL) state.session = sess;
  else if (sess) clearSession();

  renderHome();
  showScreen('home');
  bindEvents();
  setInterval(tick, 200);

  // Конфиг сервера и Telegram WebApp грузим параллельно; экран уже работает.
  await Promise.all([loadConfig(), waitForTelegram()]);

  initTelegram();
  if (state.tg) {
    const before = `${state.profile.name}|${state.profile.photo || ''}|${state.profile.tg ? 1 : 0}`;
    initProfile();
    if (`${state.profile.name}|${state.profile.photo || ''}|${state.profile.tg ? 1 : 0}` !== before) renderHome();
  }

  const params = new URLSearchParams(location.search);
  const startParam = state.tg?.initDataUnsafe?.start_param || readTgStartParam();
  const wantsDemo = params.get('demo') === '1' || params.get('offline') === '1';
  if (wantsDemo) {
    clearDeepLinkParam();
    startOffline();
  } else {
    const rawRoom = params.get('room') || startParam || '';
    const code = normalizeCode(rawRoom);
    if (code.length >= 4) {
      if (params.get('room')) clearDeepLinkParam();
      if (state.config.online) {
        enterRoom(code, { fromLink: true });
      } else {
        toast('Онлайн-столы работают при запуске сервера: npm start', 'error', 3600);
      }
    }
  }

  hideBoot();
  document.body.classList.add('is-ready');
}

init().catch((err) => {
  console.error('[Zaton Poker] init error:', err);
  hideBoot();
  try {
    toast('Не удалось запустить приложение. Обновите страницу.', 'error', 4000);
  } catch {
    /* ignore */
  }
});
