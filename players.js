// Готує фото гравців для Upscayl. Запускати на комп'ютері, у папці з ботом:
//   npm install
//   node players.js download   -> завантажить усі фото в players-src
//   (проганяємо players-src через Upscayl, результат кладемо в players-big)
//   node players.js pack       -> зменшить вагу й збереже в players: цю папку додаємо в GitHub
const fs = require("fs");
const path = require("path");
const axios = require("axios");
const norm = (s)=>String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
const dir = (d)=>{ const p = path.join(__dirname, d); fs.mkdirSync(p, { recursive:true }); return p; };

async function download(){
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, "base2.json"), "utf8"));
  const out = dir("players-src");
  let ok = 0, bad = [];
  for(const p of Object.values(base).flat()){
    const file = path.join(out, norm(p.name) + ".png");
    if(fs.existsSync(file)){ ok++; continue; }
    try{
      const { data } = await axios.get(`https://images.weserv.nl/?url=${encodeURIComponent(p.img)}&output=png`, { responseType:"arraybuffer", timeout:30000 });
      fs.writeFileSync(file, Buffer.from(data)); ok++;
    }catch(e){ bad.push(p.name); }
    await new Promise(r=>setTimeout(r, 300));
  }
  console.log(`Готово: ${ok}. Не завантажилось: ${bad.join(", ") || "немає"}`);
}

async function pack(){
  const { finish } = require("./photo");
  const src = dir("players-big"), out = dir("players");
  let n = 0;
  for(const f of fs.readdirSync(src).filter(f=>/\.(png|jpe?g|webp)$/i.test(f))){
    const name = norm(path.parse(f).name.split(/_upscayl/i)[0]);
    fs.writeFileSync(path.join(out, name + ".webp"), await finish(fs.readFileSync(path.join(src, f))));
    n++;
  }
  console.log(`Готово: ${n} фото в папці players`);
}

const job = { download, pack }[process.argv[2]];
if(job) job().catch(e=>console.error(e.message));
else console.log("node players.js download | pack");
