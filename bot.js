const TelegramBot = require("node-telegram-bot-api");
const axios = require("axios");
const { InputError, FORMS, BUILD, NO_PHOTO, NEED_PHOTO, buildCard } = require("./cards");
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

const MAIN_MENU = {
  reply_markup: {
    keyboard: [
      ["✨ Картки 2.0"],
      ["📰 Новини"],
      ["🎤 Side Quote", "💬 Цитата"],
      ["📊 Факт"],
      ["🔥 MVP (гор)", "📈 MVP (верт)"],
      ["📊 RESULT", "📅 MATCHES"],
      ["🧠 VETO BO1", "🧠 VETO BO3", "🧠 VETO BO5"],
      ["🏆 Переможець"],
      ["🆕 TOP-3 MVP"], // ✅ ДОДАНО
      ["ℹ️ Інфо"]
    ],
    resize_keyboard: true
  }
};

const NEWS_MENU = {
  reply_markup: {
    keyboard: [
      ["🟣 Новина 1", "🆕 Новина 2"],
      ["🆕 Новина 10"],
      ["🔙 Назад"]
    ],
    resize_keyboard: true
  }
};

// Кнопка -> картка 2.0. Приклад береться з FORMS, щоб бот і сайт показували той самий
const NEW_CARDS = {
  "⚡️ Новина 2.0":["news16", "ОФІЦІЙНО\nSpirit *прощаються із zont1x*"], "🗣 Цитата 2.0":["news17", "Ми так і не показали *своє справжнє обличчя*\napEX"],
  "🔢 Факт 2.0":["news24"], "🔁 Перехід":["news18"], "📈 Статистика":["news20"], "🏅 Топ-3/5":["news19"],
  "🗳 Голосування":["news21"], "📜 Список":["news22"], "🗞 Дайджест":["news23"]
};
const NEW_MENU = {
  reply_markup: {
    keyboard: [...Object.keys(NEW_CARDS).reduce((rows, k, i)=>{ i % 2 ? rows[rows.length - 1].push(k) : rows.push([k]); return rows; }, []), ["🔙 Назад"]],
    resize_keyboard: true
  }
};

const MATCH_MENU = {
  reply_markup: {
    keyboard: [
      ["📅 Розклад", "🏁 Результати"],
      ["🔙 Назад"]
    ],
    resize_keyboard: true
  }
};

const HELP = `Обери тип картки в меню: я надішлю приклад, скопіюй його й заміни текст.

🖼 Фото додавай до повідомлення, а команду пиши в підписі.
👤 Для новини, цитати й факту фото можна не додавати, якщо вказано гравця з бази.
🟣 *слова в зірочках* стануть фіолетовими. Без зірочок я розфарбую сам.`;

/* ============================= */
/* MENU BUTTONS */
/* ============================= */
bot.on("message", (msg) => {

  if(!msg.text) return;

  const text = msg.text;
  let example = "";

  if(text === "/start"){
    return bot.sendMessage(msg.chat.id, HELP, MAIN_MENU);
  }

  if(text === "✨ Картки 2.0"){
    return bot.sendMessage(msg.chat.id, "Обери картку: я надішлю приклад, скопіюй його й заміни дані.", NEW_MENU);
  }
  if(NEW_CARDS[text]){
    const [key, own] = NEW_CARDS[text];
    return bot.sendMessage(msg.chat.id, `/${key}\n${own || FORMS[key].example}`, NEW_MENU);
  }

  if(text === "📰 Новини"){
    return bot.sendMessage(msg.chat.id, "Обери тип новини:", NEWS_MENU);
  }

  if(text === "🏆 Переможець"){
    example = `/news11
ESL PRO LEAGUE S23
navi`;
    return bot.sendMessage(msg.chat.id, example, MAIN_MENU);
  }

  if(text === "/news10"){
    example = `/news10
RESULT`;
    return bot.sendMessage(msg.chat.id, example, MAIN_MENU);
  }

  if(text === "📅 MATCHES"){
    return bot.sendMessage(msg.chat.id, "Обери режим:", MATCH_MENU);
  }

  if(text === "🔙 Назад"){
    return bot.sendMessage(msg.chat.id, "Меню", MAIN_MENU);
  }

  if(text === "📅 Розклад"){
example = `/news8
BLAST Open Lisbon 2026
navi vs faze 13:00 bo3
faze vs tyloo 15:30 bo3
falcons vs navi 18:00 bo3
aurora vs furia 20:30 bo3`;
  }

  else if(text === "🏁 Результати"){
example = `/news8
BLAST Open rotterdam 2026
nrg 2:0 b8
faze 1:2 tyloo
falcons 1:2 navi
aurora 2:0 furia`;
  }

  else if(text === "📊 RESULT"){
example = `/news7
aurora vs furia
blast
bo3
round 2
2-0
dust2 16:14 team1
inferno 13:6 team1
overpass -`;
  }

  else if(text === "🟣 Новина 1"){
example = `/news
RESULT
FURIA WIN 2-0`;
  }

  else if(text === "🆕 Новина 2"){
example = `/news9
RESULT
FURIA WIN 2-0`;
  }

  else if(text === "🆕 Новина 10"){
example = `/news10
RESULT`;
  }

  else if(text === "💬 Цитата"){
example = `/news1
Ми готові, *і це буде наш рік*
s1mple`;
  }

  else if(text === "🎤 Side Quote"){
example = `/news2
Ми просто знищили їх на другій мапі
ropz`;
  }

  else if(text === "📊 Факт"){
example = `/news3
ropz вийшов у плейоф, *не програвши жодної мапи*`;
  }

  else if(text === "🔥 MVP (гор)"){
example = `/news4
XKASPERKY
2.24
+12.24
2.07`;
  }

  else if(text === "📈 MVP (верт)"){
example = `/news5
XKASPERKY
2.24
+12.24
2.07`;
  }

  else if(text === "🧠 VETO BO1"){
example = `/news6
navi vs falcons
blast
bo1
inferno ban navi
overpass ban falcons
anubis ban navi
mirage ban falcons
nuke ban navi
dust2 ban falcons
ancient decider`;
  }

  else if(text === "🧠 VETO BO3"){
example = `/news6
navi vs falcons
blast
bo3
inferno ban navi
overpass ban falcons
anubis pick navi
mirage pick falcons
nuke ban navi
dust2 ban falcons
ancient decider`;
  }

  else if(text === "🧠 VETO BO5"){
example = `/news6
navi vs falcons
blast
bo5
inferno ban navi
overpass ban falcons
anubis pick navi
mirage pick falcons
nuke pick navi
dust2 pick falcons
ancient decider`;
  }

else if(text === "🆕 TOP-3 MVP"){
example = `/news12
ТОП-3 ПРЕТЕНДЕНТИ
НА ЗВАННЯ МВП
zywoo 1.50
flamez 1.49
ropz 1.33`;
return bot.sendMessage(msg.chat.id, example, MAIN_MENU);
}

  else if(text === "ℹ️ Інфо"){
    return bot.sendMessage(msg.chat.id, HELP, MAIN_MENU);
  }
  else return;

  bot.sendMessage(msg.chat.id, example, MAIN_MENU);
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
  if(!input) return;

  const all = input.split("\n");
  const key = all[0].trim().toLowerCase().replace("/", "").split("@")[0];
  if(!all[0].trim().startsWith("/news")) return;

  try{
    if(!BUILD[key]) throw new InputError(`❌ Немає команди /${key}`);
    if(key === "news10" && !msg.photo && all.length === 1) return; // це запит прикладу з меню
    if(NEED_PHOTO.includes(key) && !msg.photo) throw new InputError("Додай фото 📸");

    const image = msg.photo && !NO_PHOTO.includes(key) ? await photoBase64(msg) : "";
    const png = await buildCard(key, all.slice(1), image);
    const options = autopost.canPublish(msg) ? autopost.publishButton() : MAIN_MENU;
    await bot.sendPhoto(msg.chat.id, png, options, { filename:"news.png", contentType:"image/png" });
  }catch(e){
    if(!(e instanceof InputError)) console.log("NEWS ERROR:", e.message);
    bot.sendMessage(msg.chat.id, e instanceof InputError ? e.message : "Помилка 💀", MAIN_MENU).catch(()=>{});
  }
});

autopost.start(bot, { photoBase64 });
require("./dashboard").start(bot);
