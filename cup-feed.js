// Турніри CS2: оголошений календар великих подій (cup-calendar.json) і GGScore: розклад матчів і рахунки.
// HLTV і Liquipedia не чіпаємо: їхні правила забороняють збір
const axios = require("axios");

const env = process.env, DAY = 864e5;
const has = { matches:()=>!!env.GGSCORE_KEY };
const DAILY = 14;                           // GGScore дає безкоштовно 15 запитів на добу, один лишаємо про запас
const text = (v, max = 60)=>String(v ?? "").replace(/[|,\s]+/g, " ").trim().slice(0, max);
const date = (v)=>(String(v ?? "").match(/^20\d\d-\d\d-\d\d/) || [""])[0];

async function get(url, headers, params){
  try{ return (await axios.get(url, { headers, params, timeout:20000 })).data; }
  catch(e){
    const s = e.response?.status, who = "GGScore";
    throw new Error(s === 401 || s === 403 ? `${who} не прийняв ключ` : s === 429 ? `${who}: ліміт запитів вичерпано, спробую пізніше` : `${who} не відповідає${s ? ` (${s})` : ""}`);
  }
}

const title = (t)=>text(typeof t === "string" ? t : t?.title, 40), known = (t)=>/^(tbd|tba|unknown|winner|loser)\b/i.test(t) ? "" : t;
const bo = (k)=>{ const n = +(String(typeof k === "string" ? k : k?.title || "").match(/bo\s*(\d)/i) || [])[1]; return [1, 3, 5].includes(n) ? n : 3; };
const event = (e)=>({ event:String(e?.id || ""), cup:text(typeof e === "string" ? e : e?.title) });
const coming = (m)=>({ id:String(m.id || ""), ...event(m.event), at:Date.parse(m.play_at), a:known(title(m.team1)), b:known(title(m.team2)), bo:bo(m.match_kind) });
const ended = (m)=>({ id:String(m.id || ""), ...event(m.event), at:Date.parse(m.played_at), a:title(m.team_won), b:title(m.team_lose), bo:bo(m.match_kind), x:+m.score_won, y:+m.score_lose,
  maps:(m.games || []).filter(g=>g?.played).sort((p, q)=>p.sequence - q.sequence).map(g=>{ const w = title(g.map_winner_team), won = !w || w === title(m.team_won); return { map:String(g.map?.title || g.map?.slug || g.map || "").toLowerCase().replace(/^de_|\s+/g, ""), x:won ? g.winner_rounds : g.loser_rounds, y:won ? g.loser_rounds : g.winner_rounds, won }; }) });
/* Сторінки списку матчів. spend() віддає false, коли денний запас скінчився.
   full: чи дійшли до кінця: лише тоді відсутність матчу щось означає */
async function pages(path, params, spend, most){
  const out = [];
  for(let page = 1; page <= most; page++){
    if(!spend()) return { list:out, full:false };
    const d = await get("https://ggscore.net/api/v2/" + path, { "X-API-Key":env.GGSCORE_KEY }, { ...params, page, limit:100 });
    if(!Array.isArray(d?.data)) throw new Error("GGScore відповів незнайомо");
    out.push(...d.data);
    if(page >= (d.meta?.pages || 1)) return { list:out, full:true };
  }
  return { list:out, full:false };
}
const iso = (t)=>new Date(t).toISOString().slice(0, 10);
const upcoming = async (spend, days = 5)=>{ const r = await pages("upcoming_matches", { played_from:iso(Date.now()), played_to:iso(Date.now() + days * DAY) }, spend, 2); return { full:r.full, list:r.list.map(coming).filter(m=>m.id && m.at) }; };
const results = async (spend)=>{ const r = await pages("matches", { played_from:iso(Date.now() - DAY) }, spend, 1); return r.list.map(ended).filter(m=>m.id && m.at && m.a && m.b && m.x > m.y); };

/* ---------- ТОЙ САМИЙ ТУРНІР У ДВОХ СЕРВІСАХ ----------
   Назви різняться: «Intel Extreme Masters Kraków 2027» і «IEM Krakow 2027», «BLAST Bounty Winter 2027» і «BLAST Bounty 2027 Season 1» */
const LOOSE = /^(\d+|premier|s\d+|season|series|stage|phase|winter|spring|summer|fall|autumn|group|groups|playoffs?|main|event|finals?|cs2|cs|counter|strike|the|by|online|lan|opening|#\d+)$/;
const words = (s)=>new Set(String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[łŁ]/g, "l").toLowerCase().replace(/intel extreme masters/g, "iem").replace(/electronic sports league/g, "esl").replace(/play-offs?/g, "playoffs").split(/[^a-z0-9#]+/).filter(Boolean));
// Наскільки назви схожі: 0 означає різні турніри. Усе, що не збігається, має бути дрібницею на кшталт року чи пори
function alike(a, b){
  const p = words(a), q = words(b), both = [...p].filter(w=>q.has(w)), rest = [...p, ...q].filter(w=>!(p.has(w) && q.has(w)));
  const real = both.filter(w=>!LOOSE.test(w)).length;
  return real && rest.every(w=>LOOSE.test(w)) ? real * 10 + both.length : 0;
}

/* ---------- ОГОЛОШЕНИЙ КАЛЕНДАР ----------
   Великі події організатори оголошують за рік, а безкоштовні сервіси дізнаються про них пізно. Тому їхні дати лежать у cup-calendar.json.
   aka: інші назви того самого турніру. matches: оголошені матчі з часом (at, UTC). stages[].pairs: перші пари етапу в порядку сітки */
let plans = require("./cup-calendar.json"), plansAt = 0;
const calendar = (today)=>plans.filter(c=>c.end >= today);
/* Свіжий календар лежить в окремій гілці cup-calendar: його оновлення не перезапускає бота. Немає гілки або файл зламаний: працює той, що в коді */
const FRESH = "https://raw.githubusercontent.com/semmilol1995-blip/tg2/cup-calendar/cup-calendar.json";
const pair = (p)=>Array.isArray(p) && p.length === 2 && p.every(t=>typeof t === "string" && t && t.length <= 40 && t === text(t));
const good = (c)=>/^cal-[\w-]{1,40}$/.test(c?.id) && typeof c.name === "string" && c.name === text(c.name) && c.name && [1, 2].includes(c.tier) && date(c.start) === c.start && date(c.end) === c.end && c.start && c.start <= c.end
  && (c.count === undefined || c.count >= 0 && c.count <= 64) && ["aka", "teams"].every(k=>c[k] === undefined || Array.isArray(c[k]) && c[k].length <= 64 && c[k].every(t=>typeof t === "string" && t && t.length <= 60)) && ["", undefined, "single", "double", "triple", "round", "swiss", "gsl"].includes(c.format)
  && (c.matches === undefined || Array.isArray(c.matches) && c.matches.length <= 64 && c.matches.every(m=>/Z$/.test(m?.at) && Date.parse(m.at) && [1, 3, 5].includes(m.bo) && pair([m.a, m.b])))
  && (c.stages === undefined || Array.isArray(c.stages) && c.stages.length <= 4 && c.stages.every(s=>["swiss", "gsl", "round", "single", "double"].includes(s?.type) && (s.size === undefined || [4, 6, 8, 12, 16, 24, 32].includes(s.size)) && [undefined, 1, 2].includes(s.cut)
    && (s.pairs === undefined || Array.isArray(s.pairs) && s.pairs.length <= 16 && s.pairs.every(pair))
    && (s.groups === undefined || Array.isArray(s.groups) && s.groups.length <= 8 && s.groups.every(g=>Array.isArray(g) && g.length <= 12 && g.every(t=>typeof t === "string" && t)))));
async function refresh(){
  if(Date.now() - plansAt < 6 * 3600e3) return;
  plansAt = Date.now();
  try{
    const l = (await axios.get(FRESH, { timeout:20000 })).data;
    if(!Array.isArray(l) || !l.length || !l.every(good) || new Set(l.map(c=>c.id)).size !== l.length) throw new Error("файл календаря зламаний");
    plans = l.map(c=>({ ...c, place:text(c.place) }));
    console.log(`FEED: календар оновлено, турнірів ${l.length}`);
  }catch(e){ if(e.response?.status !== 404) console.log("FEED: календар:", e.message); }
}

module.exports = { has, calendar, refresh, upcoming, results, alike, DAILY, _test:{ coming, ended, good } };
