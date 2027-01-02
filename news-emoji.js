// Смайли власника: бот дивиться, які преміум-смайли він додав, замінив чи прибрав, і далі ставить їх так само
const F = require("./news-format");

const FREE = 24, SURE = 2;
const blank = ()=>({ off:{}, maybe:{}, free:[] });
const flag = (char)=>/^(\p{RI}{2}|🏴)/u.test(char);
const TOKEN = /\{([^\s{}:]{1,16}):(\d{10,25})\}/gu;

// Підпис каналу в кінці допису до тексту новини не належить
const unsigned = (body)=>uncast(String(body || "").replace(/\n{2,}[^\n]*СМУГАСТИЙ[^\n]*\s*$/u, ""));
// Рядки з трансляціями власник вмикає кнопкою: це не правка тексту, і вчитися на них бот не має
const uncast = (body)=>body.replace(/^(?:> ?)?(?:\{[^\s{}:]+:\d{10,25}\}\s*)*\[[^[\]\n]*\]\(https:\/\/(?:www\.)?(?:twitch\.tv|youtube\.com|youtu\.be)\/[^\s()]*\)[^\p{L}\p{N}\n]*$/gmu, "").replace(/\n{3,}/g, "\n\n").trim();
// Назва одразу після смайла: виділена жирним, відома боту або одне слово латиницею. Порожньо, якщо смайл стоїть сам по собі
function nameAfter(rest, known){
  const s = rest.replace(/^[\s*[]+/, ""), bold = rest.match(/^\s*\[?\*+\s*([^*\n]{2,40}?)\s*\*/)?.[1].replace(/[\s:.,!?]+$/, "") || "";
  if(known.has(bold)) return bold;
  const had = [...known.keys()].filter(n=>s.startsWith(n) && !/^[\p{L}\p{N}_]/u.test(s.slice(n.length))).sort((a, b)=>b.length - a.length)[0] || "";
  if(bold && bold.split(/\s+/).length <= 3 && /^[A-Z0-9][\w.'’ -]*$|^[a-z][\w.'’-]*$/i.test(bold) && /[a-z]/i.test(bold)) return bold.length > had.length && !(had && known.get(had).event) ? bold : had || bold;
  return had || s.match(/^[A-Za-z0-9][\w'’-]*[A-Za-z0-9]/)?.[0].match(/.*[A-Za-z].*/)?.[0] || "";
}

// names: { назва: { char, id } } поверх стандартних, його й доповнюємо. body: допис, який вийшов; was: як його розставив би бот (лише для наших новин); accent: акцент, який обрав бот
// Повертає, що нового бот зрозумів
function learn(names, marks, { body, was = "", accent, post = "", ours = true }){
  const text = unsigned(body), known = F.table(names), seen = new Set(), news = [], free = [];
  for(const m of text.matchAll(TOKEN)){
    if(F.isDigit(m[1]) || F.HEART === m[0]) continue;                       // цифри пунктів і серце ставить сам бот
    const [token, char, id] = m, rest = text.slice(m.index + token.length), known0 = F.ACCENTS[char] === id;
    const name = known0 ? "" : nameAfter(rest, known), old = known.get(name);
    if(name && old?.id === id){ seen.add(name); if(marks.off[name]){ delete marks.off[name]; news.push(`${char} ${name}: знову зі смайлом`); } continue; }
    if(name && !(F.ACCENTS[char] && !old?.event)){
      seen.add(name);
      // Прапор біля назви це точно її смайл. Інший міг стояти там заради жарту, тому чекаємо другого допису
      const at = `${name}:${id}`, posts = marks.maybe[at] = [...new Set([...(marks.maybe[at] || []), String(post)])];
      if(!flag(char) && posts.length < SURE) continue;
      delete marks.maybe[at];
      delete marks.off[name];
      // Інші написання тієї самої назви отримують той самий смайл
      for(const n of old && !old.event ? [...known].filter(([, x])=>x.id === old.id).map(([n])=>n) : [name]){ names[n] = { char, id }; known.set(n, names[n]); }
      news.push(`${char} ${name}${old ? ": замість " + old.char : ""}`);
      continue;
    }
    if(char === "📰" && /^\s*\*[^*\n]+:?\*:?\s*(\n|$)/.test(rest)) continue;        // чия цитата, це ставить сам бот
    if(!ours) continue;                              // з дописів, які власник пише сам, беремо лише назви
    const first = !text.slice(0, m.index).trim();
    if(first && known0 && (accent === undefined || accent === char)) continue;
    const from = text.lastIndexOf("\n", m.index) + 1, to = text.indexOf("\n", m.index);
    free.push({ char, id, post:String(post), text:short(text.slice(from, m.index) + `{${char}}` + text.slice(m.index + token.length, to < 0 ? undefined : to)) });
  }
  if(free.length){ marks.free = [...marks.free.filter(x=>x.post !== String(post)), ...free].slice(-FREE); news.push(...free.map(x=>`${x.char} «${x.text}»`)); }
  // Смайл, який поставив би бот, а власник лишив назву без нього
  for(const m of was ? was.matchAll(TOKEN) : []){
    const name = nameAfter(was.slice(m.index + m[0].length), known), k = known.get(name);
    if(!k || k.id !== m[2] || seen.has(name) || !new RegExp(`(?<![\\p{L}\\p{N}_])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "u").test(F.strip(text)) || text.includes(`:${k.id}}`)) continue;
    const posts = marks.off[name] = [...new Set([...(marks.off[name] || []), String(post)])];
    if(posts.length === SURE) news.push(`${name}: без смайла`);
  }
  return news;
}
const short = (s)=>s.replace(TOKEN, "").replace(/\]\([^)\s]+\)/g, "]").replace(/[*[\]]/g, "").trim().slice(0, 140);

// Смайли для розстановки: назви, з яких власник смайл прибирає, лишаються без нього
function table(names, marks){
  const known = F.table(names), out = { ...names };
  for(const [n, posts] of Object.entries(marks.off)) if(posts.length >= SURE && known.has(n)) out[n] = { ...known.get(n), mute:true };
  return out;
}
// Частина завдання для Claude: смайли, які власник ставить не біля назв
function guide(marks){
  if(!marks.free.length) return "";
  return `\n\nСМАЙЛИ ВЛАСНИКА. Біля назв бот ставить смайли сам. А ці власник додав у тексті своїми руками; у прикладах смайл стоїть у {дужках}. Якщо в новині такий самий настрій чи нагода, постав той самий смайл на таке саме місце в lead або text, теж у {дужках}. Лише зі списку, щонайбільше один на допис; сумніваєшся, не став.\n${marks.free.map(x=>"- " + x.text).join("\n")}`;
}
// {😂} від Claude -> преміум-смайл власника; чужі позначки прибираємо
function fill(text, marks){
  return String(text || "").replace(/\{([^\s{}:\d][^\s{}:]{0,15})\} ?/gu, (all, char)=>{ const x = marks.free.findLast(x=>x.char === char); return x ? `{${x.char}:${x.id}}${all.endsWith(" ") ? " " : ""}` : ""; });
}
module.exports = { unsigned, uncast, blank, learn, table, guide, fill, flag };
