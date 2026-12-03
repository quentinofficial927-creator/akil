// ============================================================
// AKIL · 设置页逻辑
// 配置 API 地址 / Key / 模型名，保存在 chrome.storage.local
// ============================================================

import { LANGUAGES, LANG_ORDER, getLang } from './languages.js';

const $ = (id) => document.getElementById(id);

let currentLang = 'ug';

async function load() {
  const got = await chrome.storage.local.get([
    'akil_lang', 'akil_api_base', 'akil_api_key', 'akil_model',
  ]);

  currentLang = got.akil_lang || 'ug';
  $('api-base').value = got.akil_api_base || 'https://api.deepseek.com/v1';
  $('api-key').value = got.akil_api_key || '';
  $('model').value = got.akil_model || 'deepseek-chat';

  renderLangs();
}

// 平铺渲染：所有语言一次全部显示，不分组、不折叠。
//
// 关键设计：分组标题只能用一种语言写。写成「中国其他民族语言」，
// 看不懂中文的藏族用户就永远找不到藏语 —— 而他们正是目标用户。
// 每种语言直接可见，自己那一行用自己的文字写。
function renderLangs() {
  const list = $('lang-list');
  list.innerHTML = '';

  for (const code of LANG_ORDER) {
    const l = LANGUAGES[code];
    if (!l) continue;

    const btn = document.createElement('button');
    btn.className = 'lang-option' + (code === currentLang ? ' active' : '');
    btn.dir = l.dir;
    btn.style.fontFamily = l.font;

    const name = document.createElement('span');
    name.className = 'lang-name';
    name.textContent = l.label;
    btn.appendChild(name);

    if (code === currentLang) {
      const check = document.createElement('span');
      check.className = 'check';
      check.textContent = '✓';
      btn.appendChild(check);
    }

    btn.addEventListener('click', async () => {
      currentLang = code;
      await chrome.storage.local.set({ akil_lang: code });
      renderLangs();
      showMsg('✓', 'ok');
    });

    list.appendChild(btn);
  }
}

let msgTimer = null;
function showMsg(text, kind) {
  const el = $('msg');
  el.textContent = text;
  el.className = 'msg show ' + (kind || '');
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => { el.className = 'msg'; }, 4000);
}

async function save() {
  const base = $('api-base').value.trim().replace(/\/+$/, '');
  const key = $('api-key').value.trim();
  const model = $('model').value.trim();

  if (!base) return showMsg('请填写 API 地址', 'err');
  if (!/^https?:\/\//.test(base)) return showMsg('API 地址要以 http:// 或 https:// 开头', 'err');
  if (!key) return showMsg('请填写 API Key，否则无法翻译', 'err');
  if (!model) return showMsg('请填写模型名', 'err');

  await chrome.storage.local.set({
    akil_api_base: base,
    akil_api_key: key,
    akil_model: model,
  });

  showMsg('设置已保存', 'ok');
}

async function test() {
  const base = $('api-base').value.trim().replace(/\/+$/, '');
  const key = $('api-key').value.trim();
  const model = $('model').value.trim();

  if (!base || !key || !model) return showMsg('先把三项都填好再测试', 'err');

  const btn = $('test');
  btn.disabled = true;
  btn.textContent = '测试中…';

  try {
    const resp = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: 'You output only JSON arrays.' },
          { role: 'user', content: 'Translate to Russian, return JSON array: ["你好","世界"]' },
        ],
        temperature: 0,
        max_tokens: 100,
      }),
    });

    if (resp.status === 401) return showMsg('API Key 无效，检查是否复制完整', 'err');
    if (!resp.ok) return showMsg(`连接失败（HTTP ${resp.status}）`, 'err');

    const json = await resp.json();
    if (json?.choices?.[0]?.message?.content) {
      showMsg('连接成功，模型正常返回', 'ok');
    } else {
      showMsg('接口通了，但模型没返回内容，检查模型名', 'err');
    }
  } catch (e) {
    showMsg('请求失败：' + (e.message || '网络错误'), 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = '测试连接';
  }
}

async function clearCache() {
  const btn = $('clear-cache');
  btn.disabled = true;
  btn.textContent = '清理中…';
  try {
    await chrome.runtime.sendMessage({ type: 'AKIL_CLEAR_CACHE' });
    showMsg('缓存已清空', 'ok');
  } catch {
    await chrome.storage.local.remove('akil_cache_v1');
    showMsg('缓存已清空', 'ok');
  } finally {
    btn.disabled = false;
    btn.textContent = '清空翻译缓存';
  }
}

$('save').addEventListener('click', save);
$('test').addEventListener('click', test);
$('clear-cache').addEventListener('click', clearCache);

$('toggle-key').addEventListener('click', () => {
  const input = $('api-key');
  const btn = $('toggle-key');
  if (input.type === 'password') {
    input.type = 'text';
    btn.textContent = '隐藏';
  } else {
    input.type = 'password';
    btn.textContent = '显示';
  }
});

document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
    e.preventDefault();
    save();
  }
});

load();
