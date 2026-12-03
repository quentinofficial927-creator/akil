// ============================================================
// AKIL · Background Service Worker
//
// 职责：
// 1. 所有网络请求都在这里发（背景页不受页面跨域限制）
// 2. 查内置字典 → 查缓存 → 调大模型，三级降级
// 3. 并发控制（最多 3 个请求）
//
// content.js 只改 DOM，不发网络请求。
// ============================================================

import { getLang } from './languages.js';
import { lookupDict } from './ui-dict.js';

// ---------- 缓存 ----------
const memCache = new Map();
const CACHE_KEY = 'akil_cache_v1';
const CACHE_LIMIT = 800;
const CACHE_TTL = 1000 * 60 * 60 * 24 * 3; // 3 天

let cacheLoaded = false;

async function ensureCacheLoaded() {
  if (cacheLoaded) return;
  try {
    const got = await chrome.storage.local.get(CACHE_KEY);
    const obj = got[CACHE_KEY] || {};
    const now = Date.now();
    for (const [k, v] of Object.entries(obj)) {
      if (v && v.at && now - v.at < CACHE_TTL) memCache.set(k, v);
    }
  } catch {
    // 读不出来就只用内存缓存
  }
  cacheLoaded = true;
}

let saveTimer = null;
function scheduleSaveCache() {
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    try {
      const obj = {};
      const entries = [...memCache.entries()].slice(-CACHE_LIMIT);
      for (const [k, v] of entries) obj[k] = v;
      await chrome.storage.local.set({ [CACHE_KEY]: obj });
    } catch {
      // 存不下不影响功能
    }
  }, 2000);
}

function cacheKey(text, langCode) {
  return `${langCode}::${text}`;
}

// ---------- 并发控制：最多 3 个请求 ----------
const MAX_CONCURRENT = 3;
let running = 0;
const queue = [];

function acquire() {
  return new Promise((resolve) => {
    const tryRun = () => {
      if (running < MAX_CONCURRENT) {
        running++;
        resolve();
      } else {
        queue.push(tryRun);
      }
    };
    tryRun();
  });
}

function release() {
  running--;
  const next = queue.shift();
  if (next) next();
}

// ---------- 读取设置 ----------
async function getSettings() {
  const got = await chrome.storage.local.get([
    'akil_lang', 'akil_enabled', 'akil_show_original',
    'akil_api_base', 'akil_api_key', 'akil_model',
  ]);

  return {
    lang: got.akil_lang || 'ug',
    enabled: got.akil_enabled !== false,
    showOriginal: got.akil_show_original === true,
    apiBase: (got.akil_api_base || 'https://api.deepseek.com/v1').replace(/\/+$/, ''),
    apiKey: got.akil_api_key || '',
    model: got.akil_model || 'deepseek-chat',
  };
}

// ---------- 调用大模型 ----------
async function callLLM(texts, langCode, settings) {
  const lang = getLang(langCode);

  const system = `你是专业翻译，把中文网页内容翻译成${lang.promptName}。

这些文本来自一个中文问答网站，可能是文章段落、问题标题、评论，
也可能是导航栏按钮、链接文字、很短的界面标签。

【语言要求】
1. 全部使用${lang.promptName}，${lang.scriptName}书写。
2. 语气自然，像母语者本来就这么写，不要逐字直译中文语序。
3. 短的界面词条（两三个字的按钮、菜单、标签）要译成${lang.zhName}里
   界面上惯用的说法，要简短，不要翻译成一整句话，不要加解释。
4. 长段落里的成语、网络用语（内卷、躺平、社畜、打工人、yyds、破防等），
   翻译后在括号里用${lang.zhName}加一个很短的说明，不超过 6 个词。
   短的界面词条不要加括号解释。
5. 保留原文语气：口语的保持口语，严肃的保持严肃。
6. 人名、产品名、技术术语保留原文。
7. 数字、日期、网址原样保留。
8. 不要添加原文没有的内容，不要缩写成摘要。

【格式要求，非常重要】
输入是一个 JSON 数组，每项是一条待翻译文本。
输出必须是一个 JSON 数组，长度和输入完全一致，顺序也一致。
即使某一条你觉得不用翻译，也要在对应位置返回一条字符串。
只输出 JSON 数组，不要任何解释、不要 markdown 代码块。`;

  const resp = await fetch(`${settings.apiBase}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey}`,
    },
    body: JSON.stringify({
      model: settings.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: JSON.stringify(texts) },
      ],
      temperature: 0.3,
      // 必须给足。维吾尔语用阿拉伯字母，同样意思的 token 数远多于中文。
      // 给小了会被截断 → JSON 不完整 → 整批翻译失败。
      max_tokens: 8000,
    }),
  });

  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    if (resp.status === 401) throw new Error('API Key 无效，请到设置页检查');
    if (resp.status === 429) throw new Error('请求太频繁或额度用完，请稍后再试');
    throw new Error(`翻译服务出错（HTTP ${resp.status}）${body ? '：' + body.slice(0, 120) : ''}`);
  }

  const json = await resp.json();
  const content = json?.choices?.[0]?.message?.content;
  if (!content) throw new Error('翻译服务没有返回内容');

  return parseArray(content, texts.length);
}

// 容错解析：模型可能包 ```json 或前后加解释文字
function parseArray(raw, expectedLen) {
  let s = String(raw || '').trim();
  if (!s) throw new Error('翻译结果为空');

  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();

  let arr = null;
  try {
    arr = JSON.parse(s);
  } catch {
    const start = s.indexOf('[');
    const end = s.lastIndexOf(']');
    if (start !== -1 && end > start) {
      try { arr = JSON.parse(s.slice(start, end + 1)); } catch {}
    }
  }

  if (!Array.isArray(arr)) throw new Error('翻译结果格式不对（不是数组）');

  if (arr.length !== expectedLen) {
    if (arr.length > expectedLen) arr = arr.slice(0, expectedLen);
    else throw new Error(`翻译条数不匹配（需要 ${expectedLen}，返回 ${arr.length}）`);
  }

  return arr.map((x) => (typeof x === 'string' ? x : String(x ?? '')));
}

// ---------- 批量翻译 ----------
async function translateBatch(texts, langCode) {
  await ensureCacheLoaded();
  const settings = await getSettings();

  const results = new Array(texts.length);
  const missIdx = [];
  const missTexts = [];
  let cachedCount = 0;
  let dictCount = 0;

  texts.forEach((t, i) => {
    // 1) 内置字典：导航、按钮这些固定词条，零延迟零成本
    const fromDict = lookupDict(t, langCode);
    if (fromDict) {
      results[i] = fromDict;
      dictCount++;
      return;
    }

    // 2) 翻译缓存
    const hit = memCache.get(cacheKey(t, langCode));
    if (hit && Date.now() - hit.at < CACHE_TTL) {
      results[i] = hit.v;
      cachedCount++;
      return;
    }

    // 3) 交给大模型
    missIdx.push(i);
    missTexts.push(t);
  });

  if (missTexts.length === 0) {
    return { ok: true, results, cached: cachedCount, dict: dictCount };
  }

  // 到这里才需要 API Key
  if (!settings.apiKey) {
    // 字典已经译出一部分，没译的填回原文，页面不至于空白
    missIdx.forEach((i) => { results[i] = texts[i]; });
    return { ok: false, error: '还没有填 API Key，点扩展图标 → ⚙︎ 设置', results };
  }

  // 分批。用 800 字而不是 2000：中文译成维吾尔语后 token 明显膨胀，
  // 批次太大会把输出顶到上限，JSON 被截断，整批失败。
  // 宁可多发几次请求，也不能让一批长正文整体翻不出来。
  const BATCH_CHARS = 800;
  const batches = [];
  let cur = [];
  let curLen = 0;

  for (let i = 0; i < missTexts.length; i++) {
    const len = missTexts[i].length;
    if (cur.length > 0 && curLen + len > BATCH_CHARS) {
      batches.push(cur);
      cur = [];
      curLen = 0;
    }
    cur.push({ idx: missIdx[i], text: missTexts[i] });
    curLen += len;
  }
  if (cur.length) batches.push(cur);

  try {
    const batchResults = await Promise.all(
      batches.map(async (batch) => {
        await acquire();
        try {
          const out = await callLLM(batch.map((x) => x.text), langCode, settings);
          return batch.map((x, k) => ({ idx: x.idx, text: x.text, translated: out[k] }));
        } finally {
          release();
        }
      })
    );

    for (const batch of batchResults) {
      for (const item of batch) {
        results[item.idx] = item.translated;
        memCache.set(cacheKey(item.text, langCode), { v: item.translated, at: Date.now() });
      }
    }

    scheduleSaveCache();
    return { ok: true, results, cached: cachedCount, dict: dictCount };
  } catch (e) {
    // 大模型挂了也把字典译出的部分交回去，未译的填原文
    missIdx.forEach((i) => { if (!results[i]) results[i] = texts[i]; });
    return { ok: false, error: e.message || '翻译失败', results };
  }
}

// ---------- 消息路由 ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'AKIL_TRANSLATE') {
    translateBatch(msg.texts || [], msg.lang).then(sendResponse);
    return true;
  }
  if (msg?.type === 'AKIL_GET_SETTINGS') {
    getSettings().then(sendResponse);
    return true;
  }
  if (msg?.type === 'AKIL_CLEAR_CACHE') {
    memCache.clear();
    chrome.storage.local.remove(CACHE_KEY).then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});
