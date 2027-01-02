// Автопостинг: джерела -> чернетка адміну -> кнопка «Опублікувати» -> канал
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const sharp = require("sharp");
const { esc, strip, LOOK } = require("./render");
const A = require("./assets");
const { said } = require("./news-repeat");
const C = require("./cards");
const O = require("./own");
const R = require("./news-read");
const N = require("./news-sources");
const AI = require("./news-ai");
const P = require("./news-photo");
const F = require("./news-format");
const E = require("./emoji-packs");
const Account = require("./account");
const Y = require("./news-style");
const Spell = require("./news-spell");
const M = require("./news-emoji");

const env = process.env;
const ADMINS = (env.ADMIN_ID || "").split(",").map(s=>s.trim()).filter(Boolean);
const CHANNEL = env.CHANNEL_ID || "";
const DIR = env.DATA_DIR || path.join(__dirname, "data");
const FILE = path.join(DIR, "state.json");
const EVERY = Math.max(5, Number(env.CHECK_MINUTES) || 10) * 60 * 1000;
const FRESH = 48 * 3600 * 1000;   // старіші новини не беремо
const PER_CHECK = 5;              // не більше чернеток за одну перевірку
const LATEST = 4;                // скільки чернеток готує «Свіжі новини»
const AI_PER_DAY = Number(env.AI_PER_DAY) || 150;   // стеля звернень за добу, щоб рахунок не здивував
const MEDIA = path.join(DIR, "media");

let bot, photoBase64;
// Налаштування новин із сайту; без сайту працюють типові
const LINKS = [{ text:"СМУГАСТИЙ", url:"https://t.me/zbr4_cast" }, { text:"Наш чат", url:"https://t.me/+CMMfSrcOs5s4Yzky" }];
let settings = ()=>({}), siteUrl = ()=>"";
// Українські трансляції CS2 від Maincast: кнопки «Трансляція» в редакторі, міняються в налаштуваннях
const CASTS = [{ name:"Twitch", url:"https://www.twitch.tv/cs2_maincast" }, { name:"Twitch 2", url:"https://www.twitch.tv/cs2_maincast2" }, { name:"YouTube", url:"https://www.youtube.com/@CS2_Maincast" }, { name:"YouTube 2", url:"https://www.youtube.com/@CS2MaincastVODs" }];
const cfg = ()=>({ button:true, steam:true, hltv:env.HLTV !== "off", dust2:true, telegram:[], links:LINKS, ua:[], ...settings() });

const warned = {};                // джерело -> уже попередили про збій

const UNSURE = "Зв'язок обірвався під час публікації. Перевірте канал: пост міг уже вийти.";

/* ---------- СТАН ---------- */
let state = { seen:[], drafts:{}, next:1, ready:{}, usage:{}, emoji:{}, looks:{}, lastLook:{}, style:Y.blank(), marks:null, cards:[], digest:{ day:"", note:"" }, talk:{}, group:0 };

function load(){
  try{ state = { ...state, ...JSON.parse(fs.readFileSync(FILE, "utf8")) }; }
  catch(e){ if(e.code !== "ENOENT") console.log("STATE LOAD:", e.message); }
  // перезапуск посеред публікації: пост міг вийти, тож не надсилаємо вдруге самі
  for(const d of Object.values(state.drafts)) if(d.status === "publishing") Object.assign(d, { status:"unsure", error:UNSURE });
}
function save(){
  state.seen = state.seen.slice(-2000);
  const ids = Object.keys(state.drafts).map(Number).sort((a,b)=>a-b);
  // Те, що вийшло в канал, рахуємо окремо: потік нових чернеток не має витісняти його зі списку «Опубліковані»
  const kind = (id)=>({ filtered:"noise", published:"out", unsure:"out" })[state.drafts[id].status] || "real", of = (k)=>ids.filter(id=>kind(id) === k);
  for(const id of [...of("noise").slice(0, -60), ...of("real").slice(0, -200), ...of("out").slice(0, -300)]) if(!state.drafts[id].video && !(state.drafts[id].publishAt && state.drafts[id].status === "new")) delete state.drafts[id];
  fs.mkdirSync(DIR, { recursive:true });
  fs.writeFileSync(FILE + ".tmp", JSON.stringify(state));
  fs.renameSync(FILE + ".tmp", FILE);
}

/* ---------- ТЕКСТ І ФОТО ВІД CLAUDE ---------- */
const today = ()=>new Date().toLocaleDateString("sv-SE", { timeZone:"Europe/Kyiv" });
AI.track(u=>{
  const d = state.usage[today()] ||= { calls:0, in:0, out:0 };
  d.calls++; d.in += u.input_tokens || 0; d.out += u.output_tokens || 0;
  for(const k of Object.keys(state.usage).sort().slice(0, -31)) delete state.usage[k];
});
const spent = ()=>state.usage[today()]?.calls || 0;

// Заголовок і перший рядок: за ними Claude впізнає ту саму подію з іншого джерела
const brief = (d)=>[d.title, d.lead].filter(Boolean).map(s=>strip(F.strip(s))).join(". ").slice(0, 300);
const recent = ()=>Object.values(state.drafts).filter(d=>!d.event && !d.digest && ["new", "published", "publishing", "unsure", "skipped"].includes(d.status) && Date.now() - (d.madeAt || 0) < 3 * 864e5).map(brief).slice(-50);

// Немає кого взяти з бази: шукаємо HD-фото, а Claude вирішує, чи воно доречне
async function findPhoto(query, news){
  try{
    const found = (await P.search(query, { free:true })).slice(0, 6);
    for(const p of found) p.thumb = await P.load(p.thumb).then(b=>P.small(b, 400)).catch(()=>null);
    const good = found.filter(p=>p.thumb), i = good.length ? await AI.choose(news, good) : -1;
    return i < 0 ? null : await P.take(good[i], MEDIA);
  }catch(e){ console.log("PHOTO:", e.message); return null; }
}

// Першоджерело, на яке посилався чужий допис: { url, name }. Посилання на Telegram і російські сайти самі не вмикаються
function originOf(l){
  if(!l) return {};
  const u = new URL(l.url), host = u.hostname.replace(/^(www|m|mobile)\./, ""), who = u.pathname.split("/")[1] || "";
  const name = /^(x|twitter)\.com$/.test(host) ? `X, ${who}` : host === "t.me" ? `t.me/${who}` : /^(youtube\.com|youtu\.be)$/.test(host) ? "YouTube" : /(^|\.)instagram\.com$/.test(host) ? "Instagram" : /(^|\.)tiktok\.com$/.test(host) ? "TikTok" : host;
  return { origin:{ url:l.url, name:name.slice(0, 60) }, showOrigin:!/^t\.me$|\.(ru|su|рф|xn--p1ai)$/.test(host) };
}
const originUrl = (d)=>d.showOrigin !== false && d.origin?.url || "", sourceUrl = (d)=>d.showSource !== false && d.item.url || "";
// Куди веде [слово]: на першоджерело, якщо його ввімкнено, інакше на джерело
const mainUrl = (d)=>originUrl(d) || sourceUrl(d);

// Деталі й цитата одним текстом, який власник може правити
// big: новина з карткою статистики. Лише в ній пункти стають блоком із цифрами й буває рядок із серцем
function body(w, big){
  const quote = (w.quote.match(/\p{L}{2,}/gu) || []).length > 1 && w.quote.trim().replace(/^[«"“]|[»"”]$/g, "").slice(0, 600);
  const call = (big && w.call || "").replace(/^[\s❤️—-]+/u, "").replace(/[.\s]+$/, "").slice(0, 120);
  const end = call && `${F.HEART} — ${call}`;
  return [[big ? F.points(w.text) : w.text.replace(/__/g, "").trim(), quote && `${w.author.trim() || "Цитата"}:\n${`«${quote}»`.split("\n").map(l=>"> " + l).join("\n")}`].filter(Boolean).join("\n\n").slice(0, 900), end].filter(Boolean).join("\n\n");
}
// Картка «Трансфер»: лише коли названо нову команду, хай і за чутками, гравець є в базі, а команда має логотип. Інакше лишається звичайна новина
async function transfer(w, { hero, title, lead }){
  const club = (s)=>s.trim().slice(0, 30), from = club(w.from), to = club(w.to), p = hero && await A.findPlayer(hero);
  if(!p || !to || !A.hasLogo(to) || from && !A.hasLogo(from)) return {};
  // Заголовка на цій картці немає, тож подію каже перший рядок допису
  const told = !title || said(title, F.strip(lead));
  return { tpl:"news18", lines:[p.name, from || "?", to, w.move === "official" ? "Трансфер" : "Чутки"].join("\n"), lead:told ? lead : `${title.replace(/[.\s]+$/, "")}. ${lead}`.trim() };
}
// Картка «Статистика»: числа, які Claude знайшов у дописі. Рядки зберігаємо для будь-якої новини, щоб картку можна було вибрати в редакторі
async function stats(w, { hero, title, lead }){
  const cut = (s, n)=>s.replace(/[\s|]+/g, " ").trim().slice(0, n), list = w.stats.map(x=>[cut(x.value, 12), cut(x.label, 26)]).filter(([n, l])=>/\d/.test(n) && l).slice(0, 6);
  if(list.length < 2 || !hero || !await A.findPlayer(hero) && !A.hasLogo(hero) && !await A.teamPlayers(hero)) return {};
  const lines = [hero, cut(w.period, 48), ...list.map(([n, l])=>`${n} | ${l}`)].join("\n");
  if(w.card !== "stats" || list.length < 3) return { stats:lines };
  const told = !title || said(title, `${F.strip(lead)} ${lines}`);      // заголовка на картці немає, подію каже перший рядок
  return { stats:lines, tpl:"news20", lines, lead:told ? lead : `${title.replace(/[.\s]+$/, "")}. ${lead}`.trim() };
}
// Чужий допис -> поля нашої новини. Кидає помилку, якщо Claude не відповів
// Прочитане першоджерело лишається з новиною: з нього беруться й факти на картинку для TikTok
const keepFull = ({ url, text })=>({ url, text:text.slice(0, 12000) });
async function compose(item, force, known = recent(), asked = false){
  const image = item.image ? await P.load(item.image).then(b=>P.small(b)).catch(e=>{ console.log("SOURCE IMAGE:", e.message); return null; }) : null;
  const full = await R.source(item, asked);              // повна стаття або допис, на який посилається джерело
  if(full){ console.log("READ", full.url, full.text.length); item.full = keepFull(full); }
  const w = await AI.write({ ...item, article:full?.text }, image, { names:await A.names(), ukrainians:cfg().ua, recent:force ? [] : known, force, style:Y.guide(state.style) + M.guide(marks()), rules:Y.guide(state.style, "news", false) });
  const out = { verdict:force ? "news" : w.verdict, reason:w.reason.slice(0, 200), seen:w.picture.slice(0, 300), tag:w.tag, title:w.title.trim().slice(0, 140), lead:w.lead.trim().slice(0, 300), text:body(w),
    tpl:w.card === "quote" && w.author ? "news17" : w.card === "fact" ? "news24" : "news16", lines:"", author:w.author.trim().slice(0, 40), emoji:w.emoji, hero:w.hero.trim().slice(0, 40), fixes:(w.problems || []).slice(0, 6).map(p=>p.slice(0, 200)), ua:w.ukrainians.map(s=>s.trim().slice(0, 40)).filter(Boolean).slice(0, 6), translated:true, ...originOf(item.links?.[w.origin]) };
  for(const k of ["lead", "text"]) out[k] = M.fill(out[k], marks());
  out.ai = { title:out.title, body:whole(out), emoji:w.emoji };      // як написав Claude: з цим порівняємо те, що вийде після правок
  if(out.verdict !== "news") return out;
  if(out.hero && !await A.visual({ hero:out.hero })) out.hero = "";
  if(w.card === "transfer"){ Object.assign(out, await transfer(w, out)); out.ai.body = whole(out); }
  if(w.stats.length) Object.assign(out, await stats(w, out));
  if(out.tpl === "news20") out.text = M.fill(body(w, true), marks());
  else out.lead = out.lead.replace(/__/g, "");
  out.ai.body = whole(out);
  if(!out.hero && w.photo_query.trim() && !valve(item)){
    const f = await findPhoto(w.photo_query.trim().slice(0, 80), { title:out.title, text:out.text });
    if(f) Object.assign(out, { photoFile:f.file, photoMime:f.mime, credit:f.credit });
  }
  return out;
}
const raw = (item)=>({ verdict:"news", tag:/^steam:/.test(item.id) ? "ОНОВЛЕННЯ" : "НОВИНА", title:item.title.slice(0, 140), text:item.body.slice(0, 500), translated:false });

/* ---------- КАРТКА ---------- */
const valve = (item)=>/^steam:/.test(item.id) && !!item.image;   // картинки Valve можна брати самі
const dataUri = (mime, buf)=>`data:${mime};base64,${buf.toString("base64")}`;

// Своє або знайдене фото чернетки, "" якщо його немає
async function photoOf(d){
  if(d.photoFile && fs.existsSync(d.photoFile)) return dataUri(d.photoMime, fs.readFileSync(d.photoFile));
  return d.photo ? photoBase64({ photo:[{ file_id:d.photo }] }) : "";
}
// Своє фото -> вказаний герой -> картинка Valve -> гравець, мапа або команда із заголовка -> силует CS
async function visual(d, image){
  if(image) return A.visual({ image });
  const hero = d.hero && await A.visual({ hero:d.hero });
  if(hero) return hero;
  if(valve(d.item)){
    try{ return await A.visual({ image:dataUri(/\.png$/i.test(d.item.image) ? "image/png" : "image/jpeg", await P.load(d.item.image)) }); }
    catch(e){ console.log("STEAM IMAGE:", e.message); }
  }
  return await A.visual({ nick:d.author, text:d.item.title + " " + d.title }) || A.pic("logo", A.getLogo("default"));
}

// Чернетки зі старим типом картки відкриваються вже з новим
function cardOf(d){
  const { key, lines } = C.modern(d.tpl, String(d.lines || "").split("\n"));
  return { key:Object.hasOwn(C.FORMS, key) ? key : "news16", lines };
}
/* Дизайни новини, цитати, факту й результату матчу чергуються. state.looks[тип]: від найдавнішого до щойно взятого, state.lastLook[тип]: той, що вийшов останнім */
const looksOf = (key)=>C.FORMS[key]?.looks?.length || 0;
const lookOf = (d)=>looksOf(cardOf(d).key) && (d.look || 1);
function nextLook(key){
  const used = state.looks[key] || [], last = state.lastLook[key] ?? 1;
  return Array.from({ length:looksOf(key) }, (_, i)=>i + 1).filter(n=>n !== last).sort((a, b)=>used.indexOf(a) - used.indexOf(b))[0] || 0;
}
const useLook = (key, n)=>{ if(n) state.looks[key] = [...(state.looks[key] || []).filter(x=>x !== n), n]; return n; };
function giveLook(d){
  const { key } = cardOf(d);
  d.look = useLook(key, nextLook(key));
  d.ownLook = false;
}
// Де дизайн залежить від змісту, його радить картка, решта чергується
async function chooseLook(d){
  const { key, lines } = cardOf(d);
  if(!C.ADVISE[key]) return giveLook(d);
  Object.assign(d, { look:await C.ADVISE[key](lines), ownLook:false });
}
// Картка вийшла: чернетки з таким самим дизайном беруть інший, щоб два однакові не стояли поруч. Вибране власником не чіпаємо
function shown(key, look){
  if(!look || C.ADVISE[key]) return;
  state.lastLook[key] = look; useLook(key, look);
  const same = Object.entries(state.drafts).filter(([, d])=>d.status === "new" && !d.ownLook && cardOf(d).key === key && lookOf(d) === look);
  for(const [, d] of same) giveLook(d);
  save();
  redraw(same.slice(-12).map(([id])=>id));
}
/* Чернетка в чаті оновлюється на місці, а не новим повідомленням. messages: [чат, повідомлення, відбиток картки в ньому] */
let redrawing = Promise.resolve();
const timers = new Map();
async function inPlace(id){
  const d = state.drafts[id];
  clearTimeout(timers.get(id)); timers.delete(id);
  if(d?.status !== "new") return;
  if(!d.messages?.length){ await sendDraft(id); return save(); }
  const key = imageKey(d), png = await image(id), lost = [];
  if(imageKey(d) !== key) return void update(id);                 // поки малювали, допис змінили ще раз
  // портрет не завантажився: показуємо картку як є, у готові вона не потрапляє
  let file = cardFile(key);
  if(!fs.existsSync(file)){
    fs.mkdirSync(CARDS, { recursive:true });
    fs.writeFileSync(file = cardFile(key, "part.png"), png);
  }
  for(const m of d.messages){
    if(d.status !== "new") return;
    const to = { chat_id:m[0], message_id:m[1] };
    const edit = (html, markup)=>m[2] === key ? bot.editMessageCaption(html, { ...to, parse_mode:"HTML", reply_markup:markup })
      : bot.editMessageMedia({ type:"photo", media:`attach://${file}`, caption:html, parse_mode:"HTML" }, { ...to, reply_markup:markup });
    try{
      await edit(caption(d), chat.keyboard(id, d)).catch(e=>{
        if(!/emoji|DOCUMENT_INVALID|ENTIT|BUTTON|style/i.test(e.message)) throw e;
        return edit(caption(d).replace(/<\/?tg-emoji[^>]*>/g, ""), simple(chat.keyboard(id, d)));
      });
      m[2] = key;
    }catch(e){
      if(/not modified/.test(e.message)) m[2] = key;
      else if(/not found|can't be edited|MESSAGE_ID_INVALID/i.test(e.message)) lost.push(m);
      else console.log("REDRAW:", e.message);
    }
  }
  if(lost.length){ d.messages = d.messages.filter(m=>!lost.includes(m)); await sendDraft(id, lost.map(m=>m[0])); }
  if(file.endsWith(".part.png")) fs.rmSync(file, { force:true });
  save();
}
const update = (id)=>redrawing = redrawing.then(()=>inPlace(id)).catch(e=>console.log("REDRAW:", e.message));
const redraw = (ids)=>ids.forEach(id=>state.drafts[id]?.messages?.length && update(id));
// Сайт зберігає кожну зміну, а чат оновлюємо, коли власник зупинився
function soon(id, ms = 6000){ clearTimeout(timers.get(id)); timers.set(id, setTimeout(()=>update(id), ms)); }

async function card(d, tall = false, facts = []){
  const { key, lines } = cardOf(d), { kind } = C.FORMS[key], image = await photoOf(d);
  if(C.NEED_PHOTO.includes(key) && !image) throw new C.InputError("Для цієї картки потрібне фото");
  const extra = { tall, facts, look:lookOf(d), hero:d.hero, credit:image && !C.NO_PHOTO.includes(key) ? d.credit : "" };
  if(kind === "lines" || kind === "own") return C.buildCard(key, lines, image, extra);
  if(kind === "frame") return C.buildCard(key, [d.tag], image, extra);
  extra.visual = await visual(d, image);
  return C.buildCard(key, kind === "news" ? [d.tag, d.title] : kind === "quote" ? [d.title, d.author || ""] : [d.title], image, extra);
}

/* ---------- ПІДПИС ---------- */
// Підпис під текстом: смайл власника й перше посилання з налаштувань. Друге стає кнопкою під дописом
const SIGN = { char:"🧑‍🍳", id:"5195248615118881963" };
function footer(){
  const own = cfg().links[0];
  return own ? `${F.tg(SIGN)}<a href="${esc(own.url)}"><b>${esc(own.text)}</b></a>` : "";
}
// Смайли, яких бот навчився з правок
const marks = ()=>state.marks ||= M.blank();
const smiles = ()=>M.table(state.emoji, marks());
// d: наша новина, яка вийшла; body: її текст у розмітці, зокрема після правки в самому Telegram
function learnSmiles(d, body = placed(d)){
  const url = "https://x", was = d.ai && !d.digest ? F.toMarkup(F.formatter({ url, names:smiles() }).text(d.ai.body), url) : "";
  const news = M.learn(state.emoji, marks(), { body, was, accent:d.ai?.emoji, post:d.postId });
  if(news.length) console.log("SMILES", d.postId, JSON.stringify(news));
  save();
}
// Допис у каналі, який власник написав або виправив просто в Telegram
function onPost(m){
  if(m.forward_origin || (String(m.chat.id) !== CHANNEL && `@${m.chat.username}`.toLowerCase() !== CHANNEL.toLowerCase())) return;
  const text = m.text || m.caption, body = text && F.fromMessage(text, m.entities || m.caption_entities), d = Object.values(state.drafts).find(d=>d.postId === m.message_id);
  if(!body) return;
  if(d){ learnSmiles(d, body); return reedited(d, M.unsigned(body)); }
  const news = M.learn(state.emoji, marks(), { body, post:m.message_id, ours:false });
  if(news.length){ console.log("SMILES", m.message_id, JSON.stringify(news)); save(); }
}
// Слова, виправлені вже в каналі: ця правка замінює ту, яку бот запам'ятав під час публікації
function reedited(d, body){
  const e = Y.edit(d, { title:d.title, body:body.replace(/\u00a0/g, " ").replace(/^— /gm, "- ") }), old = state.style.edits.find(x=>x.post === d.postId);
  if(!e || old && old.now.body === e.now.body) return;
  if(old){ state.style.edits = state.style.edits.filter(x=>x !== old); state.style.total--; }
  Y.remember(state.style, { ...e, post:d.postId });
  console.log("RETEXT", d.postId);
  save(); learn();
}
function forgetSmile(name){ delete state.emoji[name]; delete marks().off[name]; save(); }
// Власник править один суцільний текст. Перший рядок зберігаємо окремо: за ним бот упізнає повтори
const whole = (d)=>[d.lead, d.text].filter(Boolean).join("\n\n");
function divide(body){
  const [first, ...rest] = body.trim().split(/\n{2,}/), own = F.strip(first).length > 300 || /\n|^(>|[-•] )/.test(first);
  return own ? { lead:"", text:body.trim() } : { lead:first, text:rest.join("\n\n") };
}
// Текст із явними смайлами: такий власник бачить у редакторі. Поки він його не правив, смайли розставляє бот
function placed(d){
  if(d.placed || !whole(d)) return whole(d);
  const url = mainUrl(d) || d.item.url || "", f = F.formatter({ url, names:smiles(), own:isSelf(d) });      // [слово] лишається, навіть коли посилання вимкнено
  if(!d.lead && !onCard(d)) f.line(strip(d.title), true);                 // смайли із заголовка в тексті не повторюємо
  const html = f.text(whole(d));
  return F.toMarkup(front(d, html), url);
}
// Розставляє смайли в тексті чернетки; id немає, коли пост ще не збережено
function place(id, body, showSource){
  const d = state.drafts[id] || { item:{ id:"site" } };
  return placed({ ...d, ...divide(body), placed:false, emoji:"", showSource:showSource ?? d.showSource });
}
const isSelf = (d)=>d.item.id === "site" || d.translated === false;
// Акцент на початок, якщо допис не починається зі смайла, цитати чи списку
const front = (d, html)=>d.emoji && html && !F.startsKnown(html) && !/^(<blockquote|— )/.test(html) ? F.accent(d.emoji) + " " + html : html;
const LIMIT = 1024;              // стільки видимих символів Telegram дозволяє під фото
// Перший рядок, деталі, цитата, кінцівка. Заголовок уже є на картці, тож у допис він іде, лише якщо картка його не показує або більше нема чого сказати
// Заголовок чи дані вже є на картці, тож допис їх не повторює: без тексту лишаються тільки посилання
const onCard = (d)=>C.FORMS[cardOf(d).key].kind !== "frame";
function caption(d){
  const origin = originUrl(d), source = sourceUrl(d), own = isSelf(d);
  // Власник міг сам поставити джерело на вибране слово, тоді [слово] лишається для першоджерела
  const chosen = d.item.url && whole(d).includes(`](${d.item.url})`), url = origin || (chosen ? "" : source);
  const build = (body)=>{
    const f = F.formatter({ url, names:smiles(), own, placed:!!d.placed }), title = strip(d.title);
    const lead = d.lead ? f.line(d.lead) : onCard(d) ? "" : `<b>${(d.placed ? F.formatter({ names:smiles() }) : f).line(title.replace(/[[\]]/g, ""), true)}</b>`;
    const rest = f.text(body), accent = (html)=>d.placed ? html : front(d, html);
    let post = [accent(lead), lead ? rest : accent(rest)].filter(Boolean).join("\n\n");
    // Вимкнене посилання знімаємо зі слова, увімкнене без свого слова ставимо на вільне. Окремим рядком воно йде, лише коли тексту немає
    const lost = [], href = (to)=>`<a href="${esc(to)}">`;
    if(chosen && !source) post = post.split(href(d.item.url)).map((p, i)=>i ? p.replace("</a>", "") : p).join("");
    for(const [to, name] of [[origin, d.origin?.name], [source, d.item.source]]){
      if(!to || post.includes(href(to))) continue;
      const linked = F.linkWord(post, to);
      if(linked) post = linked; else lost.push(`${href(to)}${esc(name)}</a>`);
    }
    return [post, lost.join("\n"), footer()].filter(Boolean).join("\n\n");
  };
  let body = d.text || "", html = build(body);
  for(let over; body && (over = F.plain(html).length - LIMIT) > 0; html = build(body)) body = body.slice(0, Math.max(0, body.length - over - 2)).replace(/\{[^{}]*$/, "").trimEnd() + (body.length > over + 2 ? "…" : "");
  return html.replace(/(?<![\d.,:])\d{1,3}(?: \d{3})+(?!\d)/g, n=>n.replace(/ /g, "\u00a0"));   // 1 818 368 не рветься між рядками
}
// Під дописом у каналі: 💬 веде в його коментарі, кольорова кнопка в чат
function channelButtons(post){
  const chat = cfg().button && cfg().links[1], talk = post && state.talk[post];
  return chat ? { reply_markup:{ inline_keyboard:[[...(talk ? [{ text:talk.count ? `💬 ${talk.count}` : "💬", url:`https://t.me/${talk.group}/${talk.id}?thread=${talk.id}` }] : []), { text:chat.text, url:chat.url, style:"primary" }]] } } : {};
}
// Під дописом із кнопкою Telegram ховає рядок коментарів, але копію допису в групу однаково надсилає: коментарі там.
// Копія може прийти і до, і після того, як ми дізнаємося номер допису, тому кнопку додає той, хто прийшов другим
const inTalk = (msg)=>!!state.group && msg.chat.id === state.group;
async function onCopy(m){
  const from = m.sender_chat, id = m.forward_origin?.message_id || m.forward_from_message_id;
  if(!m.is_automatic_forward || !id || !from || (String(from.id) !== CHANNEL && `@${from.username}`.toLowerCase() !== String(CHANNEL).toLowerCase())) return;
  console.log("TALK", id, "public:", !!m.chat.username);
  if(!m.chat.username) return;                     // у приватній групі посилання відкриється лише її учасникам
  state.talk[id] = { ...state.talk[id], id:m.message_id, group:m.chat.username };
  for(const old of Object.keys(state.talk).slice(0, -50)) delete state.talk[old];
  save();
  if(Object.values(state.drafts).some(d=>d.postId === id)) await talkButton(id);
}
// Лічильник: рахуємо повідомлення в гілці допису, самих текстів не зберігаємо. Про видалені коментарі Telegram ботам не каже.
// Кнопку оновлюємо не частіше ніж раз на пів хвилини, скільки б коментарів не прийшло
const COUNT_EVERY = 30e3, SERVICE = /^(new_chat|left_chat|delete_chat|group_chat|pinned_message|message_auto_delete|video_chat|migrate_|forum_topic|general_forum|giveaway)/;
let counting = null;
function onComment(m){
  if(!inTalk(m) || m.is_automatic_forward || Object.keys(m).some(k=>SERVICE.test(k))) return;
  const root = m.message_thread_id || m.reply_to_message?.message_id, t = root && Object.values(state.talk).find(t=>t.id === root);
  if(!t) return;
  t.count = (t.count || 0) + 1;
  save(); showCounts();
}
function showCounts(){
  if(counting || !Object.values(state.talk).some(t=>(t.count || 0) !== (t.shown || 0))) return;
  counting = setTimeout(async ()=>{
    for(const [id, t] of Object.entries(state.talk)) if((t.count || 0) !== (t.shown || 0)){
      if(Object.values(state.drafts).some(d=>d.postId === +id)) await talkButton(+id);
      else t.shown = t.count;                      // допис власника без наших кнопок не чіпаємо
    }
    counting = null; save(); showCounts();
  }, COUNT_EVERY);
}
async function talkButton(id){
  const { reply_markup } = channelButtons(id);
  if(!reply_markup || !state.talk[id]) return;
  state.talk[id].shown = state.talk[id].count || 0;
  await bot.editMessageReplyMarkup(reply_markup, { chat_id:CHANNEL, message_id:id }).catch(e=>{ if(!/not modified/.test(e.message)) console.log("TALK BUTTON:", e.message); });
}
// Якщо Telegram не прийме преміум-емодзі або оформлення кнопки, надсилаємо те саме у звичайному вигляді
const simple = (markup)=>markup && { inline_keyboard:markup.inline_keyboard.map(row=>row.map(({ style, icon_custom_emoji_id, ...b })=>b)) };
async function post(chat, photo, d, options, file){
  const html = caption(d);
  try{ return await bot.sendPhoto(chat, photo, { ...options, caption:html, parse_mode:"HTML" }, file); }
  catch(e){
    if(e.code !== "ETELEGRAM" || !/emoji|DOCUMENT_INVALID|ENTIT|BUTTON|style/i.test(e.message)) throw e;
    console.log("POST PLAIN:", e.message);
    return bot.sendPhoto(chat, photo, { ...options, ...(options.reply_markup ? { reply_markup:simple(options.reply_markup) } : {}), caption:html.replace(/<\/?tg-emoji[^>]*>/g, ""), parse_mode:"HTML" }, file);
  }
}

const original = (d)=>d.item.id === "site" ? "" : [d.item.title, d.item.body].filter((t, i, a)=>t && a.indexOf(t) === i).join("\n\n");
async function sendDraft(id, chats = ADMINS){
  const d = state.drafts[id];
  const png = await image(id), key = imageKey(d);
  let sent = 0;
  for(const to of chats){
    try{
      const m = await post(to, png, d, { reply_markup:chat.keyboard(id, d) }, { filename:"draft.png", contentType:"image/png" });
      (d.messages ||= []).push([String(to), m.message_id, key]);
      sent++;
    }catch(e){ console.log("DRAFT SEND:", e.message); }
  }
  if(!sent && !env.DASH_PASSWORD) throw new Error("чернетку нікому не доставлено (адмін має натиснути /start у боті)");
}

/* ---------- ПЕРЕВІРКА ДЖЕРЕЛ ---------- */
let busy = false, aiWarned = "";
function aiDown(text){
  if(aiWarned === text) return;
  aiWarned = text;
  for(const a of ADMINS) bot.sendMessage(a, "⚠️ " + text).catch(()=>{});
}
// Текст поруч з оригіналом у журналі: так видно повтори й неточний переклад
function log(id){
  const d = state.drafts[id];
  console.log("NEWS", JSON.stringify({ id, source:d.item.source, original:original(d).slice(0, 600), title:d.title, lead:d.lead, text:d.text, ua:d.ua, fixes:d.fixes }));
}
async function check(){
  if(busy) return -1;
  busy = true;
  let made = 0;
  try{
    const seen = new Set(state.seen);
    const titles = new Set(Object.values(state.drafts).filter(d=>Date.now() - (d.madeAt || 0) < 3 * 864e5).map(d=>(d.item.title || "").toLowerCase()).filter(Boolean));
    for(const { name, get, telegram } of N.sources(cfg())){
      if(telegram && !AI.hasKey()) continue;   // без Claude чужі дописи не відсіяти й не переписати
      let items;
      try{
        items = await get();
        warned[name] = false;
      }catch(e){
        console.log("SOURCE", name, e.message);
        if(!warned[name]){
          warned[name] = true;
          for(const a of ADMINS) bot.sendMessage(a, `⚠️ ${name.replace(/^tg:/, "t.me/")} не відповідає: ${e.response?.status || e.message}. Спробую ще раз пізніше.`).catch(()=>{});
        }
        continue;
      }
      items.sort((a,b)=>b.date - a.date);
      // Чернеткам, зробленим раніше, дописуємо посилання з оригіналу. Єдине зовнішнє пропонуємо як першоджерело, але не вмикаємо
      for(const d of Object.values(state.drafts)){
        const links = d.status === "new" && !d.item.links && items.find(i=>i.id === d.item.id)?.links;
        if(!links) continue;
        d.item.links = links;
        const out = links.filter(l=>!/^https?:\/\/t\.me\//.test(l.url));
        if(!d.origin && out.length === 1) Object.assign(d, originOf(out[0]), { showOrigin:false });
      }
      let fresh = items.filter(i=>!seen.has(i.id));

      // Перший запуск: лише найсвіжіша новина, решту вважаємо вже баченою
      if(!state.ready[name]){
        if(items.length) state.ready[name] = true;
        fresh.slice(1).forEach(i=>state.seen.push(i.id));
        fresh = fresh.slice(0, 1);
      }else{
        fresh.filter(i=>Date.now() - i.date > FRESH).forEach(i=>state.seen.push(i.id));
        fresh = fresh.filter(i=>Date.now() - i.date <= FRESH);
      }
      save();

      for(const item of fresh.reverse()){
        if(made >= PER_CHECK) break;
        if(titles.has(item.title.toLowerCase())){ state.seen.push(item.id); continue; }
        let v;
        if(!AI.hasKey()) v = raw(item);
        else if(telegram && spent() >= AI_PER_DAY){ aiDown(`Денний ліміт звернень до Claude (${AI_PER_DAY}) вичерпано. Telegram-канали перевірю завтра.`); break; }
        else try{ v = await compose(item); aiWarned = ""; }
        catch(e){
          console.log("AI:", e.message);
          aiDown(e.message);
          if(telegram) break;                  // спробуємо наступного разу
          v = raw(item);
        }
        const { verdict, ...fields } = v, id = String(state.next++);
        state.drafts[id] = { item, status:verdict === "news" ? "new" : "filtered", madeAt:Date.now(), showSource:!telegram, ...fields };
        if(item.title) titles.add(item.title.toLowerCase());
        if(verdict !== "news"){ state.seen.push(item.id); save(); continue; }
        await chooseLook(state.drafts[id]);
        try{
          await sendDraft(id);
          state.seen.push(item.id);
          made++;
          log(id);
        }catch(e){
          delete state.drafts[id];   // спробуємо цю новину наступного разу
          console.log("DRAFT:", e.message);
        }
        save();
      }
    }
  }finally{ busy = false; }
  return made;
}

// Найсвіжіші новини сайтів чернетками, навіть якщо бот їх уже бачив. Те, що в черзі чи вийшло, не повторюємо
async function latest(n){
  if(!AI.hasKey()) throw new Error("Додайте ANTHROPIC_API_KEY у Railway");
  if(busy) return -1;
  busy = true;
  let made = 0;
  try{
    const used = new Set(Object.values(state.drafts).filter(d=>d.status !== "filtered" && (d.status !== "skipped" || d.cleared)).map(d=>d.item.id));
    const feeds = await Promise.all(N.sources({ ...cfg(), steam:false, telegram:[] }).map(s=>s.get().catch(e=>{ console.log("SOURCE", s.name, e.message); return []; })));
    const items = feeds.flat().filter(i=>!used.has(i.id)).sort((a, b)=>b.date - a.date).slice(0, n * 4);   // запас на відсіяні
    // Пропущене по одній можна показати знову, а те, що чекає, вийшло чи очищене разом, ні
    const known = Object.values(state.drafts).filter(d=>!d.digest && (d.cleared || ["new", "published", "publishing", "unsure"].includes(d.status)) && Date.now() - (d.madeAt || 0) < 3 * 864e5).map(brief).slice(-50);
    for(const item of items){
      if(made >= n || spent() >= AI_PER_DAY) break;
      const id = String(state.next++);
      try{
        const { verdict, reason, ...v } = await compose(item, false, known);
        if(verdict !== "news"){ console.log("LATEST SKIP:", verdict, item.title, "|", reason); continue; }
        known.push(brief(v));
        state.drafts[id] = { item, status:"new", madeAt:Date.now(), showSource:true, ...v };
        await chooseLook(state.drafts[id]);
        await sendDraft(id);
        state.seen.push(item.id);
        made++;
        log(id);
      }catch(e){ delete state.drafts[id]; console.log("LATEST:", e.message); }
      save();
    }
  }finally{ busy = false; }
  console.log(`LATEST: чернеток ${made}`);
  return made;
}

// Після оновлення оформлення переписуємо кілька свіжих чернеток, щоб одразу побачити новий вигляд
async function refresh(){
  if(state.look === 6 || !AI.hasKey()) return;
  const first = !state.look;
  state.look = 6; save();
  if(!first) return void await latest(LATEST);
  const old = Object.entries(state.drafts).filter(([, d])=>d.status === "new" && !d.publishAt && !d.photo && d.item.id !== "site" && !/^steam:/.test(d.item.id)).slice(-LATEST);
  for(const [id, d] of old){
    try{
      const { verdict, reason, ...v } = await compose(d.item, true);
      if(d.status !== "new") continue;
      await clearButtons(d);
      Object.assign(d, v, { messages:[] });
      await chooseLook(d);
      await sendDraft(id);
    }catch(e){ console.log("REFRESH:", e.message); }
    save();
  }
  if(old.length < LATEST) await latest(LATEST - old.length);
}

/* ---------- КНОПКИ ---------- */
const isAdmin = (id)=>ADMINS.includes(String(id));

async function clearButtons(d){
  for(const [chat_id, message_id] of d.messages || [])
    await bot.editMessageReplyMarkup({ inline_keyboard:[] }, { chat_id, message_id }).catch(()=>{});
}

async function onButton(q){
  const say = (text, show_alert = false)=>bot.answerCallbackQuery(q.id, { text, show_alert }).catch(()=>{});
  if(!isAdmin(q.from.id)) return say("Лише для адміна");
  const [action, id, arg] = String(q.data).split(":"), to = q.message.chat.id;

  if(action === "card"){
    if(!CHANNEL) return say("Не задано CHANNEL_ID", true);
    // кнопку прибираємо до публікації, щоб подвійне натискання не дало два пости
    await bot.editMessageReplyMarkup({ inline_keyboard:[] }, { chat_id:to, message_id:q.message.message_id })
      .catch(()=>{ throw new Error("вже публікується"); });
    try{
      await bot.sendPhoto(CHANNEL, q.message.photo[q.message.photo.length - 1].file_id);
      const [key, look] = String(id).split("_");
      if(+look <= looksOf(key)) shown(key, +look);
      return say("✅ Опубліковано");
    }catch(e){
      await bot.editMessageReplyMarkup(publishButton(id).reply_markup, { chat_id:to, message_id:q.message.message_id }).catch(()=>{});
      throw e;
    }
  }

  const d = state.drafts[id];
  if(!d) return say("Чернетка вже застаріла", true);
  if(action === "orig"){
    await bot.sendMessage(to, `<b>Оригінал, ${d.item.url ? `<a href="${esc(d.item.url)}">${esc(d.item.source)}</a>` : esc(d.item.source)}</b>\n<blockquote expandable>${esc(original(d).slice(0, 3000))}</blockquote>`, { parse_mode:"HTML", reply_to_message_id:q.message.message_id, disable_web_page_preview:true });
    return say("");
  }
  if(d.status !== "new") return say(d.status === "published" ? "Уже опубліковано" : "Уже оброблено");

  return chat.button(q, action, id, arg, d, say);
}

async function onMessage(msg){
  const text = (msg.text || "").trim();
  if(text === "/id") return bot.sendMessage(msg.chat.id, `Твій ID: ${msg.from?.id}`);
  if(!isAdmin(msg.from?.id) || msg.chat.type !== "private") return;

  if(text === "/check"){
    await bot.sendMessage(msg.chat.id, "🔎 Перевіряю джерела…");
    const n = await check();
    return bot.sendMessage(msg.chat.id, n < 0 ? "Перевірка вже триває" : n ? `Нових чернеток: ${n}` : "Нових новин немає");
  }
  if(text === "/latest"){
    await bot.sendMessage(msg.chat.id, `📰 Готую ${LATEST} найсвіжіші новини, це до кількох хвилин…`);
    const n = await latest(LATEST);
    return bot.sendMessage(msg.chat.id, n < 0 ? "Перевірка вже триває, спробуй за хвилину" : n ? `Готово: ${n}` : "Нових новин на сайтах немає");
  }
  // «/emoji Назва 🇺🇦» з преміум-емодзі: бот запам'ятає його для цієї назви
  if(/^\/emoji(\s|$)/.test(text)){
    const e = (msg.entities || []).find(x=>x.type === "custom_emoji"), name = (e ? msg.text.slice(6, e.offset) + msg.text.slice(e.offset + e.length) : "").trim();
    if(!name || name.length > 40) return bot.sendMessage(msg.chat.id, "Надішли так: /emoji Назва і преміум-емодзі. Наприклад: /emoji Gentle Mates 🇫🇷");
    state.emoji[name] = { char:msg.text.slice(e.offset, e.offset + e.length), id:e.custom_emoji_id };
    delete marks().off[name];
    save();
    return bot.sendMessage(msg.chat.id, `Запам'ятав: ${F.tg(state.emoji[name])}<b>${esc(name)}</b>`, { parse_mode:"HTML" });
  }
  if(msg.caption) return;           // фото з підписом /news… обробляє звичайний генератор
  await chat.message(msg);
}

// Зміна однієї чернетки з чату: ті самі правила, що й на сайті
async function change(id, { body, ...v }){
  await put(id, { ...(body !== undefined && { ...divide(body), placed:true, emoji:"" }), ...v });
  await update(id);
}
const chat = require("./news-chat")({
  bot:()=>bot, draft:(id)=>state.drafts[id], save, change, publish, skip, schedule, original, body:placed, place, html:(d)=>F.formatter({ url:mainUrl(d), own:isSelf(d), placed:true }).text(placed(d)), site:()=>siteUrl(), hasAI:AI.hasKey, unique,
  revise:(id, wish)=>revise(id, state.drafts[id], wish), waits:(d)=>R.waits(d.item),
  read:async (id)=>{ const { title, body, author } = await rewrite(id, "", true); return { title, body, author }; },
  photo:async (msg)=>P.keep(Buffer.from((await photoBase64(msg)).split(",")[1], "base64"), MEDIA),
  photoLink:(url)=>P.link(url, MEDIA),
  hero:async (name)=>await A.visual({ hero:name }) ? name.slice(0, 40) : "",
  titled:(d)=>C.FORMS[cardOf(d).key].kind !== "lines",
  own:(d)=>d.tpl === "own", looks:(d)=>({ names:C.FORMS[cardOf(d).key].looks || [], now:lookOf(d) || 1 }),
  // чи бачить власник у цьому повідомленні те, що вийде в канал
  async fresh(id, m){
    const d = state.drafts[id], seen = (d.messages || []).find(([c, n])=>c === String(m.chat.id) && n === m.message_id);
    if(seen && seen[2] === imageKey(d) && !timers.has(id)) return true;
    await update(id);
    return false;
  }
});

/* ---------- ДЛЯ САЙТУ ---------- */
// Готові картки лежать на диску, тому переживають перезапуск. Назва файлу: відбиток вмісту й вигляду
const CARDS = path.join(DIR, "cards");
const imageKey = (d)=>crypto.createHash("md5").update(JSON.stringify([LOOK, lookOf(d), d.tpl, d.tag, d.title, d.author, d.hero, d.lines, d.credit, d.photo, d.photoFile, ...[A.stamp([d.title, d.author, d.hero, d.lines, d.item?.title].join(" "))].filter(Boolean)])).digest("hex").slice(0, 16);
const cardFile = (key, ext = "png")=>path.join(CARDS, `${key}.${ext}`);
const drawing = new Map();         // картка, яку зараз малюють: усі чекають на один рендер
function keep(key, png){
  fs.mkdirSync(CARDS, { recursive:true });
  fs.writeFileSync(cardFile(key) + ".tmp", png);
  fs.renameSync(cardFile(key) + ".tmp", cardFile(key));
}
async function image(id){
  const d = state.drafts[id];
  if(!d) return null;
  const key = imageKey(d);
  if(fs.existsSync(cardFile(key))) return fs.readFileSync(cardFile(key));
  if(!drawing.has(key)) drawing.set(key, (async ()=>{
    const lost = A.lost(), png = await card(d);
    // без фото гравця картка неповна: на диск не кладемо, а за дві хвилини спробуємо знову
    if(A.lost() === lost){ keep(key, png); drawing.delete(key); }
    else setTimeout(()=>drawing.delete(key), 120e3).unref();
    return png;
  })().catch(e=>{ drawing.delete(key); throw e; }));
  return drawing.get(key);
}
// Легка копія для сайту: PNG важить 1,5-2 МБ, а WebP приблизно вдесятеро менше
const light = (png)=>sharp(png).resize(1080).webp({ quality:86 }).toBuffer();
async function thumb(id){
  const d = state.drafts[id];
  if(!d) return null;
  const key = imageKey(d), file = cardFile(key, "webp");
  if(fs.existsSync(file)) return { data:fs.readFileSync(file), key };
  const data = await light(await image(id));
  if(!fs.existsSync(cardFile(key))) return { data };
  fs.writeFileSync(file, data);
  return { data, key };
}
// Прибирає картки, яких уже немає в списку на сайті
function sweepCards(){
  if(!fs.existsSync(CARDS)) return;
  const used = new Set(Object.values(state.drafts).slice(-120).map(imageKey));
  for(const f of fs.readdirSync(CARDS)) if(!used.has(f.split(".")[0])) fs.rmSync(path.join(CARDS, f), { force:true });
}
const editable = (id)=>{
  const d = state.drafts[id];
  if(!d) throw new Error("Чернетки вже немає");
  if(d.status !== "new") throw new Error(d.status === "published" ? "Уже опубліковано" : "Чернетку вже оброблено");
  return d;
};
// Поля з сайту поверх чернетки. photo: undefined лишає фото, null прибирає, об'єкт замінює
// look: номер дизайну, який вибрав власник; 0 лишає той, що є, а для нового типу бере наступний за чергою або порадою
async function merge(d, { photo, look, ...v }){
  const out = { ...d, ...v }, { key } = cardOf(out), fresh = cardOf(d).key !== key || !d.madeAt;
  if(look && look <= looksOf(key)) Object.assign(out, { look, ownLook:true });
  else if(C.ADVISE[key]){ if(fresh || !d.ownLook) await chooseLook(out); }
  else if(fresh) Object.assign(out, { look:nextLook(key), ownLook:false });
  if(out.item.id === "site") out.item = { ...out.item, title:out.title };
  if(photo !== undefined){
    for(const k of ["photo", "photoFile", "photoMime", "credit"]) delete out[k];
    if(photo) Object.assign(out, { photoFile:photo.file, photoMime:photo.mime, credit:photo.credit || "" });
  }
  return out;
}
const blank = (title)=>({ item:{ id:"site", source:"", url:"", title }, status:"new", translated:true });
// Одне збереження для сайту й чату. Картку малюємо лише тоді, коли змінилася вона сама, а не текст під нею
async function put(id, { written, ...v }){
  if(drafted.has(written)) v.ai = drafted.get(written);
  const next = await merge(id ? editable(id) : blank(v.title), v), lost = A.lost(), key = imageKey(next);
  if(!fs.existsSync(cardFile(key))){
    const png = await card(next);                                 // помилка в даних зупинить збереження
    if(A.lost() === lost) keep(key, png);
  }
  if(id) Object.assign(editable(id), next);
  else state.drafts[id = String(state.next++)] = Object.assign(next, { madeAt:Date.now() });
  const d = state.drafts[id];
  for(const k of ["photo", "photoFile", "photoMime", "credit"]) if(!(k in next)) delete d[k];
  d.error = "";
  useLook(cardOf(d).key, lookOf(d));
  save();
  soon(id);
  return { id, ...edited(d) };
}
// Те, що редактор показує після збереження. photo: знак фото, за яким його можна повернути
const edited = (d)=>({ tpl:cardOf(d).key, caption:caption(d), look:lookOf(d), v:imageKey(d), photo:d.photoFile ? path.basename(d.photoFile) : d.photo ? "telegram" : "", credit:d.credit || "" });
// Claude міняє готовий допис за побажанням власника
async function revise(id, now, wish){
  if(!AI.hasKey()) throw new Error("Додайте ANTHROPIC_API_KEY у Railway");
  if(spent() >= AI_PER_DAY) throw new Error(`Денний ліміт звернень до Claude (${AI_PER_DAY}) вичерпано`);
  // Замість смайлів Claude бачить позначки {1}, {2}, тож ваші смайли лишаються біля своїх слів
  const numbers = (now.tpl || state.drafts[id]?.tpl) === "news20", { text, back } = F.park(now.body ?? placed(now)), out = await AI.revise(id && original(state.drafts[id]) || "", { title:now.title, body:text, numbers }, wish, Y.guide(state.style, "news", false));
  const d = state.drafts[id];
  if(d) d.wishes = [...(d.wishes || []), wish.slice(0, 300)].slice(-5);
  save();
  // Блок із цифрами лише для картки статистики або коли власник сам просить пункти
  const body = (numbers || /пункт|блок|цифр/i.test(wish) ? F.points(out.body) : out.body).replace(/^❤\ufe0f? — /gmu, F.HEART + " — ");
  return { ...out, body:place(id, back(body), now.showSource) };
}
// Правопис: слова лишаються власникові, міняються тільки помилки. fixes: список виправлень для редактора
async function spell(title, body){
  if(!AI.hasKey()) throw new Error("Додайте ANTHROPIC_API_KEY у Railway");
  if(!title.trim() && !body.trim()) throw new Error("Спершу напишіть текст новини");
  const { text, back } = F.park(body), bare = (s)=>s.replace(/\]\([^)]*\)|\{\d+\}|[*_[\]]/g, "");
  for(let n = 0; n < 2; n++){
    if(spent() >= AI_PER_DAY) throw new Error(`Денний ліміт звернень до Claude (${AI_PER_DAY}) вичерпано`);
    const out = await AI.spell({ title, body:text }), t = Spell.merge(title, out.title), b = Spell.merge(text, out.body);
    if(t && b) return { title:t.text, body:back(b.text), fixes:[...t.fixes, ...b.fixes].map(x=>({ was:bare(x.was), now:bare(x.now) })) };
  }
  throw new Error("Claude змінив рядки тексту, тож я нічого не чіпав. Натисніть ще раз");
}
/* Унікальна картка: складається лише за кнопкою. now: що в редакторі зараз. Повертає поля чернетки */
async function design(id, now, wish = ""){
  const card = await invent(id ? editable(id) : null, now, wish);
  return { tpl:"own", lines:JSON.stringify(card) };
}
async function invent(d, now, wish){
  if(!AI.hasKey()) throw new Error("Додайте ANTHROPIC_API_KEY у Railway");
  if(spent() >= AI_PER_DAY) throw new Error(`Денний ліміт звернень до Claude (${AI_PER_DAY}) вичерпано`);
  const body = F.park(now.body || "").text.replace(/\{\d+\}/g, "");
  if(!strip(now.title) && !body.trim()) throw new Error("Спершу напишіть заголовок або текст новини");
  const image = d?.item.image ? await P.load(d.item.image).then(b=>P.small(b)).catch(()=>null) : null;
  const card = await AI.design({ ...await A.names(), cases:await A.items.cases(), examples:O.examples(state.cards), news:{ title:strip(now.title), body }, stats:d?.stats || "", original:d && original(d) || "", ...(now.tpl === "own" && { now:JSON.parse(now.lines) }), wish }, image);
  if(d && wish) d.cardWishes = [...(d.cardWishes || []), wish.slice(0, 200)].slice(-3);
  save();
  return card;
}
// Те саме в чаті: картка міняється одразу, а попередня чекає, якщо власник передумає
async function unique(id, back){
  const d = editable(id), was = d.tpl === "own" ? d.before : { tpl:d.tpl, lines:d.lines, look:d.look };
  if(back) return change(id, was || { tpl:"news16", lines:"" });
  const v = await design(id, { ...d, body:placed(d) });
  d.before = was;
  await change(id, v);
}
// Чернетка з турніру (events.js): створюється й оновлюється без повідомлення в чат. Уже надіслану лише перемальовуємо.
async function quiet(id, v){
  const fresh = !id, d = fresh ? { ...blank(v.title), madeAt:Date.now(), tag:"РОЗКЛАД", text:"", showSource:false } : editable(id), was = cardOf(d).key;
  Object.assign(d, v);
  if(fresh || !d.ownLook || cardOf(d).key !== was) await chooseLook(d);
  if(fresh) state.drafts[id = String(state.next++)] = d;
  save();
  if(d.messages?.length) soon(id);
  return id;
}
const peek = (id)=>{ const d = state.drafts[id]; return d && { status:d.status, lines:String(d.lines || ""), text:whole(d) }; };
// Разове, прибрати з наступним PR: рядки трансляцій у неопублікованих чернетках стояли цитатою. Звичайні цитати не чіпаємо
function bare(){
  for(const [id, d] of Object.entries(state.drafts)) for(const k of ["lead", "text"]){
    const now = String(d[k] || "").replace(/^> ?(?=\{(?:🎬:5251644632386796149|📹:5249094950821332648)\} \[\*Трансляція)/gmu, "");
    if(now === (d[k] || "")) continue;
    console.log("BARE", id, d.status, d.publishedAt || 0);
    if(d.status === "new"){ d[k] = now; save(); if(d.messages?.length) soon(id); }
  }
}
const { MUTED } = require("./news-ua");
// Анонс розкладу. day описано в news-ai.js. live: писати через Claude, інакше або коли Claude не відповів, простий текст
async function hello(day, live){
  const ua = new Set([...cfg().ua, "Inner Circle"]), { teams } = await A.people(), who = (t)=>{ const x = [...teams.values()].find(x=>A.short(x.name) === A.short(t)); return [x?.name, t].some(n=>ua.has(n)) ? { team:true, nicks:[] } : { nicks:(x?.players || []).map(p=>p.nick || p).filter(n=>ua.has(n)) }; };
  const muted = new Set(MUTED.map(t=>A.short(t))), names = [...new Set(day.matches.flatMap(m=>[m.a, m.b]))].filter(t=>t && t !== "TBD" && !muted.has(A.short(t))), ukrainians = Object.fromEntries(names.map(t=>[t, who(t)]).filter(([, w])=>w.team || w.nicks.length).map(([t, w])=>[t, w.nicks]));
  let text = "";
  if(live && names.length && AI.hasKey() && spent() < AI_PER_DAY) try{
    const out = await AI.hello({ tournament:day.tournament, stage:day.stage, opening:day.opening, teams:names, single:day.matches.length === 1, ukrainians }, Y.guide(state.style, "news", false));
    text = `${out.first}${out.emoji ? ` {${out.emoji}:${F.ACCENTS[out.emoji]}}` : ""}\n\n${out.second}`;
  }catch(e){ console.log("HELLO:", e.message); }
  if(!text){
    const first = [...Object.keys(ukrainians), ...names.filter(t=>!ukrainians[t])].map(t=>`*${t}*`), cup = `*${day.tournament.split(":")[0].trim()}*`, l = first.slice(0, 3);
    text = `${day.opening ? "Починаємо" : "Ігровий день на"} ${cup}!\n\n${!names.length ? "" : `Сьогодні ${names.length > 1 ? "грають" : "грає"} ${first.length > 3 ? `${l.join(", ")} та інші` : l.join(l.length > 2 ? ", " : " та ")}. `}Стежимо за всіма матчами!`;
  }
  const body = placed({ item:{ id:"site" }, title:"", lead:"", text, tpl:"news8", emoji:"" });
  console.log("HELLO", JSON.stringify({ body, ukrainians }));
  return body;
}
const send = async (id)=>{ editable(id); await sendDraft(id); save(); };
const drafted = new Map();         // текст Claude, який ще не збережено чернеткою
// Claude пише новину заново: з чернетки або з будь-якого тексту власника
// asked: спершу прочитати повну статтю джерела
async function rewrite(id, text, asked){
  if(!AI.hasKey()) throw new Error("Додайте ANTHROPIC_API_KEY у Railway");
  const d = id ? state.drafts[id] : null;
  if(id && !d) throw new Error("Чернетки вже немає");
  const item = d && d.item.id !== "site" ? d.item : { id:"site", source:"власник каналу", title:"", body:text };
  if(!item.title && !item.body) throw new Error("Вставте текст новини");
  const { verdict, reason, photoFile, photoMime, credit, ai, ...out } = await compose(item, true, undefined, asked), written = crypto.randomBytes(6).toString("hex");
  if(d && out.origin && !d.origin) Object.assign(d, { origin:out.origin, showOrigin:false });
  drafted.set(written, ai);
  for(const k of [...drafted.keys()].slice(0, -30)) drafted.delete(k);
  save();
  return { ...out, written, body:placed({ ...out, item }), emoji:"", photo:photoFile ? { file:photoFile, mime:photoMime, credit } : null };
}
// Відсіяну новину власник усе ж хоче взяти
async function restore(id){
  const d = state.drafts[id];
  if(d?.status !== "filtered") throw new Error("Цю новину вже оброблено");
  const v = await compose(d.item, true);
  Object.assign(d, v, { status:"new", madeAt:Date.now() });
  delete d.verdict; delete d.reason;
  await chooseLook(d);
  await sendDraft(id).catch(e=>console.log("DRAFT:", e.message));
  save();
}
// Від акаунта власника: преміум-смайли в каналі лишаються, а кнопку чату до готового допису додає бот
async function asOwner(png, d){
  const { id, premium } = await Account.send(png, caption(d)), { reply_markup } = channelButtons();
  console.log("OWNER POST", id, "premium:", premium);
  if(reply_markup && id) await bot.editMessageReplyMarkup(reply_markup, { chat_id:CHANNEL, message_id:id }).catch(e=>{
    console.log("CHANNEL BUTTON:", e.message);
    tell("⚠️ Допис вийшов, але кнопку чату не додано. Перевір, чи бот має в каналі право редагувати дописи.");
  });
  return { message_id:id };
}
async function publish(id){
  const d = editable(id);
  if(!CHANNEL) throw new Error("Не задано CHANNEL_ID у Railway");
  d.status = "publishing"; d.error = ""; save();
  let sending = false;
  try{
    const png = await image(id);
    sending = true;
    const m = Account.status().on ? await asOwner(png, d) : await post(CHANNEL, png, d, channelButtons(), { filename:"news.png", contentType:"image/png" });
    Object.assign(d, { status:"published", publishedAt:Date.now(), postId:m.message_id });
  }catch(e){
    // відмова Telegram означає, що поста немає; обрив зв'язку нічого не гарантує
    const lost = sending && e.code !== "ETELEGRAM" && !e.refused;
    Object.assign(d, { status:lost ? "unsure" : "new", error:lost ? UNSURE : e.message });
    delete d.publishAt;
    save();
    throw new Error(d.error);
  }
  const e = Y.edit(d, { title:d.title, body:M.uncast(whole(d)) });
  if(e) Y.remember(state.style, { ...e, post:d.postId });
  learnSmiles(d);
  // бот пам'ятає унікальні картки, які вийшли в канал: наступні будуть схожі
  if(d.tpl === "own") try{ state.cards = O.remember(state.cards, { about:strip(d.title), spec:d.lines, wishes:d.cardWishes }); save(); }catch(e){ console.log("OWN CARD:", e.message); }
  shown(cardOf(d).key, lookOf(d));
  if(e) learn();
  await talkButton(d.postId);
  await clearButtons(d);
}
// Після кожної виправленої новини оновлюємо правила стилю. Одночасно працює лише один прохід
let learning = null, more = false;
function learn(){
  if(!AI.hasKey() || state.style.edits.length < 2) return;
  if(learning) return void (more = true);
  learning = (async ()=>{
    do{
      more = false;
      const { rules, dropped, edits } = state.style;
      Y.merge(state.style, await AI.habits({ rules:rules.map(r=>r.text), dropped, edits:edits.slice(-20).map(({ was, now, wishes })=>({ було:was, стало:now, ...(wishes && { прохання:wishes }) })) }));
      save();
      console.log("STYLE", JSON.stringify(state.style.rules));
    }while(more);
  })().catch(e=>console.log("STYLE:", e.message)).finally(()=>{ learning = null; });
}
const style = ()=>({ rules:state.style.rules.map(r=>r.text), total:state.style.total, digest:state.digest.note,
  smiles:[...Object.entries(state.emoji).map(([name, x])=>({ name, ...x })), ...Object.keys(marks().off).filter(n=>smiles()[n]?.mute).map(name=>({ name }))] });
function saveStyle(was, now){ Y.save(state.style, was, now); save(); }

/* ---------- РАНКОВИЙ ДАЙДЖЕСТ ---------- */
const HOUR = 36e5, MORNING = 8, NOON = 12, DAY_ITEMS = 5;
const kyiv = (t)=>new Date(t).toLocaleDateString("sv-SE", { timeZone:"Europe/Kyiv" });
const kyivHour = (t)=>+new Date(t).toLocaleString("en-GB", { hour:"2-digit", hourCycle:"h23", timeZone:"Europe/Kyiv" });
const channelName = ()=>String(env.CHANNEL_LINK || "t.me/zbr4_cast").replace(/^.*t\.me\//, "").replace(/^@/, "");
// Посиланням стає рівно одне слово, хоч би як Claude поставив дужки
function linkOne(text, url){
  const s = text.replace(/^[-•—]\s*/, "").replace(/\s+/g, " ").trim(), mark = s.match(/\[([^\]]+)\]/), clean = s.replace(/[[\]]/g, "");
  const word = mark && mark[1].replace(/\*/g, "").match(/[\p{L}\p{N}'’ʼ-]+/u)?.[0], from = mark ? mark.index : 0;
  // без позначки беремо перше українське слово поза жирним, а якщо його немає, перше будь-яке
  const spans = [...clean.matchAll(/\*[^*]+\*|[\p{L}\p{N}'’ʼ-]+/gu)].filter(m=>m[0][0] !== "*");
  const hit = word && spans.find(m=>m[0] === word && m.index >= from - 1) || spans.find(m=>/^\p{Script=Cyrillic}{4,}/u.test(m[0])) || spans.find(m=>/\p{L}/u.test(m[0]));
  if(hit) return `${clean.slice(0, hit.index)}[${hit[0]}](${url})${clean.slice(hit.index + hit[0].length)}`;
  const [first, ...rest] = clean.replace(/\*/g, "").split(" ");
  return `[*${first}*](${url})${rest.length ? " " + rest.join(" ") : ""}`;
}
// Дописи, які того дня справді вийшли в каналі, від найпопулярнішого. Наш заголовок живе на картці, тож беремо його з чернетки
async function published(day){
  const name = channelName(), ours = new Map(Object.values(state.drafts).filter(d=>d.status === "published" && d.postId).map(d=>[String(d.postId), d]));
  const posts = new Map((await N.channel(name, Date.parse(day + "T00:00:00Z") - 3 * HOUR)).filter(p=>kyiv(p.date) === day).map(p=>[p.url.split("/").pop(), p]));
  for(const [post, d] of ours) if(kyiv(d.publishedAt) === day) posts.set(post, { views:posts.get(post)?.views || 0, body:F.plain(caption(d)) });
  return [...posts].filter(([post])=>!ours.get(post)?.digest).sort((a, b)=>b[1].views - a[1].views || a[0] - b[0]).slice(0, 40)
    .map(([post, { body:text }])=>({ post:+post, ...(ours.has(post) && { title:strip(ours.get(post).title) }), text:text.slice(0, 900) }));
}
// Чернетка дайджесту за день: п'ять новин із найбільшими переглядами або всі, якщо їх менше. Повертає кількість новин, 0 означає, що складати нема з чого
async function digest(day){
  const posts = await published(day);
  if(!posts.length) return 0;
  const out = await AI.digest(posts, await A.names(), Y.guide(state.style, "digest")), known = new Set(posts.map(p=>p.post)), rows = [];
  // Claude відсіяв не новини, порядок за переглядами тримаємо самі
  const place = new Map(posts.map((p, i)=>[p.post, i]));
  for(const x of out.items.sort((a, b)=>(place.get(a.post) ?? 99) - (place.get(b.post) ?? 99))){
    if(rows.length >= DAY_ITEMS || !known.delete(x.post) || !x.text.trim()) continue;
    const row = "- " + linkOne(x.text, `https://t.me/${channelName()}/${x.post}`);
    if(F.plain(F.formatter({ own:true }).text([...rows, row].join("\n"))).length > 880) break;
    rows.push(row);
  }
  if(!rows.length) return 0;
  const date = new Date(day + "T12:00:00Z").toLocaleDateString("uk-UA", { day:"numeric", month:"long", timeZone:"Europe/Kyiv" }), hero = out.hero.trim().slice(0, 40);
  const d = { ...blank(`Головне за *${date}*`), title:`Головне за *${date}*`, tag:"ДАЙДЖЕСТ", tpl:"news16", lines:"", lead:"", text:rows.join("\n"), author:"", emoji:"", hero:hero && await A.visual({ hero }) ? hero : "", showSource:false, digest:day, madeAt:Date.now() };
  d.ai = { title:d.title, body:d.text };
  await chooseLook(d);
  const id = String(state.next++);
  state.drafts[id] = d;
  save();
  await sendDraft(id);
  save();
  return rows.length;
}
// Кнопка на сайті: дайджест за вчора або за сьогодні. Попередня чернетка за той самий день, якої власник не правив, поступається новій
async function digestNow(yesterday){
  if(!AI.hasKey()) throw new Error("Додайте ANTHROPIC_API_KEY у Railway");
  if(digesting) throw new Error("Дайджест уже готується, зачекайте хвилину");
  digesting = true;
  try{
    const day = kyiv(Date.parse(kyiv(Date.now()) + "T12:00:00Z") - (yesterday ? 24 * HOUR : 0));
    const old = Object.values(state.drafts).filter(d=>d.digest === day && d.status === "new" && !d.publishAt && !d.placed), n = await digest(day);
    if(!n) throw new Error(yesterday ? "Вчора в каналі не було новин для дайджесту" : "Сьогодні в каналі ще не було новин для дайджесту");
    for(const d of old) if(d.status === "new"){ d.status = "skipped"; await clearButtons(d); }
    save();
    return n;
  }finally{ digesting = false; }
}
// Щоранку о 8:00 за Києвом. Якщо сервер тоді не працював, надолужуємо до полудня
let digesting = false, retryAt = 0;
async function morning(now = Date.now()){
  const day = kyiv(now), hour = kyivHour(now);
  const before = kyiv(Date.parse(day + "T12:00:00Z") - 24 * HOUR);
  if(cfg().digest === false || !AI.hasKey() || digesting || state.digest.day === day || hour < MORNING || hour >= NOON || now < retryAt) return;
  // За цей день його вже зробили кнопкою: другого не треба
  if(Object.values(state.drafts).some(d=>d.digest === before)){ state.digest = { day, note:"" }; return save(); }
  digesting = true;
  try{
    const n = await digest(before);
    state.digest = { day, note:!n ? `${day.slice(8)}.${day.slice(5, 7)}: дайджесту немає, бо за попередній день у каналі не вийшло жодної новини.` : `${day.slice(8)}.${day.slice(5, 7)}: дайджест готовий, новин у ньому ${n}.` };
    save();
    console.log("DIGEST", before, n);
  }catch(e){
    console.log("DIGEST:", e.message);
    retryAt = now + 10 * 6e4;                      // t.me або Claude не відповіли: ще раз за десять хвилин
  }finally{ digesting = false; }
}
async function skip(id){ const d = editable(id); d.status = "skipped"; save(); await clearButtons(d); }
// Позначка «потрібне відео». Така новина лишається на диску, навіть коли її опубліковано чи прибрано з борду
function wantVideo(id, on){
  const d = state.drafts[id];
  if(!d) throw new Error("Новини вже немає");
  if(on) d.video ||= Date.now(); else{ delete d.video; delete d.tall; }
  save();
}
/* «Створити відео»: поки монтажу немає, це картинка новини під TikTok, 1080x1920, у чат власника з ботом.
   again: інший вигляд. Унікальну картку складає Claude, інші беруть наступний дизайн; картка самого допису не міняється. d.tall: { tpl, lines, look } останньої картинки */
const filming = new Set();
const unread = (d, key)=>C.TELLS.includes(key) && !d.item.full && R.waits(d.item);
// asked: власник натиснув «Створити відео» й дозволив цим натисканням відкрити одну статтю HLTV чи dust2.us. «Перегенерувати» їх не відкриває
async function tellMore(d, key, lines, asked){
  const { item } = d, post = F.park(M.uncast(placed(d))).text.replace(/\{\d+\}/g, "").trim();
  if(!C.TELLS.includes(key) || !post && !original(d)) return [];
  if(!AI.hasKey()) throw new Error("немає ANTHROPIC_API_KEY");
  if(spent() >= AI_PER_DAY) throw new Error("денний ліміт звернень до Claude вичерпано");
  if(!item.full && item.id !== "site"){
    const full = asked && R.waits(item) && await R.source(item, true).catch(e=>console.log("TIKTOK READ:", e.message)) || await R.source(item).catch(()=>null);
    if(full) item.full = keepFull(full);
  }
  const image = item.image ? await P.load(item.image).then(b=>P.small(b)).catch(()=>null) : null;
  const shown = { news16:[d.tag, d.title], news17:[d.title, d.author], news24:[d.title], news10:[d.tag] }[key] || lines;
  const list = await AI.points({ article:item.full?.text || "", original:original(d), post, card:shown.filter(Boolean).map(strip).join("\n") }, image);
  console.log("TIKTOK FACTS", JSON.stringify({ article:item.full?.text.length || 0, original:original(d).length, post:post.length, image:!!image, list }));
  return list;
}
async function film(id, again){
  const d = state.drafts[id];
  if(!d) throw new Error("Новини вже немає");
  if(!ADMINS.length) throw new Error("Немає кому надіслати: додайте ADMIN_ID у Railway");
  if(filming.has(id)) throw new Error("Ця картинка вже малюється");
  filming.add(id);
  try{
    // картку допису змінили: попередній варіант картинки вже не про неї
    const { key, lines } = cardOf(d), from = ()=>[key, lines.join("\n"), d.title, d.tag, placed(d), d.item.full?.url, 2].join("|"), last = d.tall?.from === from() ? d.tall : null, n = looksOf(key);
    let now = again ? last : null;
    if(again && key === "own") now = { lines:JSON.stringify(await invent(d, { tpl:"own", lines:last?.lines || lines[0], title:d.title, body:placed(d) }, "")) };
    else if(again && n) now = { look:(last?.look || lookOf(d)) % n + 1 };
    // глядач TikTok не бачить тексту новини: чого бракує на картці, Claude бере звідти. Без Claude картинка вийде без фактів
    let facts = last?.facts, lack = "";
    if(!facts) try{ facts = await tellMore(d, key, now?.lines ? [now.lines] : lines, !again); }
    catch(e){ facts = []; lack = e.message; console.log("TIKTOK FACTS:", e.message); }
    const png = await card({ ...d, ...now }, true, facts), name = `tiktok-${id}.png`;
    let sent = 0;
    for(const to of ADMINS) try{
      const m = await bot.sendPhoto(to, png, { caption:`Для TikTok: ${strip(d.title)}${lack ? `\n\nФакти з тексту не додано: ${lack}` : unread(d, key) ? `\n\nПовну статтю джерела ${again ? "не прочитано" : "відкрити не вдалося"}, факти взято з анонсу й допису` : ""}`.slice(0, 1000) }, { filename:name, contentType:"image/png" });
      sent++;
      // Telegram стискає фото. Коли вийшло менше за оригінал, поруч іде файл у повній якості
      if(!m.photo?.some(p=>p.height >= 1920)) await bot.sendDocument(to, png, { caption:"Та сама картинка без стиснення, 1080x1920", reply_to_message_id:m.message_id, disable_notification:true }, { filename:name, contentType:"image/png" }).catch(e=>console.log("TIKTOK FILE:", e.message));
    }catch(e){ console.log("TIKTOK SEND:", e.message); }
    if(!sent) throw new Error("Telegram не прийняв картинку. Натисніть /start у боті й спробуйте ще раз");
    d.tall = { ...now, from:from(), ...(!lack && { facts }) };
    wantVideo(id, true);
  }finally{ filming.delete(id); }
}
// «Очистити» на сайті: прибирає перелічені чернетки, що чекають. Заплановане, опубліковане й те, що з'явилося після натискання, лишається
function clear(ids, own){
  const gone = ids.map(id=>state.drafts[id]).filter(d=>d?.status === "new" && !d.publishAt && (own || !isOwn(d)));
  for(const d of gone) Object.assign(d, { status:"skipped", cleared:true });
  save();
  (async ()=>{ for(const d of gone) if(d.messages?.length){ await clearButtons(d); await new Promise(r=>setTimeout(r, 300)); } })();     // повільно, щоб Telegram не обмежив бота
  return gone.length;
}
function schedule(id, at){ const d = editable(id); if(at) d.publishAt = at; else delete d.publishAt; d.error = ""; save(); }
function fail(id, error){ const d = state.drafts[id]; delete d.publishAt; d.error = error; save(); }
// Зробив сам власник: з нуля або з турніру
const isOwn = (d)=>d.item.id === "site" || !!d.event;
const list = ()=>Object.entries(state.drafts).map(([id, d])=>({ id, tag:d.tag, title:strip(d.title), raw:d.title, body:placed(d), status:d.status, error:d.error || "",
  own:isOwn(d), ua:d.ua || [], video:d.video || 0, event:d.event || "", publishAt:d.publishAt || 0, publishedAt:d.publishedAt || 0, source:d.item.source, sourceUrl:d.item.url, waits:d.status === "new" && R.waits(d.item), date:d.item.date || 0,
  author:d.author || "", hero:d.hero || "", emoji:d.emoji || "", lines:cardOf(d).lines.join("\n"), stats:d.stats || "", showSource:!!d.item.url && d.showSource !== false, translated:d.translated !== false, origin:d.origin || null, showOrigin:!!originUrl(d),
  made:d.madeAt || 0, seen:d.seen || "", reason:d.reason || "", original:d.item.id === "site" ? "" : d.item.body || "", originalImage:d.item.image || "", onCard:onCard(d), ...edited(d) })).reverse();
const cost = ()=>{
  const days = Object.entries(state.usage).filter(([k])=>k.slice(0, 7) === today().slice(0, 7)).map(([, u])=>u), sum = (k)=>days.reduce((s, u)=>s + u[k], 0);
  // ціна Claude Haiku 5.5 за мільйон токенів; для іншої моделі суму не вигадуємо
  return { calls:sum("calls"), today:spent(), limit:AI_PER_DAY, usd:AI.MODEL === "claude-haiku-5-5" ? (sum("in") * .1 + sum("out") * .5) / 1e6 : null };
};

const photos = ()=>Object.values(state.drafts).filter(d=>d.photoFile && d.status === "new").map(d=>d.photoFile);

/* ---------- ДЛЯ bot.js ---------- */
const publishButton = (card = "0")=>({ reply_markup:{ inline_keyboard:[[{ text:"📢 Опублікувати в канал", callback_data:`card:${card}` }]] } });
// Наступний дизайн для картки, зробленої командою в боті
const takeLook = async (key, lines)=>{ if(C.ADVISE[key]) return C.ADVISE[key](lines); const n = useLook(key, nextLook(key)); if(n) save(); return n; };
// Які дизайни на черзі: редактор показує їх для нової новини
const nextLooks = ()=>Object.fromEntries(Object.keys(C.FORMS).filter(k=>looksOf(k) && !C.ADVISE[k]).map(k=>[k, nextLook(k)]));
// Адреса редактора для кнопки в чаті; Telegram відкриває лише https
const editorUrl = (query)=>/^https:/.test(siteUrl()) ? `${siteUrl()}/?${new URLSearchParams(query)}` : "";
const canPublish = (msg)=>!!CHANNEL && isAdmin(msg.from?.id) && msg.chat.type === "private";

function start(b, helpers){
  bot = b; photoBase64 = helpers.photoBase64;
  load();
  bot.on("callback_query", q=>onButton(q).catch(e=>{
    console.log("BUTTON:", e.message);
    bot.answerCallbackQuery(q.id, { text:("❌ " + e.message).slice(0, 190), show_alert:true }).catch(()=>{});
  }));
  bot.on("message", m=>onCopy(m).catch(e=>console.log("TALK:", e.message)));
  bot.on("message", onComment);
  for(const e of ["channel_post", "edited_channel_post"]) bot.on(e, m=>{ try{ onPost(m); }catch(x){ console.log("SMILES:", x.message); } });
  bot.on("message", m=>inTalk(m) || onMessage(m).catch(e=>{
    console.log("ADMIN:", e.message);
    bot.sendMessage(m.chat.id, "❌ " + e.message).catch(()=>{});
  }));
  if(!ADMINS.length || !CHANNEL) return console.log("Автопостинг вимкнено: задай ADMIN_ID і CHANNEL_ID");
  if(!env.ANTHROPIC_API_KEY) console.log("Немає ANTHROPIC_API_KEY: чернетки будуть мовою оригіналу");
  // У групі коментарів бот лише слухає копії дописів каналу
  bot.getChat?.(CHANNEL).then(c=>{ state.group = c.linked_chat_id || 0; save(); }).catch(e=>console.log("TALK:", e.message));
  bot.getMe?.().then(me=>bot.getChatMember("@zbr4_comments", me.id)).then(m=>console.log("TALK RIGHTS", m.status)).catch(e=>console.log("TALK RIGHTS:", e.message));
  showCounts();                                    // те, що не встигли оновити до перезапуску
  const run = ()=>refresh().then(check).catch(e=>console.log("CHECK:", e.message));
  E.start(bot);
  // Щоб додати кнопку до допису власника, боту потрібне право редагувати дописи
  bot.getMe?.().then(me=>bot.getChatMember(CHANNEL, me.id)).then(m=>console.log("RIGHTS", m.status, "edit:", !!m.can_edit_messages)).catch(e=>console.log("RIGHTS:", e.message));
  // після оновлення бота чернетки в чаті отримують нові кнопки
  setTimeout(()=>redraw(Object.keys(state.drafts).filter(id=>state.drafts[id].status === "new").slice(-12)), 20e3).unref();
  setTimeout(run, 5000);
  setInterval(run, EVERY);
  setInterval(morning, 6e4);
}

const tell = (text)=>{ for(const a of ADMINS) bot?.sendMessage(a, text).catch(()=>{}); };
module.exports = { spell, design, tell, inTalk, digestNow, style, saveStyle, forgetSmile, wantVideo, film, place, emoji:()=>({ known:F.named(smiles()), sets:E.sets() }), picture:E.picture, start, check, latest, LATEST, list, image, thumb, sweepCards, put, quiet, peek, bare, hello, send, divide, revise, rewrite, restore, publish, skip, clear, schedule, fail, photos, cost, LINKS, CASTS, EMOJI:Object.keys(F.ACCENTS), configure:(fn, url)=>{ settings = fn; siteUrl = url; }, hasChannel:()=>!!CHANNEL, ADMINS, CHANNEL, DIR, canPublish, editorUrl, publishButton, takeLook, nextLooks, _test:{ morning, digest, linkOne, learned:()=>learning, check, onButton, redrawn:()=>redrawing, caption, state:()=>state } };
