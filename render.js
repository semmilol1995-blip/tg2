// Рендер HTML -> PNG. Картки по черзі; якщо браузер завис, він перезапускається, а картка малюється знову.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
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
  const size=(e)=>parseFloat(getComputedStyle(e).fontSize), limit=(e,k,d)=>+getComputedStyle(e).getPropertyValue(k)||d;   // --fw, --fh: свої межі в кадрі для TikTok (tall.css)
  // головні факти новини під заголовком: решта картки піднімається рівно на їхню висоту (--up у tall.css)
  const facts=document.querySelector(".facts");
  if(facts){let s=size(facts); while(s>32&&facts.offsetHeight>(s>40?330:500)){s-=1;facts.style.fontSize=s+"px"} if(facts.offsetHeight>345) document.documentElement.classList.add("rich"); document.documentElement.style.setProperty("--up",facts.offsetHeight+44+"px")}
  document.querySelectorAll(".fit").forEach(e=>{
    const max=limit(e,"--fw",+e.dataset.w||e.clientWidth), r=document.createRange(); r.selectNodeContents(e);
    let s=size(e);
    while(s>14&&r.getBoundingClientRect().width>max+1){s-=1;e.style.fontSize=s+"px"}
  });
  document.querySelectorAll(".fitbox").forEach(e=>{
    const h=limit(e,"--fh",+e.dataset.h), min=+e.dataset.min||20; let s=size(e);
    while(s>min&&(e.offsetHeight>h||e.scrollWidth>e.clientWidth+1)){s-=1;e.style.fontSize=s+"px"}
  });
  window.__ready=true;
})();
</script>`;

// низ картки: посилання ліворуч, смугаста мітка праворуч
const BASE = `<div class="base"><span><svg viewBox="0 0 24 24"><path fill="#fff" d="${TG}"/></svg>${esc(CHANNEL_LINK)}</span><span><b>Смугастий</b><i class="bars"></i></span></div>`;

// Шрифти прямо в сторінці: рендер не ходить в інтернет
const FONTS = read("fonts/fonts.css").replace(/url\(([\w-]+\.woff2)\)/g, (m, f)=>`url(data:font/woff2;base64,${fs.readFileSync(path.join(__dirname, "fonts", f)).toString("base64")})`);

const common = ()=>({
  HEAD:`<style>${FONTS}\n${read("theme.css")}</style>`,
  BASE,
  GRAIN:`<svg class="grain" width="1080" height="1080"><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#grain)"/></svg>\n${FIT}`
});

// page("news16-template.html", { TEXT:"..." }) збирає готову сторінку
// tall: та сама картка для TikTok, 1080x1920 (tall.css)
// facts: що ще треба знати глядачеві, який не бачить тексту новини
// { value, label } стають плитками з числами, рядки під ними тезами
const factsOf = (list)=>`<div class="abs facts">${list.some(x=>x.value) ? `<div class="nums">${list.filter(x=>x.value).map(x=>`<div><b class="fit">${esc(x.value)}</b><i>${esc(x.label)}</i></div>`).join("")}</div>` : ""}${list.filter(x=>!x.value).map(t=>`<p>${esc(glue(t)).replace(/\*([^*]+)\*/g, "<b>$1</b>").replace(/\*/g, "")}</p>`).join("")}</div>`;
function page(file, vars, tall = false, facts = []){
  const all = { ...common(), ...vars };
  if(vars.CREDIT) all.GRAIN = `<div class="credit">${esc(vars.CREDIT)}</div>` + all.GRAIN;
  if(tall && facts.length) all.GRAIN = factsOf(facts) + all.GRAIN;
  const html = read(file).replace(/{{([A-Z0-9_]+)}}/g, (m, k)=>String(all[k] ?? ""));
  return tall ? html.replace("<html ", `<html class="tall ${facts.length ? "more " : ""}${file.replace("-template.html", "")}" `).replace("</head>", ()=>`<style>${read("tall.css")}</style></head>`) : html;
}

/* Два кольори в тексті: *слова в зірочках* стають фіолетовими.
   Без зірочок друга частина фрази фарбується сама. */
const strip = (s)=>String(s || "").replace(/\*/g, "").replace(/\s+/g, " ").trim();
// короткі слова (і, в, на) не лишаємо в кінці рядка
const glue = (s)=>s.replace(/(^|\s)(\S{1,2}) (?=\S)/g, "$1$2\u00a0");
const span = (cls, s)=>s.trim() ? `<span class="${cls}">${esc(glue(s.trim()))}</span>` : "";

function twoTone(s){
  const text = String(s || "").replace(/\s+/g, " ").trim().replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u00a0");   // 1 250 000 не ділимо між рядками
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

// Відбиток вигляду карток: змінився шаблон чи стиль, і старі готові картинки вже не годяться
const LOOK = crypto.createHash("md5").update(["cards.js", "own.js", "own-template.html", "render.js", "theme.css", "tall.css", ...fs.readdirSync(__dirname).filter(f=>/^news\d+(-\d)?-template\.html$/.test(f)).sort()].map(read).join("")).digest("hex").slice(0, 8);

const LIMIT = 10000, TRIES = 3;       // звичайна картка малюється за 1-3 секунди
const REST = 60 * 1000;               // без роботи браузер закривається: він займає близько 370 МБ
const ARGS = { args:["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"], protocolTimeout:LIMIT,
  handleSIGINT:false, handleSIGTERM:false, handleSIGHUP:false };      // інакше puppeteer перехоплює сигнал і бот не зупиняється
let browser = null, resting = null, shell = true;

async function getBrowser(){
  if(browser?.connected) return browser;
  if(shell) try{ return browser = await puppeteer.launch({ ...ARGS, headless:"shell" }); }
  catch(e){ shell = false; console.log("RENDER SHELL:", e.message.split("\n")[0]); }
  return browser = await puppeteer.launch({ ...ARGS, headless:true });
}
// Завислий браузер не відповідає на close(), тому зупиняємо сам процес
function stop(){
  const b = browser;
  browser = null;
  b?.process()?.kill("SIGKILL");
}

async function shoot(html, tall){
  const p = await (await getBrowser()).newPage();
  // верстка 1080x1080, на виході 1350x1350: Telegram однаково стискає фото до 1280
  await p.setViewport(tall ? { width:1080, height:1920, deviceScaleFactor:1 } : { width:1080, height:1080, deviceScaleFactor:1.25 });
  await p.setContent(html, { waitUntil:"load", timeout:LIMIT });
  await p.waitForFunction("window.__ready", { timeout:LIMIT });
  const png = Buffer.from(await p.screenshot({ type:"png" }));
  await p.close();
  return png;
}
async function draw(html, tall){
  for(let n=1;;n++){
    let timer;
    try{
      return await Promise.race([shoot(html, tall), new Promise((_, no)=>{ timer = setTimeout(()=>no(new Error("браузер не відповів")), LIMIT); })]);
    }catch(e){
      console.log(`RENDER ${n}/${TRIES}:`, e.message);
      stop();
      if(n === TRIES) throw new Error("Картка не намалювалася, спробуйте ще раз");
    }finally{ clearTimeout(timer); }
  }
}

// Черга. later: приклади карток, вони чекають, доки намалюється потрібне людині
const waiting = [], idle = [];
let working = false;
async function run(){
  if(working) return;
  working = true;
  clearTimeout(resting);
  for(let job; job = waiting.shift() || idle.shift();) await draw(job.html, job.tall).then(job.done, job.fail);
  working = false;
  resting = setTimeout(stop, REST);
  resting.unref();
}
function render(html, later = false, tall = false){
  return new Promise((done, fail)=>{ (later ? idle : waiting).push({ html, tall, done, fail }); run(); });
}

module.exports = { render, page, esc, strip, twoTone, read, LOOK };
