/* Аватары Zaton Poker: рисованные SVG-персонажи, фото Telegram и запасной вариант с инициалами. */

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const AVATARS = {
  fox: `
    <rect width="64" height="64" fill="#2c1a2d"/>
    <circle cx="32" cy="58" r="32" fill="#ff9a52" opacity=".14"/>
    <path d="M11 28L13 6l17 12z" fill="#ef8743"/><path d="M13 6l9 9-7 5z" fill="#2a182a"/>
    <path d="M53 28L51 6 34 18z" fill="#ef8743"/><path d="M51 6l-9 9 7 5z" fill="#2a182a"/>
    <ellipse cx="32" cy="36" rx="22" ry="20" fill="#f08a45"/>
    <path d="M32 21c-9 0-17 5-21 13 1 14 10 24 21 24s20-10 21-24c-4-8-12-13-21-13z" fill="#f08a45"/>
    <ellipse cx="20" cy="45" rx="11" ry="12" fill="#fff2e1"/>
    <ellipse cx="44" cy="45" rx="11" ry="12" fill="#fff2e1"/>
    <path d="M32 47c-6 0-12 4-12 9 5 3 19 3 24 0 0-5-6-9-12-9z" fill="#fff9f0"/>
    <ellipse cx="24" cy="34.5" rx="2.6" ry="3.7" fill="#1e131c"/><circle cx="25" cy="33.3" r=".9" fill="#fff"/>
    <ellipse cx="40" cy="34.5" rx="2.6" ry="3.7" fill="#1e131c"/><circle cx="41" cy="33.3" r=".9" fill="#fff"/>
    <path d="M28.8 42.6c1.8-1.8 4.6-1.8 6.4 0-.5 3-1.8 4.8-3.2 5.2-1.4-.4-2.7-2.2-3.2-5.2z" fill="#1e131c"/>
    <path d="M32 47.8v3.2M32 51q-3.2 3-6.2 1M32 51q3.2 3 6.2 1" stroke="#1e131c" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M17 43c2-1 5-1 7 0M40 43c2-1 5-1 7 0" stroke="#d96e39" stroke-width="1.4" stroke-linecap="round" opacity=".55"/>
  `,
  panda: `
    <rect width="64" height="64" fill="#102b2c"/>
    <circle cx="32" cy="55" r="30" fill="#7ef5dd" opacity=".10"/>
    <circle cx="17" cy="19" r="9" fill="#1a1e22"/><circle cx="47" cy="19" r="9" fill="#1a1e22"/>
    <circle cx="17" cy="19" r="4.2" fill="#3b4248"/><circle cx="47" cy="19" r="4.2" fill="#3b4248"/>
    <ellipse cx="32" cy="36" rx="21.5" ry="19.5" fill="#f7f3e8"/>
    <ellipse cx="23" cy="34" rx="6.6" ry="9" fill="#1b1f24" transform="rotate(-16 23 34)"/>
    <ellipse cx="41" cy="34" rx="6.6" ry="9" fill="#1b1f24" transform="rotate(16 41 34)"/>
    <circle cx="24.4" cy="33.6" r="2.7" fill="#fff"/><circle cx="39.6" cy="33.6" r="2.7" fill="#fff"/>
    <circle cx="24.9" cy="33.8" r="1.25" fill="#14181c"/><circle cx="39.1" cy="33.8" r="1.25" fill="#14181c"/>
    <ellipse cx="32" cy="42.8" rx="3.4" ry="2.4" fill="#1a1e22"/>
    <path d="M32 45.2v2.2M32 47.4q-3 2.7-5.8 1M32 47.4q3 2.7 5.8 1" stroke="#1a1e22" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <ellipse cx="17" cy="44" rx="3.6" ry="2.3" fill="#ff9aa8" opacity=".5"/><ellipse cx="47" cy="44" rx="3.6" ry="2.3" fill="#ff9aa8" opacity=".5"/>
  `,
  owl: `
    <rect width="64" height="64" fill="#1b1a3f"/>
    <circle cx="51" cy="13" r="1.2" fill="#f5d27f" opacity=".8"/><circle cx="10" cy="21" r=".9" fill="#8cf2df" opacity=".7"/><circle cx="55" cy="30" r=".8" fill="#fff" opacity=".5"/>
    <path d="M13 25L14 6l13 11z" fill="#3ba99d"/><path d="M51 25L50 6 37 17z" fill="#3ba99d"/>
    <path d="M32 13c-13 0-22 9-22 23 0 15 9 23 22 23s22-8 22-23c0-14-9-23-22-23z" fill="#4fc8b8"/>
    <path d="M12 42c0 9 8 17 20 17s20-8 20-17c-6 5-12 6-20 6s-14-1-20-6z" fill="#2c8d84"/>
    <circle cx="23" cy="33" r="10" fill="#fff4d8"/><circle cx="41" cy="33" r="10" fill="#fff4d8"/>
    <circle cx="23" cy="33" r="5.8" fill="#f3ba52"/><circle cx="41" cy="33" r="5.8" fill="#f3ba52"/>
    <circle cx="23" cy="33" r="3" fill="#17222b"/><circle cx="41" cy="33" r="3" fill="#17222b"/>
    <circle cx="24.3" cy="31.7" r="1.1" fill="#fff"/><circle cx="42.3" cy="31.7" r="1.1" fill="#fff"/>
    <path d="M32 36l-5.3 6 5.3 5.2 5.3-5.2z" fill="#f3ba52"/>
    <path d="M13 37c-4 3-5 9-3 14 2 2 4 2 6 1M51 37c4 3 5 9 3 14-2 2-4 2-6 1" fill="none" stroke="#2c8d84" stroke-width="3" stroke-linecap="round"/>
  `,
  cat: `
    <rect width="64" height="64" fill="#251b42"/>
    <circle cx="11" cy="13" r="1.2" fill="#f5d27f" opacity=".8"/><circle cx="53" cy="49" r="1" fill="#fff" opacity=".4"/>
    <path d="M12 28L13 7l15 12z" fill="#b49bf4"/><path d="M14.5 11l7 9-7 2z" fill="#f39cc4"/>
    <path d="M52 28L51 7 36 19z" fill="#b49bf4"/><path d="M49.5 11l-7 9 7 2z" fill="#f39cc4"/>
    <ellipse cx="32" cy="36.5" rx="21.5" ry="19" fill="#b49bf4"/>
    <path d="M26 21.5c.5 4 .5 6 0 9M32 19.5v10M38 21.5c-.5 4-.5 6 0 9" stroke="#9277df" stroke-width="2.2" stroke-linecap="round" fill="none"/>
    <path d="M19.5 35.2q4.3-4.4 8.6 0M35.9 35.2q4.3-4.4 8.6 0" stroke="#231836" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M29.4 41.2c1.6-1.3 3.6-1.3 5.2 0-.5 2.1-1.5 3.3-2.6 3.6-1.1-.3-2.1-1.5-2.6-3.6z" fill="#ff8fb8"/>
    <path d="M32 44.8v2.2M32 47q-2.8 2.6-5.2 1.2M32 47q2.8 2.6 5.2 1.2" stroke="#231836" stroke-width="1.5" fill="none" stroke-linecap="round"/>
    <path d="M11 40l8.5 1M11.5 45l8.5-.8M53 40l-8.5 1M52.5 45l-8.5-.8" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".55"/>
    <ellipse cx="18.5" cy="42.5" rx="3.4" ry="2.1" fill="#ff8fb8" opacity=".45"/><ellipse cx="45.5" cy="42.5" rx="3.4" ry="2.1" fill="#ff8fb8" opacity=".45"/>
  `,
  bear: `
    <rect width="64" height="64" fill="#2b1c15"/>
    <circle cx="32" cy="56" r="30" fill="#f0a95d" opacity=".12"/>
    <circle cx="16.5" cy="19" r="8.5" fill="#b77b4f"/><circle cx="47.5" cy="19" r="8.5" fill="#b77b4f"/>
    <circle cx="16.5" cy="19" r="4.2" fill="#e4ad82"/><circle cx="47.5" cy="19" r="4.2" fill="#e4ad82"/>
    <ellipse cx="32" cy="36" rx="21.5" ry="19.5" fill="#ca8c5b"/>
    <path d="M32 16.8c-9 0-16 3-20 8 3-2 7-3 10-3 2-2 6-3 10-3s8 1 10 3c3 0 7 1 10 3-4-5-11-8-20-8z" fill="#d99c6c" opacity=".65"/>
    <ellipse cx="32" cy="45" rx="12.5" ry="10.3" fill="#f3d3b0"/>
    <ellipse cx="32" cy="41.2" rx="4.2" ry="3.1" fill="#2a1a14"/>
    <path d="M32 44.3v2.8M32 47.1q-3.2 2.8-6.2 1M32 47.1q3.2 2.8 6.2 1" stroke="#2a1a14" stroke-width="1.7" fill="none" stroke-linecap="round"/>
    <circle cx="22.4" cy="33" r="2.5" fill="#261711"/><circle cx="41.6" cy="33" r="2.5" fill="#261711"/>
    <circle cx="23.1" cy="32.3" r=".8" fill="#fff"/><circle cx="42.3" cy="32.3" r=".8" fill="#fff"/>
    <ellipse cx="16.5" cy="43.5" rx="3.4" ry="2.1" fill="#ff9b82" opacity=".4"/><ellipse cx="47.5" cy="43.5" rx="3.4" ry="2.1" fill="#ff9b82" opacity=".4"/>
  `,
  wolf: `
    <rect width="64" height="64" fill="#102337"/>
    <circle cx="32" cy="56" r="30" fill="#7fb5ff" opacity=".12"/>
    <path d="M11 28L13 5l17 13z" fill="#7e9ccb"/><path d="M13.5 9l8.5 10-7 3z" fill="#22344f"/>
    <path d="M53 28L51 5 34 18z" fill="#7e9ccb"/><path d="M50.5 9L42 19l7 3z" fill="#22344f"/>
    <path d="M32 15c-11 0-20 8-20 21 0 14 9 25 20 25s20-11 20-25c0-13-9-21-20-21z" fill="#7e9ccb"/>
    <path d="M12 38c1 12 8 23 20 23s19-11 20-23c-4 1-8 2-12 2l-8 4-8-4c-4 0-8-1-12-2z" fill="#6a89b7"/>
    <path d="M32 28c-8 3-11 12-7 19 2 4 5 5 7 5s5-1 7-5c4-7 1-16-7-19z" fill="#e4ecf8"/>
    <path d="M20.5 33.2c2-2.2 5-2.4 7.4-.7l-.7 2.6c-2.2-1.2-4.3-1-6.1.3z" fill="#f5c35f"/>
    <path d="M43.5 33.2c-2-2.2-5-2.4-7.4-.7l.7 2.6c2.2-1.2 4.3-1 6.1.3z" fill="#f5c35f"/>
    <ellipse cx="24.4" cy="34.6" rx="1.3" ry="1.8" fill="#162130"/><ellipse cx="39.6" cy="34.6" rx="1.3" ry="1.8" fill="#162130"/>
    <path d="M28.8 43.8c1.8-1.7 4.6-1.7 6.4 0-.5 2.8-1.8 4.3-3.2 4.7-1.4-.4-2.7-1.9-3.2-4.7z" fill="#162130"/>
    <path d="M32 48.5v2.6M32 51.1q-3.2 2.9-6.2 1M32 51.1q3.2 2.9 6.2 1" stroke="#162130" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M29.5 21.5c1.8-.9 3.2-.9 5 0" stroke="#5b78a5" stroke-width="2" stroke-linecap="round" fill="none"/>
  `,
  hero: `
    <rect width="64" height="64" fill="#0d2d2a"/>
    <circle cx="32" cy="30" r="25" fill="#49e2c4" opacity=".12"/>
    <circle cx="52" cy="12" r="1.2" fill="#f5d27f" opacity=".75"/><circle cx="10" cy="18" r=".9" fill="#8cf2df" opacity=".55"/>
    <path d="M6 66c1-12 9-19 20-20l6 5 6-5c11 1 19 8 20 20z" fill="#1c8d7f"/>
    <path d="M23 47l9 8 9-8-2-4H25z" fill="#f1c09b"/>
    <path d="M23 47l9 8-3 7-8-11zM41 47l-9 8 3 7 8-11z" fill="#167368"/>
    <path d="M30 46h4v9h-4z" fill="#fff" opacity=".85"/>
    <rect x="27.5" y="37" width="9" height="12" rx="4.2" fill="#e9b48e"/>
    <circle cx="19.5" cy="29.5" r="3" fill="#f1c09b"/><circle cx="44.5" cy="29.5" r="3" fill="#f1c09b"/>
    <ellipse cx="32" cy="28" rx="12.5" ry="14.5" fill="#f4c8a2"/>
    <path d="M19.5 27c-.8-9 5-15 12.5-15s13.3 6 12.5 15c-2-4-4.2-6.4-7.2-8-3.4 2.8-9 4.6-14.8 4.2-1.2 1-2.2 2.5-3 3.8z" fill="#1c1b2b"/>
    <path d="M22.5 29.3c1.8-1.2 4-1.2 5.6 0M36.4 29.3c1.8-1.2 4-1.2 5.6 0" stroke="#262231" stroke-width="1.9" stroke-linecap="round" fill="none"/>
    <circle cx="25.6" cy="31.2" r="1.55" fill="#1c1b2b"/><circle cx="38.4" cy="31.2" r="1.55" fill="#1c1b2b"/>
    <circle cx="26.1" cy="30.7" r=".5" fill="#fff"/><circle cx="38.9" cy="30.7" r=".5" fill="#fff"/>
    <path d="M32 32.5c-.6 1.8-.9 3-.2 3.8.5.4 1.2.3 1.7-.1" stroke="#cb8b67" stroke-width="1.3" stroke-linecap="round" fill="none"/>
    <path d="M28.2 38.2c2.3 2 5.3 2 7.6 0" stroke="#a75f50" stroke-width="1.7" stroke-linecap="round" fill="none"/>
    <circle cx="45" cy="34.5" r="1.6" fill="#f3cc78"/>
    <path d="M46 36v5" stroke="#f3cc78" stroke-width="1.3" stroke-linecap="round"/>
    <ellipse cx="22.2" cy="36.2" rx="2.5" ry="1.6" fill="#ef8e7f" opacity=".33"/><ellipse cx="41.8" cy="36.2" rx="2.5" ry="1.6" fill="#ef8e7f" opacity=".33"/>
  `,
};

export const AVATAR_OPTIONS = [
  { key: 'hero', label: 'Игрок' },
  { key: 'fox', label: 'Лис' },
  { key: 'panda', label: 'Панда' },
  { key: 'owl', label: 'Сова' },
  { key: 'cat', label: 'Кот' },
  { key: 'bear', label: 'Медведь' },
  { key: 'wolf', label: 'Волк' },
];

function hashCode(str) {
  let h = 0;
  for (let i = 0; i < String(str).length; i++) h = (h * 31 + String(str).charCodeAt(i)) | 0;
  return Math.abs(h);
}

const INITIAL_PALETTES = [
  ['#123f3a', '#5be8cb'],
  ['#3b2b15', '#f3cc78'],
  ['#2c1f45', '#bfa4ff'],
  ['#3b2028', '#ff9aa8'],
  ['#15304b', '#86c8ff'],
  ['#1f3a24', '#9ae38f'],
];

function initialsSVG(name) {
  const text = esc(String(name || '?').trim().slice(0, 2).toUpperCase() || '?');
  const [bg, fg] = INITIAL_PALETTES[hashCode(name || 'player') % INITIAL_PALETTES.length];
  return `<svg viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" fill="${bg}"/>
    <circle cx="52" cy="12" r="20" fill="${fg}" opacity=".12"/>
    <circle cx="10" cy="56" r="16" fill="${fg}" opacity=".1"/>
    <text x="32" y="40" text-anchor="middle" font-family="Manrope, Arial, sans-serif" font-weight="800" font-size="25" fill="${fg}">${text}</text>
  </svg>`;
}

function wrapAvatar(inner) {
  return `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">${inner}</svg>`;
}

/** Возвращает внутренний HTML для .avatar-pic (SVG или фото с SVG-фолбэком). */
export function avatarHTML(member) {
  const custom = AVATARS[member?.avatar];
  const fallback = custom ? wrapAvatar(custom) : initialsSVG(member?.name);
  const photo = member?.photo && /^https?:\/\//i.test(member.photo) ? esc(member.photo) : '';
  if (!photo) return fallback;
  return `<span class="avatar-fallback">${fallback}</span><img class="avatar-photo" src="${photo}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()">`;
}

export function avatarSvg(type, name = '') {
  return AVATARS[type] ? wrapAvatar(AVATARS[type]) : initialsSVG(name);
}
