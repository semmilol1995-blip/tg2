// Фото для карток. Вільні бази (Wikimedia Commons, Openverse) працюють без ключів і дозволяють повторне використання.
// Пошук по всьому інтернету (Brave Search) вмикається ключем BRAVE_API_KEY; такі фото здебільшого мають власника.
const fs = require("fs");
const net = require("net");
const dns = require("dns");
const path = require("path");
const http = require("http");
const https = require("https");
const crypto = require("crypto");
const axios = require("axios");
const sharp = require("sharp");
const { UA } = require("./news-sources");

const HD = [1280, 720], MAX = 24;
const COMMONS = "https://commons.wikimedia.org/w/api.php", OPENVERSE = "https://api.openverse.org/v1/images/", BRAVE = "https://api.search.brave.com/res/v1/images/search";
const web = ()=>!!process.env.BRAVE_API_KEY;
const clean = (s)=>String(s || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();
// HD в будь-якій орієнтації: 1280x720 або 720x1280
const hd = (w, h)=>Math.max(w, h) >= HD[0] && Math.min(w, h) >= HD[1];
const photo = (p)=>({ ...p, id:crypto.createHash("md5").update(p.full).digest("hex").slice(0, 16) });
const by = (who, what)=>`Фото: ${[clean(who).slice(0, 50), what].filter(Boolean).join(", ")}`;

function parse(data){
  return Object.values(data?.query?.pages || {}).sort((a, b)=>(a.index || 0) - (b.index || 0)).map(p=>{
    const i = p.imageinfo?.[0], m = i?.extmetadata || {};
    if(!i || !/^image\/(jpeg|png|webp)$/.test(i.mime) || !hd(i.width, i.height)) return null;
    return photo({ title:p.title.replace(/^File:/, "").replace(/\.\w+$/, ""), about:clean(m.ImageDescription?.value).slice(0, 200), width:i.width, height:i.height, free:true, source:"Wikimedia Commons",
      // оригінал буває на десятки мегабайтів, тому беремо копію 1920 px
      thumb:i.thumburl, full:i.width > 1920 ? i.thumburl.replace(/\/\d+px-/, "/1920px-") : i.url, original:i.url, page:i.descriptionurl, credit:by(m.Artist?.value || "Wikimedia Commons", clean(m.LicenseShortName?.value)) });
  }).filter(Boolean);
}
async function commons(q){
  for(let n=1;;n++){
    const { data } = await axios.get(COMMONS, { headers:UA, timeout:15000, params:{ action:"query", format:"json", generator:"search", gsrnamespace:6, gsrsearch:`${q} filetype:bitmap`, gsrlimit:50,
      prop:"imageinfo", iiprop:"url|size|mime|extmetadata", iiextmetadatafilter:"Artist|LicenseShortName|ImageDescription", iiurlwidth:330 } });
    if(!data?.error) return parse(data);
    // «Search is too busy» приходить з кодом 200. Ще одна спроба, далі ті самі фото шукаємо в індексі Openverse
    if(n === 2){ console.log("COMMONS:", data.error.code); return openverse(q, "wikimedia"); }
    await new Promise(r=>setTimeout(r, 1500));
  }
}

function parseOpen(data){
  return (data?.results || []).filter(p=>hd(p.width, p.height) && /^https:/.test(p.url)).map(p=>photo({ title:clean(p.title) || "Без назви", about:(p.tags || []).slice(0, 12).map(t=>t.name).join(", "), width:p.width, height:p.height, free:true,
    source:{ flickr:"Flickr", wikimedia:"Wikimedia Commons" }[p.source] || p.source, thumb:p.thumbnail, full:p.url, page:p.foreign_landing_url,
    credit:by(p.creator, /^(cc0|pdm)$/.test(p.license) ? p.license.toUpperCase() : `CC ${p.license.toUpperCase()} ${p.license_version || ""}`.trim()) }));
}
// Лише ліцензії, що дозволяють змінювати фото й використовувати його в каналі з рекламою
const openverse = async (q, source)=>parseOpen((await axios.get(OPENVERSE, { headers:UA, timeout:15000, params:{ q, page_size:20, size:"large", license_type:"commercial,modification", source } })).data);

function parseBrave(data){
  return (data?.results || []).filter(p=>hd(p.properties?.width, p.properties?.height) && /^https:/.test(p.properties.url)).map(p=>{
    const site = String(p.meta_url?.hostname || p.source || "").replace(/^www\./, "");
    return photo({ title:clean(p.title), about:site, width:p.properties.width, height:p.properties.height, free:false, source:site, thumb:p.thumbnail?.src, full:p.properties.url, page:p.url, credit:by(site) });
  }).filter(p=>p.thumb);
}
const brave = async (q)=>parseBrave((await axios.get(BRAVE, { headers:{ "X-Subscription-Token":process.env.BRAVE_API_KEY }, timeout:15000, params:{ q, count:100, country:"ALL", safesearch:"strict" } })).data);

// Списки по черзі: перше з кожного, друге з кожного… Без повторів
function mix(lists){
  const out = new Map();
  for(let i=0;i<Math.max(0, ...lists.map(l=>l.length));i++) for(const l of lists) if(l[i] && !out.has(l[i].id)) out.set(l[i].id, l[i]);
  return [...out.values()].slice(0, MAX);
}
// free: лише фото з дозволом. paid: false не витрачає платні запити
async function search(q, { free = false, paid = true } = {}){
  const from = !free && paid && web() ? { brave } : { commons, openverse };
  const names = Object.keys(from), done = await Promise.allSettled(names.map(n=>from[n](q)));
  console.log(`PHOTO "${q}":`, done.map((r, i)=>`${names[i]} ${r.value ? r.value.length : `${r.reason.response?.status || ""} ${r.reason.message}`}`).join(", "));
  const ok = done.filter(r=>r.value).map(r=>r.value);
  if(ok.length) return mix(ok);
  if(from.brave) return search(q, { free:true });                 // ключ або ліміт Brave: показуємо хоч вільні
  throw new Error("Пошук фото зараз не відповідає, спробуйте за хвилину");
}

// Адреси фото приходять з інтернету, тож у внутрішню мережу сервера за ними не ходимо
// ::ffff:0:0/96 сюди не додавати: у Node він збігається з кожною адресою IPv4. Записані так внутрішні адреси ловлять правила IPv4
const inner = new net.BlockList();
for(const [a, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16]]) inner.addSubnet(a, n, "ipv4");
for(const [a, n] of [["::", 127], ["fc00::", 7], ["fe80::", 10]]) inner.addSubnet(a, n, "ipv6");
const guard = (host, opt, cb)=>dns.lookup(host, { ...opt, all:true }, (e, list)=>{
  if(!e && list.some(a=>inner.check(a.address, a.family === 6 ? "ipv6" : "ipv4"))) e = new Error("Недозволена адреса");
  if(e) return cb(e);
  opt.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
});
const outside = { httpAgent:new http.Agent({ lookup:guard }), httpsAgent:new https.Agent({ lookup:guard }),
  beforeRedirect:(o)=>{ if(net.isIP(o.hostname.replace(/[[\]]/g, ""))) throw new Error("Недозволена адреса"); } };

const load = async (url, more = {})=>Buffer.from((await axios.get(url, { headers:UA, responseType:"arraybuffer", timeout:30000, maxContentLength:4e7, ...more })).data);

// Зменшена копія для Claude: більша лише дорожча
async function small(buf, size = 1000){
  return { mime:"image/jpeg", data:await sharp(buf).rotate().resize({ width:size, height:size, fit:"inside", withoutEnlargement:true }).flatten({ background:"#000" }).jpeg({ quality:80 }).toBuffer() };
}

// Завантажує знайдене фото в папку dir. Розмір перевіряємо ще раз: сайти часто віддають менше, ніж обіцяли
async function take(p, dir){
  if(net.isIP(new URL(p.full).hostname.replace(/[[\]]/g, ""))) throw new Error("Недозволена адреса");
  let raw;
  for(const url of [p.full, p.original].filter(Boolean)) try{ raw = await load(url, outside); break; }catch(e){ console.log("PHOTO TAKE:", new URL(url).hostname, e.message); }
  const m = raw && await sharp(raw).metadata().catch(()=>null);
  if(!m) throw new Error("Сайт не віддає це фото. Оберіть інше");
  if(!hd(m.width, m.height)) throw new Error(`Насправді це фото лише ${m.width}×${m.height}, менше за HD. Оберіть інше`);
  const buf = await sharp(raw).rotate().resize({ width:2000, height:2000, fit:"inside", withoutEnlargement:true }).flatten({ background:"#000" }).jpeg({ quality:90 }).toBuffer();
  return keep(buf, dir, p.credit);
}
function keep(buf, dir, credit = ""){
  fs.mkdirSync(dir, { recursive:true });
  const file = path.join(dir, crypto.randomBytes(12).toString("hex") + ".jpeg");
  fs.writeFileSync(file, buf);
  return { file, mime:"image/jpeg", size:buf.length, credit };
}

// Посилання від власника: саме фото або сторінка, з якої беремо її головну картинку
async function link(address, dir){
  const { full, site } = await resolve(address);
  return take({ full, credit:by(site) }, dir);
}
function check(address){
  let url;
  try{ url = new URL(address); }catch(e){ throw new Error("Це не схоже на посилання"); }
  if(url.protocol !== "https:" || net.isIP(url.hostname.replace(/[[\]]/g, ""))) throw new Error("Потрібне посилання, що починається з https://");
  return url;
}
async function resolve(address){
  const url = check(address);
  const site = url.hostname.replace(/^www\./, ""), res = await axios.get(url.href, { headers:UA, responseType:"arraybuffer", timeout:20000, maxContentLength:4e7, ...outside }).catch(e=>{ console.log("PHOTO LINK:", site, e.message); });
  if(!res) throw new Error("Сайт не віддає це фото. Збережіть його на пристрій і завантажте");
  let full = url.href;
  if(/text\/html/.test(res.headers?.["content-type"] || "")){
    const tag = String(res.data).match(/<meta[^>]+(?:property|name)=["']og:image["'][^>]*>/i)?.[0].match(/content=["']([^"']+)["']/i)?.[1];
    if(!tag) throw new Error("На цій сторінці фото не знайшлося. Відкрийте саме фото й скопіюйте його адресу");
    full = new URL(clean(tag), url).href;
    if(!/^https:/.test(full)) throw new Error("Сайт не віддає це фото. Збережіть його на пристрій і завантажте");
  }
  return { full, site };
}

// Адреса без параметрів розміру: сайти за ними віддають зменшену копію, а без них повну
const SIZES = ["height", "width", "h", "w", "format", "quality", "q", "auto", "fit", "dpr"];
function fullSize(address){
  const url = new URL(address);
  for(const k of SIZES) url.searchParams.delete(k);
  return url.href;
}
// Портрет або логотип за посиланням власника: прозорість лишається, менший за HD теж підходить
async function cutout(address, dir){
  let raw, m;
  const get = async (url)=>{ try{ raw = await load(url, outside); m = await sharp(raw).metadata(); return true; }catch(e){ m = null; console.log("PHOTO CUTOUT:", new URL(url).hostname, e.message); } };
  // Здебільшого вставляють саме фото, тож вистачає одного запиту. Інакше це сторінка або сайт без розміру не відповідає
  if(!await get(fullSize(check(address).href))){
    const { full } = await resolve(address);
    await get(full);
  }
  if(!m) throw new Error("Сайт не віддає це фото. Збережіть його на пристрій і завантажте");
  if(Math.max(m.width, m.height) < 150) throw new Error(`Фото замале: ${m.width}×${m.height}`);
  const buf = await sharp(raw).rotate().resize({ width:2000, height:2000, fit:"inside", withoutEnlargement:true }).webp({ quality:95, alphaQuality:100 }).toBuffer();
  fs.mkdirSync(dir, { recursive:true });
  const file = path.join(dir, crypto.randomBytes(12).toString("hex") + ".webp");
  fs.writeFileSync(file, buf);
  return { file, mime:"image/webp", size:buf.length };
}

module.exports = { cutout, fullSize, search, mix, take, link, keep, load, small, web, _test:{ guard, parse, parseOpen, parseBrave, hd } };
