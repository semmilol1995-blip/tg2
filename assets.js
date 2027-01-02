// Логотипи, мапи й база гравців
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const axios = require("axios");
const sharp = require("sharp");
const { enhance, shrink } = require("./photo");
const { TEAMS } = require("./news-format");
const Q = require("./squads");
const valve = require("./valve");
const items = require("./items");
const { norm, short } = Q;

const RAW = "https://raw.githubusercontent.com/semmilol1995-blip/tg2/main/";
const TTL = 5 * 60 * 1000;

const MIME = { ".png":"image/png", ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".webp":"image/webp" };

function index(dir){
  const out = {};
  const root = path.resolve(__dirname, dir);
  if(!fs.existsSync(root)) return out;
  for(const f of fs.readdirSync(root)){
    const ext = path.extname(f).toLowerCase();
    if(!MIME[ext]) continue;
    // Upscayl дописує до назви своє: ropz_upscayl_4x… -> ropz
    const key = norm(path.basename(f, path.extname(f)).split(/_upscayl/i)[0]);
    if(!out[key] || ext === ".png") out[key] = path.join(root, f);
  }
  return out;
}

// Як писати назви, яких немає серед емодзі каналу
const NICE = { pv:"PARIVISION", vp:"Virtus.pro", bb:"BetBoom", thd:"THUNDER dOWNUNDER", hotu:"HOTU", saw:"SAW", voca:"Voca", gg:"Gaimin Gladiators", flyquest:"FlyQuest", eyeballers:"EYEBALLERS", gentlemates:"Gentle Mates", redcanids:"Red Canids", sharks:"Sharks", focus:"FOKUS", fokus:"FOKUS", themongolz:"The MongolZ" };
// Короткі назви для карток, де повна завелика. Ключ: як у short(). Решта назв пишуться повністю
const TAGS = { navi:"NAVI", nip:"NIP", gg:"GG", mongolz:"MONGOLZ", thd:"THD", gentlemates:"M8", gamerlegion:"GL", eyeballers:"EYE", pv:"PV", vp:"VP", innercircle:"IC", lynnvision:"LVG", redcanids:"RED", passionua:"PASSION", rareatom:"RA", huns:"HUNS", chinggiswarriors:"CW" };
const LONG_NAME = 8;   // довші назви команд, які власник правив на сайті, на картках стають тегом
// Напис команди на картці. Тег із вкладки «Команди» головніший за TAGS. Коротка назва лишається повною, навіть якщо власник додав їй тег
const tag = (team)=>{
  const k = short(team), own = Q.team(team);
  if(!own) return Object.hasOwn(TAGS, k) ? TAGS[k] : team;
  return own.tag && (own.name.length > LONG_NAME || Object.values(TAGS).includes(own.tag)) ? own.tag : own.name;
};
const LOGOS = index("logos");
const OWN = path.join(process.env.DATA_DIR || path.join(__dirname, "data"), "maps");   // мапи, які власник додав на сайті
const MAPS = { ...index(OWN), ...index("maps") };
const PLAYERS = index("players");   // необов'язкова папка з готовими великими фото
const CACHE = path.join(process.env.DATA_DIR || path.join(__dirname, "data"), "photos");

const dataUri = (file)=>file
  ? `data:${MIME[path.extname(file).toLowerCase()]};base64,${fs.readFileSync(file).toString("base64")}`
  : "";

// Файл логотипа: свій із сайту, інакше з папки logos. Команду могли перейменувати, тоді лого шукаємо й за першою назвою
const idOf = (own)=>own && Object.keys(LOGOS).find(k=>short(k) === short(own.name)) || "";
function logoFile(team){
  const own = Q.team(team);
  return own?.logo ? Q.at(own.logo) : LOGOS[norm(team)] || LOGOS[short(team)] || LOGOS[own?.id] || LOGOS[idOf(own)] || "";
}
const hasLogo = (team)=>!!logoFile(team);
// темні логотипи губляться на темному фоні: позначка #dark дає їм світлий контур (theme.css)
const DARK = new Set(["hotu", "thd", "passionua", "wildcard"]);
const isDark = (team)=>{ const own = Q.team(team); return own?.logo ? own.dark : hasLogo(team) && (DARK.has(norm(team)) || DARK.has(short(team))); };
const getLogo = (team)=>dataUri(logoFile(team) || LOGOS.default) + (isDark(team) ? "#dark" : "");
const mapCache = {};
async function getMap(name){
  const key = norm(name);
  if(!MAPS[key]) return "";
  if(!mapCache[key]){
    const small = await Promise.resolve(shrink(MAPS[key], 1400)).catch(()=>null);
    mapCache[key] = small ? `data:image/webp;base64,${small.toString("base64")}` : dataUri(MAPS[key]);
  }
  return mapCache[key];
}
const hasMap = (name)=>!!MAPS[norm(name)];
const mapNames = ()=>Object.keys(MAPS).sort();
const ownMap = (name)=>!!MAPS[norm(name)]?.startsWith(OWN + path.sep);
const ownMaps = ()=>mapNames().filter(ownMap);
// Нова мапа з назвою й фото. Назва стоїть у рядках картки одним словом, тому лише латиниця й цифри
async function addMap(name, photo){
  const key = norm(name);
  if(!/^[a-z0-9 _-]+$/i.test(String(name).trim()) || key.length < 2 || key.length > 14) throw new Error("Впишіть назву мапи латиницею, до 14 літер");
  if(MAPS[key]) throw new Error("Така мапа вже є у списку");
  const file = path.join(OWN, key + ".webp"), data = await sharp(photo).rotate().resize({ width:1600, height:1600, fit:"inside", withoutEnlargement:true }).webp({ quality:88 }).toBuffer().catch(()=>{ throw new Error("Не вдалося прочитати фото, спробуйте інше"); });
  fs.mkdirSync(OWN, { recursive:true });
  fs.writeFileSync(file, data);
  delete mapCache[key]; delete small[file];
  MAPS[key] = file;
  return key;
}
function removeMap(name){
  const key = norm(name);
  if(!ownMap(key)) throw new Error("Цю мапу прибрати не можна");
  fs.rmSync(MAPS[key], { force:true });
  delete small[MAPS[key]]; delete mapCache[key]; delete MAPS[key];
}

const cache = {};
async function loadBase(file){
  const c = cache[file];
  if(c && Date.now() - c.at < TTL) return c.data;
  try{
    const res = await axios.get(RAW + file, { timeout:10000 });
    const data = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
    cache[file] = { at:Date.now(), data };
  }catch(e){
    console.log("BASE LOAD ERROR", file, e.message);
    if(!c) cache[file] = { at:Date.now(), data:JSON.parse(fs.readFileSync(path.join(__dirname, file), "utf8")) };
  }
  return cache[file].data;
}

// Гравці й команди: база з репозиторію разом із правками власника
let joined = {};
const build = (repo, clubs, list)=>{
  const b = Q.merge(repo, clubs, TAGS, list);
  b.home = new Map([...b.teams.values()].flatMap(t=>[...t.players, t.coach].filter(Boolean).map(p=>[p, t])));
  return b;
};
async function people(){
  const repo = await loadBase("base2.json"), first = await loadBase("base.json");
  if(joined.repo !== repo || joined.first !== first || joined.v !== Q.version()){
    const id = (u)=>String(u).split("?")[0], sorted = {};
    // порядок гравців із base.json: центр, зліва, справа, краї
    for(const key in repo) if(Array.isArray(repo[key])){
      const order = (first[Object.keys(first).find(k=>short(k) === short(key))] || []).map(id), place = (p)=>{ const i = order.indexOf(id(p?.img)); return i < 0 ? 99 : i; };
      sorted[key] = [...repo[key]].sort((a, b)=>place(a) - place(b));
    }
    const nice = Object.fromEntries(TEAMS.map(t=>[short(t), t])), clubs = new Map();
    for(const k of [...Object.keys(repo), ...Object.keys(LOGOS)]) if(k !== "default" && !clubs.has(short(k))) clubs.set(short(k), { id:short(k), name:nice[short(k)] || NICE[short(k)] || k.replace(/-/g, " "), hasLogo:hasLogo(k) });
    joined = { repo, first, v:Q.version(), sorted, clubs:[...clubs.values()], ...build(sorted, [...clubs.values()]) };
  }
  return joined;
}
const person = (b, p)=>({ id:p.id, name:p.nick, img:p.img, photo:p.photo, team:b.home.get(p.id)?.name || "" });

// Чи вийшов новий рейтинг Valve. true: склади оновлено
let looking = null;
const refreshRosters = ()=>looking ||= (async ()=>{
  const list = await valve.latest(Q.valve()?.day);
  if(!list){ await Q.checked(); return false; }
  const b = await people(), changes = Q.diff(b, build(b.sorted, b.clubs, list));
  await Q.setValve(list, changes);
  console.log("VALVE:", list.day, `команд ${list.rows.length}, змін ${changes.length}`);
  return true;
})().finally(()=>{ looking = null; });

async function findPlayer(nick){
  const b = await people(), n = norm(nick);
  if(!n) return null;
  // той, хто зараз у команді, головніший за тезку без команди; за старим ніком теж
  const l = [...b.players.values()].filter(p=>norm(p.nick) === n), p = l.find(p=>b.home.has(p.id)) || l[0] || b.players.get(n);
  return p ? person(b, p) : null;
}

let lost = 0;         // скільки разів фото не завантажилось: таку картку не можна запам'ятовувати як готову
const busy = {};      // одне фото вантажиться один раз, навіть якщо його чекають кілька карток
async function portrait(p, file){
  const url = `https://images.weserv.nl/?url=${encodeURIComponent(p.img)}&output=png`;
  for(let n=1;;n++) try{
    const { data } = await axios.get(url, { responseType:"arraybuffer", timeout:10000 });
    const big = await enhance(Buffer.from(data));
    if(big.length < 1000) throw new Error("порожнє фото");
    fs.mkdirSync(CACHE, { recursive:true });
    fs.writeFileSync(file + ".tmp", big);
    return fs.renameSync(file + ".tmp", file);
  }catch(e){
    if(n === 3) throw e;
    await new Promise(r=>setTimeout(r, 700 * n));
  }
}
// Фото гравця: папка players -> кеш -> завантажити й покращити. "" якщо не вийшло
async function playerPhoto(p){
  if(!p) return "";
  if(p.photo) return dataUri(Q.at(p.photo));
  if(PLAYERS[norm(p.name)]) return dataUri(PLAYERS[norm(p.name)]);
  if(!p.img) return "";
  const file = path.join(CACHE, crypto.createHash("md5").update(p.img).digest("hex") + ".webp");
  try{
    if(!fs.existsSync(file)) await (busy[file] ||= portrait(p, file).finally(()=>{ delete busy[file]; }));
    return dataUri(file);
  }catch(e){
    if(e.response?.status !== 404) lost++;      // 404: фото немає взагалі, чекати нічого
    console.log("PLAYER PHOTO:", p.name, e.message);
    return "";
  }
}

const teamIn = (b, name)=>b.teams.get(short(name)) || [...b.teams.values()].find(t=>short(t.name) === short(name)) || b.teams.get(Object.keys(LOGOS).includes(norm(name)) ? short(norm(name)) : "");
// П'ятеро гравців команди в порядку ростера: центр, зліва, справа, краї
async function teamPlayers(team){
  const b = await people(), five = teamIn(b, team)?.players.map(id=>person(b, b.players.get(id))).filter(p=>p.photo || p.img).slice(0, 5);
  return five?.length ? five : null;
}

/* ---------- ЗОБРАЖЕННЯ ДЛЯ КАРТКИ ---------- */
const word = (text, w)=>new RegExp(`(^|[^A-Za-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}(?![A-Za-z0-9])`).test(text);

// Хто або що згадано в тексті
async function mentioned(text){
  const b = await people();
  // в українському тексті латиниця це майже завжди нік; в англійському зважаємо на регістр
  const ua = /[а-яіїєґ]/i.test(text), t = ua ? text.toLowerCase() : text, lower = text.toLowerCase();
  const out = { player:null, map:"", team:"" };
  // спершу гравці команд, потім решта бази
  const p = [...[...b.home.keys()].map(id=>b.players.get(id)), ...b.players.values()].find(p=>p.nick.length > 2 && (p.photo || p.img) && word(t, ua ? p.nick.toLowerCase() : p.nick));
  if(p) out.player = person(b, p);
  out.map = mapNames().find(m => word(lower, m)) || "";
  out.team = [...b.teams.values()].find(t=>t.hasLogo && (t.core ? 1 : short(text) === t.id) && [t.name.toLowerCase(), t.id].some(n=>n.length > 1 && word(lower, n)))?.name || out.player?.team || "";
  return out;
}

// Усі, кого можна поставити на картку без пошуку фото
async function names(){
  const b = await people();
  return {
    players:[...b.players.values()].filter(p=>p.photo || p.img).map(p=>p.nick),
    teams:[...b.teams.values()].filter(t=>t.hasLogo && (t.players.length || t.own)).map(t=>t.name), maps:mapNames()
  };
}

const pic = (cls, src)=>src ? `<img class="${cls}" src="${src}">` : "";

// Своє фото -> гравець -> мапа -> логотип команди. "" якщо нічого не підійшло
// hero: гравець, команда або мапа, вказані явно; тоді текст уже не розбираємо
async function visual({ image = "", nick = "", text = "", hero = "" }){
  if(image) return pic("photo", image);
  const m = await mentioned(hero || text);
  const cut = pic("cut", await playerPhoto(await findPlayer(hero || nick) || m.player));
  if(cut) return cut;
  if(m.map) return pic("photo", await getMap(m.map));
  return m.team ? pic("logo", getLogo(m.team)) : "";
}

// Усі команди для вибору: спершу ті, чий склад у базі
async function clubs(){
  const l = [...(await people()).teams.values()];
  return [...l.filter(t=>t.players.length), ...l.filter(t=>!t.players.length)].map(t=>t.name);
}
// Те саме для вкладок «Команди» й «Гравці»
async function squads(){
  const b = await people();
  return { teams:[...b.teams.values()].map(({ logo, ...t })=>({ ...t, ownLogo:!!logo })), players:[...b.players.values()].map(p=>({ id:p.id, nick:p.nick, name:p.name, face:!!(p.photo || p.img), ownPhoto:!!p.photo })), valve:Q.valve() ? { day:Q.valve().day, checked:Q.valve().checked, diff:Q.valve().diff } : null, rev:Q.version() };
}
const addTeams = async (names)=>Q.addTeams(await people(), names);
// Маленьке фото гравця для списків. Портрети з бази вантажаться по чотири й лежать на диску
const faces = {};
let slots = 4;
const waiting = [];
async function slot(fn){ if(slots) slots--; else await new Promise(r=>waiting.push(r)); try{ return await fn(); }finally{ const next = waiting.shift(); if(next) next(); else slots++; } }
async function face(id){
  const p = (await people()).players.get(id);
  if(!p) return null;
  if(p.photo) return sharp(Q.at(p.photo)).resize({ width:160, height:160, fit:"cover", position:"top" }).webp({ quality:80 }).toBuffer();
  if(!p.img) return null;
  const file = path.join(CACHE, "face-" + crypto.createHash("md5").update(p.img).digest("hex") + ".webp");
  if(fs.existsSync(file)) return fs.readFileSync(file);
  return faces[file] ||= slot(async ()=>{
    const { data } = await axios.get(`https://images.weserv.nl/?url=${encodeURIComponent(p.img)}&w=240&output=png`, { responseType:"arraybuffer", timeout:10000 });
    const out = await sharp(Buffer.from(data)).resize({ width:160, height:160, fit:"cover", position:"top" }).webp({ quality:80 }).toBuffer();
    fs.mkdirSync(CACHE, { recursive:true });
    fs.writeFileSync(file, out);
    return out;
  }).catch(()=>null).finally(()=>{ delete faces[file]; });
}
const small = {};
// Зменшені логотип і мапа для кнопок на сайті
const icon = (kind, name)=>{
  const file = kind === "map" ? MAPS[norm(name)] : logoFile(name) || LOGOS.default;
  return file && (small[file] ||= sharp(file).resize(kind === "map" ? { width:300, height:200, fit:"cover" } : { width:96, height:96, fit:"inside" }).webp({ quality:80 }).toBuffer());
};

module.exports = { refreshRosters, squads, addTeams, people, face, stamp:Q.stamp, clubs, icon, norm, short, tag, hasLogo, getLogo, getMap, hasMap, mapNames, ownMap, ownMaps, addMap, removeMap, findPlayer, playerPhoto, teamPlayers, mentioned, names, visual, pic, items, lost:()=>lost + items.lost() };
