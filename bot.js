const TelegramBot = require("node-telegram-bot-api");
const axios = require("axios");
const { render, page, esc, strip, twoTone, read } = require("./render");
const A = require("./assets");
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

const MATCH_MENU = {
  reply_markup: {
    keyboard: [
      ["📅 Розклад", "🏁 Результати"],
      ["🔙 Назад"]
    ],
    resize_keyboard: true
  }
};

/* ============================= */
/* TEMPLATE MAP */
/* ============================= */
const NEWS_TEMPLATES = {};

NEWS_TEMPLATES["news"] = "news-template.html";
NEWS_TEMPLATES["news9"] = "news9-template.html";
NEWS_TEMPLATES["news10"] = "news10-template.html";

for (let i = 1; i <= 15; i++) {
  NEWS_TEMPLATES[`news${i}`] = `news${i}-template.html`;
}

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

// Помилка у введених даних: текст бачить користувач
class InputError extends Error {}

// Картки, яким не потрібне фото
const NO_PHOTO = ["news4","news5","news6","news8","news11","news12"];
// Картки, де фото обов'язкове. Решта можуть узяти гравця з бази
const NEED_PHOTO = ["news7","news10"];

const up = (s)=>esc(String(s || "").trim().toUpperCase());

function splitVs(line){
  const t = String(line || "").toLowerCase().split(/\s+vs\s+/).map(s=>s.trim());
  if(t.length !== 2 || !t[0] || !t[1]) throw new InputError("❌ Напиши команди так: navi vs falcons");
  return t;
}

// "navi", "team1" або "1" -> 1; друга команда -> 2; інакше зрозуміла помилка
function side(name, team1, team2, line){
  const n = A.short(name);
  if(n === "team1" || n === "1" || n === A.short(team1)) return 1;
  if(n === "team2" || n === "2" || n === A.short(team2)) return 2;
  throw new InputError(`❌ Не знаю команду «${name}» у рядку «${line}».\nУ матчі грають: ${team1} та ${team2}`);
}

function needMap(name){
  if(!A.hasMap(name)) throw new InputError(`❌ Немає мапи «${name}».\nЄ: ${A.mapNames().join(", ")}`);
  return A.getMap(name);
}

// Картинка для новини, цитати й факту
async function needVisual(opts){
  const v = await A.visual(opts);
  if(!v) throw new InputError("Додай фото 📸 або вкажи гравця з бази");
  return v;
}

const BUILD = {

  async news(lines, image){
    let label = (lines[0] || "").trim(), text = (lines[1] || "").trim();
    if(!text){ text = label; label = "НОВИНА"; }
    if(!text) throw new InputError("❌ Додай текст новини");
    return { LABEL:up(strip(label)), TEXT:twoTone(text), VISUAL:await needVisual({ image, text }) };
  },

  async news10(lines, image){
    const label = strip(lines[0]) || "НОВИНА";
    return { LABEL:up(label), GHOST:up(label.split(" ")[0]), IMAGE:image };
  },

  async news1(lines, image){
    const text = (lines[0] || "").trim(), nick = (lines[1] || "").trim();
    if(!text) throw new InputError("❌ Додай текст цитати");
    return { TEXT:twoTone(text), TEXT_PLAIN:esc(strip(text)), AUTHOR:esc(nick),
      MODE:image ? "has-photo" : "", VISUAL:await needVisual({ image, nick }) };
  },

  async news3(lines, image){
    const text = lines.join(" ").trim();
    if(!text) throw new InputError("❌ Додай текст факту");
    const m = await A.mentioned(text), v = await needVisual({ image, text });
    return { TEXT:twoTone(text), VISUAL:v,
      TEAM_LOGO_IMG:m.team && !v.startsWith('<img class="logo"') ? `<img class="abs team" src="${A.getLogo(m.team)}">` : "" };
  },

  async news4(lines){
    const nick = (lines[0] || "").trim();
    const p = await A.findPlayer(nick);
    if(!p) throw new InputError(`❌ Гравця «${nick}» немає в base2.json`);
    return {
      TEXT:up(p.name), STAT1:up(lines[1]), STAT2:up(lines[2]), STAT3:up(lines[3]),
      LABEL:up(lines[4]), PLAYER_IMAGE:await A.playerPhoto(p), TEAM_LOGO:A.getLogo(p.team)
    };
  },

  async news6(lines){
    const [team1, team2] = splitVs(lines[0]);
    let from = 3, tournament = lines[1] || "", format = lines[2] || "bo3";
    if(/^bo\d/i.test(tournament.trim())){ format = tournament; tournament = ""; from = 2; }

    const rows = lines.slice(from).map(l=>l.toLowerCase().trim()).filter(Boolean);
    if(!rows.length) throw new InputError("❌ Додай мапи, наприклад: inferno ban navi");
    if(rows.length > 7) throw new InputError("❌ На картку вміщується до 7 мап");

    let maps = "";
    for(const line of rows){
      const [name, type, ...rest] = line.split(/\s+/);
      const img = await needMap(name);
      let cls = "decider", logo = "";
      if(type !== "decider"){
        if(type !== "ban" && type !== "pick") throw new InputError(`❌ У рядку «${line}» має бути ban, pick або decider`);
        const s = side(rest.join(" "), team1, team2, line);
        cls = type === "ban" ? "ban" : "pick" + s;
        logo = `<img class="tl" src="${A.getLogo(s === 1 ? team1 : team2)}">`;
      }
      maps += `<div class="map ${cls}"><img class="pic" src="${img}"><div class="in"></div>${logo}<div class="h nm">${up(name)}</div><div class="ty">${up(type)}</div></div>`;
    }
    return { TEAM1:up(team1), TEAM2:up(team2), TOURNAMENT:[tournament, format].map(up).filter(Boolean).join(", "), MAPS:maps };
  },

  async news7(lines, image){
    const [team1, team2] = splitVs(lines[0]);
    const format = (lines[2] || "bo3").trim().toLowerCase();
    const sc = (lines[4] || "").match(/^\s*(\d+)\s*[-:]\s*(\d+)\s*$/);
    if(!sc) throw new InputError("❌ П'ятий рядок це рахунок, наприклад: 2-0");
    const [s1, s2] = [+sc[1], +sc[2]];
    const count = format === "bo1" ? 1 : format === "bo5" ? 5 : 3;

    let maps = "";
    for(const line of lines.slice(5).map(l=>l.toLowerCase().trim()).filter(Boolean).slice(0, count)){
      const [name, score = "-", ...rest] = line.split(/\s+/);
      const img = await needMap(name), played = score !== "-";
      const win = played && rest.length ? side(rest.join(" "), team1, team2, line) : 0;
      maps += `<div class="map ${played ? (win ? "win" : "") : "off"}"><img class="pic" src="${img}"><div class="in"></div>` +
        (win ? `<img class="wl" src="${A.getLogo(win === 1 ? team1 : team2)}">` : "") +
        `<div class="anton nm">${up(name)}</div>${played ? `<div class="anton sc">${esc(score)}</div>` : ""}</div>`;
    }
    return {
      IMAGE:image, TEAM1:up(team1), TEAM2:up(team2),
      TEAM1_LOGO:A.getLogo(team1), TEAM2_LOGO:A.getLogo(team2),
      SUB:[lines[1], lines[3], format].map(up).filter(Boolean).join(", "), FORMAT_CLASS:`bo${count}`,
      SCORE1:s1, SCORE2:s2, CLASS1:s1 < s2 ? "lose" : "", CLASS2:s2 < s1 ? "lose" : "", MAPS:maps
    };
  },

  async news8(lines){
    const rows = lines.slice(1).map(l=>l.trim().toLowerCase().replace(/\s+/g," ")).filter(Boolean);
    const isSchedule = rows.some(l=>/\svs\s/.test(l));
    if(!rows.length) throw new InputError("❌ Додай хоча б один матч");
    if(rows.length > 8) throw new InputError("❌ На картку вміщується до 8 матчів");

    const cards = rows.map(line=>{
      const m = isSchedule
        ? line.match(/^(.+?) vs (.+?) (\d{1,2}:\d{2})(?: (bo\d))?$/)
        : line.match(/^(.+?) (\d+)[:\-](\d+) (.+)$/);
      if(!m) throw new InputError(`❌ Не розумію рядок «${line}».\nПриклад: ${isSchedule ? "navi vs faze 13:00 bo3" : "nrg 2:0 b8"}`);
      const [t1, t2, center, bo] = isSchedule
        ? [m[1], m[2], m[3], (m[4] || "bo3").toUpperCase()]
        : [m[1], m[4], `${m[2]}:${m[3]}`, ""];
      const x = isSchedule ? 0 : m[2] - m[3];
      const team = (t, pos, res)=>`<div class="team ${pos} ${res > 0 ? "win" : res < 0 ? "lose" : ""}"><img src="${A.getLogo(t)}"><div class="h fit">${up(t)}</div></div>`;
      return `<div class="row panel">${team(t1, "a", x)}<div class="mid"><span class="h">${center}</span>${bo ? `<b>${bo}</b>` : ""}</div>${team(t2, "b", -x)}</div>`;
    });

    return {
      DATE:new Date().toLocaleDateString("uk-UA", { day:"numeric", month:"long", timeZone:"Europe/Kyiv" }),
      TITLE:twoTone(isSchedule ? "Розклад *матчів*" : "Результати *матчів*"),
      TOURNAMENT:up(lines[0]), MATCHES:cards.join("\n"), SIZE:rows.length <= 5 ? "big" : ""
    };
  },

  async news11(lines){
    const team = (lines[1] || "").trim();
    const players = await A.teamPlayers(team);
    if(!players) throw new InputError(`❌ Команди «${team}» немає в base.json`);
    const photos = await Promise.all(players.map(A.playerPhoto));
    return {
      TEAM:up(team), TOURNAMENT:up(lines[0]), TEAM_LOGO:A.getLogo(team),
      PLAYERS:photos.map((src, i)=>A.pic(`cut p${i+1}`, src)).join("\n"),
      WORD:read("champions-word.svg")
    };
  },

  async news12(lines){
    const rows = lines.map(l=>l.trim()).filter(Boolean);
    if(rows.length < 5) throw new InputError("❌ Потрібно 2 рядки заголовка і 3 гравці: нік рейтинг");
    let cards = "";
    for(let i=0;i<3;i++){
      const [nick, rating = ""] = rows[2+i].split(/\s+/);
      const p = await A.findPlayer(nick);
      if(!p) throw new InputError(`❌ Гравця «${nick}» немає в base2.json`);
      cards += `<div class="col c${i+1}"><div class="pic"><div class="h num">${i+1}</div>${A.pic("cut", await A.playerPhoto(p))}<div class="fade"></div><img class="tl" src="${A.getLogo(p.team)}"><div class="h nick fit">${up(p.name)}</div></div><div class="rate"><span class="h">${esc(rating)}</span><b>RATING 3.0</b></div></div>`;
    }
    return { TITLE:twoTone(rows[0]), SUBTITLE:up(rows[1]), CARDS:cards };
  }
};
BUILD.news9 = BUILD.news;
BUILD.news2 = BUILD.news1;
BUILD.news5 = BUILD.news4;
BUILD.news13 = BUILD.news14 = BUILD.news15 = BUILD.news;

async function photoBase64(msg){
  const file = await bot.getFile(msg.photo[msg.photo.length - 1].file_id);
  const url = `https://api.telegram.org/file/bot${token}/${file.file_path}`;
  const { data } = await axios.get(url, { responseType:"arraybuffer", timeout:20000 });
  return `data:image/jpeg;base64,${Buffer.from(data).toString("base64")}`;
}

async function buildCard(key, lines, image = ""){
  return render(page(NEWS_TEMPLATES[key], await BUILD[key](lines, image)));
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
