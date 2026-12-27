// Розклад турніру з HLTV: чернетка на кожен день до кінця івенту.
// Сторінку HLTV не відкриваємо: правила сайту забороняють автоматичний збір. З посилання беремо назву турніру, а список матчів власник копіює сам.
const fs = require("fs");
const path = require("path");
const S = require("./dash-sources");
const A = require("./assets");
const autopost = require("./autopost");
const matchList = require("./match-list");

const FILE = path.join(autopost.DIR, "events.json");
const EVERY = 30 * 60e3;
const PER_CARD = 12;             // стільки матчів вміщує картка розкладу
const EVENING = 18;              // о котрій надсилати в чат розклад на завтра
let db = { events:{} };

function load(){
  try{ db = { ...db, ...JSON.parse(fs.readFileSync(FILE, "utf8")) }; }
  catch(e){ if(e.code !== "ENOENT"){ fs.copyFileSync(FILE, FILE + ".bad"); console.log("EVENTS LOAD:", e.message); } }
}
function save(){
  fs.mkdirSync(autopost.DIR, { recursive:true });
  fs.writeFileSync(FILE + ".tmp", JSON.stringify(db));
  fs.renameSync(FILE + ".tmp", FILE);
}

/* ---------- ТУРНІР І ЧАС ---------- */
const clean = (s)=>String(s || "").replace(/[|,\s]+/g, " ").trim();   // кома й риска в першому рядку картки мають своє значення
const CAPS = new Set("blast esl pgl iem cct esea starladder fissure ecl epl dach eu na sa mena cs2 cs lan ii iii iv vi".split(" "));
function parseLink(url){
  const m = String(url || "").match(/^\s*(?:https?:\/\/)?(?:www\.)?hltv\.org\/events\/(\d+)\/([a-z0-9-]+)/i), slug = m && m[2].toLowerCase();
  if(!m || ["matches", "results", "stats"].includes(slug)) throw new Error("Потрібне посилання на сторінку турніру, наприклад https://www.hltv.org/events/1234/nazva-turniru");
  return { id:m[1], url:`https://www.hltv.org/events/${m[1]}/${slug}`, name:slug.split("-").filter(Boolean).map(w=>w === "starladder" ? "StarLadder" : CAPS.has(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)).join(" ") };
}
// HLTV показує час у поясі, вибраному на сайті. Година й дата в цьому поясі -> мить
const ZONES = { kyiv:"Europe/Kyiv", cet:"Europe/Copenhagen" };
function moment(day, time, zone){
  const utc = Date.parse(`${day}T${time}:00Z`), local = Date.parse(new Date(utc).toLocaleString("sv-SE", { timeZone:zone }).replace(" ", "T") + "Z");
  return utc - (local - utc);
}

/* ---------- МАТЧІ -> РЯДКИ КАРТКИ ---------- */
const kyivTime = (t)=>new Date(t).toLocaleTimeString("uk-UA", { timeZone:"Europe/Kyiv", hour:"2-digit", minute:"2-digit" });
const kyivHour = ()=>+kyivTime(Date.now()).slice(0, 2);
const human = (day)=>new Date(day + "T12:00:00Z").toLocaleDateString("uk-UA", { day:"numeric", month:"long", timeZone:"UTC" });

const NICK = { natusvincere:"NAVI", ninjasinpyjamas:"NIP" };
function team(t){
  const name = clean(t);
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
const stageOf = (list)=>{ const l = new Set(list.map(m=>stage(m.stage, list.length > 1))); return l.size === 1 ? [...l][0] : ""; };
// Матчі по днях -> картки: [{ key, day, tpl, title, lines }]
function cards(days, name){
  return Object.keys(days).sort().flatMap(day=>{
    const list = days[day], parts = Math.ceil(list.length / PER_CARD), size = Math.ceil(list.length / parts);
    return Array.from({ length:parts }, (_, i)=>{
      const part = list.slice(i * size, (i + 1) * size), st = stageOf(part), [, mm, dd] = day.split("-");
      const rows = part.map(m=>`${team(m.a)} vs ${team(m.b)} ${kyivTime(m.at)} bo${m.bo >= 1 && m.bo <= 9 ? m.bo : 3}`);
      return { key:i ? `${day}#${i + 1}` : day, day, tpl:part.length === 1 ? "news25" : "news8", title:`Розклад на ${human(day)}: ${name}${parts > 1 ? `, частина ${i + 1}` : ""}`.slice(0, 140),
        lines:[`${name}${st ? ", " + st : ""} | ${dd}.${mm}`, ...rows].join("\n") };
    });
  });
}

/* ---------- ЧЕРНЕТКИ ---------- */
const drop = (id)=>autopost.peek(id)?.status === "new" && autopost.skip(id);
// Чернетка потрібна, доки її день не минув
async function expire(ev){
  const today = S.kyivDay(Date.now());
  for(const [key, r] of Object.entries(ev.days)) if(r.day < today){ await drop(r.id); delete ev.days[key]; }
  for(const day of Object.keys(ev.matches)) if(day < today) delete ev.matches[day];
  ev.done = !Object.keys(ev.days).length;
  save();
}
// Новий список поверх старого. Дні поза списком лишаються; повертає примітки для власника
async function apply(ev, list){
  const now = Date.now(), today = S.kyivDay(now), days = {}, notes = [];
  for(const m of list){ const day = S.kyivDay(m.at); if(day >= today) (days[day] ||= []).push(m); }
  const got = Object.keys(days).sort();
  if(!got.length) throw new Error("У списку лише матчі, які вже минули");
  // HLTV прибирає зі списку матчі, що вже почалися, а в розкладі на сьогодні вони мають лишитися
  if(days[today]){
    const has = new Set(days[today].map(m=>m.a + "|" + m.b));
    days[today].push(...(ev.matches[today] || []).filter(m=>m.at < now && !has.has(m.a + "|" + m.b)));
  }
  for(const day of got) days[day].sort((a, b)=>a.at - b.at);
  // день усередині списку, якого там уже немає: матчі перенесли
  for(const day of Object.keys(ev.matches)) if(day > got[0] && day < got[got.length - 1] && !days[day]) delete ev.matches[day];
  Object.assign(ev.matches, days);

  const all = cards(ev.matches, ev.name), keys = new Set(all.map(c=>c.key));
  for(const { key, day, ...card } of all){
    const old = ev.days[key], d = old && autopost.peek(old.id);
    if(!old) ev.days[key] = { day, id:await autopost.quiet("", { ...card, event:ev.id }), lines:card.lines };
    else if(old.lines !== card.lines){
      if(d?.status === "new" && d.lines.trim() === old.lines) await autopost.quiet(old.id, card);
      else if(d?.status === "new") notes.push(`${human(day)}: чернетку ви правили самі, тож я її не змінив.`);
      else if(d?.status === "published") notes.push(`${human(day)}: розклад уже опубліковано, а матчі змінилися.`);
      old.lines = card.lines;
    }
    save();
  }
  for(const [key, r] of Object.entries(ev.days)) if(!keys.has(key)){
    if(autopost.peek(r.id)?.lines.trim() === r.lines) await drop(r.id);
    delete ev.days[key];
  }
  Object.assign(ev, { at:now, done:false });
  save();
  await announce(ev);
  return notes;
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

// Новий турнір або новіший список для того, що вже є. Посилання необов'язкове, якщо назва турніру є в тексті
// zone: у якому поясі час у списку, day: дата для матчів без дати
const add = (url, text, zone, day)=>line(async ()=>{
  const link = url ? parseLink(url) : null, tz = ZONES[zone] || ZONES.kyiv, [today, clock] = new Date().toLocaleString("sv-SE", { timeZone:tz }).split(" ");
  if(day && !/^20\d\d-\d\d-\d\d$/.test(day)) throw new Error("Некоректна дата");
  const got = await matchList.read(text, { today, clock:clock.slice(0, 5), day, name:link?.name || "", stage });
  const list = got.list.map(m=>({ at:moment(m.day, m.time, tz), a:m.a, b:m.b, bo:m.bo, stage:m.stage })).filter(m=>m.at);
  const name = clean(link?.name || got.name), old = Object.values(db.events).find(e=>e.id === link?.id || A.norm(e.name) === A.norm(name));
  const ev = old || { id:link?.id || A.norm(name), url:link?.url || "", name, days:{}, matches:{}, added:Date.now() };
  if(link) ev.url = link.url;
  const notes = await apply(ev, list);
  if(got.guessed) notes.unshift(`Дати в тексті не було, тож перший матч поставлено на ${human(got.guessed)}. Якщо це не так, оберіть дату й вставте список ще раз.`);
  db.events[ev.id] = ev;
  db.zone = zone === "cet" ? "cet" : "kyiv";
  save();
  return { event:view(ev), notes };
});
const remove = (id)=>line(async ()=>{
  const ev = Object.hasOwn(db.events, id) && db.events[id];
  if(!ev) throw new Error("Турніру вже немає у списку");
  for(const r of Object.values(ev.days)) if(autopost.peek(r.id)?.lines.trim() === r.lines) await drop(r.id);
  delete db.events[ev.id];
  save();
});

const view = (ev)=>({ id:ev.id, name:ev.name, url:ev.url, at:ev.at || 0, done:!!ev.done,
  days:Object.values(ev.days).sort((a, b)=>a.day < b.day ? -1 : 1).map(r=>({ day:r.day, id:r.id, count:r.lines.split("\n").length - 1, status:autopost.peek(r.id)?.status || "" })) });
const list = ()=>Object.values(db.events).sort((a, b)=>b.added - a.added).map(view);

async function tick(){
  for(const ev of Object.values(db.events)) if(!ev.done) await line(async ()=>{ await expire(ev); await announce(ev); }).catch(e=>console.log("EVENTS:", ev.name, e.message));
}
function start(){
  load();
  setTimeout(tick, 20e3);
  setInterval(tick, EVERY);
}

module.exports = { start, add, remove, list, zone:()=>db.zone || "kyiv", _test:{ parseLink, moment, stage, tick, db:()=>db } };
