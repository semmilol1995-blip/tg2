// Рендер HTML -> PNG. Один браузер на весь час роботи, картки по черзі.
const fs = require("fs");
const path = require("path");
const puppeteer = require("puppeteer");

const CHANNEL_LINK = process.env.CHANNEL_LINK || "t.me/zbr4_cast";
const read = (f)=>fs.readFileSync(path.join(__dirname, f), "utf8");

const TG = "M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24Zm5.9 7.2-2 9.5c-.1.7-.5.8-1.1.5l-3-2.2-1.5 1.4c-.2.2-.3.3-.6.3l.2-3.1 5.6-5.1c.2-.2 0-.3-.4-.1l-6.9 4.3-3-.9c-.6-.2-.6-.6.2-.9l11.6-4.5c.5-.2 1 .1.9.8Z";

// Текст користувача безпечно вставляється в HTML
const esc = (s)=>String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;")
  .replace(/>/g,"&gt;").replace(/"/g,"&quot;");

// Зменшує текст, доки він не вміститься. .fit: один рядок, .fitbox: блок із data-h
const FIT = `<script>
(async()=>{
  try{
    await Promise.all(["900 50px Inter","800 50px Inter","400 50px Anton","700 50px Oswald"].map(f=>document.fonts.load(f,"АБВabc123")));
    await document.fonts.ready;
  }catch(e){}
  const size=(e)=>parseFloat(getComputedStyle(e).fontSize);
  document.querySelectorAll(".fit").forEach(e=>{
    const max=+e.dataset.w||e.clientWidth, r=document.createRange(); r.selectNodeContents(e);
    let s=size(e);
    while(s>14&&r.getBoundingClientRect().width>max+1){s-=1;e.style.fontSize=s+"px"}
  });
  document.querySelectorAll(".fitbox").forEach(e=>{
    const h=+e.dataset.h, min=+e.dataset.min||20; let s=size(e);
    while(s>min&&(e.offsetHeight>h||e.scrollWidth>e.clientWidth+1)){s-=1;e.style.fontSize=s+"px"}
  });
  window.__ready=true;
})();
</script>`;

const foot = (cls)=>`<div class="foot ${cls}"><svg viewBox="0 0 24 24"><path fill="#fff" d="${TG}"/></svg>${esc(CHANNEL_LINK)}</div>`;

// низ карток 2.0: посилання ліворуч, смугаста мітка праворуч
const BASE = `<div class="base"><span><svg viewBox="0 0 24 24"><path fill="#fff" d="${TG}"/></svg>${esc(CHANNEL_LINK)}</span><span><b>Смугастий</b><i class="bars"></i></span></div>`;

const common = ()=>({
  HEAD:`<link href="https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@600;700;800;900&family=Oswald:wght@700&display=block" rel="stylesheet">\n<style>${read("theme.css")}</style>`,
  FOOT:foot(""), FOOT_LEFT:foot("left"), BASE,
  GRAIN:`<svg class="grain" width="1080" height="1080"><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#grain)"/></svg>\n${FIT}`
});

// page("news9-template.html", { TEXT:"..." }) збирає готову сторінку
function page(file, vars){
  const all = { ...common(), ...vars };
  if(vars.CREDIT) all.GRAIN = `<div class="credit">${esc(vars.CREDIT)}</div>` + all.GRAIN;
  return read(file).replace(/{{([A-Z0-9_]+)}}/g, (m, k)=>String(all[k] ?? ""));
}

/* Два кольори в тексті: *слова в зірочках* стають фіолетовими.
   Без зірочок друга частина фрази фарбується сама. */
const strip = (s)=>String(s || "").replace(/\*/g, "").replace(/\s+/g, " ").trim();
// короткі слова (і, в, на) не лишаємо в кінці рядка
const glue = (s)=>s.replace(/(^|\s)(\S{1,2}) (?=\S)/g, "$1$2\u00a0");
const span = (cls, s)=>s.trim() ? `<span class="${cls}">${esc(glue(s.trim()))}</span>` : "";

function twoTone(s){
  const text = String(s || "").replace(/\s+/g, " ").trim();
  if(/\*[^*]+\*/.test(text))
    return text.split(/(\*[^*]+\*)/).map(p=>/^\*.+\*$/.test(p) ? span("p", p.slice(1, -1)) : span("w", p.replace(/\*/g, ""))).filter(Boolean).join(" ").replace(/ (<span class="[wp]">[?!.,:;])/g, "$1");
  const words = strip(text).split(" ");
  if(words.length < 2) return span("w", words.join(" "));
  let best = 1, score = 1e9, len = 0;
  const total = words.join(" ").length;
  for(let i=1;i<words.length;i++){
    len += words[i-1].length + 1;
    let d = Math.abs(len / total - .45);
    if(/[,.:;!?]$/.test(words[i-1])) d -= .18;
    if(/^(і|й|та|а|але|що|щоб|бо|який|яка|які|після|через|перед|до|на|у|в|з|із|за)$/i.test(words[i])) d -= .08;
    if(/^(і|й|та|а|але|не|що|до|на|у|в|з|із|за|про|від|для|по)$/i.test(words[i-1])) d += .3;
    if(d < score){ score = d; best = i; }
  }
  return span("w", words.slice(0, best).join(" ")) + " " + span("p", words.slice(best).join(" "));
}

let browser = null;
let queue = Promise.resolve();

async function getBrowser(){
  if(browser && browser.isConnected()) return browser;
  browser = await puppeteer.launch({
    args:["--no-sandbox","--disable-setuid-sandbox","--disable-dev-shm-usage"]
  });
  return browser;
}

async function shoot(html){
  const b = await getBrowser();
  const p = await b.newPage();
  try{
    // верстка 1080x1080, на виході 1350x1350: Telegram однаково стискає фото до 1280
    await p.setViewport({ width:1080, height:1080, deviceScaleFactor:1.25 });
    try{
      await p.setContent(html, { waitUntil:"networkidle0", timeout:20000 });
    }catch(e){
      // шрифт не відповів: малюємо з тим, що завантажилось
      console.log("RENDER WAIT:", e.message);
    }
    await p.evaluate(async ()=>{
      for(let i=0;i<50 && !window.__ready;i++) await new Promise(r=>setTimeout(r, 100));
    });
    await new Promise(r => setTimeout(r, 200));
    return Buffer.from(await p.screenshot({ type:"png" }));
  }finally{
    await p.close().catch(()=>{});
  }
}

function render(html){
  const job = queue.then(()=>shoot(html));
  queue = job.catch(()=>{});
  return job;
}

module.exports = { render, page, esc, strip, twoTone, read };
