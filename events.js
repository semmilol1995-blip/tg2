// Розклад турніру за посиланням на HLTV: чернетка на кожен день до кінця івенту.
// Сторінку HLTV не відкриваємо: правила сайту забороняють автоматичний збір. З посилання беремо лише назву турніру, а матчі дає API PandaScore.
const fs = require("fs");
const path = require("path");
const S = require("./dash-sources");
const A = require("./assets");
const autopost = require("./autopost");

const env = process.env;
const FILE = path.join(autopost.DIR, "events.json");
const API = "https://api.pandascore.co/csgo/";
const EVERY = 30 * 60e3;
const PER_CARD = 12;             // стільки матчів вміщує картка розкладу
const EVENING = 18;              // о котрій надсилати в чат розклад на завтра
let bot, db = { events:{} };

function load(){
  try{ db = { ...db, ...JSON.parse(fs.readFileSync(FILE, "utf8")) }; }
  catch(e){ if(e.code !== "ENOENT"){ fs.copyFileSync(FILE, FILE + ".bad"); console.log("EVENTS LOAD:", e.message); } }
}
function save(){
  fs.mkdirSync(autopost.DIR, { recursive:true });
  fs.writeFileSync(FILE + ".tmp", JSON.stringify(db));
  fs.renameSync(FILE + ".tmp", FILE);
}
const tell = (text)=>autopost.ADMINS.forEach(a=>bot.sendMessage(a, text).catch(()=>{}));

/* ---------- PANDASCORE ---------- */
const ready = ()=>!!env.PANDASCORE_TOKEN;
async function api(route, params, pages = 5){
  if(!ready()) throw new Error("Додайте PANDASCORE_TOKEN у Railway");
  const out = [];
  for(let n = 1; n <= pages; n++){
    const l = await S.http(`${API}${route}?${S.q({ ...params, per_page:100, page:n })}`, { headers:{ Authorization:"Bearer " + env.PANDASCORE_TOKEN } })
      .catch(e=>{ throw e.status === 401 || e.status === 403 ? new Error("PandaScore не прийняв ключ. Перевірте PANDASCORE_TOKEN у Railway") : e; });
    out.push(...l);
    if(l.length < 100) return out;
  }
  // неповний список прибрав би з розкладу справжні матчі
  throw new Error("PandaScore повернув забагато записів");
}
const matchesOf = (serie)=>api("matches", { "filter[serie_id]":serie, sort:"scheduled_at" });
const series = ()=>{
  const at = (days)=>new Date(Date.now() + days * S.DAY).toISOString();
  return api("series", { "range[begin_at]":`${at(-60)},${at(120)}`, sort:"begin_at" }, 20);
};

/* ---------- ЯКИЙ ЦЕ ТУРНІР ---------- */
const clean = (s)=>String(s || "").replace(/[|,\s]+/g, " ").trim();   // кома й риска в першому рядку картки мають своє значення
const words = (s)=>[...new Set(String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))];
function parseLink(url){
  const m = String(url || "").match(/^\s*(?:https?:\/\/)?(?:www\.)?hltv\.org\/events\/(\d+)\/([a-z0-9-]+)/i);
  if(!m) throw new Error("Потрібне посилання на сторінку турніру, наприклад https://www.hltv.org/events/1234/nazva-turniru");
  return { id:m[1], slug:m[2].toLowerCase(), url:`https://www.hltv.org/events/${m[1]}/${m[2].toLowerCase()}` };
}
function nameOf(s){
  const league = clean(s.league?.name), full = clean(s.full_name || s.name);
  return words(league).every(w=>words(full).includes(w)) ? full : clean(`${league} ${full}`);
}
const weight = (l)=>l.reduce((s, w)=>s + (/^20\d\d$/.test(w) ? .5 : 1), 0);
// Частка спільних слів у назві з посилання й назві в PandaScore: 1 це повний збіг
function likeness(slug, s){
  const a = words(slug), b = words(nameOf(s)), both = a.filter(w=>b.includes(w));
  return weight(both) / (weight(a) + weight(b) - weight(both) || 1);
}
function rank(slug, list){
  return list.filter(s=>!s.end_at || Date.parse(s.end_at) > Date.now() - S.DAY).map(s=>({ s, score:likeness(slug, s) })).filter(x=>x.score > 0).sort((a, b)=>b.score - a.score);
}
const sure = (r)=>r[0]?.score >= .6 && r[0].score - (r[1]?.score || 0) >= .15;
const brief = (s)=>({ id:s.id, name:nameOf(s), begin:Date.parse(s.begin_at) || 0, end:Date.parse(s.end_at) || 0 });

/* ---------- МАТЧІ -> РЯДКИ КАРТКИ ---------- */
const kyivTime = (t)=>new Date(t).toLocaleTimeString("uk-UA", { timeZone:"Europe/Kyiv", hour:"2-digit", minute:"2-digit" });
const kyivHour = ()=>+kyivTime(Date.now()).slice(0, 2);
const human = (day)=>new Date(day + "T12:00:00Z").toLocaleDateString("uk-UA", { day:"numeric", month:"long", timeZone:"UTC" });

const NICK = { natusvincere:"NAVI", ninjasinpyjamas:"NIP" };
function team(o){
  const name = clean(o?.opponent?.name);
  if(!name) return "TBD";
  const bare = name.replace(/^team\s+/i, "").replace(/\s+(team|e-?sports?|gaming|clan)$/i, "").trim() || name;
  return NICK[A.norm(name)] || (A.hasLogo(name) || A.hasLogo(bare) ? bare : name);
}
// «Semifinal 2», «Group A»: назва стадії українською, "" якщо не знаємо, як перекласти
function stage(text, many){
  const t = String(text || "").toLowerCase(), n = (re)=>(t.match(re) || [])[1], side = /upper|winner/.test(t) ? " верхньої сітки" : /lower|loser/.test(t) ? " нижньої сітки" : "";
  if(/grand[ -]?final/.test(t)) return "гранд-фінал";
  if(/(3rd|third)[ -]place/.test(t)) return "матч за 3 місце";
  if(/quarter[ -]?final/.test(t)) return (many ? "чвертьфінали" : "чвертьфінал") + side;
  if(/semi[ -]?final/.test(t)) return (many ? "півфінали" : "півфінал") + side;
  if(/(^|\s)final(?!s)/.test(t)) return "фінал" + side;
  if(n(/round of (\d+)/)) return `1/${n(/round of (\d+)/) / 2} фіналу`;
  if(n(/group ([a-h])(?![a-z])/)) return "група " + n(/group ([a-h])(?![a-z])/).toUpperCase();
  if(/group stage/.test(t)) return "груповий етап";
  if(/play-?offs?/.test(t)) return "плейоф";
  if(/play-?in/.test(t)) return "плей-ін";
  if(n(/stage (\d+)/)) return "етап " + n(/stage (\d+)/);
  if(n(/round (\d+)/)) return "раунд " + n(/round (\d+)/);
  return "";
}
function stageOf(list){
  const many = list.length > 1, common = (l)=>new Set(l).size === 1 ? l[0] : "";
  return common(list.map(m=>stage(/:/.test(m.name || "") ? m.name.split(":")[0] : "", many) || stage(m.tournament?.name, many))) || common(list.map(m=>stage(m.tournament?.name, many)));
}
// Матчі турніру -> картки: [{ key, day, tpl, title, lines }]
function cards(matches, name, today = S.kyivDay(Date.now())){
  const days = {};
  for(const m of matches){
    const at = Date.parse(m.scheduled_at || m.begin_at);
    if(!at || ["canceled", "postponed"].includes(m.status)) continue;
    const day = S.kyivDay(at);
    if(day >= today) (days[day] ||= []).push({ ...m, at });
  }
  return Object.keys(days).sort().flatMap(day=>{
    const list = days[day].sort((a, b)=>a.at - b.at || a.id - b.id), parts = Math.ceil(list.length / PER_CARD), size = Math.ceil(list.length / parts);
    return Array.from({ length:parts }, (_, i)=>{
      const part = list.slice(i * size, (i + 1) * size), st = stageOf(part), [, mm, dd] = day.split("-");
      const rows = part.map(m=>`${team(m.opponents?.[0])} vs ${team(m.opponents?.[1])} ${kyivTime(m.at)} bo${m.number_of_games >= 1 && m.number_of_games <= 9 ? m.number_of_games : 3}`);
      return { key:i ? `${day}#${i + 1}` : day, day, tpl:part.length === 1 ? "news25" : "news8", title:`Розклад на ${human(day)}: ${name}${parts > 1 ? `, частина ${i + 1}` : ""}`.slice(0, 140),
        lines:[`${name}${st ? ", " + st : ""} | ${dd}.${mm}`, ...rows].join("\n") };
    });
  });
}

/* ---------- ЧЕРНЕТКИ ---------- */
const drop = (id)=>autopost.peek(id)?.status === "new" && autopost.skip(id);
async function sync(ev){
  const all = await matchesOf(ev.serie);
  if(!db.events[ev.id]) return;                                  // турнір прибрали, поки чекали відповіді
  if(!all.length && Object.keys(ev.days).length) throw new Error("PandaScore повернув порожній розклад, чернетки лишаю як є");
  const today = S.kyivDay(Date.now()), now = cards(all, ev.name, today), keys = new Set(now.map(c=>c.key));
  for(const { key, day, ...card } of now){
    const old = ev.days[key];
    if(!old){
      ev.days[key] = { day, id:await autopost.quiet("", { ...card, event:ev.id }), lines:card.lines };
      save();
      continue;
    }
    if(old.lines === card.lines) continue;
    const d = autopost.peek(old.id);
    if(d?.status === "new"){
      if(d.lines.trim() === old.lines) await autopost.quiet(old.id, card);
      else tell(`⚠️ Розклад на ${human(day)} (${ev.name}) змінився, а чернетку ви правили самі, тож я її не чіпав.`);
    }else if(d?.status === "published") tell(`⚠️ Розклад на ${human(day)} (${ev.name}) змінився вже після публікації. Тепер так:\n${card.lines.split("\n").slice(1).join("\n")}`);
    old.lines = card.lines;
    save();
  }
  // день минув або його матчі перенесли: чернетка більше не потрібна. Виправлену власником на майбутній день лишаємо
  for(const [key, r] of Object.entries(ev.days)) if(!keys.has(key)){
    const d = autopost.peek(r.id);
    if(r.day < today || d?.lines.trim() === r.lines) await drop(r.id);
    delete ev.days[key];
  }
  Object.assign(ev, { at:Date.now(), error:"", matches:all.length });
  if(now.length) ev.last = now[now.length - 1].day;
  // турнір скінчився: нових матчів немає, а дата завершення минула (без дати чекаємо три дні після останнього матчу)
  ev.done = !now.length && (ev.end || Date.parse(ev.last || S.kyivDay(ev.added)) + 3 * S.DAY) < Date.now() - S.DAY;
  save();
  await announce(ev);
}
// У чат іде лише найближчий день: сьогоднішній одразу, завтрашній увечері
async function announce(ev){
  const today = S.kyivDay(Date.now()), next = S.kyivDay(Date.now() + S.DAY);
  for(const r of Object.values(ev.days)) if(!r.sent && (r.day === today || r.day === next && kyivHour() >= EVENING)){
    r.sent = true;
    if(autopost.peek(r.id)?.status === "new") await autopost.send(r.id).catch(e=>{ r.sent = false; console.log("EVENTS SEND:", e.message); });
    save();
  }
}

// Дії по одній: інакше дві перевірки створили б один день двічі
let queue = Promise.resolve();
const line = (fn)=>{ const p = queue.then(fn); queue = p.catch(()=>{}); return p; };

// Повертає { event } або { choose }, якщо назва турніру не збіглася впевнено
const add = (url, serie)=>line(async ()=>{
  const link = parseLink(url), list = await series(), ranked = rank(link.slug, list);
  const s = serie ? list.find(x=>x.id === +serie) : sure(ranked) && ranked[0].s;
  if(!s){
    if(serie || !ranked.length) throw new Error("PandaScore не має цього турніру. Він може з'явитися там ближче до початку.");
    return { choose:ranked.slice(0, 5).map(x=>brief(x.s)) };
  }
  const { id:serieId, ...rest } = brief(s), same = Object.values(db.events).find(e=>e.serie === serieId);
  if(same && !same.done){ await sync(same); return { event:view(same) }; }
  const ev = db.events[link.id] = { id:link.id, url:link.url, serie:serieId, ...rest, days:{}, added:Date.now(), done:false };
  save();
  try{ await sync(ev); }
  catch(e){ if(!Object.keys(ev.days).length){ delete db.events[ev.id]; save(); } throw e; }
  return { event:view(ev) };
});
const need = (id)=>{ const ev = Object.hasOwn(db.events, id) && db.events[id]; if(!ev) throw new Error("Турніру вже немає у списку"); return ev; };
const refresh = (id)=>line(async ()=>{ const ev = need(id); await sync(ev); return { event:view(ev) }; });
const remove = (id)=>line(async ()=>{
  const ev = need(id);
  for(const r of Object.values(ev.days)) if(autopost.peek(r.id)?.lines.trim() === r.lines) await drop(r.id);
  delete db.events[ev.id];
  save();
});

const view = (ev)=>({ id:ev.id, name:ev.name, url:ev.url, begin:ev.begin, end:ev.end, at:ev.at || 0, error:ev.error || "", done:!!ev.done, matches:ev.matches || 0,
  days:Object.values(ev.days).map(r=>({ day:r.day, id:r.id, count:r.lines.split("\n").length - 1, status:autopost.peek(r.id)?.status || "" })) });
const list = ()=>Object.values(db.events).sort((a, b)=>b.added - a.added).map(view);

async function tick(){
  for(const ev of Object.values(db.events)) if(!ev.done) await line(()=>db.events[ev.id] && sync(ev)).catch(e=>{ ev.error = e.message; save(); console.log("EVENTS:", ev.name, e.message); });
}
function start(b){
  bot = b;
  load();
  setTimeout(tick, 20e3);
  setInterval(tick, EVERY);
}

module.exports = { start, ready, add, refresh, remove, list, _test:{ parseLink, rank, sure, cards, stage, team, tick, db:()=>db } };
