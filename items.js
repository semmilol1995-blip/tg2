// Зображення предметів CS2: кейси, скіни, ножі, рукавички, агенти, зброя. Список назв бере з відкритої бази ByMykel/CSGO-API раз на тиждень, самі картинки це рендери Valve зі Steam
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const axios = require("axios");
const { enhance } = require("./photo");

const DIR = process.env.DATA_DIR || path.join(__dirname, "data"), FILE = path.join(DIR, "items.json"), CACHE = path.join(DIR, "photos");
const API = "https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/", LISTS = ["crates", "skins", "agents", "base_weapons", "keys", "keychains"];
const WEEK = 7 * 864e5, AGAIN = 10 * 6e4;
const key = (s)=>String(s || "").toLowerCase().replace(/★|™|\((factory new|minimal wear|field-tested|well-worn|battle-scarred)\)/g, " ").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();

let base = null, tried = 0, loading = null, lost = 0;
const use = (d)=>{ const by = new Map(); for(const [n, u] of d.list) if(!by.has(key(n))) by.set(key(n), { name:n, url:u }); return { at:d.at, by, cases:d.cases }; };
async function fetchAll(){
  const list = []; let cases = [];
  for(const f of LISTS){
    const { data } = await axios.get(`${API}${f}.json`, { timeout:30000 });
    for(const x of data) if(x.name && /^https:/.test(x.image || "")) list.push([x.name, x.image]);
    if(f === "crates") cases = data.filter(x=>x.type === "Case").map(x=>x.name);
  }
  if(!cases.length) throw new Error("база предметів порожня");
  const d = { at:Date.now(), list, cases };
  fs.mkdirSync(DIR, { recursive:true });
  fs.writeFileSync(FILE + ".tmp", JSON.stringify(d)); fs.renameSync(FILE + ".tmp", FILE);
  return use(d);
}
async function load(){
  if(!base) try{ base = use(JSON.parse(fs.readFileSync(FILE, "utf8"))); }catch(e){}
  if((!base || Date.now() - base.at > WEEK) && Date.now() - tried > AGAIN){
    loading ||= fetchAll().then(b=>{ base = b; }, e=>{ tried = Date.now(); console.log("ITEMS:", e.message); }).finally(()=>{ loading = null; });
    if(!base) await loading;                               // стара база працює, доки вантажиться нова
  }
  return base;
}
// Назва з новини -> предмет або null. Спершу точно, потім без «StatTrak» чи з дописаним «Case»
async function find(name){
  const b = await load(), k = key(name);
  if(!b || !k) return null;
  const bare = k.replace(/\b(stattrak|souvenir)\b/g, " ").replace(/\s+/g, " ").trim();
  return b.by.get(k) || b.by.get(k + " case") || b.by.get(bare) || null;
}
const cases = async ()=>(await load())?.cases || [];

const busy = {};
async function fetchPhoto(url, file){
  const { data } = await axios.get(`https://images.weserv.nl/?url=${encodeURIComponent(url)}&output=png`, { responseType:"arraybuffer", timeout:15000 });
  const big = await require("sharp")(await enhance(Buffer.from(data), false)).trim().webp({ quality:92 }).toBuffer();
  fs.mkdirSync(CACHE, { recursive:true });
  fs.writeFileSync(file + ".tmp", big); fs.renameSync(file + ".tmp", file);
}
// Картинка предмета без фону, "" якщо не завантажилась
async function photo(name){
  const it = await find(name);
  if(!it) return "";
  const file = path.join(CACHE, "item-" + crypto.createHash("md5").update(it.url).digest("hex") + ".webp");
  try{
    if(!fs.existsSync(file)) await (busy[file] ||= fetchPhoto(it.url, file).finally(()=>{ delete busy[file]; }));
    return `data:image/webp;base64,${fs.readFileSync(file).toString("base64")}`;
  }catch(e){ lost++; console.log("ITEM PHOTO:", it.name, e.message); return ""; }
}
// Підпис на картці: «Kilowatt» замість «Kilowatt Case», у скіна окремо зброя й назва
function label(name){
  const [gun, skin] = String(name).replace(/★\s*/g, "").split(" | ");
  return skin ? { top:gun, name:skin } : { top:"", name:gun.replace(/ (Weapon )?Case$/i, "") };
}
module.exports = { find, photo, cases, label, lost:()=>lost };
