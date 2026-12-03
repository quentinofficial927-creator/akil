// ============================================================
// AKIL · 语言配置
//
// 加新语言：在 LANGUAGES 加一条即可。
// 界面文案（UI_TEXT）没有对应条目时自动回退到英语，
// 不会出现空白按钮。
//
// 每门语言定义四件事：
//   dir   文字方向（rtl 从右往左）
//   font  字体栈。有些文字必须指定，否则显示成方块
//   lh    行高。阿拉伯书法体(nastaliq)字形高，行高要放大才不挤
//   rtl   是否 RTL（由 dir 推导，这里保留是为了可读性）
// ============================================================

export const LANGUAGES = {
  // ---------- 主力语言 ----------
  ug: {
    code: 'ug',
    label: 'ئۇيغۇرچە',
    zhName: '维吾尔语',
    promptName: '维吾尔语（使用阿拉伯字母的老维文，不是拉丁字母的新维文）',
    scriptName: '阿拉伯字母（老维文）',
    dir: 'rtl',
    // 现代印刷体（naskh），端正清晰，适合正文和官方出版物。
    // 之前用的 nastaliq 书法体太花哨，正文读起来累，已换掉。
    //
    // 字体栈顺序说明：
    //   SF Arabic      macOS 系统字体，字形端正、笔画均匀，最干净
    //   Geeza Pro      macOS 老牌阿拉伯字体，稍粗，作为备选
    //   Damascus       macOS，字形偏窄，再备选
    //   UKIJ Tuz Tom   新疆常用的维文标准字体，装了的话也能正常显示
    //   Noto Naskh     跨平台兜底（Windows/Linux）
    //
    // 实测注意：不要用 Al Nile，它缺「ئ」这个维吾尔语必需的字母。
    font: '"SF Arabic", "Geeza Pro", "Damascus", "UKIJ Tuz Tom", "Noto Naskh Arabic", "Segoe UI", Tahoma, sans-serif',
    // 印刷体字形纵向跨度比书法体小，行高 1.9 足够，不必像 nastaliq 那样 2.2
    lh: 1.9,
  },
  kk: {
    code: 'kk',
    label: 'Қазақша',
    zhName: '哈萨克语',
    promptName: '哈萨克语（使用西里尔字母，哈萨克斯坦通用的写法）',
    scriptName: '西里尔字母',
    dir: 'ltr',
    font: '"Noto Sans", "Segoe UI", "Helvetica Neue", Arial, sans-serif',
    lh: 1.75,
  },
  ru: {
    code: 'ru',
    label: 'Русский',
    zhName: '俄语',
    promptName: '俄语（标准现代俄语）',
    scriptName: '西里尔字母',
    dir: 'ltr',
    font: '"Noto Sans", "Segoe UI", "Helvetica Neue", Arial, sans-serif',
    lh: 1.75,
  },

  // ---------- 中国其他少数民族语言 ----------
  bo: {
    code: 'bo',
    label: 'བོད་ཡིག',
    zhName: '藏语',
    promptName: '藏语（使用藏文，卫藏方言的书面语）',
    scriptName: '藏文',
    dir: 'ltr',
    // Kailasa 是 macOS 自带藏文字体；Windows 用 Microsoft Himalaya
    font: '"Kailasa", "Noto Serif Tibetan", "Jomolhari", "Microsoft Himalaya", serif',
    lh: 2.0,
  },
  mn: {
    code: 'mn',
    label: 'Монгол',
    zhName: '蒙古语',
    promptName: '蒙古语（使用西里尔字母，蒙古国通用的写法）',
    scriptName: '西里尔字母',
    dir: 'ltr',
    font: '"Noto Sans", "Segoe UI", sans-serif',
    lh: 1.75,
  },
  ii: {
    code: 'ii',
    label: 'ꆈꌠꉙ',
    zhName: '彝语',
    promptName: '彝语（使用凉山规范彝文，彝文是音节文字）',
    scriptName: '彝文',
    dir: 'ltr',
    font: '"Noto Sans Yi", "Microsoft Yi Baiti", sans-serif',
    lh: 1.8,
  },

  // ---------- 中亚 ----------
  ky: {
    code: 'ky',
    label: 'Кыргызча',
    zhName: '吉尔吉斯语',
    promptName: '吉尔吉斯语（使用西里尔字母）',
    scriptName: '西里尔字母',
    dir: 'ltr',
    font: '"Noto Sans", "Segoe UI", sans-serif',
    lh: 1.75,
  },
  uz: {
    code: 'uz',
    label: 'Oʻzbekcha',
    zhName: '乌兹别克语',
    promptName: '乌兹别克语（使用拉丁字母，乌兹别克斯坦官方写法）',
    scriptName: '拉丁字母',
    dir: 'ltr',
    font: '"Noto Sans", "Segoe UI", sans-serif',
    lh: 1.75,
  },

  // ---------- 其他 RTL ----------
  ar: {
    code: 'ar',
    label: 'العربية',
    zhName: '阿拉伯语',
    promptName: '阿拉伯语（现代标准阿拉伯语）',
    scriptName: '阿拉伯字母',
    dir: 'rtl',
    font: '"Geeza Pro", "SF Arabic", "Noto Naskh Arabic", "Segoe UI", serif',
    lh: 2.0,
  },
  fa: {
    code: 'fa',
    label: 'فارسی',
    zhName: '波斯语',
    promptName: '波斯语（伊朗标准波斯语）',
    scriptName: '阿拉伯-波斯字母',
    dir: 'rtl',
    font: '"Geeza Pro", "Noto Naskh Arabic", "Segoe UI", serif',
    lh: 2.0,
  },

  // ---------- 南亚 / 东南亚 ----------
  hi: {
    code: 'hi',
    label: 'हिन्दी',
    zhName: '印地语',
    promptName: '印地语（使用天城文，标准印地语）',
    scriptName: '天城文',
    dir: 'ltr',
    font: '"Kohinoor Devanagari", "Noto Sans Devanagari", "Mangal", sans-serif',
    lh: 1.85,
  },
  th: {
    code: 'th',
    label: 'ไทย',
    zhName: '泰语',
    promptName: '泰语（标准泰语）',
    scriptName: '泰文',
    dir: 'ltr',
    font: '"Thonburi", "Noto Sans Thai", "Tahoma", sans-serif',
    lh: 1.9,
  },
};

export const LANG_CODES = Object.keys(LANGUAGES);

export function getLang(code) {
  return LANGUAGES[code] || LANGUAGES.ug;
}

// 所有语言一律平铺显示，不分组、不折叠。
//
// 为什么不分组：分组标题只能用某一种语言写。
// 如果写成「中国其他民族语言」，看不懂中文的藏族用户就永远找不到藏语 —
// 而这个插件存在的意义恰恰就是服务这些用户。
// 每种语言都是「主要语言」，一打开就能看见自己的那一行。
export const LANG_ORDER = [
  'ug', 'bo', 'kk', 'mn', 'ii', 'ky', 'uz', 'ru', 'ar', 'fa', 'hi', 'th',
];

// ============================================================
// 界面文案
//
// 说明：只提供我能确认准确性的语言。
// 藏语、彝语没有把握，故意不写 —— 宁可回退到英语，
// 也不能在界面上放一段可能是错的文字。
// 这两种语言的「内容翻译」由大模型负责，不受影响。
// ============================================================

export const UI_TEXT = {
  ug: {
    tagline: 'بىلىم، ئانا تىلىڭىزدا',
    langLabel: 'ئانا تىلىڭىز',
    enableLabel: 'تەرجىمىنى ئېچىش',
    showOriginalLabel: 'ئەسلى تېكىستنى كۆرسىتىش',
    changeLabel: 'ئۆزگەرتىش',
    saved: 'ساقلاندى',
    hint: 'زىيارەت قىلىۋاتقان بېتىڭىز ئاپتوماتىك تەرجىمە قىلىنىدۇ.',
  },
  kk: {
    tagline: 'Білім — ана тіліңізде',
    langLabel: 'Ана тіліңіз',
    enableLabel: 'Аударманы қосу',
    showOriginalLabel: 'Түпнұсқаны көрсету',
    changeLabel: 'Өзгерту',
    saved: 'Сақталды',
    hint: 'Ашқан бетіңіз автоматты түрде аударылады.',
  },
  ru: {
    tagline: 'Знания на твоём языке',
    langLabel: 'Ваш язык',
    enableLabel: 'Включить перевод',
    showOriginalLabel: 'Показать оригинал',
    changeLabel: 'Изменить',
    saved: 'Сохранено',
    hint: 'Открытая страница переводится автоматически.',
  },
  mn: {
    tagline: 'Мэдлэг — эх хэлээр тань',
    langLabel: 'Таны хэл',
    enableLabel: 'Орчуулгыг асаах',
    showOriginalLabel: 'Эх бичвэрийг харуулах',
    changeLabel: 'Өөрчлөх',
    saved: 'Хадгалсан',
    hint: 'Нээсэн хуудас тань автоматаар орчуулагдана.',
  },
  ky: {
    tagline: 'Билим — эне тилиңизде',
    langLabel: 'Тилиңиз',
    enableLabel: 'Которууну күйгүзүү',
    showOriginalLabel: 'Түпнусканы көрсөтүү',
    changeLabel: 'Өзгөртүү',
    saved: 'Сакталды',
    hint: 'Ачкан баракчаңыз автоматтык түрдө которулат.',
  },
  uz: {
    tagline: 'Bilim — ona tilingizda',
    langLabel: 'Tilingiz',
    enableLabel: 'Tarjimani yoqish',
    showOriginalLabel: 'Asl matnni koʻrsatish',
    changeLabel: 'Oʻzgartirish',
    saved: 'Saqlandi',
    hint: 'Ochgan sahifangiz avtomatik tarjima qilinadi.',
  },
  ar: {
    tagline: 'المعرفة بلغتك',
    langLabel: 'لغتك',
    enableLabel: 'تفعيل الترجمة',
    showOriginalLabel: 'إظهار النص الأصلي',
    changeLabel: 'تغيير',
    saved: 'تم الحفظ',
    hint: 'سيتم ترجمة الصفحة التي تفتحها تلقائيًا.',
  },
  fa: {
    tagline: 'دانش به زبان شما',
    langLabel: 'زبان شما',
    enableLabel: 'فعال کردن ترجمه',
    showOriginalLabel: 'نمایش متن اصلی',
    changeLabel: 'تغییر',
    saved: 'ذخیره شد',
    hint: 'صفحه‌ای که باز می‌کنید به‌طور خودکار ترجمه می‌شود.',
  },
  hi: {
    tagline: 'ज्ञान आपकी भाषा में',
    langLabel: 'आपकी भाषा',
    enableLabel: 'अनुवाद चालू करें',
    showOriginalLabel: 'मूल दिखाएं',
    changeLabel: 'बदलें',
    saved: 'सहेजा गया',
    hint: 'आपका खोला हुआ पृष्ठ स्वतः अनुवादित होगा।',
  },
  th: {
    tagline: 'ความรู้ในภาษาของคุณ',
    langLabel: 'ภาษาของคุณ',
    enableLabel: 'เปิดการแปล',
    showOriginalLabel: 'แสดงต้นฉบับ',
    changeLabel: 'เปลี่ยน',
    saved: 'บันทึกแล้ว',
    hint: 'หน้าที่คุณเปิดจะถูกแปลโดยอัตโนมัติ',
  },
  // 回退语言：藏语、彝语等没有可靠文案时用
  en: {
    tagline: 'Knowledge in your language',
    langLabel: 'Your language',
    enableLabel: 'Enable translation',
    showOriginalLabel: 'Show original',
    changeLabel: 'Change',
    saved: 'Saved',
    hint: 'The page you open is translated automatically.',
  },
};

export function getUI(code) {
  return UI_TEXT[code] || UI_TEXT.en;
}
