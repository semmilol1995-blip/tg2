// Преміум-емодзі: набори, з яких власник бере смайли, і їхні картинки для сайту.
// Набори Telegram віддає лише боту, тож список складаємо під час роботи й тримаємо на диску
const fs = require("fs");
const path = require("path");
const axios = require("axios");
const sharp = require("sharp");

const DIR = process.env.DATA_DIR || path.join(__dirname, "data"), FILE = path.join(DIR, "emoji.json"), PICS = path.join(DIR, "emoji");
const DAY = 24 * 3600e3;
// Набори, якими користуються цей канал і кіберспортивні канали. Порядок такий самий, як у вікні вибору
const PACKS = {
  NewsEmoji:"Новини", DotsIcons:"Dots Icons", ceh9emoji:"Команди", CSAdaptives:"Логотипи одним кольором", Cs3newsCS3NEWSTO:"Турніри", Cs3newsCS3MINDSETSKI:"Цифри й значки", TOByFedos1ch:"Турніри 2",
  OlivyejykCS2:"Гравці", ProjectXPlayerProfile:"Гравці 2", CsnewsCS3NEWSHLTVTeams:"Склади", CsnewsCS3NEWSHLTVTeams2:"Склади 2", CsnewsCS3NEWSHLTVTeams3:"Склади 3", CsnewsCS3NEWSHLTVCoachs:"Тренери",
  ProjectXMapsNCase:"Мапи", FlagsByKoylli:"Прапори", zbr4valnews:"Мої", tgmacicons:"Значки", RestrictedEmoji:"Звичайні", CrayonsEmoji:"Крейда", bttvemojis:"Меми", betterttvgn:"Меми 2"
};
let bot = null, data = { at:0, sets:[] };

const all = ()=>data.sets.flatMap(s=>s.items);
const find = (id)=>all().find(x=>x.id === id);

async function refresh(){
  const item = (s)=>({ id:s.custom_emoji_id, char:s.emoji || "⭐️", file:s.is_animated || s.is_video ? s.thumbnail?.file_id || "" : s.file_id, mono:!!s.needs_repainting });
  const sets = [];
  for(const [name, title] of Object.entries(PACKS)) try{
    sets.push({ name, title, items:(await bot.getStickerSet(name)).stickers.filter(s=>s.custom_emoji_id).map(item) });
  }catch(e){ console.log("EMOJI SET:", name, e.message); const old = data.sets.find(s=>s.name === name); if(old) sets.push({ ...old, title }); }
  data = { at:Date.now(), sets };
  fs.mkdirSync(DIR, { recursive:true });
  fs.writeFileSync(FILE + ".tmp", JSON.stringify(data));
  fs.renameSync(FILE + ".tmp", FILE);
}
function start(b){
  bot = b;
  try{ data = JSON.parse(fs.readFileSync(FILE, "utf8")); }catch(e){ if(e.code !== "ENOENT") console.log("EMOJI:", e.message); }
  const same = data.sets.map(s=>s.name).join() === Object.keys(PACKS).join();
  data.sets = data.sets.filter(s=>PACKS[s.name]);
  const run = ()=>refresh().then(()=>console.log(`EMOJI: наборів ${data.sets.length}, смайлів ${all().length}`)).catch(e=>console.log("EMOJI:", e.message));
  if(!same || Date.now() - data.at > DAY) setTimeout(run, 5000).unref();
  setInterval(run, DAY).unref();
  // Разово: аркуш набору Dots Icons, щоб вибрати білі іконки
  setTimeout(async ()=>{ try{
    const items = data.sets.find(s=>s.name === "DotsIcons").items, put = [];
    for(const [n, x] of items.entries()) put.push({ input:await sharp(await picture(x.id)).resize(52, 52).png().toBuffer(), left:n % 13 * 56 + 2, top:Math.floor(n / 13) * 56 + 2 });
    const b = (await sharp({ create:{ width:13 * 56, height:6 * 56, channels:3, background:"#202838" } }).composite(put).webp({ quality:70 }).toBuffer()).toString("base64");
    for(let n = 0; n * 4000 < b.length; n++) console.log("DOTS", n, b.slice(n * 4000, n * 4000 + 4000));
  }catch(e){ console.log("DOTS:", e.message); } }, 12000).unref();
}

const busy = {};
// Картинка емодзі для сайту: 100 px, один раз завантажена лежить на диску
async function picture(id){
  const file = path.join(PICS, `${id}.webp`);
  if(fs.existsSync(file)) return fs.readFileSync(file);
  return busy[id] ||= (async ()=>{
    let x = find(id);
    if(!x){                                        // емодзі не з відомих наборів, наприклад щойно вставлений власником
      const [s] = await bot.getCustomEmojiStickers([id]);
      if(!s) return null;
      x = { file:s.is_animated || s.is_video ? s.thumbnail?.file_id : s.file_id, mono:s.needs_repainting };
    }
    if(!x.file) return null;
    const { data:raw } = await axios.get(await bot.getFileLink(x.file), { responseType:"arraybuffer", timeout:15000 });
    const png = await sharp(Buffer.from(raw)).resize(100, 100, { fit:"contain", background:{ r:0, g:0, b:0, alpha:0 } }).ensureAlpha().png().toBuffer();
    // Одноколірні Telegram сам фарбує в колір тексту, на темному сайті це білий
    const out = await (x.mono ? sharp({ create:{ width:100, height:100, channels:3, background:"#fff" } }).joinChannel(await sharp(png).extractChannel(3).toBuffer()) : sharp(png)).webp({ quality:90 }).toBuffer();
    fs.mkdirSync(PICS, { recursive:true });
    fs.writeFileSync(file, out);
    return out;
  })().finally(()=>{ delete busy[id]; });
}
const sets = ()=>data.sets.map(s=>({ title:s.title, items:s.items.map(({ id, char })=>[id, char]) }));

module.exports = { start, refresh, picture, sets, find };
