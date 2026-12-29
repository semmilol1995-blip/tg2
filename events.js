// Турніри: матчі, сітки, групи й чернетки розкладу на кожен день. Матчі власник вносить у вкладці «Турніри» або вставляє списком.
// Сторінку HLTV не відкриваємо: правила сайту забороняють автоматичний збір. З посилання беремо назву турніру, а список матчів власник копіює сам.
const fs = require("fs");
const path = require("path");
const S = require("./dash-sources");
const A = require("./assets");
const autopost = require("./autopost");
const matchList = require("./match-list");
const core = require("./dash-cup-core");
const feed = require("./cup-feed");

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
// Матч турніру, про який ідеться у списку: { hit, flip }. flip: команди стоять навпаки
function locate(ev, m, used){
  const now = core.resolve(ev.matches), raw = new Map(ev.matches.map(x=>[x.id, x])), free = now.filter(x=>!x.won && !used.has(x.id));
  const straight = (x)=>same(x.ta, m.a) && same(x.tb, m.b), mirror = (x)=>same(x.ta, m.b) && same(x.tb, m.a);
  // У двох колах та сама пара грає двічі: спершу матч того ж дня, далі той, що ще без дати
  const met = m.a && m.b ? free.filter(x=>straight(x) || mirror(x)) : [], pair = met.find(x=>x.day === m.day) || met.find(x=>!x.day) || met[0], flip = !!pair && !straight(pair);
  // Швейцарка: справжнє жеребкування дало іншу пару з тим самим рахунком
  const draw = !pair && m.a && m.b && free.find(x=>x.rec && x.col && !raw.get(x.id).a && x.ta && [m.a, m.b].every(t=>now.some(y=>y.block === x.block && y.rec === x.rec && !y.won && (same(y.ta, t) || same(y.tb, t)))));
  // той самий час і невідома команда: це той самий матч, у якому визначився суперник
  const hit = pair || draw || free.find(x=>x.day === m.day && x.time === m.time && (!x.ta || !m.a || same(x.ta, m.a)) && (!x.tb || !m.b || same(x.tb, m.b)) && !(x.ta && x.tb && !(m.a && m.b)));
  return { hit, flip };
}
// Вставлений список поверх матчів турніру. Дні поза списком лишаються
function merge(ev, list){
  const { today, clock } = nowKyiv(), got = list.map(m=>m.day).sort(), used = new Set();
  if(got[got.length - 1] < today) throw new Error("У списку лише матчі, які вже минули");
  const raw = new Map(ev.matches.map(m=>[m.id, m]));
  for(const m of list){
    const { hit, flip } = locate(ev, m, used);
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
/* ---------- АВТОДОДАВАННЯ ----------
   Сервіс дає значення, ми пам'ятаємо, що він дав минулого разу (seen). Поле міняємо, лише поки воно таке саме:
   щойно власник вписав своє, воно його. Так само з командами: прибрану власником команду не повертаємо */
const conf = ()=>({ t1:true, t2:true, tell:true, drafts:false, grid:true, ...db.feed });
const setFeed = (b)=>{ db.feed = Object.fromEntries(["t1", "t2", "tell", "drafts", "grid"].map(k=>[k, !!b[k]])); db.pulledAt = 0; save(); setTimeout(()=>pull().catch(e=>console.log("FEED:", e.message)), 100); return feedState(); };
const feedState = ()=>({ ...conf(), cups:feed.has.cups(), matches:feed.has.matches(), at:db.fedAt || 0, error:db.feedError || "", log:(db.log || []).slice(0, 6) });
const note = (type, ev, name, text)=>{ db.log = [{ at:Date.now(), type, id:ev.id, name, text }, ...(db.log || [])].slice(0, 30); };
// Нове значення поля, якщо власник його не міняв
function take(o, seen, k, v){ if(v === undefined || v === "") return false; const mine = seen[k] === undefined ? o[k] !== "" && o[k] !== 0 && o[k] !== undefined : o[k] !== seen[k]; seen[k] = v; if(mine || o[k] === v) return false; o[k] = v; return true; }
const names = async ()=>{ const clubs = await A.clubs(); return (t)=>t && (clubs.find(c=>A.short(c) === A.short(team(t))) || team(t)); };
const over = (ev)=>!!ev.end && ev.end < nowKyiv().today;
const linked = ()=>Object.values(db.events).filter(e=>e.src && !e.src.off && !over(e));

// Турнір із сервісу: новий або оновлення того, що є. Власний турнір з тією ж назвою стає пов'язаним, другого не створюємо
const meets = (e, c)=>e.start && e.start <= (c.end || c.start) && (e.end || e.start) >= c.start;
const alike = (e, name)=>Math.max(...[e.name, ...(e.src?.aka || e.aka || [])].map(n=>feed.alike(n, name)));
const own = (ev, id)=>ev.src?.id === id || !!ev.src?.also?.includes(id);
const planned = (id)=>/^cal-/.test(id);
/* Джерел кілька: календар організаторів (id із cal-) і BALLDONTLIE. Один турнір із різних джерел це один запис:
   друге джерело лише дописується в src.also й дає команди, а назву й дати веде перше */
function takeCup(c){
  const gone = db.gone || [];
  if(gone.includes(c.id) || feed.calendar("").some(p=>gone.includes(p.id) && meets(p, c) && alike(p, c.name))) return null;
  const all = Object.values(db.events);
  let ev = all.find(e=>own(e, c.id));
  if(!ev && !conf()["t" + c.tier]) return null;
  // BALLDONTLIE інколи ділить турнір на етапи: усі вони йдуть в один запис календаря
  const free = (e)=>!e.src || (planned(c.id) ? ![e.src.id, ...(e.src.also || [])].some(planned) : planned(e.src.id));
  const made = !ev && !(ev = all.find(e=>free(e) && meets(e, c) && Math.max(alike(e, c.name), ...(c.aka || []).map(n=>alike(e, n)))));
  if(made){ ev = fresh("f" + c.id, c.name); ev.auto = conf().drafts; db.events[ev.id] = ev; }
  ev.src ||= { id:c.id, seen:{ ...(made && { name:c.name }) }, teams:[] };
  if(planned(c.id)) ev.src.aka = c.aka;
  if(!own(ev, c.id)) (ev.src.also ||= []).push(c.id);
  if(ev.src.off) return null;
  if(ev.src.id !== c.id) return { ev, made };
  const was = ev.start + ev.end;
  const moved = ["name", "tier", "start", "end", "place", "count", "format"].filter(k=>take(ev, ev.src.seen, k, c[k]));
  if(made) note("cup", ev, `Новий турнір: ${ev.name}`, c.teams?.length ? `Уже відомо команд: ${c.teams.length}` : "Команди додам, щойно їх оголосять");
  else if(was !== ev.start + ev.end) note("cup", ev, `${ev.name}: нові дати`, `${human(ev.start)} – ${human(ev.end || ev.start)}`);
  if(moved.length) ev.rev = (ev.rev || 0) + 1;
  return { ev, made };
}
function takeTeams(ev, list){
  const got = [...new Set(list)], src = ev.src, before = ev.teams.length;
  if(!got.length) return 0;
  const add = got.filter(t=>!src.teams.some(x=>same(x, t)) && !ev.teams.some(x=>same(x, t)));
  // Зникла команда, яку дав сервіс: заміна. Ту, що вже грає в сітці, лишаємо
  const busy = core.resolve(ev.matches).flatMap(m=>[m.ta, m.tb]).filter(Boolean), out = src.teams.filter(t=>!got.some(x=>same(x, t)) && !busy.some(x=>same(x, t)));
  ev.teams = [...ev.teams.filter(t=>!out.some(x=>same(x, t))), ...add].slice(0, 64);
  src.teams = got;
  if(add.length || ev.teams.length !== before){
    ev.rev = (ev.rev || 0) + 1;
    if(add.length) note("teams", ev, `${ev.name}: ${before ? "ще " : ""}команд ${add.length}`, `Тепер відомо ${ev.teams.length}${ev.count > ev.teams.length ? ` з ${ev.count}` : ""}`);
  }
  return add.length;
}
/* Матчі турніру. Рахунок пишемо в той матч, де грає ця пара; коли пари ще немає, матч додається.
   Повертає матчі, у яких щойно з'явився рахунок: [{ m, maps }] */
function takeMatches(ev, list, club, whole){
  const { today } = nowKyiv(), used = new Set(), done = [], raw = (id)=>ev.matches.find(x=>x.id === id);
  let changed = false;
  for(const g of list){
    const m = { day:S.kyivDay(g.at), time:kyivTime(g.at), a:club(g.a), b:club(g.b), bo:g.bo };
    if(!m.a && !m.b) continue;
    const ended = g.x !== undefined, now = core.resolve(ev.matches), pair = (x)=>same(x.ta, m.a) && same(x.tb, m.b) || same(x.ta, m.b) && same(x.tb, m.a);
    let x = ev.matches.find(y=>y.src === g.id);
    // Власник уже вписав цей рахунок сам
    const mine = !x && now.find(y=>y.won && !used.has(y.id) && pair(y) && (!y.day || Math.abs(Date.parse(y.day) - Date.parse(m.day)) <= 864e5));
    if(mine){ used.add(mine.id); continue; }
    if(!x){
      const { hit } = locate(ev, m, used);
      if((ev.src.cut || []).includes(g.id)) continue;
      if(hit) x = raw(hit.id);
      else{ x = core.match("p" + (ev.next = (ev.next || 0) + 1), "", {}); ev.matches.push(x); changed = true; }
      x.src = g.id;
    }
    used.add(x.id);
    const seen = x.seen ||= {}, r = core.resolve(ev.matches).find(y=>y.id === x.id), flip = !!(r.ta && same(r.ta, m.b) || r.tb && same(r.tb, m.a)), [a, b] = flip ? [m.b, m.a] : [m.a, m.b];
    // Команди: у сітці вони приходять із попередніх матчів, тож пишемо лише туди, де порожньо або стояло наше
    if(!same(r.ta, a)) changed = take(x, seen, "a", a) || changed;
    if(!same(r.tb, b)) changed = take(x, seen, "b", b) || changed;
    // Час початку після гри сервіс може дати інший, тому для зіграних його не чіпаємо
    if(!ended || !x.day) { if(!seen.bo) seen.bo = x.bo; for(const k of ["day", "time", "bo"]) changed = take(x, seen, k, m[k]) || changed; }
    if(!ended) continue;
    const s = flip ? [String(g.y), String(g.x)] : [String(g.x), String(g.y)], new_ = x.x === "" && x.y === "" && seen.x === undefined;
    if(new_ || x.x === seen.x && x.y === seen.y && (x.x !== s[0] || x.y !== s[1])){ Object.assign(x, { x:s[0], y:s[1] }); changed = true; }
    Object.assign(seen, { x:s[0], y:s[1] });
    const f = core.resolve(ev.matches).find(y=>y.id === x.id);
    if(new_ && f.won){ note("score", ev, `${f.ta} ${f.x}:${f.y} ${f.tb}`, [ev.name, f.stage].filter(Boolean).join(", ")); done.push({ m:f, maps:g.maps.map(z=>({ ...z, team:z.won === (f.won === 1) ? f.ta : f.tb })), lost:f.won === 1 ? f.tb : f.ta }); }
  }
  // Майбутній матч зник із повного розкладу: його скасували або перенесли
  if(whole) for(const x of [...ev.matches]) if(x.src && !x.block && !used.has(x.id) && x.x === "" && x.day > today && x.day < whole && ["day", "time", "bo"].every(k=>x.seen?.[k] === x[k])){ ev.matches = ev.matches.filter(y=>y !== x); changed = true; }
  for(const t of ev.matches.filter(x=>x.src).flatMap(x=>[x.a, x.b])) if(t && !ev.teams.some(y=>same(y, t)) && !ev.src.teams.some(y=>same(y, t))) ev.teams.push(t);
  if(changed) ev.rev = (ev.rev || 0) + 1;
  return { changed, done };
}
/* ---------- СІТКА САМА ----------
   Етапи беремо з календаря (stages) або з формату, який вибрав власник. Пари беремо лише справжні, з розкладу: доки їх видно не всі, чекаємо.
   src.grid: етапи, які склав бот. Щойно власник додав свій етап або прибрав наш, бот сітку більше не складає */
const stagesOf = (ev)=>feed.calendar("").find(c=>own(ev, c.id))?.stages || (["swiss", "gsl", "single", "double"].includes(ev.format) ? [{ type:ev.format }] : []);
const when = (m)=>`${m.day || "9"} ${m.time}`;
const both = (m, t)=>same(m.a, t) || same(m.b, t);
// Перші матчі команд: лише якщо пар рівно стільки, скільки треба, і кожна команда є в одній
function opening(list, n){
  const seen = [], out = [];
  for(const m of list){
    const k = [m.a, m.b].filter(t=>seen.some(x=>same(x, t))).length;
    if(k === 1) return null;
    if(!k){ seen.push(m.a, m.b); out.push([m.a, m.b]); }
  }
  return out.length === n / 2 ? out : null;
}
/* Хто з ким у одній частині сітки, видно з наступних матчів: зводимо пари докупи, доки частин не стане parts.
   strict: без справжнього матчу частини не зводимо */
function joined(pairs, list, parts, strict){
  let units = pairs;
  while(units.length > parts){
    const rest = [...units], next = [];
    while(rest.length){
      const u = rest.shift(), i = rest.findIndex(v=>list.some(m=>u.some(t=>both(m, t)) && v.some(t=>both(m, t))));
      if(i < 0 && strict) return null;
      next.push([u, i < 0 ? null : rest.splice(i, 1)[0]]);
    }
    const alone = next.filter(p=>!p[1]);
    units = next.flatMap(p=>p[1] ? [[...p[0], ...p[1]]] : alone.indexOf(p) % 2 ? [] : [[...p[0], ...(alone[alone.indexOf(p) + 1]?.[0] || [])]]);
  }
  return units;
}
// Матчі з розкладу, які стояли окремо, переходять на свої місця в сітці разом із часом, рахунком і правками власника
function absorb(ev){
  const used = new Set();
  let n = 0;
  for(const p of ev.matches.filter(m=>m.src && !m.block).sort((a, b)=>when(a) < when(b) ? -1 : 1)){
    const { hit, flip } = locate({ ...ev, matches:ev.matches.filter(m=>m.block) }, p, used);
    if(!hit) continue;
    const x = ev.matches.find(m=>m.id === hit.id), turn = (o, a, b)=>flip && o ? { ...o, [a]:o[b], [b]:o[a] } : { ...o }, q = turn(p, "a", "b"), z = turn(q, "x", "y"), s = p.seen && turn(turn(p.seen, "a", "b"), "x", "y");
    if(!same(hit.ta, z.a)) x.a = z.a;
    if(!same(hit.tb, z.b)) x.b = z.b;
    Object.assign(x, { day:z.day, time:z.time, bo:z.bo, x:z.x, y:z.y, src:p.src, seen:s });
    used.add(x.id);
    ev.matches = ev.matches.filter(m=>m !== p);
    n++;
  }
  return n;
}
function grid(ev){
  const plan = stagesOf(ev), made = ev.src.grid || [], at = ev.blocks.length, loose = ()=>ev.matches.filter(m=>m.src && !m.block && m.a && m.b).sort((a, b)=>when(a) < when(b) ? -1 : 1);
  if(!conf().grid || !plan.length || made.length !== at || ev.blocks.some((b, i)=>b.id !== made[i])) return false;
  let moved = at ? absorb(ev) > 0 : false;
  const last = ev.blocks[at - 1], list = loose();
  // Півфінали показали, що чвертьфінали стоять не в тому порядку
  if(last && ["single", "double"].includes(last.type) && list.length){
    const flat = core.seeds(last, ev.matches), pairs = flat.flatMap((t, i)=>i % 2 ? [] : [[t, flat[i + 1]]]), teams = joined(pairs, [...list, ...core.resolve(ev.matches).filter(m=>m.block === last.id && m.src && m.col > 0 && m.side === "u").map(m=>({ a:m.ta, b:m.tb }))], 1)[0];
    if(teams.join("|") !== flat.join("|")){
      const from = new Map(ev.matches.filter(m=>m.block === last.id).map(m=>[m.src, m])), b = { ...last, teams }, got = core.rebuild(b, ev.matches), old = core.resolve(ev.matches).filter(m=>m.src && m.ta && m.tb);
      if(!got.lost){
        for(const m of core.resolve(got.matches)){ const o = old.find(o=>o.block === last.id && same(o.ta, m.ta) && same(o.tb, m.tb)); if(o){ const x = got.matches.find(y=>y.id === m.id), p = from.get(o.src); Object.assign(x, { src:p.src, seen:p.seen }); } }
        ev.matches = [...ev.matches.filter(m=>m.block !== last.id), ...got.matches];
        ev.blocks = ev.blocks.map(x=>x === last ? b : x);
        absorb(ev);
        moved = true;
      }
    }
  }
  const s = plan[at];
  if(!s) return moved;
  let size = s.size || ev.count, through = null;
  if(last){
    const now = core.resolve(ev.matches).filter(m=>m.block === last.id);
    if(last.type !== "swiss" || !now.every(m=>m.won)) return moved;
    through = core.ranks(now).filter(r=>r.win === core.SWISS[last.size]).map(r=>r.team);
    size = s.size || through.length;
  }
  if(!(s.type === "swiss" ? [8, 16, 32] : [4, 8, 16]).includes(size)) return moved;
  let pairs = opening(list.filter(m=>!through || [m.a, m.b].every(t=>through.some(x=>same(x, t)))), size), b;
  if(!pairs) return moved;
  const id = "g" + (at + 1), name = "";
  if(s.type === "gsl"){
    const groups = joined(pairs, list, size / 4, true);
    if(!groups) return moved;
    b = { id, name, type:"groups", mode:"double", legs:1, groups:groups.map((teams, i)=>({ name:"ABCDEFGH"[i], teams })) };
  }else{
    if(s.type !== "swiss"){
      // Доки півфіналів не видно, ставимо пари за посівом: перші дві команди швейцарки в різних половинах
      if(through){
        const top = pairs.map(p=>[Math.min(...p.map(t=>through.findIndex(x=>same(x, t)))), p]).sort((p, q)=>p[0] - q[0]).map(p=>p[1]);
        pairs = top.length === 4 ? [0, 3, 1, 2].map(i=>top[i]) : top;
      }
      pairs = [joined(pairs, list, 1)[0]];
    }
    b = { id, name, type:s.type, size, teams:pairs.flat(), third:!!s.third, mix:!!s.mix };
  }
  ev.blocks = [...ev.blocks, b];
  ev.matches = [...ev.matches, ...core.build(b)];
  ev.src.grid = [...made, id];
  absorb(ev);
  note("grid", ev, `${ev.name}: ${s.type === "swiss" ? "швейцарка" : s.type === "gsl" ? "групи" : at ? "плей-оф" : "сітка"}`, "Сітку складено за парами з розкладу");
  return true;
}
// Чернетка результату: рахунок і зіграні мапи вже на місці
async function resultDraft(ev, { m, maps }){
  const l = maps.filter(z=>A.hasMap(z.map) && z.x >= 0 && z.y >= 0 && z.x + z.y > 0);
  if(!l.length) return;
  const hi = (z)=>`${Math.max(z.x, z.y)}:${Math.min(z.x, z.y)}`, ofA = (z)=>z.team === m.ta ? hi(z) : hi(z).split(":").reverse().join(":");
  await autopost.quiet("", { tpl:"news7", tag:"РЕЗУЛЬТАТ", title:`${m.ta} ${m.x}:${m.y} ${m.tb}`, event:ev.id, lines:[`${m.ta} vs ${m.tb}`, ev.name, `bo${m.bo}`, m.stage, `${m.x}-${m.y}`, ...l.map(z=>`${z.map} ${ofA(z)} ${z.team}`)].join("\n") });
}
// Денний запас запитів GGScore
const spend = ()=>{ const { today } = nowKyiv(); if(db.spent?.day !== today) db.spent = { day:today, n:0 }; if(db.spent.n >= feed.DAILY) return false; db.spent.n++; return true; };
let pulling = false, probed = false;
/* Турніри двічі на день, команди з ними, рахунки щотри години, розклад щовісім. Матчі беремо, лише коли якийсь турнір уже близько.
   Запити йдуть поза чергою line, бо тривають хвилини; у черзі лише запис */
async function pull(){
  if(pulling) return;
  pulling = true;
  const news = [], now = Date.now(), H = 3600e3, club = await names();
  let trouble = "";
  const part = async (fn)=>{ try{ await fn(); db.fedAt = Date.now(); }catch(e){ trouble = e.message; console.log("FEED:", e.message); } };
  const newTeams = (ev, n)=>n && news.push(`${ev.name}: нових команд ${n}, усього ${ev.teams.length}`);
  try{
    await feed.refresh();
    await part(()=>line(async ()=>{
      for(const c of feed.calendar(nowKyiv().today)){
        const r = takeCup(c);
        if(r?.made) news.push(`Новий турнір: ${r.ev.name}`);
        // Щойно команди дав сервіс, він свіжіший за календар
        if(r && c.teams && !r.ev.src.live){ const n = takeTeams(r.ev, c.teams.map(club)); if(!r.made) newTeams(r.ev, n); }
      }
      save();
    }));
    if(feed.has.cups() && now - (db.pulledAt || 0) > 12 * H) await part(async ()=>{
      const list = await feed.cups(nowKyiv().today);
      await line(async ()=>{ for(const c of list){ const r = takeCup(c); if(r?.made) news.push(`Новий турнір: ${r.ev.name}`); } db.pulledAt = now; save(); });
      for(const ev of linked()){
        const ids = [ev.src.id, ...(ev.src.also || [])].filter(id=>!planned(id)), got = [];
        if(!ids.length) continue;
        for(const id of ids) got.push(...(await feed.teams(id)).map(club));
        // Сервіс знає менше команд, ніж календар: лишаємо календар
        if(!ev.src.live && got.length < ev.src.teams.length) continue;
        await line(async ()=>{ if(db.events[ev.id] !== ev) return; if(got.length) ev.src.live = true; newTeams(ev, takeTeams(ev, got)); save(); });
      }
    });
    const near = linked().filter(e=>e.start && Date.parse(e.start) - now < 5 * S.DAY);
    // Матчів ще нікуди додавати: один раз після запуску перевіряємо, чи сервіс приймає ключ і які турніри знає
    if(feed.has.matches() && !near.length && !probed){ probed = true; await part(async ()=>{ const r = await feed.upcoming(spend); console.log(`FEED: GGScore дав ${r.list.length} матчів: ${[...new Set(r.list.map(m=>m.cup))].slice(0, 40).join("; ")}`); }); }
    if(feed.has.matches() && near.length){
      const live = near.some(e=>e.start <= nowKyiv().today), batch = [];
      let whole = "";
      if(live && now - (db.scoresAt || 0) > 3 * H - 6e4) await part(async ()=>{ batch.push(...await feed.results(spend)); db.scoresAt = now; });
      if(now - (db.gamesAt || 0) > 8 * H - 6e4) await part(async ()=>{ const r = await feed.upcoming(spend); batch.push(...r.list); if(r.full) whole = S.kyivDay(now + 4 * S.DAY); db.gamesAt = now; });
      if(batch.length) await line(async ()=>{
        const of = new Map();
        for(const g of batch){
          const day = S.kyivDay(g.at), best = near.filter(e=>day >= e.start && day <= (e.end || e.start)).map(e=>[alike(e, g.cup), e]).filter(([n])=>n).sort((p, q)=>q[0] - p[0])[0];
          if(best) of.set(best[1], [...(of.get(best[1]) || []), g]);
        }
        for(const [ev, l] of of){
          if(db.events[ev.id] !== ev) continue;
          const { changed, done } = takeMatches(ev, l.sort((p, q)=>p.at - q.at), club, whole);
          let grew = false;
          try{ grew = grid(ev); }catch(e){ console.log("FEED: сітка:", ev.name, e.message); }
          if(grew) ev.rev = (ev.rev || 0) + 1;
          save();
          if((changed || grew) && ev.auto) await plan(ev);
          if(ev.auto) for(const d of done) await resultDraft(ev, d).catch(e=>console.log("FEED:", e.message));
        }
      });
    }
    db.feedError = trouble;
    save();
    if(news.length && conf().tell) autopost.tell(`🏆 Турніри\n${news.slice(0, 12).join("\n")}`);
  }finally{ pulling = false; }
}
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
    stage:word(m.stage), day:day(m.day), time:/^([01]\d|2[0-3]):[0-5]\d$/.test(m.time) ? m.time : "", a:word(m.a), b:word(m.b), bo:[1, 3, 5].includes(+m.bo) ? +m.bo : 3, x:score(m.x), y:score(m.y), fa:link(m.fa), fb:link(m.fb), rec:/^\d-\d$/.test(m.rec) ? m.rec : "", pa:!!m.pa, pb:!!m.pb }));
  return { name, start:day(b.start), end:day(b.end), teams:[...new Set(rows(b.teams, 64).map(t=>word(t)).filter(Boolean))], blocks, matches, format:FORMATS.includes(b.format) ? b.format : "",
    // Сторінка, відкрита до оновлення, цих полів не надсилає
    ...("tier" in b && { tier:[1, 2].includes(b.tier) ? b.tier : 0, place:word(b.place), count:Math.min(64, Math.max(0, b.count | 0)) }) };
}
const link = (f)=>f && key(f.m) ? { m:f.m, win:!!f.win } : null;
// Весь турнір одним збереженням: так само його тримає сторінка
const put = (b)=>line(async ()=>{
  const v = tidy(b || {}), ev = b.id ? need(String(b.id)) : fresh("c" + Date.now().toString(36), v.name);
  if(v.start && v.end && v.end < v.start) throw new Error("Турнір закінчується раніше, ніж починається");
  // Поки сторінка була відкрита, прийшли нові дані: інакше вона затерла б їх старими
  if(b.id && (ev.rev || 0) !== (b.rev | 0)) throw new Error("Турнір щойно оновився. Збережіть ще раз");
  const old = new Map(ev.matches.map(m=>[m.id, m]));
  for(const m of v.matches){ const o = old.get(m.id); if(o?.src) Object.assign(m, { src:o.src, seen:o.seen }); }
  if(ev.src){
    const left = new Set(v.matches.map(m=>m.src));
    ev.src.off = b.feed === false;
    ev.src.cut = [...(ev.src.cut || []), ...ev.matches.filter(m=>m.src && !m.block && !left.has(m.src)).map(m=>m.src)].slice(-200);
  }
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
const remove = (id)=>line(async ()=>{ const ev = need(id); await dropAll(ev); if(ev.src) db.gone = [...(db.gone || []), ev.src.id, ...(ev.src.also || [])].slice(-300); delete db.events[ev.id]; save(); });
// Прибрати лише чернетки розкладу, сам турнір лишається
const stop = (id)=>line(async ()=>{ const ev = need(id); ev.auto = false; await dropAll(ev); save(); });

const open = ({ id, name, url, start, end, teams, maps = [], blocks, matches, auto, format = "", tier = 0, place = "", count = 0, rev = 0, src })=>{ const l = maps.filter(A.hasMap); return { id, name, url, start, end, teams, maps:l.length ? l : pool(), blocks, matches:matches.map(({ src, seen, ...m })=>seen && Object.keys(seen).some(k=>seen[k] !== m[k]) ? { ...m, mine:true } : m), auto, format, tier, place, count, rev, feed:src ? !src.off : null }; };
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
  const go = ()=>pull().catch(e=>console.log("FEED:", e.message));
  setTimeout(go, 60e3);
  setInterval(go, EVERY);
}

module.exports = { start, add, put, remove, stop, list, cups, pool, setPool, zone:()=>db.zone || "kyiv", feed:feedState, setFeed, _test:{ pull, takeCup, takeTeams, takeMatches, parseLink, moment, stage, tick, db:()=>db } };
