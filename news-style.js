// Стиль власника: бот порівнює свій текст із тим, що вийшло в канал після правок, і пише наступні новини ближче до нього
const F = require("./news-format");

const KEEP = 40, SHOW = 6, RULES = 12;
const blank = ()=>({ rules:[], dropped:[], edits:[], total:0 });
// Порівнюємо слова, а не оформлення: смайли, жирне й посилання сюди не входять
const words = (s)=>F.strip(s).replace(/\p{RI}{2}|\p{Extended_Pictographic}[\u200d\ufe0f\u{e0020}-\u{e007f}\p{Extended_Pictographic}\p{Emoji_Modifier}]*/gu, "").replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1").replace(/[*[\]]|__/g, "").replace(/^> ?/gm, "").replace(/^ *([1-9]\ufe0f?\u20e3|[—-] )/gm, "").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
const same = (a, b)=>words(a) === words(b);
const cut = (s)=>words(s).slice(0, 700);

// Правка опублікованого допису або null, якщо власник нічого не міняв. now: { title, body }
function edit(d, now){
  if(!d.ai) return null;
  const title = !same(d.ai.title, now.title), body = !same(d.ai.body, now.body), wishes = d.wishes || [];
  if(!title && !body) return null;
  return { at:Date.now(), kind:d.digest ? "digest" : "news", was:{ title:cut(d.ai.title), body:cut(d.ai.body) }, now:{ title:cut(now.title), body:cut(now.body) }, ...(wishes.length && { wishes }) };
}
function remember(style, e){ style.edits = [...style.edits, e].slice(-KEEP); style.total++; }

// Частина завдання для Claude: правила й останні приклади правок
function guide(style, kind = "news", examples = true){
  const rules = style.rules.map(r=>"- " + r.text), last = examples ? style.edits.filter(e=>e.kind === kind).slice(-SHOW) : [];
  if(!rules.length && !last.length) return "";
  return `\n\nСТИЛЬ ВЛАСНИКА. Так власник каналу виправляє твої тексти. Пиши одразу так, щоб виправляти не довелося. Точність змісту, відсутність повторів і формат полів важливіші за стиль; у виборі слів, довжині й тоні власник важливіший за решту порад.`
    + (rules.length ? `\nПравила:\n${rules.join("\n")}` : "")
    + (last.length ? `\nОстанні правки, body це весь текст під карткою. Переймай манеру, а факти звідси не бери:\n${last.map(e=>JSON.stringify({ було:e.was, стало:e.now, ...(e.wishes && { прохання:e.wishes }) })).join("\n")}` : "");
}

// Claude повернув новий список. Правила власника лишаються, прибрані ним не повертаються
function merge(style, found){
  const own = style.rules.filter(r=>r.own), known = new Set([...own.map(r=>r.text), ...style.dropped]);
  const fresh = [...new Set(found.map(t=>t.replace(/\s+/g, " ").trim().slice(0, 200)))].filter(t=>t && !known.has(t));
  style.rules = [...own, ...fresh.slice(0, Math.max(0, RULES - own.length)).map(text=>({ text }))];
}
// Правка списку на сайті. was: що було на сторінці, коли її відкрили, тож новіше правило не зникне
function save(style, was, now){
  const have = new Set(style.rules.map(r=>r.text)), gone = was.filter(t=>!now.includes(t));
  style.dropped = [...new Set([...style.dropped.filter(t=>!now.includes(t)), ...gone.filter(t=>have.has(t))])].slice(-60);
  style.rules = [...style.rules.filter(r=>!gone.includes(r.text)), ...now.filter(t=>!have.has(t)).map(text=>({ text, own:true }))].slice(0, 30);
}

module.exports = { blank, edit, remember, guide, merge, save };
