// Автопостинг: джерела -> чернетка адміну -> кнопка «Опублікувати» -> канал
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { esc, strip } = require("./render");
const A = require("./assets");
const C = require("./cards");
const N = require("./news-sources");
const AI = require("./news-ai");
const P = require("./news-photo");

const env = process.env;
const ADMINS = (env.ADMIN_ID || "").split(",").map(s=>s.trim()).filter(Boolean);
const CHANNEL = env.CHANNEL_ID || "";
const DIR = env.DATA_DIR || path.join(__dirname, "data");
const FILE = path.join(DIR, "state.json");
const EVERY = Math.max(5, Number(env.CHECK_MINUTES) || 10) * 60 * 1000;
const FRESH = 48 * 3600 * 1000;   // старіші новини не беремо
const PER_CHECK = 5;              // не більше чернеток за одну перевірку
const AI_PER_DAY = Number(env.AI_PER_DAY) || 150;   // стеля звернень за добу, щоб рахунок не здивував
const MEDIA = path.join(DIR, "media");

let bot, photoBase64;
// Налаштування новин із сайту; без сайту працюють типові
const LINKS = [{ text:"СМУГАСТИЙ", url:"https://t.me/zbr4_cast" }, { text:"Обговорити в чаті", url:"https://t.me/+CMMfSrcOs5s4Yzky" }];
let settings = ()=>({});
const cfg = ()=>({ steam:true, hltv:env.HLTV !== "off", dust2:true, telegram:[], links:LINKS, ...settings() });

const waiting = {};               // адмін -> яку чернетку він зараз редагує
const warned = {};                // джерело -> уже попередили про збій

const UNSURE = "Зв'язок обірвався під час публікації. Перевірте канал: пост міг уже вийти.";

/* ---------- СТАН ---------- */
let state = { seen:[], drafts:{}, next:1, ready:{}, usage:{} };

function load(){
  try{ state = { ...state, ...JSON.parse(fs.readFileSync(FILE, "utf8")) }; }
  catch(e){ if(e.code !== "ENOENT") console.log("STATE LOAD:", e.message); }
  // перезапуск посеред публікації: пост міг вийти, тож не надсилаємо вдруге самі
  for(const d of Object.values(state.drafts)) if(d.status === "publishing") Object.assign(d, { status:"unsure", error:UNSURE });
}
function save(){
  state.seen = state.seen.slice(-2000);
  const ids = Object.keys(state.drafts).map(Number).sort((a,b)=>a-b);
  const noise = ids.filter(id=>state.drafts[id].status === "filtered"), real = ids.filter(id=>!noise.includes(id));
  for(const id of [...noise.slice(0, -60), ...real.slice(0, -200)]) if(!(state.drafts[id].publishAt && state.drafts[id].status === "new")) delete state.drafts[id];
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

const recent = ()=>Object.values(state.drafts).filter(d=>["new", "published", "publishing", "unsure", "skipped"].includes(d.status) && Date.now() - (d.madeAt || 0) < 3 * 864e5).map(d=>strip(d.title)).slice(-50);

// Немає кого взяти з бази: шукаємо HD-фото, а Claude вирішує, чи воно доречне
async function findPhoto(query, news){
  try{
    const found = (await P.search(query)).slice(0, 6);
    for(const p of found) p.thumb = await P.load(p.thumb).then(b=>P.small(b, 400)).catch(()=>null);
    const good = found.filter(p=>p.thumb), i = good.length ? await AI.choose(news, good) : -1;
    return i < 0 ? null : await P.take(good[i].id, MEDIA);
  }catch(e){ console.log("PHOTO:", e.message); return null; }
}

// Чужий допис -> поля нашої новини. Кидає помилку, якщо Claude не відповів
async function compose(item, force){
  const image = item.image ? await P.load(item.image).then(b=>P.small(b)).catch(e=>{ console.log("SOURCE IMAGE:", e.message); return null; }) : null;
  const w = await AI.write(item, image, { names:await A.names(), recent:force ? [] : recent(), force });
  const out = { verdict:force ? "news" : w.verdict, reason:w.reason.slice(0, 200), seen:w.picture.slice(0, 300), tag:w.tag, title:w.title.trim().slice(0, 140), text:w.text.trim().slice(0, 700),
    tpl:w.card === "quote" && w.author ? "news1" : w.card === "fact" ? "news3" : "news9", author:w.author.trim().slice(0, 40), emoji:w.emoji, hero:w.hero.trim().slice(0, 40), translated:true };
  if(out.verdict !== "news") return out;
  if(out.hero && !await A.visual({ hero:out.hero })) out.hero = "";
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

const formOf = (d)=>C.FORMS[d.tpl] ? d.tpl : "news9";
async function card(d){
  const key = formOf(d), { kind, photo } = C.FORMS[key], image = await photoOf(d);
  if(photo && !image) throw new C.InputError("Для цієї картки потрібне фото");
  const extra = { credit:image && !C.NO_PHOTO.includes(key) ? d.credit : "" };
  if(kind === "lines") return C.buildCard(key, String(d.lines || "").split("\n"), image, extra);
  if(kind === "frame") return C.buildCard(key, [d.tag], image, extra);
  extra.visual = await visual(d, image);
  return C.buildCard(key, kind === "news" ? [d.tag, d.title] : kind === "quote" ? [d.title, d.author || ""] : [d.title], image, extra);
}

/* ---------- ПІДПИС ---------- */
const premium = (e)=>AI.EMOJI[e] ? `<tg-emoji emoji-id="${AI.EMOJI[e]}">${e}</tg-emoji>` : esc(e);
// Кінцівка кожного допису: посилання власника з його емодзі
function footer(){
  const links = cfg().links;
  return links.length ? `<tg-emoji emoji-id="5195248615118881963">🧑‍🍳</tg-emoji>${links.map((l, i)=>`<a href="${esc(l.url)}">${i ? esc(l.text) : `<b>${esc(l.text)}</b>`}</a>`).join(" | ")}<tg-emoji emoji-id="5260268501515377807">📣</tg-emoji>` : "";
}
function caption(d){
  const text = d.text.length > 700 ? d.text.slice(0, 699) + "…" : d.text, title = esc(strip(d.title));
  const quote = C.FORMS[formOf(d)].kind === "quote";
  return [`${d.emoji ? premium(d.emoji) + " " : ""}<b>${quote ? `«${title}»` : title}</b>${quote && d.author ? ` — ${esc(d.author)}` : ""}`, esc(text),
    d.item.url && d.showSource !== false ? `<a href="${esc(d.item.url)}">Джерело: ${esc(d.item.source)}</a>` : "", footer()].filter(Boolean).join("\n\n");
}
// Якщо Telegram не прийме преміум-емодзі, надсилаємо те саме зі звичайними
async function post(chat, photo, d, options, file){
  const html = caption(d);
  try{ return await bot.sendPhoto(chat, photo, { ...options, caption:html, parse_mode:"HTML" }, file); }
  catch(e){
    if(e.code !== "ETELEGRAM" || !/emoji|DOCUMENT_INVALID|ENTIT/i.test(e.message)) throw e;
    return bot.sendPhoto(chat, photo, { ...options, caption:html.replace(/<\/?tg-emoji[^>]*>/g, ""), parse_mode:"HTML" }, file);
  }
}

const buttons = (id, d)=>({ inline_keyboard:[
  [{ text:"✅ Опублікувати", callback_data:`pub:${id}` }, { text:"🗑 Пропустити", callback_data:`skip:${id}` }],
  [{ text:"✏️ Текст", callback_data:`text:${id}` }, { text:"🖼 Фото", callback_data:`photo:${id}` }],
  ...(d.item.url ? [[{ text:`🔗 ${d.item.source}`.slice(0, 60), url:d.item.url }]] : [])
]});

async function sendDraft(id, chats = ADMINS){
  const d = state.drafts[id];
  const png = await image(id);
  let sent = 0;
  for(const chat of chats){
    try{
      const m = await post(chat, png, d, { reply_markup:buttons(id, d) }, { filename:"draft.png", contentType:"image/png" });
      (d.messages ||= []).push([String(chat), m.message_id]);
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
async function check(){
  if(busy) return -1;
  busy = true;
  let made = 0;
  try{
    const seen = new Set(state.seen);
    const titles = new Set(recent().map(t=>t.toLowerCase()));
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
        titles.add(item.title.toLowerCase());
        if(verdict !== "news"){ state.seen.push(item.id); save(); continue; }
        try{
          await sendDraft(id);
          state.seen.push(item.id);
          made++;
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

/* ---------- КНОПКИ ---------- */
const isAdmin = (id)=>ADMINS.includes(String(id));

async function clearButtons(d){
  for(const [chat_id, message_id] of d.messages || [])
    await bot.editMessageReplyMarkup({ inline_keyboard:[] }, { chat_id, message_id }).catch(()=>{});
}

async function onButton(q){
  const say = (text, show_alert = false)=>bot.answerCallbackQuery(q.id, { text, show_alert }).catch(()=>{});
  if(!isAdmin(q.from.id)) return say("Лише для адміна");
  const [action, id] = String(q.data).split(":");
  const chat = q.message.chat.id;

  if(action === "card"){
    if(!CHANNEL) return say("Не задано CHANNEL_ID", true);
    // кнопку прибираємо до публікації, щоб подвійне натискання не дало два пости
    await bot.editMessageReplyMarkup({ inline_keyboard:[] }, { chat_id:chat, message_id:q.message.message_id })
      .catch(()=>{ throw new Error("вже публікується"); });
    try{
      await bot.sendPhoto(CHANNEL, q.message.photo[q.message.photo.length - 1].file_id);
      return say("✅ Опубліковано");
    }catch(e){
      await bot.editMessageReplyMarkup(publishButton().reply_markup, { chat_id:chat, message_id:q.message.message_id }).catch(()=>{});
      throw e;
    }
  }

  const d = state.drafts[id];
  if(!d) return say("Чернетка вже застаріла", true);
  if(d.status !== "new") return say(d.status === "published" ? "Уже опубліковано" : "Уже оброблено");

  if(action === "pub"){
    if(!CHANNEL) return say("Не задано CHANNEL_ID", true);
    // після правок лишаються старі версії картки: публікується тільки остання
    if(!(d.messages || []).some(([c, m])=>c === String(chat) && m === q.message.message_id)) return say("Це стара версія, публікуй останню", true);
    d.status = "publishing";
    try{
      await post(CHANNEL, q.message.photo[q.message.photo.length - 1].file_id, d);
    }catch(e){ d.status = "new"; throw e; }
    d.status = "published"; d.publishedAt = Date.now(); save();
    await clearButtons(d);
    return say("✅ Опубліковано");
  }
  if(action === "skip"){
    d.status = "skipped"; save();
    await clearButtons(d);
    return say("🗑 Пропущено");
  }
  if(action === "text" || action === "photo"){
    waiting[q.from.id] = { action, id };
    await bot.sendMessage(chat, action === "text"
      ? "✏️ Надішли новий текст: перший рядок — заголовок, далі — текст поста.\nСкасувати: /cancel"
      : "🖼 Надішли нове фото без підпису.\nСкасувати: /cancel");
    return say("Чекаю");
  }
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
  const w = waiting[msg.from.id];
  if(!w) return;
  if(text.startsWith("/")){
    delete waiting[msg.from.id];
    return text === "/cancel" && bot.sendMessage(msg.chat.id, "Скасовано");
  }
  if(msg.caption) return;           // фото з підписом /news… обробляє звичайний генератор
  const d = state.drafts[w.id];
  if(!d || d.status !== "new"){ delete waiting[msg.from.id]; return; }

  if(w.action === "text" && text){
    const [title, ...rest] = text.split("\n");
    d.title = title.trim().slice(0, 140);
    if(rest.join("").trim()) d.text = rest.join("\n").trim();
  }else if(w.action === "photo" && msg.photo){
    d.photo = msg.photo[msg.photo.length - 1].file_id;
    delete d.photoFile; delete d.credit;
  }else return bot.sendMessage(msg.chat.id, w.action === "photo" ? "Чекаю саме фото. Скасувати: /cancel" : "Чекаю саме текст. Скасувати: /cancel");

  delete waiting[msg.from.id];
  await clearButtons(d);
  d.messages = [];
  try{ await sendDraft(w.id); }finally{ save(); }
}

/* ---------- ДЛЯ САЙТУ ---------- */
const images = new Map();          // чернетка -> готова картка, щоб не малювати щоразу
const imageKey = (d)=>JSON.stringify([d.tpl, d.tag, d.title, d.author, d.hero, d.lines, d.credit, d.photo, d.photoFile]);
async function image(id){
  const d = state.drafts[id];
  if(!d) return null;
  const key = imageKey(d);
  if(images.get(id)?.key !== key){
    images.set(id, { key, png:card(d) });
    if(images.size > 30) images.delete(images.keys().next().value);
    images.get(id).png.catch(()=>images.delete(id));
  }
  return images.get(id).png;
}
const editable = (id)=>{
  const d = state.drafts[id];
  if(!d) throw new Error("Чернетки вже немає");
  if(d.status !== "new") throw new Error(d.status === "published" ? "Уже опубліковано" : "Чернетку вже оброблено");
  return d;
};
// Поля з сайту поверх чернетки. photo: undefined лишає фото, null прибирає, об'єкт замінює
function merge(d, { photo, ...v }){
  const out = { ...d, ...v };
  if(out.item.id === "site") out.item = { ...out.item, title:v.title };
  if(photo !== undefined){
    for(const k of ["photo", "photoFile", "photoMime", "credit"]) delete out[k];
    if(photo) Object.assign(out, { photoFile:photo.file, photoMime:photo.mime, credit:photo.credit || "" });
  }
  return out;
}
const blank = (title)=>({ item:{ id:"site", source:"", url:"", title }, status:"new", translated:true });
async function preview(id, v){
  const d = merge(id && state.drafts[id] || blank(v.title), v);
  return { png:await card(d), caption:caption(d) };
}
// Та сама чернетка оновлюється в Telegram, старі кнопки прибираємо
async function put(id, v){
  const next = merge(id ? editable(id) : blank(v.title), v), png = await card(next);   // помилка в даних зупинить збереження
  if(id) Object.assign(editable(id), next);
  else state.drafts[id = String(state.next++)] = Object.assign(next, { madeAt:Date.now() });
  const d = state.drafts[id];
  for(const k of ["photo", "photoFile", "photoMime", "credit"]) if(!(k in next)) delete d[k];
  d.error = "";
  images.set(id, { key:imageKey(d), png:Promise.resolve(png) });
  save();
  await clearButtons(d);
  d.messages = [];
  await sendDraft(id).catch(e=>console.log("DRAFT:", e.message));
  save();
  return id;
}
// Claude пише новину заново: з чернетки або з будь-якого тексту власника
async function rewrite(id, text){
  if(!AI.hasKey()) throw new Error("Додайте ANTHROPIC_API_KEY у Railway");
  const d = id ? state.drafts[id] : null;
  if(id && !d) throw new Error("Чернетки вже немає");
  const item = d && d.item.id !== "site" ? d.item : { id:"site", source:"власник каналу", title:"", body:text };
  if(!item.title && !item.body) throw new Error("Вставте текст новини");
  const { verdict, reason, photoFile, photoMime, credit, ...out } = await compose(item, true);
  save();
  return { ...out, photo:photoFile ? { file:photoFile, mime:photoMime, credit } : null };
}
// Відсіяну новину власник усе ж хоче взяти
async function restore(id){
  const d = state.drafts[id];
  if(d?.status !== "filtered") throw new Error("Цю новину вже оброблено");
  const v = await compose(d.item, true);
  Object.assign(d, v, { status:"new", madeAt:Date.now() });
  delete d.verdict; delete d.reason;
  await sendDraft(id).catch(e=>console.log("DRAFT:", e.message));
  save();
}
async function publish(id){
  const d = editable(id);
  if(!CHANNEL) throw new Error("Не задано CHANNEL_ID у Railway");
  d.status = "publishing"; d.error = ""; save();
  let sending = false;
  try{
    const png = await image(id);
    sending = true;
    const m = await post(CHANNEL, png, d, {}, { filename:"news.png", contentType:"image/png" });
    Object.assign(d, { status:"published", publishedAt:Date.now(), postId:m.message_id });
  }catch(e){
    // відмова Telegram означає, що поста немає; обрив зв'язку нічого не гарантує
    const lost = sending && e.code !== "ETELEGRAM";
    Object.assign(d, { status:lost ? "unsure" : "new", error:lost ? UNSURE : e.message });
    delete d.publishAt;
    save();
    throw new Error(d.error);
  }
  save();
  await clearButtons(d);
}
async function skip(id){ const d = editable(id); d.status = "skipped"; save(); await clearButtons(d); }
function schedule(id, at){ const d = editable(id); if(at) d.publishAt = at; else delete d.publishAt; d.error = ""; save(); }
function fail(id, error){ const d = state.drafts[id]; delete d.publishAt; d.error = error; save(); }
const list = ()=>Object.entries(state.drafts).map(([id, d])=>({ id, tag:d.tag, title:strip(d.title), raw:d.title, text:d.text, status:d.status, error:d.error || "",
  publishAt:d.publishAt || 0, publishedAt:d.publishedAt || 0, source:d.item.source, sourceUrl:d.item.url, date:d.item.date || 0,
  tpl:formOf(d), author:d.author || "", hero:d.hero || "", emoji:d.emoji || "", lines:d.lines || "", showSource:!!d.item.url && d.showSource !== false, credit:d.credit || "", hasPhoto:!!(d.photo || d.photoFile), translated:d.translated !== false,
  seen:d.seen || "", reason:d.reason || "", original:d.item.id === "site" ? "" : d.item.body || "", originalImage:d.item.image || "", caption:caption(d), v:crypto.createHash("md5").update(imageKey(d)).digest("hex").slice(0, 8) })).reverse();
const cost = ()=>{
  const days = Object.entries(state.usage).filter(([k])=>k.slice(0, 7) === today().slice(0, 7)).map(([, u])=>u), sum = (k)=>days.reduce((s, u)=>s + u[k], 0);
  // ціна Claude Haiku 5.5 за мільйон токенів; для іншої моделі суму не вигадуємо
  return { calls:sum("calls"), today:spent(), limit:AI_PER_DAY, usd:AI.MODEL === "claude-haiku-5-5" ? (sum("in") * .1 + sum("out") * .5) / 1e6 : null };
};

const photos = ()=>Object.values(state.drafts).filter(d=>d.photoFile && d.status === "new").map(d=>d.photoFile);

/* ---------- ДЛЯ bot.js ---------- */
const publishButton = ()=>({ reply_markup:{ inline_keyboard:[[{ text:"📢 Опублікувати в канал", callback_data:"card:0" }]] } });
const canPublish = (msg)=>!!CHANNEL && isAdmin(msg.from?.id) && msg.chat.type === "private";

function start(b, helpers){
  bot = b; photoBase64 = helpers.photoBase64;
  load();
  bot.on("callback_query", q=>onButton(q).catch(e=>{
    console.log("BUTTON:", e.message);
    bot.answerCallbackQuery(q.id, { text:("❌ " + e.message).slice(0, 190), show_alert:true }).catch(()=>{});
  }));
  bot.on("message", m=>onMessage(m).catch(e=>{
    console.log("ADMIN:", e.message);
    bot.sendMessage(m.chat.id, "❌ " + e.message).catch(()=>{});
  }));
  if(!ADMINS.length || !CHANNEL) return console.log("Автопостинг вимкнено: задай ADMIN_ID і CHANNEL_ID");
  if(!env.ANTHROPIC_API_KEY) console.log("Немає ANTHROPIC_API_KEY: чернетки будуть мовою оригіналу");
  const run = ()=>check().catch(e=>console.log("CHECK:", e.message));
  setTimeout(run, 5000);
  setInterval(run, EVERY);
}

module.exports = { start, check, list, image, put, preview, rewrite, restore, publish, skip, schedule, fail, photos, cost, LINKS, EMOJI:Object.keys(AI.EMOJI), configure:(fn)=>{ settings = fn; }, hasChannel:()=>!!CHANNEL, ADMINS, CHANNEL, DIR, canPublish, publishButton, _test:{ check, caption, state:()=>state } };
