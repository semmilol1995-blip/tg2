// Турніри CS2 із двох безкоштовних сервісів. BALLDONTLIE: турніри, рівень, дати, команди. GGScore: розклад матчів і рахунки.
// Формату й сітки там немає: їх вибирає власник, а матчі events.js розставляє по сітці сам. HLTV і Liquipedia не чіпаємо: їхні правила це забороняють
const axios = require("axios");

const env = process.env, DAY = 864e5;
const has = { cups:()=>!!env.BALLDONTLIE_KEY, matches:()=>!!env.GGSCORE_KEY };
const TIER = { s:1, a:2 };                  // S і A це великі події, B і нижче не беремо
const DAILY = 14;                           // GGScore дає безкоштовно 15 запитів на добу, один лишаємо про запас
const PAUSE = 13e3;                         // BALLDONTLIE дозволяє 5 запитів на хвилину
const sleep = (ms)=>new Promise(r=>setTimeout(r, ms));
const text = (v, max = 60)=>String(v ?? "").replace(/[|,\s]+/g, " ").trim().slice(0, max);
const date = (v)=>(String(v ?? "").match(/^20\d\d-\d\d-\d\d/) || [""])[0];

async function get(url, headers, params){
  try{ return (await axios.get(url, { headers, params, timeout:20000 })).data; }
  catch(e){
    const s = e.response?.status, who = /balldontlie/.test(url) ? "BALLDONTLIE" : "GGScore";
    throw new Error(s === 401 || s === 403 ? `${who} не прийняв ключ` : s === 429 ? `${who}: ліміт запитів вичерпано, спробую пізніше` : `${who} не відповідає${s ? ` (${s})` : ""}`);
  }
}
let last = 0;
async function bdl(path, params){
  const wait = last + PAUSE - Date.now();
  if(wait > 0) await sleep(wait);
  last = Date.now();
  return get("https://api.balldontlie.io/cs/v1/" + path, { Authorization:env.BALLDONTLIE_KEY }, params);
}
const cupOf = (t)=>({ id:t.id, name:text(t.name), tier:TIER[String(t.tier || "").toLowerCase()] || 0, raw:text(t.tier, 12), start:date(t.start_date), end:date(t.end_date), place:text([t.location, t.country].filter(Boolean).join(" "), 40) || (t.is_online ? "онлайн" : ""), state:t.status_state || "" });
// Турніри, які тривають або попереду. Список іде за номером, а не за датою: великі події заводять заздалегідь, тож їхні номери малі
// й лежать у кінці. Тому читаємо весь список (двічі на добу, по 13 секунд на сторінку)
async function cups(today){
  const out = [];
  let cursor;
  for(let i = 0; i < 60; i++){
    const d = await bdl("tournaments", { per_page:100, ...(cursor && { cursor }) });
    if(!Array.isArray(d?.data)) throw new Error("BALLDONTLIE відповів незнайомо");
    out.push(...d.data.map(cupOf));
    cursor = d.meta?.next_cursor;
    if(!cursor) break;
  }
  // У журнал: що прийшло і що з цього ще попереду. Без цього не видно, чому список порожній
  const soon = out.filter(c=>!c.start || (c.end || c.start) >= today);
  console.log(`FEED: BALLDONTLIE дав ${out.length} турнірів, id ${out[0]?.id}–${out.at(-1)?.id}, попереду ${soon.length}: ${soon.slice(0, 40).map(c=>[c.name, c.raw || "без рівня", c.start || "без дати", c.state].join(", ")).join("; ")}`);
  return out.filter(c=>c.id && c.name && c.tier && c.start && (c.end || c.start) >= today && !["canceled", "abandoned", "final"].includes(c.state));
}
const teams = async (id)=>((await bdl("tournament_teams", { tournament_id:id }))?.data || []).map(t=>text(t.name, 40)).filter(Boolean);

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
   aka: інші назви того самого турніру */
let plans = require("./cup-calendar.json"), plansAt = 0;
const calendar = (today)=>plans.filter(c=>c.end >= today);
/* Свіжий календар лежить в окремій гілці cup-calendar: його оновлення не перезапускає бота. Немає гілки або файл зламаний: працює той, що в коді */
const FRESH = "https://raw.githubusercontent.com/semmilol1995-blip/tg2/cup-calendar/cup-calendar.json";
const good = (c)=>/^cal-[\w-]{1,40}$/.test(c?.id) && typeof c.name === "string" && c.name === text(c.name) && c.name && [1, 2].includes(c.tier) && date(c.start) === c.start && date(c.end) === c.end && c.start && c.start <= c.end
  && (c.count === undefined || c.count >= 0 && c.count <= 64) && ["aka", "teams"].every(k=>c[k] === undefined || Array.isArray(c[k]) && c[k].length <= 64 && c[k].every(t=>typeof t === "string" && t && t.length <= 60)) && ["", undefined, "single", "double", "triple", "round", "swiss", "gsl"].includes(c.format)
  && (c.stages === undefined || Array.isArray(c.stages) && c.stages.length <= 4 && c.stages.every(s=>["swiss", "gsl", "single", "double"].includes(s?.type) && (s.size === undefined || [4, 8, 16, 32].includes(s.size))));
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

module.exports = { has, calendar, refresh, cups, teams, upcoming, results, alike, DAILY, _test:{ cupOf, coming, ended, good } };
