// ============================================================
// AKIL · 设置页逻辑
//
// 两件事：
//   1. 配置 API 地址 / Key / 模型名，存到 chrome.storage.local
//   2. 整页只用用户选中的那一种语言显示
//
// 第 2 点是硬要求。用户选了维吾尔语却看到「Save · 保存」，
// 等于告诉他「你还得懂英文或中文」—— 那这个插件就白做了。
// 所以这个文件里不允许出现任何写死的界面文字，
// 一律走 getUI(currentLang) 取词典。
// ============================================================

import { LANGUAGES, LANG_ORDER, getUI, getLang } from './languages.js';

const $ = (id) => document.getElementById(id);

let currentLang = 'ug';
let ui = getUI(currentLang);     // 当前语言的文案，切换语言时整体换掉

// ============================================================
// 服务商预设：点一下就填好地址和模型名，不用自己查文档。
//
// 这里只放品牌名和技术参数 —— 品牌名不翻译（DeepSeek 就是 DeepSeek），
// 技术参数是 URL 和模型 id，本来就只有一种写法。
// 原先每个预设带一段中文说明，现在删掉了：说明文字无法翻成 12 种语言，
// 留着就等于在界面上留一块中文。
// free: true 表示这家有真正免费的模型，按钮上会显示本语言的「免费」。
// ============================================================
const PRESETS = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    free: false,
    base: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    keyUrl: 'https://platform.deepseek.com',
  },
  {
    id: 'glm-free',
    label: 'GLM-4.7-Flash',
    free: true,
    base: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4.7-flash',
    keyUrl: 'https://open.bigmodel.cn',
  },
  {
    id: 'glm-53-flash',
    label: 'GLM-5.3-Flash',
    free: false,
    base: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-5.3-flash',
    keyUrl: 'https://open.bigmodel.cn',
  },
  {
    id: 'hunyuan-free',
    label: 'Hunyuan Lite',
    free: true,
    base: 'https://api.hunyuan.cloud.tencent.com/v1',
    model: 'hunyuan-lite',
    keyUrl: 'https://cloud.tencent.com/product/hunyuan',
  },
  {
    id: 'qwen',
    label: 'Qwen',
    free: false,
    base: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    keyUrl: 'https://dashscope.aliyun.com',
  },
];

// ============================================================
// 把词典写进页面
//
// HTML 里的标记：
//   data-i18n       → 元素的文字
//   data-i18n-ph    → 输入框的 placeholder
//   data-i18n-title → 悬停提示
//
// 同时设置整页的书写方向和字体：
// 维吾尔语、阿拉伯语、波斯语是从右往左写的，
// 不设 dir="rtl" 的话标签和输入框会左右错位。
// ============================================================
function applyI18n() {
  ui = getUI(currentLang);
  const lang = getLang(currentLang);

  document.documentElement.lang = currentLang;
  document.documentElement.dir = lang.dir;
  document.body.style.fontFamily = lang.font;

  for (const el of document.querySelectorAll('[data-i18n]')) {
    const v = ui[el.dataset.i18n];
    if (v) el.textContent = v;
  }
  for (const el of document.querySelectorAll('[data-i18n-ph]')) {
    const v = ui[el.dataset.i18nPh];
    if (v) el.placeholder = v;
  }
  for (const el of document.querySelectorAll('[data-i18n-title]')) {
    const v = ui[el.dataset.i18nTitle];
    if (v) el.title = v;
  }

  // 预设提示语：没点过预设时显示引导文字
  const hint = $('preset-hint');
  if (hint && !hint.dataset.touched) hint.textContent = ui.hintPickKey;
}

async function load() {
  const got = await chrome.storage.local.get([
    'akil_lang', 'akil_api_base', 'akil_api_key', 'akil_model',
  ]);

  currentLang = got.akil_lang || 'ug';
  $('api-base').value = got.akil_api_base || 'https://api.deepseek.com/v1';
  $('api-key').value = got.akil_api_key || '';
  $('model').value = got.akil_model || 'deepseek-chat';

  applyI18n();
  renderLangs();
  renderPresets();
}

function renderPresets() {
  const box = $('presets');
  if (!box) return;
  box.innerHTML = '';

  for (const p of PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn' + (p.free ? ' free' : '');

    const name = document.createElement('span');
    name.textContent = p.label;      // 品牌名，不翻译
    name.dir = 'ltr';
    btn.appendChild(name);

    if (p.free) {
      const b = document.createElement('span');
      b.className = 'preset-badge';
      b.textContent = ui.badgeFree;  // 「免费」用本语言显示
      btn.appendChild(b);
    }

    btn.addEventListener('click', () => {
      // 只填地址和模型，不动已有的 Key —— 用户可能在几家之间切换
      $('api-base').value = p.base;
      $('model').value = p.model;

      const hint = $('preset-hint');
      hint.dataset.touched = '1';
      hint.textContent = '';

      const note = document.createElement('span');
      note.textContent = ui.filled + ' ';
      hint.appendChild(note);

      const link = document.createElement('a');
      link.href = p.keyUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = ui.hintGetKey + ' ↗';
      hint.appendChild(link);

      box.querySelectorAll('.preset-btn').forEach((x) => x.classList.remove('active'));
      btn.classList.add('active');
    });

    box.appendChild(btn);
  }
}

// 平铺渲染：所有语言一次全部显示，不分组、不折叠。
//
// 为什么不分组：分组标题只能用某一种语言写。
// 写成「中国其他民族语言」，看不懂中文的藏族用户就永远找不到藏语 ——
// 而他们正是目标用户。每种语言那一行都用它自己的文字写。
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
      // 换语言后整页立刻跟着换，包括按钮和提示 —— 不用刷新页面
      applyI18n();
      renderLangs();
      renderPresets();
      showMsg(ui.saved, 'ok');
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

  // 模型名必须规范化：转小写、空格和下划线换成连字符。
  // 没做这一步时，用户填 "GLM-5.3-Flash" 会被接口直接拒绝，
  // 结果只有内置字典生效，正文全是中文。
  const model = $('model').value.trim().toLowerCase().replace(/[\s_]+/g, '-');
  $('model').value = model;   // 回写，让用户看到实际会用的名字

  if (!base) return showMsg(ui.needBase, 'err');
  if (!/^https?:\/\//.test(base)) return showMsg(ui.badBase, 'err');
  if (!key) return showMsg(ui.needKey, 'err');
  if (!model) return showMsg(ui.needModel, 'err');

  await chrome.storage.local.set({
    akil_api_base: base,
    akil_api_key: key,
    akil_model: model,
  });

  showMsg(ui.saved, 'ok');
}

async function test() {
  const base = $('api-base').value.trim().replace(/\/+$/, '');
  const key = $('api-key').value.trim();
  const model = $('model').value.trim();

  if (!base || !key || !model) return showMsg(ui.testFirst, 'err');

  const btn = $('test');
  btn.disabled = true;
  btn.textContent = ui.testing;

  try {
    const resp = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        // 测试只要证明三件事：地址通、Key 有效、模型名存在。
        // 用最简单的任务，避免模型因为「要输出 JSON」而多想。
        messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
        temperature: 0,
        // 100 太小。推理型模型先把 token 花在思考上，
        // 输出被截断后 content 是空的，会误报「模型没返回内容」。
        max_tokens: 300,
      }),
    });

    if (resp.status === 401) return showMsg(ui.testBadKey, 'err');

    if (!resp.ok) {
      // 接口的真实报错是英文的，没法翻译，但它是排查问题的关键线索，
      // 所以放在本语言的「连接失败」后面，用括号括起来。
      const detail = await resp.text().catch(() => '');
      let brief = detail.slice(0, 120);
      try {
        const j = JSON.parse(detail);
        brief = j?.error?.message || j?.message || brief;
      } catch {}
      return showMsg(`${ui.testFail} (HTTP ${resp.status}${brief ? ': ' + brief : ''})`, 'err');
    }

    const json = await resp.json();
    const msg = json?.choices?.[0]?.message || {};
    const finish = json?.choices?.[0]?.finish_reason;

    // 推理型模型（glm-5.x、deepseek-reasoner）可能把内容全放进
    // reasoning_content，content 留空。两个字段都要看。
    const got = (msg.content || '').trim() || (msg.reasoning_content || '').trim();

    if (got) showMsg(ui.testOk, 'ok');
    else if (finish === 'length') showMsg(ui.testTruncated, 'err');
    else showMsg(ui.testEmpty, 'err');
  } catch (e) {
    showMsg(`${ui.netErr}${e.message ? ' (' + e.message + ')' : ''}`, 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = ui.test;
  }
}

async function clearCache() {
  const btn = $('clear-cache');
  btn.disabled = true;
  btn.textContent = ui.clearing;
  try {
    await chrome.runtime.sendMessage({ type: 'AKIL_CLEAR_CACHE' });
    showMsg(ui.cacheCleared, 'ok');
  } catch {
    await chrome.storage.local.remove('akil_cache_v1');
    showMsg(ui.cacheCleared, 'ok');
  } finally {
    btn.disabled = false;
    btn.textContent = ui.clearCache;
  }
}

$('save').addEventListener('click', save);
$('test').addEventListener('click', test);
$('clear-cache').addEventListener('click', clearCache);

$('toggle-key').addEventListener('click', () => {
  const input = $('api-key');
  const btn = $('toggle-key');
  const hidden = input.type === 'password';
  input.type = hidden ? 'text' : 'password';
  // 按钮上是眼睛图标，不需要翻译；悬停提示要跟着语言走
  btn.title = hidden ? ui.hide : ui.show;
});

document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
    e.preventDefault();
    save();
  }
});

load();
