/* Редагування чернетки прямо в чаті бота. Усе відбувається в одному повідомленні: кнопки під ним міняються, а підказки й відповіді власника бот прибирає.
   Дані кнопок: «дія:номер чернетки:уточнення» */
const F = require("./news-format");
const esc = (s)=>String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const ZONE = "Europe/Kyiv";
// Київський час -> мітка часу, з урахуванням літнього часу
function kyiv(y, m, d, h, min){
  const t = Date.UTC(y, m, d, h, min), shown = Date.parse(new Date(t).toLocaleString("sv-SE", { timeZone:ZONE }).replace(" ", "T") + "Z");
  return t - (shown - t);
}
const now = ()=>new Date().toLocaleDateString("sv-SE", { timeZone:ZONE }).split("-").map(Number);
const at = (days, h, min = 0)=>{ const [y, m, d] = now(); return kyiv(y, m - 1, d + days, h, min); };
const when = (t)=>new Date(t).toLocaleString("uk-UA", { timeZone:ZONE, day:"numeric", month:"short", hour:"2-digit", minute:"2-digit" });
const SLOTS = { h1:["За годину", ()=>Date.now() + 36e5], h3:["За 3 години", ()=>Date.now() + 108e5], e:["Сьогодні 20:00", ()=>at(0, 20)], m:["Завтра 10:00", ()=>at(1, 10)], n:["Завтра 14:00", ()=>at(1, 14)], t:["Завтра 20:00", ()=>at(1, 20)] };
// «20:30», «завтра 12:00», «28.12 18:00». 0, якщо не зрозуміли або час минув
function parseTime(s){
  const m = s.toLowerCase().match(/^(?:(сьогодні|завтра|(\d{1,2})[.\/](\d{1,2}))\s+(?:о\s+)?)?(\d{1,2})[:.](\d{2})$/);
  if(!m || +m[4] > 23 || +m[5] > 59) return 0;
  const [y, mon] = now();
  let t = m[2] ? kyiv(y, m[3] - 1, +m[2], +m[4], +m[5]) : at(m[1] === "завтра" ? 1 : 0, +m[4], +m[5]);
  if(m[2] && t < Date.now()) t = kyiv(y + (mon === 12 ? 1 : 0), m[3] - 1, +m[2], +m[4], +m[5]);
  return t > Date.now() ? t : 0;
}
const WISHES = { s:["✨ Коротше", "Скороти допис до найважливішого, 1-2 речення."], h:["✨ Інший заголовок", "Запропонуй інший, чіпкіший заголовок для картки. Допис не змінюй."], l:["✨ Живіше", "Зроби мову живішою, як у розмові з підписниками каналу, без зміни змісту."] };

/* ctx: { bot, draft(id), save, change(id, поля), publish, skip, schedule, revise(id, побажання), photo(повідомлення), photoLink(адреса), hero(назва), looks(d), original(d), body(d), site(), fresh(id, повідомлення), hasAI } */
module.exports = (ctx)=>{
  const waiting = new Map();       // адмін -> що він зараз надсилає
  const b = (text, data, more)=>({ text, callback_data:data, ...more });
  const back = (id)=>[b("‹ Назад", `back:${id}`)];

  function main(id, d){
    const site = ctx.site();
    return [
      [b("✅ Опублікувати", `pub:${id}`, { style:"success" }), b(d.publishAt ? `🕒 ${when(d.publishAt)}` : "🕒 Запланувати", `when:${id}`)],
      [b("✏️ Текст", `text:${id}`), b("🎨 Дизайн", `look:${id}`), b("🖼 Фото", `photo:${id}`)],
      ...(site ? [[{ text:"📱 Відкрити редактор", web_app:{ url:`${site}/?edit=${id}` } }]] : []),
      [...(ctx.original(d) ? [b("🔎 Оригінал", `orig:${id}`)] : []), b("🗑 Пропустити", `skip:${id}`, { style:"danger" })]
    ];
  }
  const MENU = {
    text:(id, d)=>[[...(ctx.titled(d) ? [b("Заголовок на картці", `title:${id}`)] : []), b("Текст допису", `body:${id}`)],
      ...(ctx.hasAI() ? [Object.entries(WISHES).slice(0, ctx.titled(d) ? 2 : 1).map(([k, [name]])=>b(name, `ai:${id}:${k}`)), [b(WISHES.l[0], `ai:${id}:l`), b("✨ Своє побажання", `wish:${id}`)], ...(ctx.waits(d) ? [[b("📖 Прочитати джерело", `read:${id}`)]] : [])] : []), back(id)],
    look:(id, d)=>{ const { names, now } = ctx.looks(d); return [names.length ? [b("◀️", `turn:${id}:-1`), b(`${now} з ${names.length}: ${names[now - 1]}`, `turn:${id}:1`), b("▶️", `turn:${id}:1`)] : [b(ctx.own(d) ? "Повернути мій шаблон" : "У цієї картки один дизайн", ctx.own(d) ? `own:${id}:back` : `back:${id}`)], ...(ctx.hasAI() ? [[b(ctx.own(d) ? "✨ Інший варіант" : "✨ Унікальна картка", `own:${id}`)]] : []), [b("‹ Готово", `back:${id}`)]]; },
    photo:(id, d)=>[...(d.photo || d.photoFile || d.hero ? [[b("Прибрати фото", `nophoto:${id}`)]] : []), back(id)],
    when:(id, d)=>[...[["h1", "h3"], ["e", "m"], ["n", "t"]].map(r=>r.filter(k=>SLOTS[k][1]() > Date.now()).map(k=>b(SLOTS[k][0], `at:${id}:${k}`))).filter(r=>r.length), [b("Свій час", `time:${id}`), ...(d.publishAt ? [b("Зняти з розкладу", `at:${id}:off`)] : [])], back(id)]
  };
  const open = new Map();          // чернетка -> відкрите меню, щоб після оновлення картки воно лишилося
  const keyboard = (id, d)=>({ inline_keyboard:open.has(id) ? MENU[open.get(id)](id, d) : main(id, d) });

  async function show(id, menu){
    const d = ctx.draft(id);
    if(menu) open.set(id, menu); else open.delete(id);
    for(const [chat_id, message_id] of d.messages || []) await ctx.bot().editMessageReplyMarkup(keyboard(id, d), { chat_id, message_id }).catch(()=>{});
  }
  const remove = (chat, id)=>id && ctx.bot().deleteMessage(chat, id).catch(()=>{});
  // Питаємо відповіддю на саму чернетку: у чаті видно, про яку новину мова
  async function ask(q, id, action, html, hint){
    const chat = q.message.chat.id, old = waiting.get(q.from.id);
    if(old) remove(chat, old.prompt);
    const m = await ctx.bot().sendMessage(chat, html, { parse_mode:"HTML", reply_to_message_id:q.message.message_id, disable_web_page_preview:true, reply_markup:{ force_reply:true, input_field_placeholder:hint } });
    waiting.set(q.from.id, { action, id, prompt:m.message_id, post:q.message.message_id });
  }
  function stop(from, chat){ const w = waiting.get(from); if(w){ waiting.delete(from); remove(chat, w.prompt); } return w; }
  async function done(chat, post, text){
    const m = await ctx.bot().sendMessage(chat, text, { reply_to_message_id:post, disable_notification:true });
    setTimeout(()=>remove(chat, m.message_id), 15e3).unref();
  }

  // true, якщо кнопка наша
  async function button(q, action, id, arg, d, say){
    const chat = q.message.chat.id;
    if(!["pub", "skip"].includes(action)) stop(q.from.id, chat);
    if(MENU[action]){
      await show(id, action);
      if(action === "photo") await ask(q, id, "photo", "🖼 Надішли фото, посилання на фото або нік гравця з бази.", "Фото, посилання або нік");
      return say("");
    }
    if(action === "back"){ await show(id); return say(""); }
    if(action === "pub"){
      if(!await ctx.fresh(id, q.message)) return say("Пост щойно змінився. Переглянь і натисни ще раз", true);
      await ctx.publish(id); open.delete(id);
      return say("✅ Опубліковано");
    }
    if(action === "skip"){ await ctx.skip(id); open.delete(id); return say("🗑 Пропущено"); }
    if(action === "title"){ await ask(q, id, "title", `✏️ Заголовок зараз (торкнись, щоб скопіювати):\n<code>${esc(d.title)}</code>\n\nНадішли новий. *Слова в зірочках* стануть фіолетовими.`, "Новий заголовок"); return say(""); }
    if(action === "body"){ await ask(q, id, "body", `✏️ Текст зараз:\n\n${ctx.html(d) || "порожньо"}\n\nСкопіюй його, зміни й надішли. Преміум-смайли, жирне, посилання й цитати лишаться такими, як у твоєму повідомленні. Якщо смайлів не буде, бот поставить їх сам.`, "Новий текст допису"); return say(""); }
    if(action === "wish"){ await ask(q, id, "wish", "✨ Що змінити? Наприклад: «прибери друге речення» або «зроби заголовок про donk».", "Що змінити"); return say(""); }
    if(action === "ai"){
      say("Claude пише, це до хвилини");
      await ctx.change(id, await ctx.revise(id, WISHES[arg][1]));
      return done(chat, q.message.message_id, "✨ Готово");
    }
    if(action === "read"){
      say("Читаю статтю й пишу, це до двох хвилин");
      await ctx.change(id, await ctx.read(id));
      return done(chat, q.message.message_id, "📖 Текст написано з повної статті");
    }
    if(action === "turn"){
      const { names, now } = ctx.looks(d);
      if(names.length < 2) return say("");
      say("");
      return ctx.change(id, { look:(now - 1 + +arg + names.length) % names.length + 1 });
    }
    if(action === "own"){
      if(arg === "back"){ say(""); return ctx.unique(id, true); }
      say("Claude складає картку, це до хвилини");
      await ctx.unique(id);
      return done(chat, q.message.message_id, "✨ Картку складено");
    }
    if(action === "nophoto"){ open.delete(id); await ctx.change(id, { photo:null, hero:"" }); return say("Фото прибрано"); }
    if(action === "time"){ await ask(q, id, "time", "🕒 Коли опублікувати? Наприклад: <code>20:30</code>, <code>завтра 12:00</code> або <code>28.12 18:00</code>. Час за Києвом.", "20:30"); return say(""); }
    if(action === "at"){
      const t = arg === "off" ? 0 : SLOTS[arg][1]();
      if(arg !== "off" && !(t > Date.now())) return say("Цей час уже минув", true);
      ctx.schedule(id, t); await show(id);
      return say(t ? `Вийде ${when(t)}` : "Знято з розкладу");
    }
  }

  // Відповідь власника. true, якщо чекали саме на неї
  async function message(msg){
    const w = waiting.get(msg.from.id), chat = msg.chat.id, text = (msg.text || "").trim();
    if(!w) return false;
    if(text.startsWith("/")){ stop(msg.from.id, chat); await show(w.id); if(text === "/cancel"){ remove(chat, msg.message_id); return true; } return false; }
    if(ctx.draft(w.id)?.status !== "new"){ stop(msg.from.id, chat); return false; }
    const wrong = (t)=>ctx.bot().sendMessage(chat, t, { reply_to_message_id:msg.message_id }).then(()=>true);
    let patch;
    if(w.action === "photo"){
      if(msg.photo) patch = { photo:await ctx.photo(msg) };
      else if(/^https?:\/\/\S+$/i.test(text)) patch = { photo:await ctx.photoLink(text) };
      else if(text){
        const hero = await ctx.hero(text);
        if(!hero) return wrong(`У базі немає «${text.slice(0, 40)}». Надішли фото, посилання або інший нік.`);
        patch = { photo:null, hero };
      }else return wrong("Чекаю фото, посилання або нік гравця. Скасувати: /cancel");
    }else if(!text) return wrong("Чекаю текст. Скасувати: /cancel");
    else if(w.action === "title") patch = { title:text.split("\n").join(" ").slice(0, 140) };
    else if(w.action === "body") { const body = F.fromMessage(msg.text, msg.entities).trim().slice(0, 6000); patch = { body:F.hasToken(body) ? body : ctx.place(w.id, body) }; }
    else if(w.action === "time"){
      const t = parseTime(text);
      if(!t) return wrong("Не зрозумів час або він уже минув. Напиши так: 20:30, завтра 12:00 або 28.12 18:00.");
      ctx.schedule(w.id, t);
    }
    else if(w.action === "wish"){ ctx.bot().sendChatAction(chat, "typing").catch(()=>{}); patch = await ctx.revise(w.id, text.slice(0, 500)); }
    stop(msg.from.id, chat);
    open.delete(w.id);
    if(patch) await ctx.change(w.id, patch);
    await show(w.id);
    remove(chat, msg.message_id);
    await done(chat, w.post, w.action === "time" ? `🕒 Вийде ${when(ctx.draft(w.id).publishAt)}` : "✅ Оновлено");
    return true;
  }
  return { keyboard, button, message };
};
Object.assign(module.exports, { parseTime, when });
