# AKIL — Read Chinese websites in your own language

**Team L'etoile** · Shenzhen University
Zhihu Hackathon S3 · Track: AI × Knowledge & Discovery

---

## The problem

China's best knowledge lives on Zhihu, Bilibili and Douyin. If you cannot read
Chinese, none of it is reachable. Existing translators break the page: you copy
text into another tab, lose the images, the links and the thread structure, and
you switch windows for every paragraph.

For one group this is sharper than for anyone else. Uyghur, Kazakh, Tibetan and
Mongolian speakers in China live surrounded by Chinese-language platforms, and
mainstream translation tools largely skip their languages.

## What AKIL does

A Chrome/Edge extension (Manifest V3) that translates Chinese pages in place,
into **12 languages**, without breaking the page.

Supported: Uyghur, Tibetan, Kazakh, Mongolian, Yi, Kyrgyz, Uzbek, Russian,
Arabic, Persian, Hindi, Thai.

Sites: Zhihu, Bilibili, Douyin, Xiaohongshu, Weibo, Baidu Tieba, Toutiao, Douban.

Three properties worth checking while testing:

1. **The page keeps working.** AKIL replaces text-node values only, never
   `innerHTML`. Images, links, icons and the site's own React event handlers
   stay intact. Buttons still click, videos still play.
2. **Full interface, not just the article.** Navigation, sidebar, buttons and
   comments are translated too, not only the main body.
3. **Right-to-left is real.** For Uyghur, Arabic and Persian the layout flips
   via `dir="rtl"` and CSS logical properties. The extension's own settings page
   is monolingual in the language you pick — no English, no Chinese left over.

---

## Install (for judges)

No build step, no npm install.

1. Open `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked** and select the `akil-ext/` folder
4. Click the AKIL icon in the toolbar and pick a language

## Running the translation

AKIL calls any **OpenAI-compatible** chat API. It ships with **no API key**, by
design — see Security below.

To test the live translation, open the extension's settings page and either:

- click a preset (DeepSeek, GLM, Hunyuan, Qwen) and paste **your own** key, or
- enter any OpenAI-compatible endpoint, key and model name manually

Then press **Test** to confirm the connection before browsing.

Without a key, AKIL still translates common interface terms from its built-in
dictionary (about 90 entries per language), so the navigation and buttons change
language immediately. Article bodies need the API.

### Settings reference

| Field | Example |
|---|---|
| API URL | `https://api.deepseek.com/v1` |
| Model | `deepseek-chat` |

Model names are normalized to lowercase automatically: several providers reject
`GLM-5.3-Flash` but accept `glm-5.3-flash`.

---

## Security and privacy

- **No API key is included in this submission.** Keys belong to whoever runs the
  extension.
- The key you enter is stored in `chrome.storage.local`, in your browser only.
  It is sent to the API endpoint you chose and nowhere else.
- The extension's private signing key (`.pem`) is deliberately excluded from
  this package.
- No analytics, no tracking, no backend server of our own.

---

## How it works

**Text discovery.** A `TreeWalker` over `SHOW_TEXT` collects every text node,
instead of matching a list of CSS selectors. Selector whitelists were the first
approach and they missed most of the interface; the walker raised captured nodes
from 9 to 31 on the same test page.

**Three-tier translation.** Built-in dictionary → local cache → LLM. Common
interface words never reach the network, so they appear instantly and cost
nothing.

**Viewport first.** An `IntersectionObserver` translates what is on screen; a
`MutationObserver` plus a periodic sweep catch content loaded later by the
site's own scripts.

**Rate-limit discipline.** One request at a time, 350 ms minimum gap, and an
exponential cooldown (5/10/20/40/60 s) on HTTP 429 during which nothing is sent.
This matters: an earlier version with parallel retries created its own 429 storm.

**Reasoning-model support.** Some models return their output in
`reasoning_content` and leave `content` empty. Both fields are read.

---

## Contents of this package

| Path | What it is |
|---|---|
| `akil-ext/` | The extension — load this folder unpacked |
| `AKIL-计划书.md` | Project plan and design rationale (Chinese) |
| `README.md` | This file |

Version 1.4.0.

---

## 评委快速上手（中文）

1. 打开 `chrome://extensions`，开启右上角「开发者模式」
2. 点「加载已解压的扩展程序」，选择 `akil-ext/` 文件夹
3. 点工具栏的 AKIL 图标，选择一种语言

本扩展**不包含 API Key**。要测试正文翻译，请在设置页选择一个服务商预设
（DeepSeek / GLM / 混元 / 通义），填入**您自己的** Key，点「测试」确认连通后再浏览。

不填 Key 时，界面词汇仍会由内置词典翻译（每种语言约 90 条），
导航和按钮会立即变成所选语言；文章正文需要 API。

设置页会**只用您选择的那一种语言**显示，不会出现中文或英文残留。
