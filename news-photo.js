// Фото для карток з інтернету: Wikimedia Commons. Там вільні ліцензії, тож фото можна брати, якщо вказати автора.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const axios = require("axios");
const sharp = require("sharp");
const { UA } = require("./news-sources");

const HD = [1280, 720];
const API = "https://commons.wikimedia.org/w/api.php";
const clean = (s)=>String(s || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();

function parse(data){
  return Object.values(data?.query?.pages || {}).sort((a, b)=>(a.index || 0) - (b.index || 0)).map(p=>{
    const i = p.imageinfo?.[0], m = i?.extmetadata || {};
    if(!i || !/^image\/(jpeg|png|webp)$/.test(i.mime) || i.width < HD[0] || i.height < HD[1]) return null;
    return { id:p.pageid, title:p.title.replace(/^File:/, "").replace(/\.\w+$/, ""), about:clean(m.ImageDescription?.value).slice(0, 200), width:i.width, height:i.height,
      thumb:i.thumburl, page:i.descriptionurl, credit:`Фото: ${[clean(m.Artist?.value).slice(0, 50) || "Wikimedia Commons", clean(m.LicenseShortName?.value)].filter(Boolean).join(", ")}` };
  }).filter(Boolean);
}
const api = async (params)=>(await axios.get(API, { headers:UA, timeout:20000, params:{ action:"query", format:"json", prop:"imageinfo", iiprop:"url|size|mime|extmetadata", iiextmetadatafilter:"Artist|LicenseShortName|ImageDescription", ...params } })).data;

const search = async (q)=>parse(await api({ generator:"search", gsrnamespace:6, gsrsearch:`${q} filetype:bitmap`, gsrlimit:24, iiurlwidth:330 })).slice(0, 8);

const load = async (url)=>Buffer.from((await axios.get(url, { headers:UA, responseType:"arraybuffer", timeout:30000, maxContentLength:4e7 })).data);

// Зменшена копія для Claude: більша лише дорожча
async function small(buf, size = 1000){
  return { mime:"image/jpeg", data:await sharp(buf).rotate().resize({ width:size, height:size, fit:"inside", withoutEnlargement:true }).flatten({ background:"#000" }).jpeg({ quality:80 }).toBuffer() };
}

// Завантажує фото за номером сторінки Commons у папку dir
async function take(id, dir){
  const data = await api({ pageids:id, iiurlwidth:1920 }), [p] = parse(data);
  if(!p) throw new Error("Це фото недоступне або менше за HD");
  const buf = await sharp(await load(p.thumb)).rotate().resize({ width:2000, height:2000, fit:"inside", withoutEnlargement:true }).jpeg({ quality:90 }).toBuffer();
  fs.mkdirSync(dir, { recursive:true });
  const file = path.join(dir, crypto.randomBytes(12).toString("hex") + ".jpeg");
  fs.writeFileSync(file, buf);
  return { file, mime:"image/jpeg", size:buf.length, credit:p.credit };
}

module.exports = { search, take, load, small, _test:{ parse } };
