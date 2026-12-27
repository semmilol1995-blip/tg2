// Список матчів, скопійований зі сторінки HLTV або написаний вручну -> [{ day, time, a, b, bo, stage }]. Час і дата такі, як у тексті.
// Спершу звичайний розбір. Якщо він не впевнений, текст читає Claude, а ми звіряємо його відповідь із текстом.
const A = require("./assets");
const AI = require("./news-ai");
const S = require("./dash-sources");

const MONTHS = ["jan|січ", "feb|лют", "mar|берез", "apr|квіт", "may|трав", "jun|черв", "jul|лип", "aug|серп", "sep|верес", "oct|жовт", "nov|листоп", "dec|груд"].map(m=>new RegExp(`(?<![\\p{L}])(?:${m})\\p{L}*`, "iu"));
const TBD = /^(tbd|tba|to be (decided|announced)|невідомо|\?+)$/i;
// Підписи сторінки, які не є командами
const NOISE = /^(vs\.?|[-–—:|•]+|live|match(es)?|matchup.*|analytics.*|stat(s|istics).*|preview.*|watch.*|bet.*|odds.*|\d+([.,]\d+)?%?|upcoming.*|all|top.*|lan|online|filter.*|show.*|event.*|overview|results?|today'?s matches|матч(і)?|аналітика.*|статистика.*|наживо)$/i;

// Рядок лише з датою -> "2026-12-28", інакше "". today потрібен для «сьогодні» й дат без року
function dateOf(line, today){
  const s = line.trim();
  if(s.length > 45 || /\d{1,2}:\d{2}/.test(s)) return "";
  if(/^(today|сьогодні)/i.test(s)) return today;
  if(/^(tomorrow|завтра)/i.test(s)) return S.kyivDay(Date.parse(today + "T12:00:00Z") + S.DAY);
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

// name: назва турніру, stage: функція «Semifinal» -> «півфінал», за нею впізнаємо рядки зі стадією
function parse(text, { today, name, stage }){
  const key = A.norm(name), out = [];
  let day = "", cur = null, first = "";
  const add = (time)=>{ out.push(cur = { day, time:time.padStart(5, "0"), teams:[], bo:0, stage:first }); };
  for(const raw of String(text).split(/[\n\t]+/)){
    let s = raw.replace(/[\u00a0\u200b\ufeff]/g, " ").trim();
    if(!s) continue;
    const d = dateOf(s, today);
    if(d){ day = d; cur = null; first = ""; continue; }
    // «navi vs faze 13:00 bo3» або «13:00 navi vs faze bo3» одним рядком
    const time = s.match(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/);
    if(time){ add(time[0]); s = s.replace(time[0], " ").trim(); }
    const bo = s.match(/(?<!\p{L})(?:bo|best of)\s?(\d)(?!\d)/iu);
    if(bo){ if(cur) cur.bo = +bo[1]; s = s.replace(bo[0], " ").trim(); }
    if(!s || NOISE.test(s)) continue;
    const pair = s.split(/\s+vs\.?\s+/i);
    if(cur && pair.length === 2){ cur.teams = pair.map(t=>t.trim()); continue; }
    const st = stage(s), n = A.norm(s);
    if(!cur){ first = st ? s : first; continue; }
    if(st || key && n && (n.includes(key) || key.includes(n) && !A.hasLogo(s))){ if(st) cur.stage = s; continue; }
    if(cur.teams.length < 2) cur.teams.push(s);
    else cur.extra = true;                                  // зайвий рядок: могли сплутати команду з підписом
  }
  const known = (t)=>!t || TBD.test(t) || A.hasLogo(t) || A.hasLogo(t.replace(/^team\s+|\s+(team|e-?sports?|gaming)$/gi, ""));
  const sure = out.length > 0 && out.every(m=>m.day && m.bo && !m.extra && (m.teams.length === 2 ? m.teams.every(known) : !m.teams.length && m.stage));
  return { sure, list:out.filter(m=>m.day).map(({ teams, extra, ...m })=>({ ...m, a:real(teams[0]), b:real(teams[1]) })) };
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
  if(plain.sure) return plain.list;
  if(AI.hasKey()) try{ return await byClaude(text, opt.today, opt.name); }
  catch(e){ console.log("MATCH LIST:", e.message); }
  return plain.list;
}
module.exports = { read, _test:{ parse, dateOf } };
