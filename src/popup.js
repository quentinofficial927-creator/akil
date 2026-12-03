// ============================================================
// AKIL · 弹窗逻辑
//
// 两套界面：
//   1. onboarding —— 第一次打开时，先让用户选语言。
//      这一步必须用多语言并排展示，因为用户还看不懂任何单一语言。
//   2. main —— 选完之后，整个弹窗只用用户选的那一种语言。
// ============================================================

import { LANGUAGES, LANG_ORDER, getUI, getLang } from './languages.js';

const $ = (id) => document.getElementById(id);

const KEY_LANG = 'akil_lang';
const KEY_ONBOARDED = 'akil_onboarded';

let state = { lang: 'ug', enabled: true, showOriginal: false };

// ---------- 读取 ----------
async function load() {
  const got = await chrome.storage.local.get([
    KEY_LANG, KEY_ONBOARDED, 'akil_enabled', 'akil_show_original',
  ]);

  state.enabled = got.akil_enabled !== false;
  state.showOriginal = got.akil_show_original === true;
  state.lang = got[KEY_LANG] || 'ug';

  // 没走过引导 → 显示欢迎页
  if (!got[KEY_ONBOARDED]) {
    showOnboarding();
  } else {
    showMain();
  }
}

// ---------- 首次引导 ----------
function showOnboarding() {
  $('onboarding').hidden = false;
  $('main').hidden = true;

  const list = $('ob-lang-list');
  list.innerHTML = '';

  for (const code of LANG_ORDER) {
    const l = LANGUAGES[code];
    if (!l) continue;

    const btn = document.createElement('button');
    btn.className = 'ob-lang-btn';
    btn.dir = l.dir;
    btn.style.fontFamily = l.font;

    const name = document.createElement('span');
    name.className = 'lang-name';
    name.textContent = l.label;
    btn.appendChild(name);

    btn.addEventListener('click', () => finishOnboarding(code));
    list.appendChild(btn);
  }
}

async function finishOnboarding(code) {
  state.lang = code;
  await chrome.storage.local.set({
    [KEY_LANG]: code,
    [KEY_ONBOARDED]: true,
    akil_enabled: true,
    akil_show_original: false,
  });
  showMain();
}

// ---------- 日常界面 ----------
function showMain() {
  $('onboarding').hidden = true;
  $('main').hidden = false;
  $('lang-picker').hidden = true;
  render();
}

function render() {
  const ui = getUI(state.lang);
  const lang = getLang(state.lang);

  // 整个弹窗跟着语言切方向和字体
  document.documentElement.lang = state.lang;
  document.documentElement.dir = lang.dir;
  document.body.style.fontFamily = lang.font;

  $('tagline').textContent = ui.tagline;
  $('enable-label').textContent = ui.enableLabel;
  $('original-label').textContent = ui.showOriginalLabel;
  $('hint').textContent = ui.hint;

  // 当前语言那一行：用该语言自己的字写，旁边是「更改」
  const cur = $('current-lang');
  cur.textContent = lang.label;
  cur.style.fontFamily = lang.font;
  cur.dir = lang.dir;

  $('change-lang').textContent = ui.changeLabel;

  // 开关状态
  $('enable-toggle').setAttribute('aria-checked', String(state.enabled));
  $('enable-toggle').classList.toggle('on', state.enabled);
  $('original-toggle').setAttribute('aria-checked', String(state.showOriginal));
  $('original-toggle').classList.toggle('on', state.showOriginal);
  $('original-toggle').disabled = !state.enabled;
  $('original-toggle').style.opacity = state.enabled ? '1' : '0.45';
}

// ---------- 换语言 ----------
function openPicker() {
  const ui = getUI(state.lang);
  $('picker-title').textContent = ui.langLabel;
  $('lang-picker').hidden = false;

  const list = $('picker-list');
  list.innerHTML = '';

  for (const code of LANG_ORDER) {
    const l = LANGUAGES[code];
    if (!l) continue;

    const btn = document.createElement('button');
    btn.className = 'ob-lang-btn' + (code === state.lang ? ' active' : '');
    btn.dir = l.dir;
    btn.style.fontFamily = l.font;

    const name = document.createElement('span');
    name.className = 'lang-name';
    name.textContent = l.label;
    btn.appendChild(name);

    if (code === state.lang) {
      const check = document.createElement('span');
      check.className = 'check';
      check.textContent = '✓';
      btn.appendChild(check);
    }

    btn.addEventListener('click', async () => {
      state.lang = code;
      await chrome.storage.local.set({ [KEY_LANG]: code });
      $('lang-picker').hidden = true;
      render();
      flashSaved();
    });

    list.appendChild(btn);
  }
}

// ---------- 保存提示 ----------
let flashTimer = null;
function flashSaved() {
  const el = $('status');
  el.textContent = getUI(state.lang).saved;
  el.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove('show'), 1400);
}

// ---------- 事件 ----------
async function toggle(key, value) {
  state[key] = value;
  await chrome.storage.local.set({
    akil_enabled: state.enabled,
    akil_show_original: state.showOriginal,
  });
  render();
  flashSaved();
}

$('enable-toggle').addEventListener('click', () => toggle('enabled', !state.enabled));

$('original-toggle').addEventListener('click', () => {
  if (state.enabled) toggle('showOriginal', !state.showOriginal);
});

$('change-lang').addEventListener('click', openPicker);
$('picker-close').addEventListener('click', () => { $('lang-picker').hidden = true; });

$('open-options').addEventListener('click', () => chrome.runtime.openOptionsPage());

load();
