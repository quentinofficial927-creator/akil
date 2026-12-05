// ============================================================
// AKIL · Content Script
//
// 遍历页面上所有文本节点并替换成母语。
// 导航栏、按钮、侧边栏、元信息、正文 —— 全覆盖。
//
// 只改文本节点的 nodeValue，不碰 innerHTML：
// 图片、链接、图标和知乎的 React 事件绑定都不受影响。
//
// Manifest V3 的 content script 不支持 ES import，
// 所以配置内联在本文件；字典在 background 里（那边是 module）。
// ============================================================

(function () {
  'use strict';

  // ---------- 语言配置 ----------
  const LANGUAGES = {
    ug: {
      dir: 'rtl',
      font: '"UKIJ Tuz", "Alkatip Basma", "Noto Naskh Arabic", "Scheherazade New", "Times New Roman", serif',
    },
    kk: { dir: 'ltr', font: '"Noto Sans", -apple-system, "Segoe UI", sans-serif' },
    ru: { dir: 'ltr', font: '"Noto Sans", -apple-system, "Segoe UI", sans-serif' },
  };

  function getLang(code) {
    return LANGUAGES[code] || LANGUAGES.ug;
  }

  // ---------- 状态 ----------
  let settings = { lang: 'ug', enabled: true, showOriginal: false };

  const pending = new Set();
  let flushTimer = null;
  let isFlushing = false;
  // 连续失败次数，用来限制重试，避免失败时无限刷 API
  let failCount = 0;
  // 与 background 同步的限流冷却时间戳
  let cooldownUntil = 0;

  const originalByNode = new Map();
  const originalByEl = new WeakMap();
  const seenNodes = new WeakSet();
  // 每个节点的尝试次数。失败可以重试，但不能无限重试。
  const nodeAttempts = new WeakMap();
  const MAX_ATTEMPTS = 3;

  // ---------- 启动 ----------
  async function init() {
    settings = await askSettings();
    if (!settings.enabled) return;

    document.documentElement.dataset.akilLang = settings.lang;
    injectFontStyle();
    replaceLogo();
    scanPage();
    startMutationObserver();
    startSafetySweep();
    setupHoverOriginals();
    chrome.storage.onChanged.addListener(onStorageChanged);
  }

  function askSettings() {
    return new Promise((resolve) => {
      const fallback = { lang: 'ug', enabled: true, showOriginal: false };
      try {
        chrome.runtime.sendMessage({ type: 'AKIL_GET_SETTINGS' }, (resp) => {
          resolve(chrome.runtime.lastError ? fallback : resp || fallback);
        });
      } catch {
        resolve(fallback);
      }
    });
  }

  // ---------- 字体 ----------
  // 有些文字必须指定字体，否则显示成方块。
  // 维吾尔语用 nastaliq 书法体，行高要比普通文字大得多，
  // 否则上下笔画会叠在一起。
  function injectFontStyle() {
    const old = document.getElementById('akil-font-style');
    if (old) old.remove();

    const lang = getLang(settings.lang);
    const style = document.createElement('style');
    style.id = 'akil-font-style';
    // 注意选择器必须带 [data-akil-translated="1"]：
    // <html> 上也有 data-akil-lang 标记，只写 [data-akil-lang] 会命中整个页面，
    // 把 nastaliq 字体和 2.2 的行高继承给中文，整页排版就毁了。
    // 只有真正替换过文字的元素才套用这套字体。
    style.textContent = `
      [data-akil-translated="1"] {
        font-family: ${lang.font} !important;
        line-height: ${lang.lh} !important;
      }
      [data-akil-rtl="1"] {
        direction: rtl;
        text-align: right;
      }
      /* 阿拉伯书法体字形纵向跨度大，加一点字距更好读 */
      ${lang.dir === 'rtl'
        ? '[data-akil-translated="1"] { letter-spacing: 0.2px; }'
        : ''}
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  // ---------- 左上角 logo 换成 AKIL ----------
  // 知乎 logo 是 SVG 图形不是文字，TreeWalker 看不到，单独处理
  function replaceLogo() {
    // 只在知乎替换 logo。
    // 在 B 站、抖音等平台把别人的 logo 换成 AKIL 是不对的 ——
    // 我们是帮用户读这些网站，不是冒充它们。
    if (CURRENT_SITE.key !== 'zhihu') return;

    const selectors = [
      '.ZhihuLogo',
      '[class*="ZhihuLogo"]',
      'a[aria-label="知乎"]',
      '.AppHeader-inner > a:first-child',
      '.Logo',
    ];

    let host = null;
    for (const sel of selectors) {
      try {
        host = document.querySelector(sel);
      } catch {
        continue;
      }
      if (host) break;
    }
    if (!host || host.dataset.akilLogo === '1') return;

    host.dataset.akilLogo = '1';

    // 隐藏原 SVG / 图片，保留链接可点
    host.querySelectorAll('svg, img').forEach((n) => {
      n.style.display = 'none';
    });

    const brand = document.createElement('span');
    brand.className = 'akil-brand';
    brand.setAttribute('data-akil-skip', '');
    brand.dir = 'ltr';
    brand.textContent = 'AKIL';
    host.appendChild(brand);
  }

  // ---------- 不翻译的区域 ----------
  // 规则来自 sites.js：通用规则 + 当前域名的专属规则。
  // sites.js 在本文件之前加载，通过 globalThis.AKIL_SITES 传入。
  //
  // 这样做的好处：加新平台只改 sites.js 和 manifest，引擎不用动。
  // 兜底：万一 sites.js 没加载上，用一份最小通用规则，
  // 保证扩展仍能工作而不是整个崩掉。
  const SKIP_TREE = (globalThis.AKIL_SITES
    ? globalThis.AKIL_SITES.buildSkipSelector(location.hostname)
    : [
        'script', 'style', 'noscript', 'svg', 'canvas', 'video', 'audio',
        'pre', 'code', 'kbd', 'samp', 'var',
        'textarea', 'select', 'option',
        '[contenteditable="true"]',
        '.katex', '.MathJax', '.CodeMirror', '.highlight',
        '[data-akil-skip]',
      ].join(','));

  // 当前站点信息，用于日志和 logo 替换判断
  const CURRENT_SITE = globalThis.AKIL_SITES
    ? globalThis.AKIL_SITES.getSite(location.hostname)
    : { key: '', name: '' };

  function inSkippedTree(node) {
    const el = node.parentElement;
    if (!el) return true;
    return !!(el.closest && el.closest(SKIP_TREE));
  }

  // 导航和按钮常常只有两三个字，所以最小长度放宽到 1
  function isTranslatable(text) {
    if (!text) return false;
    const s = text.trim();
    if (!s || s.length > 2000) return false;
    if (!/[\u4e00-\u9fa5]/.test(s)) return false;
    if (/^[\d\s.,:;!?%+\-—–/\\()[\]{}"'“”‘’、。，：；！？…·|]+$/.test(s)) return false;
    return true;
  }

  // ---------- 遍历所有文本节点 ----------
  function collectTextNodes(root) {
    const out = [];
    if (!root) return out;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (seenNodes.has(node)) return NodeFilter.FILTER_REJECT;
        if (inSkippedTree(node)) return NodeFilter.FILTER_REJECT;
        if (!isTranslatable(node.nodeValue)) return NodeFilter.FILTER_REJECT;

        // 隐藏元素不翻，省额度
        const el = node.parentElement;
        if (el) {
          const cs = window.getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden') {
            return NodeFilter.FILTER_REJECT;
          }
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    let n;
    while ((n = walker.nextNode())) out.push(n);
    return out;
  }

  // ---------- 只翻译看得到的部分 ----------
  // v2 一度改成「整页一次翻完」，结果打开一个信息流页面要发十几个请求，
  // 前几屏反而迟迟不出来 —— 慢就慢在这里。
  // 改回 IntersectionObserver：只翻接近视口的文本，滚动时再翻下面的。
  let viewportObserver = null;

  function ensureViewportObserver() {
    if (viewportObserver) return viewportObserver;

    viewportObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target;
          viewportObserver.unobserve(el);

          // 元素进入视野后，才把它的文本节点放进待翻译队列
          for (const node of collectTextNodes(el)) {
            if (seenNodes.has(node)) continue;
            seenNodes.add(node);
            pending.add(node);
          }
        }
        if (pending.size || pendingAttrs.size) scheduleFlush();
      },
      // 提前 400px 开始翻，用户滚到时基本已经好了
      { rootMargin: '400px 0px', threshold: 0.01 }
    );

    return viewportObserver;
  }

  function scanPage(root) {
    const target = root || document.body;
    if (!target) return;

    const base = target.nodeType === Node.ELEMENT_NODE ? target : document.body;
    const obs = ensureViewportObserver();

    // 先看整块文本（导航、按钮这类短元素直接排队，不必等滚动）
    const blocks = [];
    const walker = document.createTreeWalker(base, NodeFilter.SHOW_ELEMENT, {
      acceptNode(el) {
        if (el.dataset && el.dataset.akilSeen === '1') return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    let el;
    while ((el = walker.nextNode())) blocks.push(el);

    for (const block of blocks) {
      if (block.dataset) block.dataset.akilSeen = '1';
      obs.observe(block);
    }

    collectPlaceholders(base);

    // 页面刚打开时，先把当前视口内的元素立刻处理一次，
    // 避免用户盯着空白等 IntersectionObserver 的首次回调
    triggerVisibleNow();
  }

  // 立刻处理视口内的元素（首次加载 / 切换页面后调用）
  function triggerVisibleNow() {
    const vh = window.innerHeight;
    const all = document.querySelectorAll('[data-akil-seen="1"]');

    let count = 0;
    for (const el of all) {
      if (count >= 120) break; // 单次上限，防止一次性塞爆队列
      const r = el.getBoundingClientRect();
      if (r.bottom < -400 || r.top > vh + 400) continue;

      for (const node of collectTextNodes(el)) {
        if (seenNodes.has(node)) continue;
        seenNodes.add(node);
        pending.add(node);
        count++;
      }
    }

    if (pending.size || pendingAttrs.size) scheduleFlush();
  }

  // ---------- 输入框提示文字 ----------
  // placeholder 是属性不是文本节点，TreeWalker 看不到，但用户看得见
  const pendingAttrs = new Map();

  function collectPlaceholders(root) {
    let nodes;
    try {
      nodes = root.querySelectorAll('input[placeholder], textarea[placeholder]');
    } catch {
      return;
    }

    for (const el of nodes) {
      if (el.dataset.akilPh === '1') continue;
      const text = el.getAttribute('placeholder');
      if (!isTranslatable(text)) continue;
      el.dataset.akilPh = '1';
      pendingAttrs.set(el, text);
    }

    if (root.matches && root.matches('input[placeholder], textarea[placeholder]')) {
      if (root.dataset.akilPh !== '1') {
        const text = root.getAttribute('placeholder');
        if (isTranslatable(text)) {
          root.dataset.akilPh = '1';
          pendingAttrs.set(root, text);
        }
      }
    }
  }

  // ---------- 批量发送 ----------
  function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushPending();
    }, 200);
  }

  async function flushPending() {
    if (isFlushing) return;
    if (pending.size === 0 && pendingAttrs.size === 0) return;
    isFlushing = true;

    const batch = [...pending].slice(0, 60);
    batch.forEach((n) => pending.delete(n));

    const texts = [];
    const nodes = [];

    for (const node of batch) {
      if (!node.parentElement || !node.isConnected) continue;

      const original = node.nodeValue;
      if (!isTranslatable(original)) continue;

      originalByNode.set(node, original);
      texts.push(original.trim());
      nodes.push(node);
      markLoading(node.parentElement);
    }

    // 顺带把 placeholder 一起发，省请求数
    const attrEls = [...pendingAttrs.keys()].slice(0, 10);
    const attrTexts = [];
    for (const el of attrEls) {
      const t = pendingAttrs.get(el);
      pendingAttrs.delete(el);
      if (!el.isConnected) continue;
      attrTexts.push({ el, text: t });
      texts.push(t.trim());
    }

    if (texts.length === 0) {
      isFlushing = false;
      if (pending.size || pendingAttrs.size) scheduleFlush();
      return;
    }

    try {
      const resp = await sendTranslate(texts, settings.lang);

      // 关键：即使整批标记失败，background 也可能已经通过字典
      // 译出了一部分（导航、按钮）。先把拿到的尽量用上，
      // 否则「赞同」「分享」这种字典里有的词会白白丢掉。
      const partial = resp && Array.isArray(resp.results) ? resp.results : [];

      nodes.forEach((node, i) => {
        const translated = partial[i];
        if (!node || !node.isConnected || !translated) return;
        // 译文和原文一样说明没真正翻译（降级填回的原文），跳过
        if (translated.trim() === (node.nodeValue || '').trim()) return;
        applyToNode(node, translated);
      });

      attrTexts.forEach((item, k) => {
        const translated = partial[nodes.length + k];
        if (!translated || !item.el.isConnected) return;
        if (translated.trim() === item.text.trim()) return;
        item.el.setAttribute('placeholder', translated);
      });

      nodes.forEach((n) => unmarkLoading(n.parentElement));

      // 判断哪些节点真的没译出来：
      // 结果缺失，或结果与原文相同（降级填回的原文），都算失败。
      const failed = [];
      nodes.forEach((n, i) => {
        const t = partial[i];
        if (!t || t.trim() === (n.nodeValue || '').trim()) failed.push(n);
      });

      failed.forEach((n) => {
        const a = (nodeAttempts.get(n) || 0) + 1;
        nodeAttempts.set(n, a);
        // 关键：把节点从「已处理」里移除，否则它永远停在中文。
        // seenNodes 是 WeakSet，支持 delete。
        if (a <= MAX_ATTEMPTS && n.isConnected) {
          seenNodes.delete(n);
          // 退避重试：1.5s / 3s / 4.5s
          setTimeout(() => {
            if (n.isConnected) {
              pending.add(n);
              scheduleFlush();
            }
          }, 1500 * a);
        }
      });

      // background 告知「限流中」，记下来，暂停自动补翻
      if (resp && resp.cooldown) {
        cooldownUntil = Date.now() + resp.cooldown * 1000;
      }

      if (!resp || !resp.ok) {
        failCount++;
        if (failCount === 1 || failCount % 5 === 0) {
          toast(resp && resp.error ? resp.error : '部分内容翻译失败');
        }
      } else {
        failCount = 0;
      }
    } catch (e) {
      nodes.forEach((n) => unmarkLoading(n.parentElement));
      failCount++;
      if (failCount === 1) {
        toast('翻译出错：' + ((e && e.message) || '未知错误'));
      }
    }

    isFlushing = false;
    // 必须无条件继续处理队列。
    // 之前在失败分支提前 return，导致一次失败就让后面所有内容永远停在中文。
    if (pending.size || pendingAttrs.size) scheduleFlush();
  }

  function sendTranslate(texts, lang) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'AKIL_TRANSLATE', texts, lang }, (resp) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(resp);
        });
      } catch (e) {
        resolve({ ok: false, error: e.message });
      }
    });
  }

  // ---------- 写回译文 ----------
  function applyToNode(node, translated) {
    const lang = getLang(settings.lang);
    const orig = node.nodeValue || '';

    // 保留原文前后空白，否则「赞同 1463」会粘在一起
    const leading = orig.match(/^\s*/)[0];
    const trailing = orig.match(/\s*$/)[0];

    node.nodeValue = leading + translated + trailing;

    const el = node.parentElement;
    if (!el) return;

    const prev = originalByEl.get(el);
    originalByEl.set(el, prev ? prev + ' ' + orig.trim() : orig.trim());

    el.dataset.akilTranslated = '1';
    // 这个标记让 CSS 套用对应语言的字体和行高
    el.dataset.akilLang = settings.lang;

    if (lang.dir === 'rtl') {
      el.dataset.akilRtl = '1';
      el.setAttribute('dir', 'rtl');
    } else {
      el.dataset.akilLtr = '1';
      el.setAttribute('dir', 'ltr');
    }
  }

  // ---------- 加载提示 ----------
  function markLoading(el) {
    if (!el || el.dataset.akilLoading === '1') return;
    el.dataset.akilLoading = '1';
  }

  function unmarkLoading(el) {
    if (!el) return;
    delete el.dataset.akilLoading;
  }

  // ---------- 悬停 / 长按看原文 ----------
  let tooltipEl = null;
  let tooltipTimer = null;

  function setupHoverOriginals() {
    document.addEventListener('mouseover', (e) => {
      const el = e.target.closest && e.target.closest('[data-akil-translated="1"]');
      if (!el) return;
      const orig = originalByEl.get(el);
      if (orig) showTooltip(el, orig);
    });

    document.addEventListener('mouseout', (e) => {
      const el = e.target.closest && e.target.closest('[data-akil-translated="1"]');
      if (el) hideTooltip();
    });

    let pressTimer = null;
    document.addEventListener('touchstart', (e) => {
      const el = e.target.closest && e.target.closest('[data-akil-translated="1"]');
      if (!el) return;
      const orig = originalByEl.get(el);
      if (!orig) return;
      pressTimer = setTimeout(() => {
        showTooltip(el, orig);
        if (navigator.vibrate) navigator.vibrate(20);
      }, 600);
    }, { passive: true });

    document.addEventListener('touchend', () => {
      clearTimeout(pressTimer);
      setTimeout(hideTooltip, 2500);
    });
  }

  function showTooltip(anchor, text) {
    clearTimeout(tooltipTimer);
    tooltipTimer = setTimeout(() => {
      hideTooltip();

      const tip = document.createElement('div');
      tip.className = 'akil-tooltip';
      tip.setAttribute('data-akil-skip', '');
      tip.dir = 'ltr';
      tip.textContent = text.length > 400 ? text.slice(0, 400) + '…' : text;
      document.body.appendChild(tip);

      const r = anchor.getBoundingClientRect();
      tip.style.top = `${window.scrollY + r.bottom + 8}px`;

      let left = window.scrollX + r.left;
      const maxLeft = window.scrollX + window.innerWidth - tip.offsetWidth - 12;
      if (left > maxLeft) left = Math.max(12, maxLeft);
      tip.style.left = `${left}px`;

      tooltipEl = tip;
    }, 500);
  }

  function hideTooltip() {
    clearTimeout(tooltipTimer);
    if (tooltipEl) {
      tooltipEl.remove();
      tooltipEl = null;
    }
  }

  // ---------- 安全网：定期扫一遍漏掉的中文 ----------
  // 为什么需要：IntersectionObserver 在知乎这种单页应用里并不总是可靠 ——
  // 元素可能在观察之后才被 React 填充内容，或者从隐藏变可见时没有触发回调。
  // 结果就是某些区块（尤其是信息流卡片）永远停在中文。
  // 这里每 2.5 秒轻量扫一次，把还没翻译的中文补上。
  // 有 attempt 上限，不会无限刷 API。
  let sweepTimer = null;

  function startSafetySweep() {
    if (sweepTimer) clearInterval(sweepTimer);

    sweepTimer = setInterval(() => {
      if (!settings.enabled) return;
      if (isFlushing) return;          // 正在翻译就等下一轮
      if (pending.size > 5) return;
      // 服务端限流冷却期内完全停手，否则越撞越深
      if (cooldownUntil && Date.now() < cooldownUntil) return;

      let found = 0;

      for (const node of collectTextNodes(document.body)) {
 if (found >= 8) break;         // 每轮最多补 8 条：之前 25 条等于持续制造 429
        if ((nodeAttempts.get(node) || 0) >= MAX_ATTEMPTS) continue;

        seenNodes.add(node);
        pending.add(node);
        found++;
      }

      if (found) scheduleFlush();
    }, 5000);
  }

  // ---------- 监听 DOM 变化 ----------
  let mutationTimer = null;

  // 累积待扫描的根节点。
  // 必须放在回调外面：之前写在回调内部，每次 clearTimeout 重置节流时，
  // 上一批 roots 会连同被取消的定时器一起丢掉。
  // 知乎的 React 持续触发 mutation，定时器被反复重置，
  // 结果信息流和侧边栏永远排不上扫描 —— 这是正文翻不出来的根本原因。
  const pendingRoots = new Set();
  let mutationDeadline = 0;

  function startMutationObserver() {
    const mo = new MutationObserver((mutations) => {
      const roots = pendingRoots;

      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            // 忽略自己插入的，否则会无限循环
            if (node.classList && (
              node.classList.contains('akil-tooltip') ||
              node.classList.contains('akil-toast')
            )) continue;
            roots.add(node);
          } else if (node.nodeType === Node.TEXT_NODE) {
            if (!seenNodes.has(node) && !inSkippedTree(node) && isTranslatable(node.nodeValue)) {
              seenNodes.add(node);
              pending.add(node);
            }
          }
        }

        // 已有文本节点被改写（React 更新文案时常见）
        if (m.type === 'characterData') {
          const node = m.target;
          if (node.nodeType === Node.TEXT_NODE &&
              !originalByNode.has(node) &&
              !inSkippedTree(node) &&
              isTranslatable(node.nodeValue)) {
            seenNodes.add(node);
            pending.add(node);
          }
        }
      }

      if (roots.size === 0 && pending.size === 0 && pendingAttrs.size === 0) return;

      // 节流，但必须有上限。
      // 知乎的 React 持续产生 mutation，如果每次都无条件重置定时器，
      // 扫描会被无限推迟、永远不执行。
      // 规定：最多推迟到首次触发后 1 秒，到点必须扫一次。
      const now = Date.now();
      if (!mutationDeadline) mutationDeadline = now + 1000;

      const wait = Math.min(350, Math.max(0, mutationDeadline - now));

      clearTimeout(mutationTimer);
      mutationTimer = setTimeout(() => {
        mutationDeadline = 0;

        // 取出并清空，避免和新进来的 mutation 互相干扰
        const batch = [...pendingRoots];
        pendingRoots.clear();

        for (const r of batch) {
          if (r.isConnected) scanPage(r);
        }

        // logo 可能在页面切换后被 React 重建
        replaceLogo();

        if (pending.size || pendingAttrs.size) scheduleFlush();
      }, wait);
    });

    mo.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  // ---------- 设置变化 ----------
  async function onStorageChanged(changes, area) {
    if (area !== 'local') return;

    const relevant = changes.akil_lang || changes.akil_enabled || changes.akil_show_original;
    if (!relevant) return;

    const prevLang = settings.lang;
    settings = await askSettings();

    // 关闭翻译 / 换语言：刷新最干净，避免半中半外
    if (!settings.enabled) {
      location.reload();
      return;
    }
    if (changes.akil_lang && settings.lang !== prevLang) {
      location.reload();
      return;
    }

    if (changes.akil_show_original) {
      toggleOriginalView(settings.showOriginal);
    }
  }

  // 「显示原文」开关：按文本节点逐个换，排版完全不动
  function toggleOriginalView(showOriginal) {
    for (const [node, orig] of originalByNode.entries()) {
      if (!node.isConnected) continue;

      if (showOriginal) {
        if (!node.__akilTranslated) node.__akilTranslated = node.nodeValue;
        node.nodeValue = orig;
      } else if (node.__akilTranslated) {
        node.nodeValue = node.__akilTranslated;
      }
    }

    // 原文是中文，强制 LTR；换回译文时恢复语言方向
    document.querySelectorAll('[data-akil-rtl="1"]').forEach((el) => {
      el.setAttribute('dir', showOriginal ? 'ltr' : 'rtl');
    });
  }

  // ---------- 右下角提示 ----------
  let toastEl = null;

  function toast(msg) {
    if (toastEl) toastEl.remove();

    const el = document.createElement('div');
    el.className = 'akil-toast';
    el.setAttribute('data-akil-skip', '');
    el.dir = 'ltr';

    const text = document.createElement('span');
    text.textContent = msg;
    el.appendChild(text);

    const close = document.createElement('button');
    close.textContent = '×';
    close.className = 'akil-toast-close';
    close.onclick = () => el.remove();
    el.appendChild(close);

    document.body.appendChild(el);
    toastEl = el;

    setTimeout(() => {
      if (el.isConnected) el.remove();
    }, 8000);
  }

  // ---------- 启动 ----------
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
