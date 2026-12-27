// Усі картки: які є шаблони і як із рядків команди зібрати сторінку. Ними малюють і бот, і сайт.
const { render, page, esc, strip, twoTone, read } = require("./render");
const A = require("./assets");

const NEWS_TEMPLATES = {};

NEWS_TEMPLATES["news"] = "news-template.html";
NEWS_TEMPLATES["news9"] = "news9-template.html";
NEWS_TEMPLATES["news10"] = "news10-template.html";

for (let i = 1; i <= 15; i++) {
  NEWS_TEMPLATES[`news${i}`] = `news${i}-template.html`;
}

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

  // visual: готова картинка для сайту й автопостингу; без неї шукаємо в тексті
  async news(lines, image, visual){
    let label = (lines[0] || "").trim(), text = (lines[1] || "").trim();
    if(!text){ text = label; label = "НОВИНА"; }
    if(!text) throw new InputError("❌ Додай текст новини");
    return { LABEL:up(strip(label)), TEXT:twoTone(text), VISUAL:visual || await needVisual({ image, text }) };
  },

  async news10(lines, image){
    const label = strip(lines[0]) || "НОВИНА";
    return { LABEL:up(label), GHOST:up(label.split(" ")[0]), IMAGE:image };
  },

  async news1(lines, image, visual){
    const text = (lines[0] || "").trim(), nick = (lines[1] || "").trim();
    if(!text) throw new InputError("❌ Додай текст цитати");
    return { TEXT:twoTone(text), TEXT_PLAIN:esc(strip(text)), AUTHOR:esc(nick),
      MODE:image || /class="photo"/.test(visual) ? "has-photo" : "", VISUAL:visual || await needVisual({ image, nick }) };
  },

  async news3(lines, image, visual){
    const text = lines.join(" ").trim();
    if(!text) throw new InputError("❌ Додай текст факту");
    const m = await A.mentioned(text), v = visual || await needVisual({ image, text });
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

// extra: { visual, credit } — готова картинка й підпис автора фото
async function buildCard(key, lines, image = "", extra = {}){
  const vars = await BUILD[key](lines, image, extra.visual);
  return render(page(NEWS_TEMPLATES[key], { ...vars, CREDIT:extra.credit || "" }));
}

/* Картки для редактора на сайті. kind: які поля показати.
   news: рубрика й заголовок, fact: заголовок, quote: цитата й автор, frame: рубрика й фото, lines: рядки, як у команді бота */
const FORMS = {
  news9:{ name:"Новина: текст зверху", kind:"news" },
  news:{ name:"Новина: текст ліворуч", kind:"news" },
  news3:{ name:"Факт", kind:"fact" },
  news1:{ name:"Цитата по центру", kind:"quote" },
  news2:{ name:"Цитата збоку", kind:"quote" },
  news10:{ name:"Фото в рамці", kind:"frame", photo:true },
  news7:{ name:"Результат матчу", kind:"lines", photo:true, hint:"Команди, турнір, формат, стадія, рахунок, далі мапи. Потрібне фото.",
    example:"aurora vs furia\nblast\nbo3\nround 2\n2-0\ndust2 16:14 aurora\ninferno 13:6 aurora\noverpass -" },
  news8:{ name:"Розклад або результати", kind:"lines", hint:"Турнір, далі до 8 матчів: «navi vs faze 13:00 bo3» або «nrg 2:0 b8».",
    example:"BLAST Open Lisbon\nnavi vs faze 13:00 bo3\nfaze vs tyloo 15:30 bo3" },
  news6:{ name:"Вето мап", kind:"lines", hint:"Команди, турнір, формат, далі до 7 мап: ban, pick або decider.",
    example:"navi vs falcons\nblast\nbo3\ninferno ban navi\noverpass ban falcons\nanubis pick navi\nmirage pick falcons\nnuke ban navi\ndust2 ban falcons\nancient decider" },
  news4:{ name:"MVP: гравець ліворуч", kind:"lines", hint:"Нікнейм, рейтинг, K-D, ADR, підпис за бажанням.", example:"ropz\n1.42\n+18\n88.4" },
  news5:{ name:"MVP: гравець праворуч", kind:"lines", hint:"Нікнейм, рейтинг, K-D, ADR, підпис за бажанням.", example:"ropz\n1.42\n+18\n88.4" },
  news12:{ name:"Топ-3 MVP", kind:"lines", hint:"Два рядки заголовка, далі три рядки «нік рейтинг».", example:"ТОП-3 ПРЕТЕНДЕНТИ\nНА ЗВАННЯ МВП\nzywoo 1.50\nflamez 1.49\nropz 1.33" },
  news11:{ name:"Чемпіони", kind:"lines", hint:"Турнір, далі команда.", example:"ESL PRO LEAGUE\nnavi" }
};

module.exports = { InputError, NO_PHOTO, NEED_PHOTO, BUILD, FORMS, buildCard };
