// Команди й гравці, яких веде власник на сайті. Лежать на диску поверх бази з репозиторію (base2.json, logos): його правки головніші
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const sharp = require("sharp");
const { finish } = require("./photo");

const HOME = process.env.DATA_DIR || path.join(__dirname, "data");
const FILE = path.join(HOME, "squads.json"), DIR = path.join(HOME, "squads");
const norm = (s)=>String(s || "").toLowerCase().replace(/[^a-z0-9]/g,"");
// Повна назва й скорочення це одна команда: PARIVISION і pv, Natus Vincere і navi. Ключ: як пишуть, значення: ім'я файла в logos
const SAME = { parivision:"pv", natusvincere:"navi", betboom:"bb", virtuspro:"vp", ninjasinpyjamas:"nip", gaimingladiators:"gg", thunderdownunder:"thd", fq:"flyquest", eye:"eyeballers", aur:"aurora", vit:"vitality", flc:"falcons", gl:"gamerlegion", ic:"innercircle", m8:"gentlemates", passion:"passionua", themongolz:"mongolz", focus:"fokus", betclicapogee:"betclic", apogeebetclic:"betclic", "100t":"100thieves" };
const short = (s)=>{
  const n = norm(String(s || "").toLowerCase().replace(/^(the|team)\s+/,"").replace(/(\S)\s+(team|esports?|gaming|clan)$/,"$1"));
  return Object.hasOwn(SAME, n) ? SAME[n] : n;
};

/* teams[id]: { name, tag, logo, dark, players, hand, coach, hidden, auto, rev }, auto: команду додав бот із турніру, id це short() першої назви. hand: склад власник змінив сам
   valve: { day, checked, rows, diff } останній рейтинг Valve, див. valve.js
   players[id]: { nick, name, photo, hidden, rev }, id це norm() першого ніка. Записано лише те, що змінив власник */
let db = { teams:{}, players:{} };
try{ db = { ...db, ...JSON.parse(fs.readFileSync(FILE, "utf8")) }; }
catch(e){ if(e.code !== "ENOENT"){ console.log("SQUADS:", e.message); fs.copyFileSync(FILE, FILE + ".bad"); } }
let version = Date.now();
function save(){
  fs.mkdirSync(HOME, { recursive:true });
  fs.writeFileSync(FILE + ".tmp", JSON.stringify(db));
  fs.renameSync(FILE + ".tmp", FILE);
  version++;
}

// Команда з правками власника за назвою, старою назвою або тегом
function team(name){
  const k = short(name);
  if(!k) return null;
  if(Object.hasOwn(db.teams, k)) return db.teams[k];
  const l = Object.values(db.teams);
  return l.find(t=>short(t.name) === k) || l.find(t=>t.tag && norm(t.tag) === norm(name)) || null;
}

// Однакові ніки різних людей: нік -> команди, де грає не той, чиє фото в базі
const NAMESAKES = { story:["saw"] };
const same = (a, b)=>a.length === b.length && a.every((x, i)=>x === b[i]);
// Склад команди власник змінив сам. У старих записах цього не позначено, тож порівнюємо з базою
function byHand(t, base){
  if("hand" in t) return t.hand;
  const l = t.players || [], gone = base.filter(x=>!l.includes(x)), others = Object.values(db.teams).filter(o=>o !== t);
  return !same(l, base.filter(x=>l.includes(x))) || gone.some(x=>!others.some(o=>o.players?.includes(x) || o.coach === x));
}
// Новий склад у старому порядку: хто лишився, стоїть де стояв, новачки займають вільні місця
function arrange(old, five){
  const fresh = five.filter(x=>!old.includes(x));
  return [...old.map(x=>five.includes(x) ? x : fresh.shift()).filter(Boolean), ...fresh];
}

/* База з репозиторію, рейтинг Valve і правки власника разом, кожне наступне головніше.
   repo: { key: [{ name, img }] }, clubs: [{ id, name }] усі команди з логотипами. list: рейтинг, за замовчуванням збережений */
function merge(repo, clubs, tags, list = db.valve){
  const players = new Map(), teams = new Map(clubs.map(c=>[c.id, { id:c.id, name:c.name, tag:Object.hasOwn(tags, c.id) ? tags[c.id] : "", hasLogo:c.hasLogo, players:[], coach:"" }]));
  for(const key in repo) for(const p of repo[key]){
    const id = norm(p?.name);
    if(!id || players.has(id)) continue;
    players.set(id, { id, nick:p.name, name:"", img:p.img });
    teams.get(short(key))?.players.push(id);
  }
  for(const t of teams.values()) t.core = t.players.length > 0;
  for(const [id, p] of Object.entries(db.players)) if(p.hidden) players.delete(id); else players.set(id, { img:"", ...players.get(id), id, nick:p.nick, name:p.name, ...(p.photo && { photo:p.photo }) });
  const taken = new Set();         // кого власник поставив сам, того рейтинг нікуди не переводить
  for(const [id, t] of Object.entries(db.teams)){
    if(t.hidden){ teams.delete(id); continue; }
    const was = teams.get(id) || { players:[], coach:"", hasLogo:false }, hand = byHand(t, was.players), own = !clubs.some(c=>c.id === id);
    teams.set(id, { ...was, id, name:t.name, tag:t.tag, hasLogo:was.hasLogo || !!t.logo, logo:t.logo || "", players:hand ? t.players || [] : was.players, coach:t.coach || "", hand, own, auto:!!t.auto, core:was.core || own });
    for(const x of [...(hand ? t.players || [] : []), t.coach]) if(x) taken.add(x);
  }
  // Рейтинг: рядки йдуть за місцем. Якщо гравець стоїть у двох командах, він у вищій
  const nicks = new Map([...players.values()].map(p=>[norm(p.nick), p.id])), done = new Set();
  for(const r of list?.rows || []){
    const key = short(r.team), t = teams.get(key) || [...teams.values()].find(t=>short(t.name) === key);
    if(!t || done.has(t.id)) continue;
    done.add(t.id);
    const five = [];
    for(const nick of r.five){
      const n = norm(nick), twin = NAMESAKES[n]?.includes(t.id), id = twin ? n + t.id : players.has(n) ? n : nicks.get(n) || n;
      if(!n || db.players[id]?.hidden || five.includes(id)) continue;
      if(!players.has(id)) players.set(id, { id, nick, name:"", img:"" });
      five.push(id);
    }
    t.rank = r.rank;
    if(t.hand){ t.valve = five.filter(x=>x !== t.coach); continue; }
    const free = five.filter(x=>!taken.has(x));
    if(free.length < 3) continue;   // застарілий рядок: майже всі вже грають деінде
    t.players = arrange(t.players, free);
    t.listed = true;
    for(const x of free) taken.add(x);
  }
  // Кого забрали в іншу команду, того немає в попередній
  for(const t of teams.values()){
    t.players = t.players.filter(id=>players.has(id) && (t.hand || t.listed || !taken.has(id)));
    if(t.valve) t.valve = t.valve.filter(id=>players.has(id));
    if(!players.has(t.coach)) t.coach = "";
  }
  return { players, teams };
}
const word = (v, max)=>String(v ?? "").replace(/[|,\n\s]+/g, " ").trim().slice(0, max);
const touch = (o)=>{ o.rev = (o.rev || 0) + 1; return o; };
const wipe = (file)=>{ if(file) fs.rmSync(path.join(DIR, file), { force:true }); };
function store(id, data){
  const file = `${id}-${crypto.randomBytes(4).toString("hex")}.webp`;
  fs.mkdirSync(DIR, { recursive:true });
  fs.writeFileSync(path.join(DIR, file), data);
  return file;
}
const at = (file)=>file ? path.join(DIR, file) : "";

/* ---------- ФОТО ---------- */
// Пікселі зображення з прозорістю. solid: тла не вирізано
async function pixels(file, size){
  try{
    const { data, info } = await sharp(file).rotate().resize({ width:size, height:size, fit:"inside", withoutEnlargement:true }).ensureAlpha().raw().toBuffer({ resolveWithObject:true });
    let clear = 0;
    for(let i = 3; i < data.length; i += 4) if(data[i] < 20) clear++;
    return { data, w:info.width, h:info.height, solid:clear < info.width * info.height * .02 };
  }catch(e){ throw new Error("Не вдалося прочитати зображення, спробуйте інше"); }
}
const pack = (p)=>sharp(p.data, { raw:{ width:p.w, height:p.h, channels:4 } });
// Логотип на суцільному тлі: тло від країв стає прозорим. Дірки всередині літер лишаються
function cutPlain({ data, w, h }){
  const px = (x, y)=>(y * w + x) * 4, corners = [px(0, 0), px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)], c = corners[0];
  const far = (i)=>Math.max(Math.abs(data[i] - data[c]), Math.abs(data[i + 1] - data[c + 1]), Math.abs(data[i + 2] - data[c + 2]));
  if(corners.some(i=>far(i) > 14)) return false;
  const bg = [data[c], data[c + 1], data[c + 2]], off = (i)=>Math.max(Math.abs(data[i] - bg[0]), Math.abs(data[i + 1] - bg[1]), Math.abs(data[i + 2] - bg[2]));
  const seen = new Uint8Array(w * h), go = [];
  const add = (x, y)=>{ if(x < 0 || y < 0 || x >= w || y >= h || seen[y * w + x]) return; seen[y * w + x] = 1; go.push(x, y); };
  for(let x = 0; x < w; x++){ add(x, 0); add(x, h - 1); }
  for(let y = 0; y < h; y++){ add(0, y); add(w - 1, y); }
  while(go.length){
    const y = go.pop(), x = go.pop(), i = px(x, y), d = off(i);
    if(d > 60) continue;
    // край літери напівпрозорий, щоб не було облямівки
    data[i + 3] = d < 24 ? 0 : Math.round((d - 24) / 36 * 255);
    if(d < 24){ add(x + 1, y); add(x - 1, y); add(x, y + 1); add(x, y - 1); }
  }
  return true;
}
async function logo(file){
  const p = await pixels(file, 700), solid = p.solid, cut = solid && cutPlain(p);
  let sum = 0, n = 0;
  for(let i = 0; i < p.data.length; i += 4) if(p.data[i + 3] > 128){ sum += Math.max(p.data[i], p.data[i + 1], p.data[i + 2]); n++; }
  if(!n) throw new Error("На зображенні не видно логотипа");
  const data = await pack(p).trim({ background:{ r:0, g:0, b:0, alpha:0 }, threshold:1 }).webp({ quality:92, alphaQuality:100 }).toBuffer().catch(()=>pack(p).webp({ quality:92 }).toBuffer());
  return { data, dark:sum / n < 60, note:solid && !cut ? "На логотипі є тло. Краще додати PNG із прозорим тлом." : "" };
}
async function portrait(file){
  const p = await pixels(file, 1400), solid = p.solid;
  // Фото з тлом: розчиняємо боки й верх, щоб на картці не було прямокутника
  if(solid) for(let y = 0; y < p.h; y++) for(let x = 0; x < p.w; x++) p.data[(y * p.w + x) * 4 + 3] *= Math.min(1, x / (p.w * .18), (p.w - 1 - x) / (p.w * .18), y / (p.h * .12));
  const tight = await pack(p).trim({ background:{ r:0, g:0, b:0, alpha:0 }, threshold:1 }).png().toBuffer().catch(()=>pack(p).png().toBuffer());
  return { data:await finish(tight), note:solid ? "На фото є тло. Щоб гравець стояв на картці вирізаним, додайте PNG із прозорим тлом." : "" };
}

/* ---------- ПРАВКИ ---------- */
// Дії по одній: дві вкладки не перезапишуть одна одну посеред обробки фото
let queue = Promise.resolve();
const line = (fn)=>{ const p = queue.then(fn); queue = p.catch(()=>{}); return p; };

// now: база з правками (merge). upload: шлях до нового фото, "" щоб прибрати своє, undefined щоб лишити
const savePlayer = (now, b, upload)=>line(async ()=>{
  const nick = word(b.nick, 24), name = word(b.name, 60), old = b.id && now.players.get(b.id);
  if(b.id && !old) throw new Error("Гравця вже немає у списку");
  if(!norm(nick)) throw new Error("Впишіть нік латиницею");
  const id = old ? old.id : norm(nick), twin = norm(old?.nick) !== norm(nick) && [...now.players.values()].find(p=>p.id !== old?.id && (norm(p.nick) === norm(nick) || p.id === norm(nick)));
  if(twin) throw new Error(`Гравець ${twin.nick} вже є у списку`);
  const shot = upload && await portrait(upload), rec = { ...db.players[id], nick, name, hidden:false };
  if(!old && !shot) delete rec.photo;
  if(upload !== undefined){ const was = rec.photo; rec.photo = shot ? store(id, shot.data) : ""; wipe(was); }
  db.players[id] = touch(rec);
  // фото гравця стоїть на афішах його команди
  for(const t of now.teams.values()) if((t.players.includes(id) || t.coach === id) && db.teams[t.id]) touch(db.teams[t.id]);
  save();
  return { id, note:shot?.note || "" };
});
const valveHas = (nick)=>!!db.valve?.rows.some(r=>r.five.some(x=>norm(x) === norm(nick)));
const removePlayer = (now, id)=>line(async ()=>{
  const p = now.players.get(id);
  if(!p) throw new Error("Гравця вже немає у списку");
  wipe(p.photo);
  if(p.img || valveHas(p.nick)) db.players[id] = touch({ nick:p.nick, name:p.name, hidden:true, rev:db.players[id]?.rev }); else delete db.players[id];
  for(const t of Object.values(db.teams)){ if(t.players?.includes(id)){ t.players = t.players.filter(x=>x !== id); touch(t); } if(t.coach === id){ t.coach = ""; touch(t); } }
  save();
});
const saveTeam = (now, b, upload)=>line(async ()=>{
  const name = word(b.name, 30), tag = word(b.tag, 12), old = b.id && now.teams.get(b.id);
  if(b.id && !old) throw new Error("Команди вже немає у списку");
  if(!short(name)) throw new Error("Впишіть назву латиницею");
  const id = old ? old.id : short(name), twin = [...now.teams.values()].find(t=>t.id !== old?.id && (short(t.name) === short(name) || t.id === short(name)));
  if(twin) throw new Error(`Команда ${twin.name} вже є у списку`);
  const list = (Array.isArray(b.players) ? b.players : []).map(String).filter((x, i, l)=>now.players.has(x) && l.indexOf(x) === i).slice(0, 12), coach = now.players.has(b.coach) ? b.coach : "";
  if(coach && list.includes(coach)) throw new Error("Тренер уже стоїть серед гравців. Приберіть його з ростера");
  const mark = upload && await logo(upload), rec = { ...db.teams[id], name, tag, coach, hidden:false };
  // Склад стає ручним, лише коли його справді змінили. auto: власник повернув склад із рейтингу
  rec.hand = !b.auto && (!!old?.hand || !same(list, old?.players || []));
  if(rec.hand) rec.players = list; else delete rec.players;
  if(!old && !mark) delete rec.logo;
  if(upload !== undefined){ const was = rec.logo; rec.logo = mark ? store(id, mark.data) : ""; rec.dark = !!mark?.dark; wipe(was); }
  db.teams[id] = touch(rec);
  // Людина грає лише в одній команді: з попередньої вона виходить
  for(const t of now.teams.values()) if(t.id !== id && [...list, coach].some(x=>x && (t.players.includes(x) || t.coach === x))){
    const r = db.teams[t.id];
    if(!r) continue;               // склад із бази чи рейтингу перерахується сам
    if(t.hand){ r.hand = true; r.players = t.players.filter(x=>!list.includes(x) && x !== coach); }
    if(r.coach && (r.coach === coach || list.includes(r.coach))) r.coach = "";
    touch(r);
  }
  save();
  return { id, note:mark?.note || "" };
});
const removeTeam = (now, id)=>line(async ()=>{
  const t = now.teams.get(id);
  if(!t) throw new Error("Команди вже немає у списку");
  wipe(t.logo);
  if(t.own && !t.auto) delete db.teams[id]; else db.teams[id] = touch({ name:t.name, tag:t.tag, players:[], coach:"", hidden:true, auto:t.auto, rev:db.teams[id]?.rev });
  save();
});
/* Команди з турнірів, яких у списку ще немає. Склад лишаємо порожнім: гравців власник вписує сам, рейтинг його не чіпає.
   Видалену власником команду не повертаємо */
const addTeams = (now, names)=>line(async ()=>{
  const out = [];
  for(const n of names){
    const name = word(n, 30), id = short(name);
    if(id.length < 2 || /\b(tb[ad]|qualifiers?|winner|loser|invite|seed|slot|team \d+)\b/i.test(name) || team(name) || now.teams.has(id) || [...now.teams.values()].some(t=>short(t.name) === id)) continue;
    db.teams[id] = touch({ name, tag:"", players:[], coach:"", hand:true, auto:true });
    out.push(name);
  }
  if(out.length) save();
  return out;
});

// Новий рейтинг. was і next: база до й після, щоб показати, хто куди перейшов
const diff = (was, next)=>[...next.teams.values()].map(t=>{
  const old = was.teams.get(t.id)?.players || [], nick = (b)=>(id)=>b.players.get(id).nick;
  return { team:t.name, in:t.players.filter(x=>!old.includes(x)).map(nick(next)), out:old.filter(x=>!t.players.includes(x)).map(nick(was)) };
}).filter(d=>d.in.length || d.out.length);
const setValve = (list, changes)=>line(async ()=>{ db.valve = { ...list, checked:Date.now(), diff:changes }; save(); });
const checked = ()=>line(async ()=>{ if(db.valve){ db.valve.checked = Date.now(); save(); } });

// Відбиток правок, які стосуються тексту картки: змінили лого чи склад, і картка малюється заново. Без правок ""
function stamp(text){
  const s = norm(text), hit = (id, ...names)=>[id, ...names.map(norm)].some(n=>n && s.includes(n));
  return [...Object.entries(db.teams).filter(([id, t])=>hit(id, t.name, t.tag)), ...Object.entries(db.players).filter(([id, p])=>hit(id, p.nick))].map(([id, x])=>id + x.rev).join();
}

module.exports = { valve:()=>db.valve, setValve, checked, diff, norm, short, team, merge, at, stamp, version:()=>version, savePlayer, removePlayer, saveTeam, removeTeam, addTeams };
