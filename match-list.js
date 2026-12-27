// Список матчів, скопійований зі сторінки HLTV або написаний вручну -> { name, list:[{ day, time, a, b, bo, stage }], guessed }. Час і дата такі, як у тексті.
// На сторінці Matches назви йдуть двічі (підпис логотипа й текст), турніри один за одним, а дати може не бути.
// Спершу звичайний розбір. Якщо він не впевнений, текст читає Claude, а ми звіряємо його відповідь із текстом.
const A = require("./assets");
const AI = require("./news-ai");
const S = require("./dash-sources");

const MONTHS = ["jan(uary)?|січ\\p{L}*", "feb(ruary)?|лют\\p{L}*", "mar(ch)?|берез\\p{L}*", "apr(il)?|квіт\\p{L}*", "may|трав\\p{L}*", "june?|черв\\p{L}*", "july?|лип\\p{L}*", "aug(ust)?|серп\\p{L}*", "sept?(ember)?|верес\\p{L}*", "oct(ober)?|жовт\\p{L}*", "nov(ember)?|листоп\\p{L}*", "dec(ember)?|груд\\p{L}*"].map(m=>new RegExp(`(?<!\\p{L})(?:${m})(?!\\p{L})`, "iu"));
const TBD = /^(tbd|tba|to be (decided|announced)|невідомо|\?+)$/i;
// Підписи сторінки, які не є командами
const NOISE = /^(vs\.?|[-–—:|•]+|live|match(es)?|matchup.*|analytics.*|stat(s|istics).*|preview.*|watch.*|bet.*|odds.*|\d+([.,]\d+)?%?|upcoming.*|sort by:?|event|time|all|top.*|lan|online|filter.*|show.*|events|overview|results?|today'?s matches|матч(і)?|аналітика.*|статистика.*|наживо)$/i;

// Рядок лише з датою -> "2026-12-28", інакше "". today потрібен для «сьогодні» й дат без року
function dateOf(line, today){
  const s = line.trim();
  if(s.length > 45 || /\d{1,2}:\d{2}/.test(s)) return "";
  if(/^(today|сьогодні)/i.test(s)) return today;
  if(/^(tomorrow|завтра)/i.test(s)) return next(today);
  let y, m, d, x;
  if(x = s.match(/(20\d\d)-(\d\d?)-(\d\d?)/)) [, y, m, d] = x;
  else if(x = s.match(/(?<!\d)(\d\d?)[./](\d\d?)(?:[./](20\d\d|\d\d))?(?!\d)/)) [, d, m, y] = x;
  else{
    m = MONTHS.findIndex(r=>r.test(s)) + 1;
    const n = s.replace(/20\d\d/, "").match(/(?<!\d)(\d\d?)(?!\d)/);
    if(!m || !n) return "";
    d = n[1]; y = (s.match(/20\d\d/) || [])[0];
  }
  const iso = (year)=>`${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  if(+m < 1 || +m > 12 || +d < 1 || +d > 31) return "";
  if(y) return iso(String(y).length === 2 ? "20" + y : y);
  // без року: найближча до сьогодні, щоб у грудні «3 січня» було вже наступного року
  const year = +today.slice(0, 4);
  return [year - 1, year, year + 1].map(iso).sort((a, b)=>Math.abs(Date.parse(a) - Date.parse(today)) - Math.abs(Date.parse(b) - Date.parse(today)))[0];
}

const next = (day)=>S.kyivDay(Date.parse(day + "T12:00:00Z") + S.DAY);
const tokens = (s)=>new Set(String(s).toLowerCase().split(/[^a-z0-9]+/).filter(w=>w && !/^20\d\d$/.test(w)));
// Та сама подія: «BLAST Open Lisbon 2027» і «BLAST Open Lisbon», але не «BLAST Open Rotterdam»
function like(a, b){
  const x = tokens(a), y = tokens(b);
  return x.size > 0 && [...x].filter(w=>y.has(w)).length / Math.max(x.size, y.size) >= .75;
}

/* name: назва турніру з посилання або "", stage: функція «Semifinal» -> «півфінал», за нею впізнаємо рядки зі стадією
   today і clock: дата й година зараз у поясі списку, day: дата, яку вибрав власник для матчів без дати */
function parse(text, { today, clock = "00:00", day:chosen = "", name = "", stage }){
  const out = [], rows = [];
  for(const raw of String(text).split(/[\n\t]+/)){
    const s = raw.replace(/[\u00a0\u200b\ufeff]/g, " ").trim(), last = rows[rows.length - 1];
    if(!s) continue;
    if(last && last.s === s) last.twice = true;            // підпис логотипа й назва поруч
    else rows.push({ s, twice:false });
  }
  let day = "", cur = null, first = "", group = null;
  for(const row of rows){
    let s = row.s;
    const d = dateOf(s, today);
    if(d){ day = d; cur = null; first = ""; continue; }
    // «navi vs faze 13:00 bo3» або «13:00 navi vs faze bo3» одним рядком
    const time = s.match(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/);
    if(time){ out.push(cur = { day, time:time[0].padStart(5, "0"), teams:[], bo:0, stage:first, group }); s = s.replace(time[0], " ").trim(); }
    const bo = s.match(/(?<!\p{L})(?:bo|best of)\s?(\d)(?!\d)/iu);
    if(bo){ if(cur) cur.bo = +bo[1]; s = s.replace(bo[0], " ").trim(); }
    if(!s || NOISE.test(s)) continue;
    const pair = s.split(/\s+vs\.?\s+/i);
    if(cur && pair.length === 2){ cur.teams = pair.map(t=>({ s:t.trim() })); continue; }
    const st = stage(s), event = !!name && like(s.split(/\s+[-–]\s+/)[0], name);
    if(event) group = { s, twice:row.twice };
    if(st){ if(cur) cur.stage = s; else first = s; }
    if(event || st) continue;
    if(cur && cur.teams.length < 2) cur.teams.push({ s, twice:row.twice });
    else group = { s, twice:row.twice };                     // рядок поза матчем: назва наступного турніру
  }
  // лише потрібний турнір, якщо їх у списку кілька
  const groups = [...new Set(out.map(m=>m.group?.s).filter(Boolean))], right = name ? groups.filter(g=>like(g.split(/\s+[-–]\s+/)[0], name)) : [];
  const alien = groups.length > 0 && name && !right.length, list = right.length ? out.filter(m=>!m.group || right.includes(m.group.s)) : out;
  // Без дати: вибрана власником, інакше найближча. Час пішов назад, значить почався наступний день
  let guessed = "", prev = null;
  for(const m of list) if(!m.day){
    m.day = prev && prev.group?.s === m.group?.s ? m.time < prev.time ? next(prev.day) : prev.day : chosen || (m.time < clock ? next(today) : today);
    guessed ||= chosen ? "" : m.day;
    prev = m;
  }
  const known = (t)=>t.twice || TBD.test(t.s) || A.hasLogo(t.s) || A.hasLogo(t.s.replace(/^team\s+|\s+(team|e-?sports?|gaming)$/gi, ""));
  const sure = list.length > 0 && !alien && list.every(m=>m.bo && (m.teams.length ? m.teams.every(known) && (m.teams.length === 2 || TBD.test(m.teams[0].s)) : m.stage));
  return { sure, guessed, alien, names:out.every(m=>m.group?.twice) ? groups : [], list:list.map(({ teams, group, ...m })=>({ ...m, a:real(teams[0]?.s), b:real(teams[1]?.s) })) };
}
const real = (t)=>!t || TBD.test(t.trim()) ? "" : t.trim();

// Відповідь Claude: команди й час мають дослівно бути в тексті, інакше це вигадка
async function byClaude(text, today, name){
  const flat = text.toLowerCase().replace(/\s+/g, " "), has = (s)=>flat.includes(s.toLowerCase().replace(/\s+/g, " ").trim());
  const l = await AI.matches(text, today, name);
  const good = l.filter(m=>/^20\d\d-\d\d-\d\d$/.test(m.day) && /^([01]\d|2[0-3]):[0-5]\d$/.test(m.time) && (has(m.time) || has(m.time.replace(/^0/, ""))));
  if(good.length < l.length) console.log("MATCH LIST: відкинуто", l.length - good.length);
  return good.map(m=>({ ...m, a:has(m.a) ? real(m.a) : "", b:has(m.b) ? real(m.b) : "" }));
}

async function read(text, opt){
  const plain = parse(text, opt);
  let name = opt.name, list = plain.list, guessed = plain.guessed;
  if(!name){
    if(plain.names.length > 1) throw new Error(`У списку кілька турнірів: ${plain.names.slice(0, 5).join(", ")}. Додайте посилання на потрібний`);
    if(!plain.names.length) throw new Error("Не бачу в тексті назви турніру. Додайте посилання на нього");
    name = plain.names[0];
  }
  if(!plain.sure && AI.hasKey()) try{
    const smart = await byClaude(text, opt.day || (guessed || opt.today), name);
    if(smart.length){ list = smart; }
  }catch(e){ console.log("MATCH LIST:", e.message); if(plain.alien) list = []; }
  else if(plain.alien) list = [];
  if(!list.length) throw new Error(plain.alien ? "У списку немає матчів цього турніру" : "Не знайшов у тексті матчів. Скопіюйте список разом із часом");
  return { name, list, guessed };
}
module.exports = { read, _test:{ parse, dateOf } };
