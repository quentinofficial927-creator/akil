// ============================================================
// AKIL · 站点配置
//
// 翻译引擎本身是通用的：它遍历页面上所有文本节点，
// 不依赖任何网站的 CSS 类名。
//
// 但每个网站都有一些「不该翻译」的元素，类名各不相同：
//   - 用户名、UP 主名、博主名（翻译人名会让人找不到作者）
//   - 弹幕（数量巨大、多为短语气词，翻了既费额度又没意义）
//   - 纯数字标签（时长、播放量）
//
// 所以这里按域名列出每个平台的排除规则。
//
// ──────────────────────────────────────────────
// 想加一个新网站？只做两步：
//   1. 在下面 SITES 里加一条（域名 + 要排除的类名）
//   2. 在 manifest.json 的 content_scripts.matches 和
//      host_permissions 里加该域名
// 引擎本身一行都不用改。
// ──────────────────────────────────────────────
//
// 注意：这个文件是「经典脚本」而不是 ES module。
// Manifest V3 的 content script 不支持 import，
// 所以它在 content.js 之前加载，通过 globalThis 共享数据。
// content script 运行在隔离环境里，不会污染网页自身的全局变量。
// ============================================================

(function () {
  'use strict';

  // 所有平台通用：HTML 标准元素或通用库，任何网站上都不该翻译
  const COMMON_SKIP = [
    // 非文本元素
    'script', 'style', 'noscript', 'svg', 'canvas', 'video', 'audio',
    // 代码
    'pre', 'code', 'kbd', 'samp', 'var',
    // 用户输入：翻译了会覆盖掉用户自己打的字
    'textarea', 'select', 'option',
    '[contenteditable="true"]',
    // 数学公式
    '.katex', '.MathJax', '.MathJax_Display',
    // 代码编辑器与高亮
    '.CodeMirror', '.highlight', '.hljs',
    // 我们自己插入的元素
    '[data-akil-skip]',
  ];

  // 各平台专属规则。match 用域名关键字匹配（hostname 包含即生效）
  const SITES = [
    {
      key: 'zhihu',
      name: '知乎',
      match: 'zhihu.com',
      skip: [
        '.UserLink', '.UserLink-link',
        '.AuthorInfo-name',
        '.CommentItem-metaName',
      ],
    },
    {
      key: 'bilibili',
      name: '哔哩哔哩',
      match: 'bilibili.com',
      skip: [
        // UP 主与用户名
        '.up-name', '.up-info-name', '.username',
        '.user-name', '.bili-video-card__info--author',
        '.reply-item .user-name', '.user-info .name',
        // 弹幕：量极大且多为「哈哈哈」「前排」这类，不值得翻
        '.bili-danmaku', '.danmaku-wrap', '.bpx-player-danmaku',
        '.b-danmaku',
        // 纯数字标签
        '.duration', '.bili-video-card__stats',
      ],
    },
    {
      key: 'douyin',
      name: '抖音',
      match: 'douyin.com',
      skip: [
        // 作者昵称与 @ 账号
        '[data-e2e="user-name"]',
        '[data-e2e="video-author-uniqueid"]',
        '[data-e2e="comment-username"]',
        '.author-name', '.nickname', '.account-name',
      ],
    },
    {
      key: 'xiaohongshu',
      name: '小红书',
      match: 'xiaohongshu.com',
      skip: [
        '.author-wrapper .name', '.nickname',
        '.user-nickname', '.author-name',
      ],
    },
    {
      key: 'weibo',
      name: '微博',
      match: 'weibo.com',
      skip: [
        '.head_name', '.user-name', '.W_fb',
        '.head-info_name', '.detail_nick',
      ],
    },
    {
      key: 'tieba',
      name: '百度贴吧',
      match: 'tieba.baidu.com',
      skip: [
        '.p_author_name', '.user_name', '.louzhubiaoshi',
      ],
    },
    {
      key: 'toutiao',
      name: '今日头条',
      match: 'toutiao.com',
      skip: [
        '.user-name', '.author-name', '.media-name',
      ],
    },
    {
      key: 'douban',
      name: '豆瓣',
      match: 'douban.com',
      skip: [
        '.author', '.user-name',
      ],
    },
  ];

  /**
   * 根据当前域名返回站点配置。
   * 没有专属配置时返回空规则 —— 引擎仍然能工作，
   * 只是用户名可能也被翻译。这是可接受的降级，页面不会坏。
   */
  function getSite(hostname) {
    const h = String(hostname || '').toLowerCase();
    for (const s of SITES) {
      if (h.includes(s.match)) return s;
    }
    return { key: '', name: '', match: '', skip: [] };
  }

  /** 拼出当前页面完整的 CSS 排除选择器 */
  function buildSkipSelector(hostname) {
    const site = getSite(hostname);
    return COMMON_SKIP.concat(site.skip).join(',');
  }

  // 暴露给 content.js（隔离环境，不影响网页本身）
  globalThis.AKIL_SITES = {
    COMMON_SKIP,
    SITES,
    getSite,
    buildSkipSelector,
  };
})();
