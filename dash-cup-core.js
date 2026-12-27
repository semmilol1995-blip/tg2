// Правила турніру: сітки, групи, хто куди проходить. Один файл для сервера (events.js) і сторінки (dash-cups.js)
{
const NAMES = { 1:"Фінал", 2:"Півфінал", 4:"Чвертьфінал", 8:"1/8 фіналу", 16:"1/16 фіналу" };
const match = (id, block, more)=>({ id, block, group:"", side:"", col:0, stage:"", day:"", time:"", a:"", b:"", bo:3, x:"", y:"", fa:null, fb:null, pa:false, pb:false, ...more });
// Звідки прийде команда: переможець (win) або той, хто програв
const from = (m, win = true)=>({ m:m.id, win });

// Одна поразка. n: 2, 4, 8, 16 команд
function single(block, n, third){
  const out = [];
  let prev = [];
  for(let size = n / 2, col = 0; size >= 1; size /= 2, col++){
    const now = Array.from({ length:size }, (_, i)=>match(`${block}-u${col}-${i}`, block, { side:"u", col, stage:NAMES[size], bo:size === 1 ? 5 : 3, ...(prev.length && { fa:from(prev[i * 2]), fb:from(prev[i * 2 + 1]) }) }));
    if(size === 1 && third && prev.length) out.push(match(`${block}-t`, block, { side:"t", col, stage:"Матч за 3-тє місце", fa:from(prev[0], false), fb:from(prev[1], false) }));
    out.push(...now);
    prev = now;
  }
  return out;
}
// Дві поразки: верхня й нижня сітка. final: false для групи, з якої виходять двоє
function double(block, n, { final = true, group = "" } = {}){
  const out = [], key = group ? `${block}-${group}` : block, name = (up)=>group ? `Група ${group}` : up;
  const add = (side, col, size, stage, feed)=>{ const l = Array.from({ length:size }, (_, i)=>match(`${key}-${side}${col}-${i}`, block, { group, side, col, stage:name(stage), ...feed(i) })); out.push(...l); return l; };
  let up = add("u", 0, n / 2, `${NAMES[n / 2]} верхньої сітки`, ()=>({}));
  let low = n > 2 ? add("l", 0, n / 4, "Раунд 1 нижньої сітки", i=>({ fa:from(up[i * 2], false), fb:from(up[i * 2 + 1], false) })) : [];
  for(let size = n / 4, col = 1, lc = 1; size >= 1; size /= 2, col++){
    const was = up;
    up = add("u", col, size, `${NAMES[size]} верхньої сітки`, i=>({ fa:from(was[i * 2]), fb:from(was[i * 2 + 1]) }));
    const l = low, u = up;
    // хто впав згори, грає з іншої половини, щоб та сама пара не зустрілася одразу
    low = add("l", lc, size, size === 1 ? "Фінал нижньої сітки" : `Раунд ${lc + 1} нижньої сітки`, i=>({ fa:from(u[size - 1 - i], false), fb:from(l[i]) }));
    lc++;
    if(size > 1){ const p = low; low = add("l", lc, size / 2, `Раунд ${lc + 1} нижньої сітки`, i=>({ fa:from(p[i * 2]), fb:from(p[i * 2 + 1]) })); lc++; }
  }
  if(final) out.push(match(`${block}-f`, block, { side:"f", stage:"Гранд-фінал", bo:5, fa:from(up[0]), fb:from(low[0]) }));
  return out;
}
// Група, де кожен грає з кожним
function round(block, group, teams){
  const l = [...teams], out = [];
  if(l.length % 2) l.push("");
  for(let r = 0; r < l.length - 1; r++){
    for(let i = 0; i < l.length / 2; i++) if(l[i] && l[l.length - 1 - i]) out.push(match(`${block}-${group}-r${r}-${i}`, block, { group, side:"r", col:r, stage:`Група ${group}`, a:l[i], b:l[l.length - 1 - i] }));
    l.splice(1, 0, l.pop());
  }
  return out;
}
/* Етап турніру -> його матчі. type: single, double, groups
   groups: [{ name, teams }], mode: round (кожен з кожним) або double (дві поразки, по 4 команди) */
function build(b){
  if(b.type === "single") return seed(single(b.id, b.size, b.third), b.teams);
  if(b.type === "double") return seed(double(b.id, b.size), b.teams);
  return b.groups.flatMap(g=>b.mode === "double" ? seed(double(b.id, 4, { final:false, group:g.name }), g.teams) : round(b.id, g.name, g.teams));
}
const seed = (l, teams = [])=>{ l.filter(m=>m.side === "u" && m.col === 0).forEach((m, i)=>{ m.a = teams[i * 2] || ""; m.b = teams[i * 2 + 1] || ""; }); return l; };

const played = (m)=>m.x !== "" && m.y !== "" && +m.x !== +m.y;
/* Матчі з командами, які вже відомі з попередніх результатів. ta, tb: команди, won: 1, 2 або 0
   pa, pb: команду вписано вручну, результат попереднього матчу її не замінює */
function resolve(matches){
  const by = new Map(matches.map(m=>[m.id, m])), ready = new Map();
  const get = (m, seen = [])=>{
    if(ready.has(m.id)) return ready.get(m.id);
    const side = (f, own, pinned)=>{
      if(pinned && own) return own;
      const src = f && !seen.includes(f.m) && by.get(f.m), s = src && get(src, [...seen, m.id]);
      if(!s?.won) return own;
      return (s.won === 1) === f.win ? s.ta : s.tb;
    };
    const ta = side(m.fa, m.a, m.pa), tb = side(m.fb, m.b, m.pb), r = { ...m, ta, tb, won:played(m) && ta && tb ? +m.x > +m.y ? 1 : 2 : 0 };
    ready.set(m.id, r);
    return r;
  };
  return matches.map(m=>get(m));
}
// Команди етапу так, як вони стоять зараз: пари першого раунду могли змінити у вікні матчу
function seeds(b, matches){
  const list = matches.filter(m=>m.block === b.id), first = (l)=>l.filter(m=>m.side === "u" && m.col === 0).flatMap(m=>[m.a, m.b]);
  if(b.type !== "groups") return first(list);
  return b.groups.map(g=>{
    const l = list.filter(m=>m.group === g.name);
    if(b.mode === "double") return first(l);
    const now = [...new Set(l.flatMap(m=>[m.a, m.b]))].filter(Boolean);
    return now.length === g.teams.length ? [...g.teams.filter(t=>now.includes(t)), ...now.filter(t=>!g.teams.includes(t))] : [...g.teams];
  });
}
/* Етап b складено заново замість старого з тим самим id. Де грають ті самі команди, лишаються час, формат і рахунок;
   де змінилася лише команда, лишаються час і формат. lost: скільки рахунків зникне */
function rebuild(b, matches){
  const old = resolve(matches).filter(m=>m.block === b.id), next = build(b), used = new Set();
  const slots = (l)=>{ const n = {}, out = new Map(); for(const m of l){ const k = b.type === "groups" || m.group ? m.id : m.stage; n[k] = (n[k] || 0) + 1; out.set(m, `${k}#${n[k]}`); } return out; };
  const was = slots(old), now = slots(next), at = new Map(old.map(m=>[was.get(m), m]));
  const names = (l)=>new Set(l.flatMap(m=>[!m.fa && m.a, !m.fb && m.b]).filter(Boolean)), before = names(old), after = names(next);
  // Вписані вручну команди лишаються, якщо їх не прибрали з етапу
  for(const m of next){
    const o = at.get(now.get(m)), stay = (t)=>t && (after.has(t) || !before.has(t));
    if(o && m.fa && stay(o.a)){ m.a = o.a; m.pa = o.pa; }
    if(o && m.fb && stay(o.b)){ m.b = o.b; m.pb = o.pb; }
  }
  const kept = new Set();
  let lost = old.filter(m=>m.won).length;
  // Попередні матчі стоять у списку раніше, тому команди наступних уже відомі
  for(const m of next){
    const { ta, tb } = resolve(next).find(x=>x.id === m.id);
    if(!ta || !tb) continue;
    const same = old.filter(o=>!used.has(o) && (o.ta === ta && o.tb === tb || o.ta === tb && o.tb === ta));
    const o = same.find(o=>was.get(o) === now.get(m)) || same.find(o=>o.side === m.side) || same[0];
    if(!o) continue;
    used.add(o); kept.add(m);
    const flip = o.ta !== ta;
    Object.assign(m, { day:o.day, time:o.time, bo:o.bo, x:flip ? o.y : o.x, y:flip ? o.x : o.y });
    if(o.won) lost--;
  }
  for(const m of next){
    const o = !kept.has(m) && at.get(now.get(m));
    if(o && !used.has(o)) Object.assign(m, { day:o.day, time:o.time, bo:o.bo });
  }
  return { matches:next, lost };
}
// Таблиця групи: перемоги, поразки, різниця мап
function standings(list, teams){
  const rows = Object.fromEntries(teams.map(t=>[t, { team:t, win:0, lose:0, diff:0 }]));
  for(const m of list) if(m.won) for(const [t, mine, other] of [[m.ta, +m.x, +m.y], [m.tb, +m.y, +m.x]]){
    const r = rows[t] ||= { team:t, win:0, lose:0, diff:0 };
    r[mine > other ? "win" : "lose"]++; r.diff += mine - other;
  }
  return Object.values(rows).sort((a, b)=>b.win - a.win || a.lose - b.lose || b.diff - a.diff);
}
// Дні з матчами по порядку: { "2026-12-28": [матчі] }
function byDay(matches){
  const out = {};
  for(const m of resolve(matches).filter(m=>m.day && m.time).sort((a, b)=>a.day + a.time < b.day + b.time ? -1 : a.day + a.time > b.day + b.time ? 1 : 0)) (out[m.day] ||= []).push(m);
  return out;
}
const core = { build, rebuild, seeds, resolve, standings, byDay, match };
if(typeof module === "object") module.exports = core; else window.cupCore = core;
}
