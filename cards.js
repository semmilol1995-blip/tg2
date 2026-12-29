// Усі картки: які є шаблони і як із рядків команди зібрати сторінку. Ними малюють і бот, і сайт.
const { render, page, esc, strip, twoTone, read } = require("./render");
const A = require("./assets");
const O = require("./own");

// Помилка у введених даних: текст бачить користувач
class InputError extends Error {}

// Картки, яким не потрібне фото
const NO_PHOTO = ["news4","news6","news8","news11","news18","news19","news20","news21","news25","news26"];
// Картки, де фото обов'язкове. Решта можуть узяти гравця з бази
const NEED_PHOTO = ["news10"];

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

const today = ()=>new Date().toLocaleDateString("uk-UA", { day:"numeric", month:"long", timeZone:"Europe/Kyiv" });
// Перший рядок розкладу: «турнір, стадія | 28.12». Без дати на картці сьогоднішній день
function dated(line){
  const m = String(line || "").match(/^(.*?)\s*\|\s*(\d{1,2})\.(\d{1,2})\s*$/);
  return m ? { cup:m[1], date:new Date(Date.UTC(2024, m[3] - 1, m[2])).toLocaleDateString("uk-UA", { day:"numeric", month:"long", timeZone:"UTC" }) } : { cup:String(line || ""), date:today() };
}
const ONE_MATCH = /^(.+?) vs (.+?) (\d{1,2}:\d{2})(?: (bo\d))?$/;   // матч у розкладі

/* ---------- КАРТКИ 2.0 ---------- */
const rowsOf = (lines, from)=>lines.slice(from).map(l=>l.trim()).filter(Boolean);
// «нік значення»: значення це все після першого пробілу. Якщо в першій частині є пробіл: «18 з 18 | турнірів»
const pair = (line)=>{ const m = line.match(/^(.+?)\s*\|\s*(.*)$/) || line.match(/^(\S+)\s*(.*)$/); return [m[1], m[2].trim()]; };
async function needPlayer(nick){
  const p = await A.findPlayer(nick);
  if(!p) throw new InputError(`❌ Гравця «${nick}» немає в базі. Додайте його на сайті, вкладка «Гравці»`);
  return p;
}
const cutOf = async (p, cls = "cut")=>A.pic(cls, await A.playerPhoto(p));
async function heroOf(team){
  for(const p of await A.teamPlayers(team) || []){ const cut = await cutOf(p); if(cut) return cut; }
  return "";
}
const emblem = (team)=>team && A.hasLogo(team) ? `<img class="emblem" src="${A.getLogo(team)}">` : "";
// Що стоїть за героєм: для вирізаного гравця його нік і логотип команди, для фото нічого
async function around(visual, text, nick){
  if(!/^<img class="cut"/.test(visual)) return { ghost:"", emblem:"", badge:"" };
  const p = nick && await A.findPlayer(nick) || (await A.mentioned(text)).player;
  if(!p) return { ghost:"", emblem:"", badge:"" };
  return { ghost:`<div class="ghost fit" data-w="1000">${up(p.name)}</div>`, emblem:emblem(p.team), badge:A.hasLogo(p.team) ? `<img class="badge" src="${A.getLogo(p.team)}">` : "" };
}

// Панель вето вузька: яку частину фото мапи (у відсотках зліва) показати, щоб мапу було впізнати
const FOCUS = { ancient:54, anubis:60, cache:28, dust2:58, inferno:40, mirage:59, nuke:41, overpass:50, train:56, vertigo:48 };

// Команда на картці: коротка назва повністю, довга тегом
const club = (team)=>up(A.tag(team));
// Довга назва команди у два рядки приблизно однакової довжини
function twoLines(name){
  const n = String(name).trim(), at = [...n.matchAll(/\s+/g)].map(m=>m.index).sort((a, b)=>Math.abs(a - n.length / 2) - Math.abs(b - n.length / 2))[0];
  return at && n.length > 8 ? `${up(n.slice(0, at))}<br>${up(n.slice(at))}` : up(n);
}

const BUILD = {

  async news10(lines, image){
    const label = strip(lines[0]) || "НОВИНА";
    const word = label.split(" ")[0];
    return { GHOST:up(word), CHIP:word === label ? "" : `<div class="abs chip">${up(label)}</div>`, IMAGE:image };
  },

  async news4(lines){
    const nick = (lines[0] || "").trim();
    const p = await A.findPlayer(nick);
    if(!p) throw new InputError(`❌ Гравця «${nick}» немає в базі. Додайте його на сайті, вкладка «Гравці»`);
    return {
      TEXT:up(p.name), STAT1:up(lines[1]), STAT2:up(lines[2]), STAT3:up(lines[3]),
      LABEL:up(lines[4]) || "Гравець матчу", VISUAL:await cutOf(p), TEAM_LOGO:A.getLogo(p.team)
    };
  },

  async news6(lines){
    const [team1, team2] = splitVs(lines[0]);
    let from = 3, tournament = lines[1] || "", format = lines[2] || "bo3";
    if(/^bo\d/i.test(tournament.trim())){ format = tournament; tournament = ""; from = 2; }

    const rows = lines.slice(from).map(l=>l.toLowerCase().trim()).filter(Boolean);
    if(!rows.length) throw new InputError("❌ Додай мапи, наприклад: inferno ban navi");
    if(rows.length > 9) throw new InputError("❌ На картку вміщується до 9 мап");

    let maps = "";
    for(const line of rows){
      const [name, type, ...rest] = line.split(/\s+/);
      const img = await needMap(name);
      let cls = "decider", logo = "";
      if(type !== "decider"){
        if(type !== "ban" && type !== "pick") throw new InputError(`❌ У рядку «${line}» має бути ban, pick або decider`);
        const s = side(rest.join(" "), team1, team2, line);
        cls = type;
        logo = `<img class="tl" src="${A.getLogo(s === 1 ? team1 : team2)}">`;
      }
      maps += `<div class="map ${cls}"><img class="pic" style="--x:${FOCUS[A.norm(name)] ?? 50}%" src="${img}"><div class="in"></div>${logo}<div class="oswald nm fit">${up(name)}</div><div class="ty">${up(type)}</div></div>`;
    }
    // відомі довгі назви скорочуємо; якщо команди немає в списку й рядок задовгий, назви стають у два
    const [tag1, tag2] = [A.tag(team1), A.tag(team2)], long = tag1.length + tag2.length > 17 && /\s/.test(tag1 + tag2), name = long ? twoLines : up;
    return { TEAM1:name(tag1), TEAM2:name(tag2), LONG:long ? "long" : "", LOGO1:A.getLogo(team1), LOGO2:A.getLogo(team2), TOURNAMENT:[tournament, format].map(up).filter(Boolean).join(", "), MAPS:maps };
  },

  async news7(lines, image){
    const [team1, team2] = splitVs(lines[0]);
    const format = (lines[2] || "bo3").trim().toLowerCase();
    const sc = (lines[4] || "").match(/^\s*(\d+)\s*[-:]\s*(\d+)\s*$/);
    if(!sc) throw new InputError("❌ П'ятий рядок це рахунок, наприклад: 2-0");
    let [s1, s2] = [+sc[1], +sc[2]];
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
    // bo1: замість «1:0» показуємо рахунок самої мапи, більше число в переможця
    const only = count === 1 && (lines.slice(5).find(l=>l.trim()) || "").match(/\s(\d+)[:-](\d+)(?=\s|$)/);
    if(only && s1 + s2 === 1){
      const [lo, hi] = [+only[1], +only[2]].sort((a, b)=>a - b);
      [s1, s2] = s1 > s2 ? [hi, lo] : [lo, hi];
    }
    // Герой картки: перший гравець команди, чиє фото є в базі. Зі своїм фото гравців не ставимо
    const [hero1, hero2] = image ? ["", ""] : await Promise.all([team1, team2].map(heroOf)), first = s1 >= s2;
    return {
      PHOTO:A.pic("photo", image), HERO1:hero1, HERO2:hero2, HEROW:first ? hero1 : hero2, EMBLEM1:emblem(team1), EMBLEM2:emblem(team2),
      GHOST:image ? "" : `<div class="ghost fit" data-w="1000">${club(first ? team1 : team2)}</div>`, TEAM1:club(team1), TEAM2:club(team2),
      TEAM1_LOGO:A.getLogo(team1), TEAM2_LOGO:A.getLogo(team2),
      SUB:[lines[1], lines[3], format].map(up).filter(Boolean).join(", "), FORMAT_CLASS:`bo${count}`,
      SCORE1:s1, SCORE2:s2, CLASS1:s1 < s2 ? "lose" : "", CLASS2:s2 < s1 ? "lose" : "", MAPS:maps
    };
  },

  async news8([first, ...others]){
    const { cup:head, date:DATE } = dated(first), lines = [head, ...others];
    const rows = lines.slice(1).map(l=>l.trim().toLowerCase().replace(/\s+/g," ")).filter(Boolean);
    const isSchedule = rows.some(l=>/\svs\s/.test(l));
    if(!rows.length) throw new InputError("❌ Додай хоча б один матч");
    if(rows.length > 12) throw new InputError("❌ На картку вміщується до 12 матчів");

    const cards = rows.map(line=>{
      const m = isSchedule
        ? line.match(ONE_MATCH)
        : line.match(/^(.+?) (\d+)[:\-](\d+) (.+)$/);
      if(!m) throw new InputError(`❌ Не розумію рядок «${line}».\nПриклад: ${isSchedule ? "navi vs faze 13:00 bo3" : "nrg 2:0 b8"}`);
      const [t1, t2, center, bo] = isSchedule
        ? [m[1], m[2], m[3], (m[4] || "bo3").toUpperCase()]
        : [m[1], m[4], `${m[2]}:${m[3]}`, ""];
      const x = isSchedule ? 0 : m[2] - m[3];
      const team = (t, pos, res)=>`<div class="team ${pos} ${res > 0 ? "win" : res < 0 ? "lose" : ""}"><img src="${A.getLogo(t)}"><div class="h ${rows.length > 5 ? "fit" : `fitbox" data-h="84" data-min="16`}">${club(t)}</div></div>`;
      return `<div class="row panel">${team(t1, "a", x)}<div class="mid">${center}</div>${bo ? `<div class="bo">${bo}</div>` : ""}${team(t2, "b", -x)}</div>`;
    });

    // один або два матчі: афіша з гравцями. Перший рядок «турнір, стадія»: стадія стає заголовком
    if(isSchedule && rows.length <= 2){
      const list = rows.map(l=>l.match(ONE_MATCH)), bo = list.map(m=>(m[4] || "bo3").toUpperCase());
      const same = bo.every(b=>b === bo[0]), [, cup, stage = ""] = lines[0].match(/^(.+?)(?:\s*,\s*(.+))?$/) || [, ""];
      const shows = await Promise.all(list.map(async (m, i)=>{
        const [h1, h2] = await Promise.all([m[1], m[2]].map(heroOf)), both = h1 && h2;   // лише пара: один гравець проти логотипа виглядає криво
        const crest = (t)=>`<div class="club"><img src="${A.getLogo(t)}"><div class="h fitbox" data-h="${rows.length === 1 ? (both ? 76 : 108) : 62}" data-min="16">${club(t)}</div></div>`;
        return `<div class="show ${both ? "duel" : "logos"}"><div class="cell"></div>${both ? `<div class="hero l">${h1}</div><div class="hero r">${h2}</div>` : ""}` +
          `<div class="clubs">${crest(m[1])}<i class="num2">VS</i>${crest(m[2])}</div><div class="when"><b class="num2">${m[3]}</b>${same ? "" : `<span>${bo[i]}</span>`}</div></div>`;
      }));
      return { DATE:DATE + (same ? ` | ${bo[0]}` : ""), TITLE:`<span class="w">${up(stage || cup)}</span>`, TOURNAMENT:stage ? up(cup) : "", MATCHES:shows.join("\n"), SIZE:rows.length === 1 ? "poster one" : "poster" };
    }

    return {
      DATE, TITLE:twoTone(isSchedule ? "Розклад *матчів*" : "Результати *матчів*"),
      TOURNAMENT:up(lines[0]), MATCHES:cards.join("\n"), SIZE:(isSchedule ? "sched " : "") + (rows.length <= 2 ? "big few" : rows.length <= 5 ? "big" : rows.length > 8 ? "x12" : "")
    };
  },

  // Афіша на один матч. Рядки ті самі, що в розкладі: «турнір, стадія» і «navi vs faze 13:00 bo3»
  async news25([first, ...others]){
    const { cup:head, date } = dated(first), lines = [head, ...others];
    const [, cup, stage = ""] = String(lines[0] || "").match(/^(.+?)(?:\s*,\s*(.+))?$/) || [];
    const m = String(lines[1] || "").trim().toLowerCase().replace(/\s+/g, " ").match(ONE_MATCH);
    if(!cup || !m) throw new InputError("❌ Потрібно два рядки: турнір, стадія; далі матч.\nПриклад: navi vs faze 13:00 bo3");
    const [hero1, hero2] = await Promise.all([m[1], m[2]].map(heroOf)), both = hero1 && hero2;
    return {
      CUP:up(cup), STAGE:up(stage), TIME:m[3], DAY:up(date), FORMAT:up(m[4] || "bo3"), TEAM1:club(m[1]), TEAM2:club(m[2]), LOGO1:A.getLogo(m[1]), LOGO2:A.getLogo(m[2]),
      HERO:hero1 || hero2, SOLO:hero1 || hero2 ? "solo" : "nosolo",
      HERO1:both ? hero1 : "", HERO2:both ? hero2 : "", WITH:both ? "faces" : "nofaces"   // віч-на-віч: або обидва портрети, або обидва логотипи
    };
  },

  async news11(lines){
    const team = (lines[1] || "").trim();
    const players = await A.teamPlayers(team);
    if(!players) throw new InputError(`❌ Команди «${team}» немає в base.json`);
    const photos = await Promise.all(players.map(A.playerPhoto));
    return {
      TEAM:club(team), TOURNAMENT:up(lines[0]), TEAM_LOGO:A.getLogo(team),
      PLAYERS:photos.map((src, i)=>A.pic(`cut p${i+1}`, src)).join("\n"),
      WORD:read("champions-word.svg")
    };
  },

  // visual: готова картинка для сайту й автопостингу; без неї шукаємо в тексті
  async news16(lines, image, visual, hero){
    let label = (lines[0] || "").trim(), text = (lines[1] || "").trim();
    if(!text){ text = label; label = "НОВИНА"; }
    if(!text) throw new InputError("❌ Додай текст новини");
    const v = visual || await needVisual({ image, text }), a = await around(v, lines.join(" "), hero);
    return { LABEL:up(strip(label)), TEXT:twoTone(text), VISUAL:v, BEHIND:a.ghost.replace('data-w="1000"', 'data-w="880"'), BADGE:a.badge };
  },

  async news17(lines, image, visual, hero){
    const text = (lines[0] || "").trim(), nick = strip(lines[1]);
    if(!text) throw new InputError("❌ Додай текст цитати");
    const v = visual || await needVisual({ image, nick });
    return { TEXT:twoTone(text), VISUAL:v,
      BEHIND:(await around(v, "", nick || hero)).emblem, AUTHOR_CHIP:nick ? `<div class="chip author">${esc(nick)}</div>` : "" };
  },

  async news18(lines){
    const [nick, from, to, status] = lines.map(l=>(l || "").trim());
    if(!nick || !to) throw new InputError("❌ Потрібно: нік, звідки, куди, статус. Якщо команди немає, постав -");
    const p = await needPlayer(nick);
    const crest = (t)=>!t || /^[-?]$/.test(t) ? `<div class="free num2">${t === "?" ? "?" : ""}</div><b>${t === "?" ? "Невідомо" : "Без команди"}</b>` : `<img src="${A.getLogo(t)}"><b>${club(t)}</b>`;
    return { NICK:up(p.name), VISUAL:await cutOf(p), FROM:crest(from), TO:crest(to), STATUS:up(!status || /^перехід$/i.test(status) ? "Трансфер" : status) };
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
    const p = await A.findPlayer(name);
    const boxes = rows.map(r=>{ const [n, label] = pair(r); return `<div class="box"><span class="num2 fit" data-w="230">${esc(n)}</span><b class="fit" data-w="${p ? 214 : rows.length === 4 ? 370 : 236}">${esc(label)}</b></div>`; }).join("");
    const shared = { SUBTITLE:up(lines[1]), BOXES:boxes, COUNT:rows.length, COLS:rows.length === 4 ? 2 : Math.min(rows.length, 3) };
    if(p) return { ...shared, MODE:"solo", SIZES:"", TITLE:`<span class="w">${up(p.name)}</span>`, TITLE_W:960, VISUAL:emblem(p.team) + await cutOf(p) };
    const five = await A.teamPlayers(name) || [];
    if(!five.length && !A.hasLogo(name)) throw new InputError(`❌ «${name}» немає ні серед гравців, ні серед команд`);
    const shots = await Promise.all(five.map(x=>A.playerPhoto(x))), place = [[540, -30, 720, 5], [338, -8, 640, 4], [742, -8, 640, 4], [150, 12, 590, 3], [930, 12, 590, 3]], small = rows.length > 3;
    return { ...shared, MODE:"team", SUBTITLE:up(String(lines[1] || "").replace(/^статистика\s+/i, "")), TITLE:`<span class="w">Статистика </span><img src="${A.getLogo(name)}"><span class="p"> ${club(name)}</span>`, TITLE_W:960,
      SIZES:small ? "--f:88px" : "--f:150px",
      VISUAL:`<div class="abs cell five">${shots.some(Boolean) ? emblem(name) : `<img class="crest" src="${A.getLogo(name)}">`}${shots.map((src, i)=>src ? `<img class="cut" style="left:${place[i][0] - 60}px;--t:${place[i][1]}px;--s:${place[i][2]}px;z-index:${place[i][3]}" src="${src}">` : "").join("")}</div>` };
  },

  async news21(lines){
    const rows = rowsOf(lines, 2);
    if(rows.length < 2 || rows.length > 8) throw new InputError("❌ Потрібно: заголовок, підзаголовок, далі від 2 до 8 ніків");
    const cols = rows.length <= 4 ? rows.length === 4 ? 2 : rows.length : rows.length <= 6 ? 3 : 4;
    const cards = await Promise.all(rows.map(async row=>{
      const [nick, label] = pair(row), p = await needPlayer(nick);
      return `<div class="one"><div class="cell">${emblem(p.team)}${await cutOf(p)}</div><div class="white"><span class="fit" data-w="${Math.floor(960 / cols) - 40}">${up(label || p.name)}</span></div></div>`;
    }));
    return { TITLE:twoTone(lines[0]), SUBTITLE:up(lines[1]), CARDS:cards.join(""), SIZES:`--n:${cols};--more:${rows.length <= 3 ? 420 : 170}px;--h:${rows.length <= 3 ? 680 : 312}px` };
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
    return { DATE:up(lines[0]), VISUAL:await needVisual({ image, hero }), ROWS:rows.map((r, i)=>`<div class="line"><span class="num2">${i + 1}</span><p class="fitbox" data-h="${[0, 0, 120, 102, 104, 82][rows.length]}">${twoTone(r)}</p></div>`).join(""), COUNT:rows.length };
  },

  async news24(lines, image, visual, hero){
    const text = lines.join(" ").trim();
    if(!text) throw new InputError("❌ Додай текст факту");
    const v = visual || await needVisual({ image, text });
    return { TEXT:twoTone(text), VISUAL:v, BEHIND:(await around(v, text, hero)).emblem };
  }
};

BUILD.own = (lines)=>O.build(lines[0]).catch(e=>{ throw e instanceof O.SpecError ? new InputError("❌ Картка не склалася: " + e.message) : e; });
BUILD.news26 = BUILD.news8;       // результати дня: той самий шаблон, що й розклад

// Старі картки, які замінили нові. Їхні команди й збережені чернетки працюють далі
const REPLACED = { news:"news16", news9:"news16", news13:"news16", news14:"news16", news15:"news16", news1:"news17", news2:"news17", news3:"news24", news5:"news4", news12:"news19" };
function modern(key, lines){
  // розклад на один матч це афіша
  if(key === "news8"){
    const [cup, ...rows] = lines, all = rows.filter(l=>l.trim());
    if(all.length === 1 && /\svs\s/i.test(all[0])) return { key:"news25", lines:[cup, all[0]] };
  }
  if(!Object.hasOwn(REPLACED, key)) return { key, lines };
  const rows = lines.map(l=>l.trim()).filter(Boolean);
  if(key === "news12") lines = [rows[0] || "", rows[1] || "", "Rating 3.0", "-", ...rows.slice(2, 5)];   // у топі додались назва показника й примітка
  return { key:REPLACED[key], lines };
}

// look: номер дизайну, 1 це основний файл
// extra: { visual, credit } — готова картинка й підпис автора фото
async function buildCard(key, lines, image = "", extra = {}){
  const vars = await BUILD[key](lines, image, extra.visual, extra.hero);
  return render(page(`${key === "news26" ? "news8" : key}${extra.look > 1 ? "-" + extra.look : ""}-template.html`, { ...vars, CREDIT:extra.credit || "" }), extra.later);
}

// Картки, де дизайн не чергується: бот радить його за змістом, а власник може змінити в редакторі
const ADVISE = {
  // фінал або немає портретів обох команд: «Матч дня», інакше «Два портрети»
  async news25(lines){
    const stage = String(lines[0] || "").split(",").slice(1).join(","), m = String(lines[1] || "").trim().toLowerCase().replace(/\s+/g, " ").match(ONE_MATCH);
    if(!m || /(^|\s)((гранд|grand)[- ]?)?(фінал|final)(?!\p{L})/iu.test(stage)) return 1;
    const heroes = await Promise.all([m[1], m[2]].map(heroOf));
    return heroes.every(Boolean) ? 2 : 1;
  }
};

/* Картки для редактора на сайті й прикладів у боті.
   kind: які поля показати. news: рубрика й заголовок, fact: заголовок, quote: цитата й автор, frame: рубрика й фото, lines: свої поля
   looks: назви дизайнів, файли newsN-template.html, newsN-2-template.html і далі; бот чергує їх сам, крім тих, що в ADVISE
   group: розділ плиток, fields і rows: поля картки lines по порядку рядків, auto: заголовок поста, якщо власник не написав свій */
const GROUPS = { news:"Новини", schedule:"Розклад", result:"Результати", veto:"Вето", stats:"Гравці й топи" };
const F = (label, type = "text", more = {})=>({ label, type, ...more });
const FORMAT = F("Формат", "text", { def:"bo3" }), PLAYER = F("Гравець", "player");
const FORMS = {
  news16:{ name:"Новина", group:"news", kind:"news", looks:["Велике слово", "Білий зріз", "Заголовок зверху", "Біла плашка"], example:"ОФІЦІЙНО\nSpirit *прощаються із zont1x*" },
  news17:{ name:"Цитата", group:"news", kind:"quote", looks:["Темна", "Світла", "Портрет", "Плакат"], example:"Ми так і не показали *своє справжнє обличчя*\napEX" },
  news24:{ name:"Факт", group:"news", kind:"fact", looks:["Текст унизу", "Велике слово", "Табло", "Слово збоку"], example:"molodoy зіграв 18 великих турнірів за рік і *на всіх вийшов у плюс за K/D*" },
  news18:{ name:"Трансфер", group:"news", kind:"lines", auto:"{0}: {1} → {2}", hint:"Якщо гравець без команди, постав «-», а якщо команда невідома, «?».", example:"HUASOPEEK\n9z\nlegacy\nОфіційно",
    fields:[PLAYER, F("Звідки", "team"), F("Куди", "team"), F("Статус", "text", { def:"Офіційно", list:["Офіційно", "Чутки", "Оренда", "Трансфер"] })] },
  news23:{ name:"Дайджест", group:"news", kind:"lines", auto:"Дайджест новин, {0}", hint:"*Слова в зірочках* стануть фіолетовими.",
    example:"26 грудня\nlatto\nlatto вперше у топ-20 HLTV: *17 місце*\nSpirit *прощаються із zont1x*\nHUASOPEEK офіційно *перейшов до Legacy*",
    fields:[F("Дата", "date"), F("Хто на картці", "hero")], rows:{ label:"Новини", cols:["Коротка новина"], min:2, max:5 } },
  news10:{ name:"Фото в рамці", group:"news", kind:"frame", photo:true, example:"ОНОВЛЕННЯ" },
  news20:{ name:"Статистика", group:"stats", kind:"lines", auto:"{0}: {1}", example:"latto\n17 місце в топ-20 HLTV 2026\n1.15 Rating 3.0\n0.73 KPR\n78.0 ADR\n75.3% KAST",
    fields:[F("Гравець або команда", "hero"), F("За який час", "text", { opt:true })], rows:{ label:"Показники", cols:["Число", "Підпис"], min:2, max:6 } },
  news4:{ name:"MVP", group:"stats", kind:"lines", auto:"MVP: {0}", example:"ropz\n1.42\n+18\n88.4", fields:[PLAYER, F("Рейтинг"), F("K-D"), F("ADR"), F("Підпис", "text", { opt:true })] },
  news19:{ name:"Топ-3, 4, 5", group:"stats", kind:"lines", auto:"{0}", hint:"*Слова в зірочках* стануть фіолетовими.",
    example:"ТОП-5 *за атаку*\nРейтинг гравців на T-side у 2026 році\nRating 3.0\nСтатистика: HLTV\ndonk 1.33\nZywOo 1.32\nm0NESY 1.20\nmolodoy 1.17\nKSCERATO 1.16",
    fields:[F("Заголовок на картці"), F("Підзаголовок", "text", { opt:true }), F("Назва показника", "text", { def:"Rating 3.0" }), F("Примітка внизу", "text", { opt:true })], rows:{ label:"Гравці, від першого місця", cols:["Гравець", "Число"], type:"player", min:3, max:5 } },
  news21:{ name:"Голосування", group:"stats", kind:"lines", auto:"{0}", hint:"*Слова в зірочках* стануть фіолетовими.",
    example:"СНАЙПЕР *РОКУ*\nХто найкращий? Голосуй у коментарях\nmolodoy\nZywOo\nm0NESY\nsh1ro\nw0nderful\ntorzsi",
    fields:[F("Заголовок на картці"), F("Підзаголовок", "text", { def:"Хто найкращий? Голосуй у коментарях", opt:true })], rows:{ label:"Гравці", cols:["Гравець"], type:"player", min:2, max:8 } },
  news22:{ name:"Список", group:"stats", kind:"lines", auto:"{0}", hint:"Замість гравця можна поставити «?». Його рядок у списку виділиться сам.",
    example:"17 місце HLTV *за останні роки*\nlatto\n2022 frozen\n2023 Magisk\n2024 Jimpphat\n2025 torzsi\n2026 latto",
    fields:[F("Заголовок на картці"), F("Гравець", "player", { def:"?" })], rows:{ label:"Рядки", cols:["Рік або місце", "Назва"], min:3, max:10 } },
  news7:{ name:"Результат матчу", group:"result", kind:"lines", photo:true, looks:["Лоб у лоб", "Переможець", "Біле табло", "Мапи"], auto:"{0} {4}", hint:"Мапи пиши так: «dust2 16:14 aurora», а незіграну «overpass -». Фото для тла можна не додавати.",
    example:"aurora vs furia\nblast\nbo3\nround 2\n2-0\ndust2 16:14 aurora\ninferno 13:6 aurora\noverpass -",
    fields:[F("Команди"), F("Турнір"), FORMAT, F("Стадія", "text", { opt:true }), F("Рахунок")], rows:{ label:"Мапи", cols:["Мапа, рахунок, переможець"], min:1, max:5 } },
  news25:{ name:"Афіша матчу", group:"schedule", kind:"lines", looks:["Матч дня", "Два портрети"], advise:true, auto:"{1}", hint:"Матч пиши так: «navi vs faze 13:00 bo3», час за Києвом. Стадію допиши до турніру через кому.",
    example:"BLAST Open Lisbon, півфінал\nspirit vs vitality 15:00 bo3", fields:[F("Турнір, стадія"), F("Матч")] },
  news8:{ name:"Розклад матчів", group:"schedule", kind:"lines", auto:"{0}", hint:"Розклад: «navi vs faze 13:00 bo3». Час за Києвом. Для двох матчів допиши до турніру стадію через кому. Результати: «nrg 2:0 b8».",
    example:"BLAST Open Lisbon\nnavi vs faze 13:00 bo3\nfaze vs tyloo 15:30 bo3", fields:[F("Турнір")], rows:{ label:"Матчі", cols:["Матч"], min:1, max:12 } },
  news26:{ name:"Результати дня", group:"result", kind:"lines", auto:"{0}: результати", example:"BLAST Open Rotterdam\nnrg 2:0 b8\nfaze 1:2 tyloo\nfalcons 1:2 navi",
    fields:[F("Турнір")], rows:{ label:"Матчі", cols:["Матч"], min:1, max:12 } },
  news6:{ name:"Вето мап", group:"veto", kind:"lines", auto:"Вето мап: {0}", hint:"Пиши так: «inferno ban navi», «mirage pick falcons», «ancient decider».",
    example:"navi vs falcons\nblast\nbo3\ninferno ban navi\noverpass ban falcons\nanubis pick navi\nmirage pick falcons\nnuke ban navi\ndust2 ban falcons\nancient decider",
    fields:[F("Команди"), F("Турнір"), FORMAT], rows:{ label:"Мапи", cols:["Мапа, дія, команда"], min:1, max:9 } },
  news11:{ name:"Чемпіони", group:"result", kind:"lines", auto:"{1} виграли {0}", example:"ESL PRO LEAGUE\nnavi", fields:[F("Турнір"), F("Команда", "team")] },
  // унікальна картка під новину: опис складає Claude (own.js), у виборі типів її немає
  own:{ name:"Унікальна картка", group:"news", kind:"own", hidden:true }
};

// Приклад картки для плитки на сайті. Картки, де потрібне фото, беруть мапу
// key: «news16» або «news16_2» для другого дизайну
async function sample(name, later){
  const [key, look] = name.split("_");
  if(FORMS[key].hidden) return buildCard(key, [JSON.stringify(O.examples([])[0].card)], "", { later });
  const lines = FORMS[key].example.split("\n");
  // Фото гравця не завантажилось: приклад цитати все одно малюється, із силуетом
  const visual = FORMS[key].kind === "quote" ? await A.visual({ hero:lines[1] }) || A.pic("logo", A.getLogo("default")) : "";
  return buildCard(key, lines, NEED_PHOTO.includes(key) ? await A.getMap("mirage") : "", { later, visual, look:+look });
}

module.exports = { InputError, NO_PHOTO, NEED_PHOTO, BUILD, FORMS, GROUPS, modern, ADVISE, buildCard, sample };
