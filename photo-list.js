// Імпорт фото гравців списком від власника: нік, посилання, за потреби команда. Сам бот посилань ніде не збирає
const { norm, short } = require("./squads");

const MAX = 500, PAUSE = 600, TIRED = 5;   // після п'яти відмов поспіль сайт більше не турбуємо
// Сайти, чиї правила прямо забороняють копіювати вміст: потрібне підтвердження, що дозвіл є
const RULES = { "blast.tv":"https://blast.tv/privacy-policy", "hltv.org":"https://www.hltv.org/terms" };
const host = (url)=>{ try{ return new URL(url).hostname.replace(/^www\./, ""); }catch(e){ return ""; } };
const strict = (url)=>Object.keys(RULES).find(d=>host(url) === d || host(url).endsWith("." + d)) || "";
const tidy = (s)=>String(s || "").replace(/^[\s"'`[(]+|[\s"'`\])]+$/g, "").replace(/^\s*[-–—•*]\s+|\s+[-–—]\s*$|\s*[:=|;,]\s*$/g, "").trim();

// JSON у будь-якій будові, зокрема як base2.json: { команда: [{ name, img }] }
function walk(node, team, out){
  if(Array.isArray(node)) return node.forEach(x=>walk(x, team, out));
  if(!node || typeof node !== "object") return;
  const nick = node.nick ?? node.name, url = node.url ?? node.img ?? node.photo ?? node.link;
  if(typeof nick === "string" && typeof url === "string") return void out.push({ nick:tidy(nick), url:url.trim(), team:tidy(node.team ?? team) });
  for(const [k, v] of Object.entries(node)) if(typeof v === "string" && /^https?:\/\//.test(v)) out.push({ nick:tidy(k), url:v.trim(), team:tidy(team) }); else walk(v, Array.isArray(v) ? k : team, out);
}
function parse(text){
  const src = String(text || "").trim(), rows = [], bad = [], empty = [];
  if(/^[[{]/.test(src)) try{ walk(JSON.parse(src), "", rows); return { rows:rows.slice(0, MAX), bad, empty }; }catch(e){ /* не JSON: читаємо рядками */ }
  for(const line of src.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)){
    const m = line.match(/https?:\/\/[^\s;|"'<>]+/);
    if(!m){ empty.push(line.slice(0, 80)); continue; }
    let url = m[0], rest = line.slice(m.index + url.length);
    // «посилання,команда»: хвіст після коми без «/» не належить адресі
    const tail = url.match(/,([^,/=?&]*)$/);
    if(tail){ url = url.slice(0, tail.index); rest = tail[1] + rest; }
    const before = line.slice(0, m.index).split(/[\t;|,]/).map(tidy).filter(Boolean), after = rest.split(/[\t;|,]/).map(tidy).filter(Boolean);
    const [nick, team = ""] = before.length ? [before[0], before[1] || after[0]] : after;
    if(!norm(nick)) bad.push(line.slice(0, 80)); else rows.push({ nick, url, team });
  }
  return { rows:rows.slice(0, MAX), bad, empty };
}

// Кому додамо фото, а кого показуємо окремо. base: assets.people()
function plan(text, base){
  const { rows, bad, empty } = parse(text), out = { ready:[], own:[], twins:[], unknown:[], bad, empty, sites:[] }, seen = new Set();
  for(const r of rows){
    const n = norm(r.nick), at = (p)=>base.home.get(p.id)?.name || "";
    if(!/^https:\/\//.test(r.url)){ out.bad.push(`${r.nick}: потрібна адреса https://`); continue; }
    let l = [...base.players.values()].filter(p=>norm(p.nick) === n);
    if(!l.length && base.players.has(n)) l = [base.players.get(n)];
    if(!l.length){ out.unknown.push(r.nick); continue; }
    if(l.length > 1){
      const mine = r.team ? l.filter(p=>short(at(p)) === short(r.team)) : [];
      if(mine.length !== 1){ out.twins.push({ nick:r.nick, teams:l.map(p=>at(p) || "без команди") }); continue; }
      l = mine;
    }
    const [p] = l;
    if(seen.has(p.id)){ out.bad.push(`${r.nick}: у списку двічі, взято перше посилання`); continue; }
    seen.add(p.id);
    const item = { id:p.id, nick:p.nick, team:at(p), url:r.url };
    // Команда у списку інша, ніж у нас: це може бути тезка
    if(r.team && item.team && short(r.team) !== short(item.team)) item.other = r.team;
    out[p.photo ? "own" : "ready"].push(item);
  }
  out.sites = [...new Set(out.ready.map(r=>strict(r.url)).filter(Boolean))].map(d=>({ site:d, rules:RULES[d] }));
  return out;
}

// Завантаження по одному. save(item) кидає помилку з поясненням
let job = null;
const status = ()=>job && { total:job.total, done:job.done, ok:job.ok, failed:job.failed, on:job.on, stopped:job.stopped };
function stop(){ if(job) job.stopped = true; }
function start(items, save, finish, pause = PAUSE){
  if(job?.on) throw new Error("Попередній список ще завантажується");
  const j = job = { total:items.length, done:0, ok:0, failed:[], on:true, stopped:false }, fails = {};
  j.ready = (async ()=>{
    for(const it of items){
      if(j.stopped) break;
      const h = host(it.url);
      if(fails[h] >= TIRED) j.failed.push({ nick:it.nick, why:`${h} не віддає фото` });
      else{
        try{ await save(it); j.ok++; fails[h] = 0; }
        catch(e){ j.failed.push({ nick:it.nick, why:e.message }); fails[h] = (fails[h] || 0) + 1; }
        await new Promise(r=>setTimeout(r, pause));
      }
      j.done++;
    }
    console.log(`PHOTO LIST: додано ${j.ok} з ${j.total}, не вийшло ${j.failed.length}`);
    await finish();
  })().catch(e=>console.log("PHOTO LIST:", e.message)).finally(()=>{ j.on = false; });
  return status();
}

module.exports = { parse, plan, start, stop, status };
