// Логотипи, мапи й база гравців
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const axios = require("axios");
const sharp = require("sharp");
const { enhance, shrink } = require("./photo");
const { TEAMS } = require("./news-format");

const RAW = "https://raw.githubusercontent.com/semmilol1995-blip/tg2/main/";
const TTL = 5 * 60 * 1000;

const norm = (s)=>String(s || "").toLowerCase().replace(/[^a-z0-9]/g,"");
// Повна назва й скорочення це одна команда: PARIVISION і pv, Natus Vincere і navi. Ключ: як пишуть, значення: ім'я файла в logos
const SAME = { parivision:"pv", natusvincere:"navi", betboom:"bb", virtuspro:"vp", ninjasinpyjamas:"nip", gaimingladiators:"gg", thunderdownunder:"thd", fq:"flyquest", eye:"eyeballers", aur:"aurora", vit:"vitality", flc:"falcons", gl:"gamerlegion", ic:"innercircle", m8:"gentlemates", passion:"passionua" };
const short = (s)=>{
  const n = norm(String(s || "").toLowerCase().replace(/^(the|team)\s+/,"").replace(/(\S)\s+(team|esports?|gaming|clan)$/,"$1"));
  return Object.hasOwn(SAME, n) ? SAME[n] : n;
};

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
const tag = (team)=>{ const k = short(team); return Object.hasOwn(TAGS, k) ? TAGS[k] : team; };
const LOGOS = index("logos");
const OWN = path.join(process.env.DATA_DIR || path.join(__dirname, "data"), "maps");   // мапи, які власник додав на сайті
const MAPS = { ...index(OWN), ...index("maps") };
const PLAYERS = index("players");   // необов'язкова папка з готовими великими фото
const CACHE = path.join(process.env.DATA_DIR || path.join(__dirname, "data"), "photos");

const dataUri = (file)=>file
  ? `data:${MIME[path.extname(file).toLowerCase()]};base64,${fs.readFileSync(file).toString("base64")}`
  : "";

const hasLogo = (team)=>!!(LOGOS[norm(team)] || LOGOS[short(team)]);
// темні логотипи губляться на темному фоні: позначка #dark дає їм світлий контур (theme.css)
const DARK = new Set(["hotu", "thd", "passionua", "wildcard"]);
const getLogo = (team)=>dataUri(LOGOS[norm(team)] || LOGOS[short(team)] || LOGOS.default) + (hasLogo(team) && (DARK.has(norm(team)) || DARK.has(short(team))) ? "#dark" : "");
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

async function findPlayer(nick){
  const base = await loadBase("base2.json");
  if(!norm(nick)) return null;
  for(const team in base){
    if(!Array.isArray(base[team])) continue;
    const p = base[team].find(p => p && p.name && norm(p.name) === norm(nick));
    if(p) return { name:p.name, img:p.img, team };
  }
  return null;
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

// П'ятеро гравців команди в порядку base.json: центр, зліва, справа, краї
async function teamPlayers(team){
  const base = await loadBase("base.json"), base2 = await loadBase("base2.json");
  const keyIn = (b)=>Object.keys(b).find(k => norm(k) === norm(team) || short(k) === short(team)), key = keyIn(base);
  // команди немає в base.json (FlyQuest, Red Canids): беремо її склад із base2.json
  if(!key) return base2[keyIn(base2)]?.filter(p => p && p.img).slice(0, 5) || null;
  const all = Object.values(base2).flat().filter(p => p && p.img);
  const id = (u)=>String(u).split("?")[0];
  return base[key].slice(0, 5).map(url => all.find(p => id(p.img) === id(url)) || { name:"", img:url });
}

/* ---------- ЗОБРАЖЕННЯ ДЛЯ КАРТКИ ---------- */
const word = (text, w)=>new RegExp(`(^|[^A-Za-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}(?![A-Za-z0-9])`).test(text);

// Хто або що згадано в тексті
async function mentioned(text){
  const base = await loadBase("base2.json");
  // в українському тексті латиниця це майже завжди нік; в англійському зважаємо на регістр
  const ua = /[а-яіїєґ]/i.test(text), t = ua ? text.toLowerCase() : text, lower = text.toLowerCase();
  const out = { player:null, map:"", team:"" };
  for(const team in base) for(const p of Array.isArray(base[team]) ? base[team] : [])
    if(!out.player && p?.name?.length > 2 && word(t, ua ? p.name.toLowerCase() : p.name)) out.player = { ...p, team };
  out.map = mapNames().find(m => word(lower, m)) || "";
  out.team = Object.keys(base).find(k => hasLogo(k) && word(lower, k.replace(/-/g, " "))) || out.player?.team || "";
  return out;
}

// Усі, кого можна поставити на картку без пошуку фото
async function names(){
  const base = await loadBase("base2.json");
  return {
    players:[...new Set(Object.values(base).flat().map(p=>p?.name).filter(Boolean))],
    teams:Object.keys(base).filter(hasLogo).map(t=>t.replace(/-/g, " ")), maps:mapNames()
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

// Усі команди, для яких є логотип: спершу ті, чий склад у базі
async function clubs(){
  const seen = new Set(["default"]), out = [];
  const nice = Object.fromEntries(TEAMS.map(t=>[short(t), t]));
  for(const t of [...(await names()).teams, ...Object.keys(LOGOS)]) if(!seen.has(short(t))){ seen.add(short(t)); out.push(nice[short(t)] || NICE[short(t)] || t); }
  return [...new Map(out.map(t=>[short(t), t])).values()];
}
const small = {};
// Зменшені логотип і мапа для кнопок на сайті
const icon = (kind, name)=>{
  const file = kind === "map" ? MAPS[norm(name)] : LOGOS[norm(name)] || LOGOS[short(name)] || LOGOS.default;
  return file && (small[file] ||= sharp(file).resize(kind === "map" ? { width:300, height:200, fit:"cover" } : { width:96, height:96, fit:"inside" }).webp({ quality:80 }).toBuffer());
};

module.exports = { clubs, icon, norm, short, tag, hasLogo, getLogo, getMap, hasMap, mapNames, ownMap, ownMaps, addMap, removeMap, findPlayer, playerPhoto, teamPlayers, mentioned, names, visual, pic, lost:()=>lost };
