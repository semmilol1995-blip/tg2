// Преміум-емодзі: набори, з яких власник бере смайли, і їхні картинки для сайту.
// Набори Telegram віддає лише боту, тож список складаємо під час роботи й тримаємо на диску
const fs = require("fs");
const path = require("path");
const axios = require("axios");
const sharp = require("sharp");

const DIR = process.env.DATA_DIR || path.join(__dirname, "data"), FILE = path.join(DIR, "emoji.json"), PICS = path.join(DIR, "emoji");
const DAY = 24 * 3600e3;
let bot = null, data = { at:0, sets:[] };

const all = ()=>data.sets.flatMap(s=>s.items);
const find = (id)=>all().find(x=>x.id === id);

// ids: будь-які емодзі з наборів власника, за ними знаходимо самі набори
async function refresh(ids){
  const names = new Set(data.sets.map(s=>s.name)), loose = [];
  for(let i = 0; i < ids.length; i += 150) for(const s of await bot.getCustomEmojiStickers(ids.slice(i, i + 150))) s.set_name ? names.add(s.set_name) : loose.push(s);
  const item = (s)=>({ id:s.custom_emoji_id, char:s.emoji || "⭐️", file:s.is_animated || s.is_video ? s.thumbnail?.file_id || "" : s.file_id, mono:!!s.needs_repainting });
  const sets = [];
  for(const name of names) try{
    const set = await bot.getStickerSet(name);
    sets.push({ name, title:set.title, items:set.stickers.filter(s=>s.custom_emoji_id).map(item) });
  }catch(e){ console.log("EMOJI SET:", name, e.message); const old = data.sets.find(s=>s.name === name); if(old) sets.push(old); }
  if(loose.length) sets.push({ name:"", title:"Інші", items:loose.filter(s=>s.custom_emoji_id).map(item) });
  data = { at:Date.now(), sets };
  fs.mkdirSync(DIR, { recursive:true });
  fs.writeFileSync(FILE + ".tmp", JSON.stringify(data));
  fs.renameSync(FILE + ".tmp", FILE);
}
// Разовий опис наборів у журнал, щоб звірити смайли з назвами команд
async function dump(){
  for(const s of data.sets) for(let i = 0; i < s.items.length; i += 50){
    console.log(`EMOJISET ${s.name}|${s.title}|${i}|${s.items.slice(i, i + 50).map(x=>x.id + x.char).join(" ")}`);
    await new Promise(r=>setTimeout(r, 60));
  }
}
function start(b, ids){
  bot = b;
  try{ data = JSON.parse(fs.readFileSync(FILE, "utf8")); }catch(e){ if(e.code !== "ENOENT") console.log("EMOJI:", e.message); }
  const run = ()=>refresh([...new Set(ids())]).then(()=>console.log(`EMOJI: наборів ${data.sets.length}, смайлів ${all().length}`)).then(dump).catch(e=>console.log("EMOJI:", e.message));
  if(Date.now() - data.at > DAY) setTimeout(run, 5000).unref();
  setInterval(run, DAY).unref();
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
      x = { file:s.is_animated || s.is_video ? s.thumbnail?.file_id : s.file_id };
    }
    if(!x.file) return null;
    const { data:raw } = await axios.get(await bot.getFileLink(x.file), { responseType:"arraybuffer", timeout:15000 });
    const png = await sharp(Buffer.from(raw)).resize(100, 100, { fit:"contain", background:{ r:0, g:0, b:0, alpha:0 } }).webp({ quality:90 }).toBuffer();
    fs.mkdirSync(PICS, { recursive:true });
    fs.writeFileSync(file, png);
    return png;
  })().finally(()=>{ delete busy[id]; });
}
const sets = ()=>data.sets.map(s=>({ title:s.title, items:s.items.map(({ id, char, mono })=>[id, char, mono ? 1 : 0]) }));

module.exports = { start, refresh, picture, sets, find };
