// Усі картки: які є шаблони і як із рядків команди зібрати сторінку. Ними малюють і бот, і сайт.
const { render, page, esc, strip, twoTone, read } = require("./render");
const A = require("./assets");

const NEWS_TEMPLATES = {};

NEWS_TEMPLATES["news"] = "news-template.html";
NEWS_TEMPLATES["news9"] = "news9-template.html";
NEWS_TEMPLATES["news10"] = "news10-template.html";

for (let i = 1; i <= 24; i++) {
  NEWS_TEMPLATES[`news${i}`] = `news${i}-template.html`;
}

// Помилка у введених даних: текст бачить користувач
class InputError extends Error {}

// Картки, яким не потрібне фото
const NO_PHOTO = ["news4","news5","news6","news8","news11","news12","news18","news19","news20","news21"];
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

/* ---------- КАРТКИ 2.0 ---------- */
const rowsOf = (lines, from)=>lines.slice(from).map(l=>l.trim()).filter(Boolean);
// «нік значення»: значення це все після першого пробілу
const pair = (line)=>{ const m = line.match(/^(\S+)\s*(.*)$/); return [m[1], m[2].trim()]; };
async function needPlayer(nick){
  const p = await A.findPlayer(nick);
  if(!p) throw new InputError(`❌ Гравця «${nick}» немає в base2.json`);
  return p;
}
const cutOf = async (p, cls = "cut")=>A.pic(cls, await A.playerPhoto(p));
const emblem = (team)=>team && A.hasLogo(team) ? `<img class="emblem" src="${A.getLogo(team)}">` : "";
// Що стоїть за героєм: для вирізаного гравця його нік і логотип команди, для фото нічого
async function around(visual, text, nick){
  if(!/^<img class="cut"/.test(visual)) return { ghost:"", emblem:"", badge:"" };
  const p = nick && await A.findPlayer(nick) || (await A.mentioned(text)).player;
  if(!p) return { ghost:"", emblem:"", badge:"" };
  return { ghost:`<div class="ghost fit" data-w="1000">${up(p.name)}</div>`, emblem:emblem(p.team), badge:A.hasLogo(p.team) ? `<img class="badge" src="${A.getLogo(p.team)}">` : "" };
}
// Головне число факту: «18 з 18», «57%», «$100 000», «1.33». Цифри в ніках, «топ-20» і роки не рахуємо
const figure = (text)=>(text.match(/(?<![\p{L}\d.,:-])(?:\d+ (?:з|із) \d+|[$€]?\d{1,3}(?:[ \u00a0]\d{3})+|[$€]\d+(?:[.,]\d+)?|\d+[:-]\d+|(?!20\d\d(?!\d))\d+(?:[.,]\d+)?%?)(?![\p{L}\d])/u) || [""])[0];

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
  },

  async news16(lines, image, visual, hero){
    const v = await BUILD.news(lines, image, visual), a = await around(v.VISUAL, lines.join(" "), hero);
    return { ...v, BEHIND:a.ghost, BADGE:a.badge };
  },

  async news17(lines, image, visual, hero){
    const v = await BUILD.news1(lines, image, visual), nick = strip(lines[1]);
    return { ...v, BEHIND:(await around(v.VISUAL, "", nick || hero)).emblem, AUTHOR_CHIP:nick ? `<div class="chip author">${esc(nick)}</div>` : "" };
  },

  async news18(lines){
    const [nick, from, to, status] = lines.map(l=>(l || "").trim());
    if(!nick || !to) throw new InputError("❌ Потрібно: нік, звідки, куди, статус. Якщо команди немає, постав -");
    const p = await needPlayer(nick);
    const club = (t)=>!t || /^[-?]$/.test(t) ? `<div class="free num2">${t === "?" ? "?" : ""}</div><b>${t === "?" ? "Невідомо" : "Без команди"}</b>` : `<img src="${A.getLogo(t)}"><b>${up(t)}</b>`;
    return { NICK:up(p.name), VISUAL:await cutOf(p), FROM:club(from), TO:club(to), STATUS:up(status || "Перехід") };
  },

  async news19(lines){
    const [title, subtitle, unit, note] = lines.map(l=>(l || "").trim()), rows = rowsOf(lines, 4);
    if(rows.length < 3 || rows.length > 5) throw new InputError("❌ Потрібно: заголовок, підзаголовок, назва показника, примітка або -, далі від 3 до 5 рядків «нік значення»");
    const cards = await Promise.all(rows.map(async (row, i)=>{
      const [nick, value] = pair(row), p = await needPlayer(nick);
      return `<div class="one ${i ? "" : "first"}"><div class="cell"><div class="num2 pos">${i + 1}</div>${await cutOf(p)}<img class="tl" src="${A.getLogo(p.team)}"><div class="h nick fit">${up(p.name)}</div></div><div class="white"><span class="num2">${esc(value)}</span><b>${esc(unit)}</b></div></div>`;
    }));
    const few = rows.length === 3;
    return { TITLE:twoTone(title), SUBTITLE:up(subtitle), NOTE:note === "-" ? "" : esc(note), CARDS:cards.join(""), SIZES:`--ph:${few ? 640 : 560}px;--nf:${few ? 40 : 29}px;--vf:${few ? 88 : 72}px` };
  },

  async news20(lines){
    const name = (lines[0] || "").trim(), rows = rowsOf(lines, 2);
    if(!name || rows.length < 2 || rows.length > 6) throw new InputError("❌ Потрібно: гравець або команда, підзаголовок, далі від 2 до 6 рядків «число підпис»");
    const boxes = rows.map(r=>{ const [n, label] = pair(r); return `<div class="box"><span class="num2 fit" data-w="230">${esc(n)}</span><b>${esc(label)}</b></div>`; }).join("");
    const p = await A.findPlayer(name), shared = { SUBTITLE:up(lines[1]), BOXES:boxes };
    if(p) return { ...shared, MODE:"solo", TITLE:`<span class="w">${up(p.name)}</span>`, TITLE_W:960, VISUAL:emblem(p.team) + await cutOf(p) };
    const five = await A.teamPlayers(name);
    if(!five) throw new InputError(`❌ «${name}» немає ні серед гравців, ні серед команд`);
    const shots = await Promise.all(five.map(x=>A.playerPhoto(x))), place = [[540, 14, 640, 5], [340, 44, 560, 4], [740, 44, 560, 4], [150, 70, 520, 3], [930, 70, 520, 3]];
    return { ...shared, MODE:"team", TITLE:`<span class="w">${up(name)}</span>`, TITLE_W:680,
      VISUAL:`<div class="abs cell five">${shots.map((src, i)=>src ? `<img class="cut" style="left:${place[i][0] - 60}px;--t:${place[i][1]}px;--s:${place[i][2]}px;z-index:${place[i][3]}" src="${src}">` : "").join("")}</div><img class="abs badge" src="${A.getLogo(name)}">` };
  },

  async news21(lines){
    const rows = rowsOf(lines, 2);
    if(rows.length < 2 || rows.length > 8) throw new InputError("❌ Потрібно: заголовок, підзаголовок, далі від 2 до 8 ніків");
    const cols = rows.length <= 4 ? rows.length === 4 ? 2 : rows.length : rows.length <= 6 ? 3 : 4;
    const cards = await Promise.all(rows.map(async row=>{
      const [nick, label] = pair(row), p = await needPlayer(nick);
      return `<div class="one"><div class="cell">${emblem(p.team)}${await cutOf(p)}</div><div class="white"><span class="fit" data-w="${Math.floor(960 / cols) - 40}">${up(label || p.name)}</span></div></div>`;
    }));
    return { TITLE:twoTone(lines[0]), SUBTITLE:up(lines[1]), CARDS:cards.join(""), SIZES:`--n:${cols};--more:${rows.length <= 3 ? 420 : 170}px` };
  },

  async news22(lines, image){
    const hero = (lines[1] || "").trim(), rows = rowsOf(lines, 2);
    if(!lines[0]?.trim() || rows.length < 3 || rows.length > 10) throw new InputError("❌ Потрібно: заголовок, гравець або ?, далі від 3 до 10 рядків «рік або місце, пробіл, назва»");
    const secret = !hero || hero === "?" || hero === "-";
    const v = image ? A.pic("photo", image) : secret ? `<div class="abs num2 mark"><span class="w">?</span></div>` : await cutOf(await needPlayer(hero));
    return { TITLE:twoTone(lines[0]), VISUAL:v, ROWS:rows.map(r=>{ const [a, b] = pair(r); return `<div class="line ${A.norm(b) && A.norm(b) === A.norm(hero) ? "last" : ""}"><div>${esc(a)}</div><div class="white"><span class="fit" data-w="310">${esc(b)}</span></div></div>`; }).join("") };
  },

  async news23(lines, image){
    const hero = (lines[1] || "").trim(), rows = rowsOf(lines, 2);
    if(!lines[0]?.trim() || rows.length < 2 || rows.length > 5) throw new InputError("❌ Потрібно: дата, герой, далі від 2 до 5 коротких новин");
    return { DATE:up(lines[0]), VISUAL:await needVisual({ image, hero }), ROWS:rows.map((r, i)=>`<div class="line"><span class="num2">${i + 1}</span><p>${twoTone(r)}</p></div>`).join("") };
  },

  async news24(lines, image, visual, hero){
    // один рядок: число беремо з самого тексту
    const one = lines.length < 2 || !lines[1].trim(), text = (one ? lines[0] || "" : lines.slice(1).join(" ")).trim();
    if(!text) throw new InputError("❌ Додай текст факту");
    const number = one ? figure(strip(text)) || "Факт" : lines[0].trim();
    const v = visual || await needVisual({ image, text });
    return { NUMBER:esc(number), TEXT:twoTone(text), VISUAL:v, BEHIND:(await around(v, text, hero)).emblem };
  }
};
BUILD.news9 = BUILD.news;
BUILD.news2 = BUILD.news1;
BUILD.news5 = BUILD.news4;
BUILD.news13 = BUILD.news14 = BUILD.news15 = BUILD.news;

// extra: { visual, credit } — готова картинка й підпис автора фото
async function buildCard(key, lines, image = "", extra = {}){
  const vars = await BUILD[key](lines, image, extra.visual, extra.hero);
  return render(page(NEWS_TEMPLATES[key], { ...vars, CREDIT:extra.credit || "" }));
}

/* Картки для редактора на сайті. kind: які поля показати.
   news: рубрика й заголовок, fact: заголовок, quote: цитата й автор, frame: рубрика й фото, lines: рядки, як у команді бота */
const FORMS = {
  news16:{ name:"Новина 2.0", kind:"news" },
  news17:{ name:"Цитата 2.0", kind:"quote" },
  news24:{ name:"Факт 2.0: велике число", kind:"fact", example:"18 з 18\nmolodoy зіграв 18 великих турнірів за рік і *на всіх вийшов у плюс за K/D*" },
  news18:{ name:"Перехід гравця", kind:"lines", hint:"Нік, звідки, куди, статус. Без команди постав «-», якщо невідомо «?».", example:"HUASOPEEK\n9z\nlegacy\nОфіційно" },
  news20:{ name:"Статистика гравця або команди", kind:"lines", hint:"Гравець або команда, підзаголовок, далі від 2 до 6 рядків «число підпис».",
    example:"latto\n17 місце в топ-20 HLTV 2026\n1.15 Rating 3.0\n0.73 KPR\n78.0 ADR\n75.3% KAST" },
  news19:{ name:"Топ-3, 4 або 5 гравців", kind:"lines", hint:"Заголовок, підзаголовок, назва показника, примітка або «-», далі від 3 до 5 рядків «нік число».",
    example:"ТОП-5 *за атаку*\nРейтинг гравців на T-side у 2026 році\nRating 3.0\nСтатистика: HLTV\ndonk 1.33\nZywOo 1.32\nm0NESY 1.20\nmolodoy 1.17\nKSCERATO 1.16" },
  news21:{ name:"Голосування: від 2 до 8 гравців", kind:"lines", hint:"Заголовок, підзаголовок, далі ніки по одному в рядку. Свій підпис можна дописати після ніка.",
    example:"СНАЙПЕР *РОКУ*\nХто найкращий? Голосуй у коментарях\nmolodoy\nZywOo\nm0NESY\nsh1ro\nw0nderful\ntorzsi" },
  news22:{ name:"Список за роками або місцями", kind:"lines", hint:"Заголовок, гравець або «?», далі від 3 до 10 рядків «2025 torzsi».",
    example:"17 місце HLTV *за останні роки*\nlatto\n2022 frozen\n2023 Magisk\n2024 Jimpphat\n2025 torzsi\n2026 latto" },
  news23:{ name:"Дайджест новин", kind:"lines", hint:"Дата, гравець або команда на картці, далі від 2 до 5 коротких новин.",
    example:"26 грудня\nlatto\nlatto вперше у топ-20 HLTV: *17 місце*\nSpirit *прощаються із zont1x*\nHUASOPEEK офіційно *перейшов до Legacy*" },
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
