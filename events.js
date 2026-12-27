// Турніри: матчі, сітки, групи й чернетки розкладу на кожен день. Матчі власник вносить у вкладці «Турніри» або вставляє списком.
// Сторінку HLTV не відкриваємо: правила сайту забороняють автоматичний збір. З посилання беремо назву турніру, а список матчів власник копіює сам.
const fs = require("fs");
const path = require("path");
const S = require("./dash-sources");
const A = require("./assets");
const autopost = require("./autopost");
const matchList = require("./match-list");
const core = require("./dash-cup-core");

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
const nowKyiv = ()=>({ today:S.kyivDay(Date.now()), clock:kyivTime(Date.now()) });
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
// Стадія, якщо в усіх матчів дня вона одна
function stageOf(list){
  const l = new Set(list.map(m=>/[а-яіїєґ]/i.test(m.stage) ? m.stage.toLowerCase().replace(/група ([a-z])/, (x, g)=>"група " + g.toUpperCase()).replace(/^(чвертьфінал|півфінал)(?!\p{L})/u, list.length > 1 ? "$1и" : "$1") : stage(m.stage, list.length > 1)));
  if(l.size === 1) return [...l][0];
  // Швейцарка: пари з різним рахунком одного раунду
  const r = new Set([...l].map(x=>x.replace(/^(раунд \d+) \(.*\)$/, "$1")));
  return r.size === 1 ? [...r][0] : "";
}
// Матчі по днях -> картки: [{ key, day, tpl, title, lines }]
function cards(days, name){
  return Object.keys(days).sort().flatMap(day=>{
    const list = days[day], parts = Math.ceil(list.length / PER_CARD), size = Math.ceil(list.length / parts);
    return Array.from({ length:parts }, (_, i)=>{
      const part = list.slice(i * size, (i + 1) * size), st = stageOf(part), [, mm, dd] = day.split("-");
      const rows = part.map(m=>`${team(m.ta)} vs ${team(m.tb)} ${m.time} bo${m.bo >= 1 && m.bo <= 9 ? m.bo : 3}`);
      return { key:i ? `${day}#${i + 1}` : day, day, tpl:part.length === 1 ? "news25" : "news8", title:`Розклад на ${human(day)}: ${name}${parts > 1 ? `, частина ${i + 1}` : ""}`.slice(0, 140),
        lines:[`${name}${st ? ", " + st : ""} | ${dd}.${mm}`, ...rows].join("\n") };
    });
  });
}

/* ---------- ЧЕРНЕТКИ ---------- */
const drop = (id)=>autopost.peek(id)?.status === "new" && autopost.skip(id);
// Чернетка потрібна, доки її день не минув
async function expire(ev){
  const { today } = nowKyiv();
  for(const [key, r] of Object.entries(ev.days)) if(r.day < today){ await drop(r.id); delete ev.days[key]; }
  save();
}
// Матчі турніру -> чернетки розкладу від сьогодні. Повертає примітки для власника
async function plan(ev){
  if(!ev.auto) return [];
  const { today } = nowKyiv(), notes = [];
  const all = cards(Object.fromEntries(Object.entries(core.byDay(ev.matches)).filter(([day])=>day >= today)), ev.name), keys = new Set(all.map(c=>c.key));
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
  save();
  await announce(ev);
  return notes;
}
async function dropAll(ev){
  for(const r of Object.values(ev.days)) if(autopost.peek(r.id)?.lines.trim() === r.lines) await drop(r.id);
  ev.days = {};
}
const same = (a, b)=>A.norm(team(a)) === A.norm(team(b));
// Вставлений список поверх матчів турніру. Дні поза списком лишаються
function merge(ev, list){
  const { today, clock } = nowKyiv(), got = list.map(m=>m.day).sort(), used = new Set();
  if(got[got.length - 1] < today) throw new Error("У списку лише матчі, які вже минули");
  const raw = new Map(ev.matches.map(m=>[m.id, m]));
  for(const m of list){
    const now = core.resolve(ev.matches), open = now.filter(x=>!x.won);
    const free = open.filter(x=>!used.has(x.id));
    const straight = (x)=>same(x.ta, m.a) && same(x.tb, m.b), mirror = (x)=>same(x.ta, m.b) && same(x.tb, m.a);
    // У двох колах та сама пара грає двічі: спершу матч того ж дня, далі той, що ще без дати
    const met = m.a && m.b ? free.filter(x=>straight(x) || mirror(x)) : [], pair = met.find(x=>x.day === m.day) || met.find(x=>!x.day) || met[0], flip = !!pair && !straight(pair);
    // Швейцарка: справжнє жеребкування дало іншу пару з тим самим рахунком
    const draw = !pair && m.a && m.b && free.find(x=>x.rec && x.col && !raw.get(x.id).a && x.ta && [m.a, m.b].every(t=>now.some(y=>y.block === x.block && y.rec === x.rec && !y.won && (same(y.ta, t) || same(y.tb, t)))));
    // той самий час і невідома команда: це той самий матч, у якому визначився суперник
    const hit = pair || draw || free.find(x=>x.day === m.day && x.time === m.time && (!x.ta || !m.a || same(x.ta, m.a)) && (!x.tb || !m.b || same(x.tb, m.b)) && !(x.ta && x.tb && !(m.a && m.b)));
    const { stage:st, ...rest } = m, x = hit ? raw.get(hit.id) : core.match("p" + (ev.next = (ev.next || 0) + 1), "", {});
    if(!hit) ev.matches.push(x);
    Object.assign(x, { day:rest.day, time:rest.time, bo:rest.bo || 3 }, flip || !m.a ? {} : { a:m.a }, flip || !m.b ? {} : { b:m.b }, st && !x.block ? { stage:st } : {});
    used.add(x.id);
  }
  // HLTV прибирає матчі, що вже почалися: сьогоднішні лишаємо. Решта, чого в новішому списку немає, перенесли
  ev.matches = ev.matches.filter(m=>m.block || used.has(m.id) || m.x !== "" || !m.day || m.day < got[0] || m.day > got[got.length - 1] || m.day === today && m.time < clock);
  for(const t of list.flatMap(m=>[m.a, m.b])) if(t && !ev.teams.some(x=>same(x, t))) ev.teams.push(t);
  if(!ev.start || got[0] < ev.start) ev.start = got[0];
  if(!ev.end || got[got.length - 1] > ev.end) ev.end = got[got.length - 1];
}
// У чат іде лише найближчий день: сьогоднішній одразу, завтрашній увечері
async function announce(ev){
  const today = S.kyivDay(Date.now()), next = S.kyivDay(Date.now() + S.DAY);
  for(const r of Object.values(ev.days)) if(!r.sent && (r.day === today || r.day === next && +nowKyiv().clock.slice(0, 2) >= EVENING)){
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
const add = (url, text, zone, day, cup)=>line(async ()=>{
  const link = url ? parseLink(url) : null, tz = ZONES[zone] || ZONES.kyiv, [today, clock] = new Date().toLocaleString("sv-SE", { timeZone:tz }).split(" ");
  if(day && !/^20\d\d-\d\d-\d\d$/.test(day)) throw new Error("Некоректна дата");
  const got = await matchList.read(text, { today, clock:clock.slice(0, 5), day, name:link?.name || (Object.hasOwn(db.events, cup) ? db.events[cup].name : ""), stage });
  const clubs = await A.clubs(), club = (t)=>t && (clubs.find(c=>A.short(c) === A.short(team(t))) || team(t));   // назви такі самі, як у виборі команд
  const list = got.list.map(m=>({ at:moment(m.day, m.time, tz), a:club(m.a), b:club(m.b), bo:m.bo, stage:cap(stage(m.stage)) })).filter(m=>m.at).map(({ at, ...m })=>({ ...m, day:S.kyivDay(at), time:kyivTime(at) }));
  const name = clean(link?.name || got.name), old = Object.hasOwn(db.events, cup) ? db.events[cup] : Object.values(db.events).find(e=>e.id === link?.id || A.norm(e.name) === A.norm(name));
  const ev = old || fresh(link?.id || A.norm(name), name);
  if(link) ev.url = link.url;
  merge(ev, list);
  ev.auto = true;
  db.events[ev.id] = ev;
  db.zone = zone === "cet" ? "cet" : "kyiv";
  const notes = await plan(ev);
  if(got.guessed) notes.unshift(`Дати в тексті не було, тож перший матч поставлено на ${human(got.guessed)}. Якщо це не так, оберіть дату й вставте список ще раз.`);
  save();
  return { event:view(ev), notes };
});
const cap = (s)=>s && s[0].toUpperCase() + s.slice(1);
// Чинний пул: той, що вибрали останнім
const pool = ()=>{ const l = (db.pool || core.POOL).filter(A.hasMap); return l.length ? l : A.mapNames().slice(0, 7); };
const mapPool = (v)=>{ const l = [...new Set(rows(v, 30).map(A.norm))].filter(A.hasMap); if(l.length < 3 || l.length > 9) throw new Error("Виберіть від 3 до 9 мап"); return l; };
const setPool = (v)=>{ db.pool = mapPool(v); save(); return db.pool; };
const fresh = (id, name)=>({ id, name, url:"", start:"", end:"", teams:[], maps:pool(), blocks:[], matches:[], days:{}, auto:false, added:Date.now() });
const need = (id)=>{ const ev = Object.hasOwn(db.events, id) && db.events[id]; if(!ev) throw new Error("Турніру вже немає у списку"); return ev; };

/* ---------- ТУРНІР ІЗ САЙТУ ---------- */
const day = (v)=>/^20\d\d-\d\d-\d\d$/.test(v) ? v : "";
const word = (v, max = 40)=>String(v ?? "").replace(/[|,\s]+/g, " ").trim().slice(0, max);
const rows = (v, max)=>(Array.isArray(v) ? v : []).slice(0, max);
const key = (v)=>/^[\w-]{1,40}$/.test(v) ? v : "";
const score = (v)=>/^\d{1,2}$/.test(String(v ?? "")) ? String(+v) : "";
const MOST = 400, FORMATS = ["single", "double", "triple", "round", "swiss", "gsl"];
function tidy(b){
  const name = word(b.name, 60), blocks = rows(b.blocks, 8).filter(x=>key(x?.id) && ["single", "double", "triple", "swiss", "groups"].includes(x.type)).map(x=>({ id:x.id, type:x.type, name:word(x.name), size:[2, 4, 8, 16, 32].includes(x.size) ? x.size : 0, mode:x.mode === "double" ? "double" : "round", legs:x.legs === 2 ? 2 : 1,
    groups:rows(x.groups, 8).map(g=>({ name:word(g?.name, 2), teams:rows(g?.teams, 12).map(t=>word(t)).filter(Boolean) })) }));
  if(!name) throw new Error("Впишіть назву турніру");
  if(b.matches?.length > MOST) throw new Error(`У турнірі може бути до ${MOST} матчів. Зменште групи або кількість кіл`);
  const ids = new Set(blocks.map(x=>x.id)), seen = new Set();
  const matches = rows(b.matches, MOST).filter(m=>key(m?.id) && !seen.has(m.id) && seen.add(m.id) && (!m.block || ids.has(m.block))).map(m=>({ ...core.match(m.id, m.block || "", {}), group:word(m.group, 2), side:/^[umlstfr]$/.test(m.side) ? m.side : "", col:Math.min(20, Math.max(0, m.col | 0)),
    stage:word(m.stage), day:day(m.day), time:/^([01]\d|2[0-3]):[0-5]\d$/.test(m.time) ? m.time : "", a:word(m.a), b:word(m.b), bo:[1, 3, 5].includes(+m.bo) ? +m.bo : 3, x:score(m.x), y:score(m.y), fa:feed(m.fa), fb:feed(m.fb), rec:/^\d-\d$/.test(m.rec) ? m.rec : "", pa:!!m.pa, pb:!!m.pb }));
  return { name, start:day(b.start), end:day(b.end), teams:[...new Set(rows(b.teams, 64).map(t=>word(t)).filter(Boolean))], blocks, matches, format:FORMATS.includes(b.format) ? b.format : "" };
}
const feed = (f)=>f && key(f.m) ? { m:f.m, win:!!f.win } : null;
// Весь турнір одним збереженням: так само його тримає сторінка
const put = (b)=>line(async ()=>{
  const v = tidy(b || {}), ev = b.id ? need(String(b.id)) : fresh("c" + Date.now().toString(36), v.name);
  if(v.start && v.end && v.end < v.start) throw new Error("Турнір закінчується раніше, ніж починається");
  // Сторінка, відкрита до оновлення, мап не надсилає
  if(b.maps){
    const maps = mapPool(b.maps), over = v.end && v.end < nowKyiv().today;
    if(!over && maps.join() !== (b.id && ev.maps || []).join()) db.pool = maps;
    ev.maps = maps;
  }
  Object.assign(ev, v, { auto:!!b.auto });
  db.events[ev.id] = ev;
  if(!ev.auto) await dropAll(ev);
  save();
  return { cup:open(ev), notes:await plan(ev) };
});
const remove = (id)=>line(async ()=>{ const ev = need(id); await dropAll(ev); delete db.events[ev.id]; save(); });
// Прибрати лише чернетки розкладу, сам турнір лишається
const stop = (id)=>line(async ()=>{ const ev = need(id); ev.auto = false; await dropAll(ev); save(); });

const open = ({ id, name, url, start, end, teams, maps = [], blocks, matches, auto, format = "" })=>{ const l = maps.filter(A.hasMap); return { id, name, url, start, end, teams, maps:l.length ? l : pool(), blocks, matches, auto, format }; };
const newest = ()=>Object.values(db.events).sort((a, b)=>(b.start || "9") < (a.start || "9") ? -1 : 1);
const cups = ()=>newest().map(open);
const view = (ev)=>({ id:ev.id, name:ev.name, url:ev.url, done:!!ev.end && ev.end < nowKyiv().today,
  days:Object.values(ev.days).sort((a, b)=>a.day < b.day ? -1 : 1).map(r=>({ day:r.day, id:r.id, count:r.lines.split("\n").length - 1, status:autopost.peek(r.id)?.status || "" })) });
const list = ()=>newest().filter(e=>e.auto).map(view);

async function tick(){
  for(const ev of Object.values(db.events)) if(ev.auto) await line(async ()=>{ await expire(ev); await announce(ev); }).catch(e=>console.log("EVENTS:", ev.name, e.message));
}
function start(){
  load();
  setTimeout(tick, 20e3);
  setInterval(tick, EVERY);
}

module.exports = { start, add, put, remove, stop, list, cups, pool, setPool, zone:()=>db.zone || "kyiv", _test:{ parseLink, moment, stage, tick, db:()=>db } };
