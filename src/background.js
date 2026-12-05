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
// 免费档的并发配额通常只有 1-2。开 3 条并发必然撞 429，
// 而 429 之后我的重试又会继续发 —— 这就是页面反复「请求太频繁」的原因。
// 这里收紧为 1 条，并在每次请求之间留间隔。
const MAX_CONCURRENT = 1;
const MIN_GAP_MS = 350;        // 两次请求之间的最小间隔
let lastSentAt = 0;

// 撞到 429 后的全局冷却：在此时间戳之前不再发任何请求。
// 没有这个，重试会把限流越撞越深。
let cooldownUntil = 0;
let backoffLevel = 0;          // 连续 429 次数，用于指数退避

let running = 0;
const queue = [];

function inCooldown() {
  return Date.now() < cooldownUntil;
}

function enterCooldown() {
  backoffLevel = Math.min(backoffLevel + 1, 5);
  // 5s, 10s, 20s, 40s, 60s
  const wait = Math.min(60000, 5000 * Math.pow(2, backoffLevel - 1));
  cooldownUntil = Date.now() + wait;
  return wait;
}

function clearCooldown() {
  backoffLevel = 0;
  cooldownUntil = 0;
}

function acquire() {
  return new Promise((resolve) => {
    const tryRun = async () => {
      if (running < MAX_CONCURRENT) {
        running++;
        // 保证两次请求之间有间隔，别把接口打爆
        const gap = MIN_GAP_MS - (Date.now() - lastSentAt);
        if (gap > 0) await new Promise((r) => setTimeout(r, gap));
        lastSentAt = Date.now();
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
      // 按输入长度动态计算，不要固定 8000。
      // 固定大值会让模型倾向于「多写」，明显变慢；
      // 太小又会截断 JSON。经验值：输入字符数 × 4，下限 800，上限 4000。
      max_tokens: Math.min(4000, Math.max(800, texts.join('').length * 3)),
    }),
  });

  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    if (resp.status === 401) throw new Error('API Key 无效，请到设置页检查');
    if (resp.status === 429) {
      // 进入冷却，并把等待时间告诉用户，别让他以为坏了
      const wait = enterCooldown();
      throw new Error(
        `请求太频繁（免费档并发有限）。已自动暂停 ${Math.round(wait / 1000)} 秒，之后继续翻译`
      );
    }
    throw new Error(`翻译服务出错（HTTP ${resp.status}）${body ? '：' + body.slice(0, 120) : ''}`);
  }

  // 成功了就清掉退避计数
  clearCooldown();

  const json = await resp.json();
  const msg = json?.choices?.[0]?.message || {};

  // 推理型模型（glm-5.x、deepseek-reasoner 等）会把思考过程放在
  // reasoning_content，正式答案放在 content。
  // 但在「只输出 JSON 数组」这类短任务上，它们有时会把全部内容
  // 都写进 reasoning_content，让 content 变成空字符串 ——
  // 这就是页面上反复出现「翻译服务没有返回内容」的真正原因。
  // 所以这里要同时兜住两个字段。
  let content = msg.content;

  if (!content || !String(content).trim()) {
    content = msg.reasoning_content || '';
  }

  if (!content || !String(content).trim()) {
    const finish = json?.choices?.[0]?.finish_reason;
    if (finish === 'length') {
      throw new Error('输出被截断，请换用 flash 类模型（如 glm-4.7-flash）');
    }
    throw new Error('模型返回空内容。推理型模型不适合本插件，建议改用 glm-4.7-flash 或 deepseek-chat');
  }

  return parseArray(content, texts.length);
}

// 容错解析：模型可能包 ```json 或前后加解释文字
//
// 关键改动：条数不匹配时**不再抛错**。
// 以前只要模型少返回一条，整个批次就被丢弃，
// 那批文字永远停在中文状态（标题这类长句最容易触发）。
// 现在改为：能对上的就用，对不上的返回 null，由上层单独重试。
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

  // 按位置对齐，缺的填 null，多的截掉
  const out = [];
  for (let i = 0; i < expectedLen; i++) {
    const v = arr[i];
    if (typeof v === 'string' && v.trim()) out.push(v);
    else out.push(null);
  }
  return out;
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

  // 冷却中直接返回，不要继续撞限流。
  // 未译的保留原文，content.js 之后会重新排队。
  if (inCooldown()) {
    const left = Math.ceil((cooldownUntil - Date.now()) / 1000);
    missIdx.forEach((i) => { results[i] = texts[i]; });
    return {
      ok: false,
      error: `限流冷却中，还需 ${left} 秒`,
      results,
      cooldown: left,
    };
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

    // 未译出的条目（模型少返回的那几条）收集起来，单独重试一次
    const retry = [];

    for (const batch of batchResults) {
      for (const item of batch) {
        if (item.translated) {
          results[item.idx] = item.translated;
          memCache.set(cacheKey(item.text, langCode), {
            v: item.translated,
            at: Date.now(),
          });
        } else {
          retry.push(item);
        }
      }
    }

    // 单独重试缺的那几条。条数少，成功率高，也快。
    // 上限 8 条：如果整批都失败，说明是网络或额度问题，
    // 逐条重试只会更慢，不如直接放过，用户滚动时会重新触发。
    if (retry.length) {
      // 只补 2 条，而且是顺序发不是并发。
      // 之前一次补 8 条并发，等于自己制造限流 —— 那才是 429 的源头。
      const retryBatches = retry.slice(0, 2).map((x) => [x]);
      const retried = await Promise.all(
        retryBatches.map(async (batch) => {
          await acquire();
          try {
            const out = await callLLM([batch[0].text], langCode, settings);
            return { item: batch[0], translated: out[0] };
          } catch {
            return { item: batch[0], translated: null };
          } finally {
            release();
          }
        })
      );

      // 超出重试上限的，保留原文
      for (const left of retry.slice(2)) {
        results[left.idx] = left.text;
      }

      for (const r of retried) {
        if (r.translated) {
          results[r.item.idx] = r.translated;
          memCache.set(cacheKey(r.item.text, langCode), {
            v: r.translated,
            at: Date.now(),
          });
        } else {
          // 实在翻不出来就保留原文，不阻塞其他内容
          results[r.item.idx] = r.item.text;
        }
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
