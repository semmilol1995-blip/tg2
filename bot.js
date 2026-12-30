const TelegramBot = require("node-telegram-bot-api");
const axios = require("axios");
const { InputError, FORMS, BUILD, NO_PHOTO, NEED_PHOTO, modern, buildCard } = require("./cards");
const autopost = require("./autopost");

const token = process.env.TOKEN;
if(!token){
  console.error("❌ Немає змінної TOKEN");
  process.exit(1);
}
const bot = new TelegramBot(token, { polling: true });
// Лише e.message: у повній помилці axios є посилання з токеном
bot.on("polling_error", e => console.log("POLLING:", e.message));

/* ============================= */
/* MENU */
/* ============================= */

const EX = {
  schedule:"BLAST Open Lisbon 2026\nnavi vs faze 13:00 bo3\nfaze vs tyloo 15:30 bo3\nfalcons vs navi 18:00 bo3\naurora vs furia 20:30 bo3",
  results:"BLAST Open Rotterdam 2026\nnrg 2:0 b8\nfaze 1:2 tyloo\nfalcons 1:2 navi\naurora 2:0 furia",
  bo1:"navi vs falcons\nblast\nbo1\ninferno ban navi\noverpass ban falcons\nanubis ban navi\nmirage ban falcons\nnuke ban navi\ndust2 ban falcons\nancient decider",
  bo5:"navi vs falcons\nblast\nbo5\ninferno ban navi\noverpass ban falcons\nanubis pick navi\nmirage pick falcons\nnuke pick navi\ndust2 pick falcons\nancient decider"
};
// Картки матчів власник збирає кнопками в редакторі. Решта користувачів, як і раніше, надсилає текст
const BUILDER = ["news6", "news7", "news8", "news25", "news26"];
const esc = (s)=>s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
// Меню: кнопка -> [картка, приклад]. Без прикладу беремо той самий, що й на сайті, з FORMS
const MENU = [
  { "⚡️ Новина":["news16"], "🗣 Цитата":["news17"] },
  { "🔢 Факт":["news24"], "🔁 Трансфер":["news18"] },
  { "🗞 Дайджест":["news23"], "🖼 Фото в рамці":["news10"] },
  { "📈 Статистика":["news20"], "🔥 MVP":["news4"] },
  { "🏅 Топ-3, 4, 5":["news19"], "📜 Список":["news22"] },
  { "🗳 Голосування":["news21"], "🏆 Чемпіони":["news11"] },
  { "📊 Результат матчу":["news7"], "🎟 Афіша матчу":["news25"] },
  { "📅 Розклад":["news8", EX.schedule], "🏁 Результати":["news26", EX.results] },
  { "🧠 VETO BO1":["news6", EX.bo1], "🧠 VETO BO3":["news6"], "🧠 VETO BO5":["news6", EX.bo5] }
];
// Кнопки старого меню: воно лишається в чаті, доки бот не надішле нове
const OLD_BUTTONS = {
  "🔁 Перехід":["news18"],
  "🟣 Новина 1":["news16"], "🆕 Новина 2":["news16"], "🆕 Новина 10":["news10"], "⚡️ Новина 2.0":["news16"], "💬 Цитата":["news17"], "🎤 Side Quote":["news17"], "🗣 Цитата 2.0":["news17"],
  "📊 Факт":["news24"], "🔢 Факт 2.0":["news24"], "🔥 MVP (гор)":["news4"], "📈 MVP (верт)":["news4"], "🆕 TOP-3 MVP":["news19"], "🏅 Топ-3/5":["news19"], "🏆 Переможець":["news11"], "📊 RESULT":["news7"], "/news10":["news10"]
};
const BUTTONS = Object.assign({}, ...MENU, OLD_BUTTONS);
const MAIN_MENU = { reply_markup:{ keyboard:[...MENU.map(row=>Object.keys(row)), ["ℹ️ Інфо"]], resize_keyboard:true } };

const HELP = `Обери тип картки в меню: я надішлю приклад, скопіюй його й заміни текст.

🖼 Фото додавай до повідомлення, а команду пиши в підписі.
👤 Для новини, цитати й факту фото можна не додавати, якщо вказано гравця з бази.
🟣 *слова в зірочках* стануть фіолетовими. Без зірочок я розфарбую сам.`;

/* ============================= */
/* MENU BUTTONS */
/* ============================= */
bot.on("message", (msg) => {

  const text = msg.text, to = msg.chat.id;
  if(!text || autopost.inTalk(msg)) return;

  if(Object.hasOwn(BUTTONS, text)){
    const [key, example] = BUTTONS[text];
    const sample = `/${key}\n${example || FORMS[key].example}`, bo = key === "news6" && text.match(/BO[135]$/)?.[0].toLowerCase();
    const url = BUILDER.includes(key) && autopost.canPublish(msg) && autopost.editorUrl({ new:key, ...(bo ? { bo } : {}) });
    if(!url) return bot.sendMessage(to, sample, MAIN_MENU);
    return bot.sendMessage(to, `<b>${esc(text)}</b>\nКоманди, час і мапи вибираються кнопками. Готова чернетка прийде сюди.\n\nАбо текстом, як раніше:\n<blockquote expandable><code>${esc(sample)}</code></blockquote>`,
      { parse_mode:"HTML", reply_markup:{ inline_keyboard:[[{ text:"📱 Зібрати кнопками", web_app:{ url } }]] } });
  }
  if(text === "/start" || text === "ℹ️ Інфо") return bot.sendMessage(to, HELP, MAIN_MENU);
  if(["✨ Картки 2.0", "📰 Новини", "📅 MATCHES", "🔙 Назад"].includes(text)) return bot.sendMessage(to, "Усі картки тепер в одному меню 👇", MAIN_MENU);
});

/* ============================= */
/* MAIN GENERATOR */
/* ============================= */

async function photoBase64(msg){
  const file = await bot.getFile(msg.photo[msg.photo.length - 1].file_id);
  const url = `https://api.telegram.org/file/bot${token}/${file.file_path}`;
  const { data } = await axios.get(url, { responseType:"arraybuffer", timeout:20000 });
  return `data:image/jpeg;base64,${Buffer.from(data).toString("base64")}`;
}

bot.on("message", async (msg)=>{
  const input = msg.caption || msg.text;
  if(!input || autopost.inTalk(msg)) return;

  const all = input.split("\n");
  const name = all[0].trim().toLowerCase().replace("/", "").split("@")[0];
  if(!all[0].trim().startsWith("/news")) return;
  const { key, lines } = modern(name, all.slice(1));

  try{
    if(!Object.hasOwn(BUILD, key)) throw new InputError(`❌ Немає команди /${key}`);
    if(key === "news10" && !msg.photo && all.length === 1) return; // це запит прикладу з меню
    if(NEED_PHOTO.includes(key) && !msg.photo) throw new InputError("Додай фото 📸");

    const image = msg.photo && !NO_PHOTO.includes(key) ? await photoBase64(msg) : "";
    const look = await autopost.takeLook(key, lines), png = await buildCard(key, lines, image, { look });
    const options = autopost.canPublish(msg) ? autopost.publishButton(look ? `${key}_${look}` : undefined) : MAIN_MENU;
    await bot.sendPhoto(msg.chat.id, png, options, { filename:"news.png", contentType:"image/png" });
  }catch(e){
    if(!(e instanceof InputError)) console.log("NEWS ERROR:", e.message);
    bot.sendMessage(msg.chat.id, e instanceof InputError ? e.message : "Помилка 💀", MAIN_MENU).catch(()=>{});
  }
});

autopost.start(bot, { photoBase64 });
require("./dashboard").start(bot);
require("./mem-log");
