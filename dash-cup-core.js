// Правила турніру: сітки, групи, хто куди проходить. Один файл для сервера (events.js) і сторінки (dash-cups.js)
{
const NAMES = { 1:"Фінал", 2:"Півфінал", 4:"Чвертьфінал", 8:"1/8 фіналу", 16:"1/16 фіналу" };
// rec: рахунок перемог і поразок, з яким команди виходять на матч швейцарки, наприклад "1-0"
const match = (id, block, more)=>({ id, block, group:"", side:"", col:0, stage:"", day:"", time:"", a:"", b:"", bo:3, x:"", y:"", rec:"", fa:null, fb:null, pa:false, pb:false, ...more });
// Звідки прийде команда: переможець (win) або той, хто програв
const from = (m, win = true)=>({ m:m.id, win });

// Одна поразка. n: 2, 4, 8, 16 команд. 6 і 12: третина команд починає одразу з другого раунду, у build вони стоять після пар першого
function single(block, n, third){
  const out = [];
  let prev = [];
  if(n % 3 === 0){
    const k = n / 3, r1 = Array.from({ length:k }, (_, i)=>match(`${block}-u0-${i}`, block, { side:"u", stage:NAMES[k * 2] }));
    prev = Array.from({ length:k }, (_, i)=>match(`${block}-u1-${i}`, block, { side:"u", col:1, stage:NAMES[k], fb:from(r1[i]) }));
    out.push(...r1, ...prev);
  }
  for(let size = prev.length / 2 || n / 2, col = prev.length ? 2 : 0; size >= 1; size /= 2, col++){
    const now = Array.from({ length:size }, (_, i)=>match(`${block}-u${col}-${i}`, block, { side:"u", col, stage:NAMES[size], bo:size === 1 ? 5 : 3, ...(prev.length && { fa:from(prev[i * 2]), fb:from(prev[i * 2 + 1]) }) }));
    if(size === 1 && third && prev.length) out.push(match(`${block}-t`, block, { side:"t", col, stage:"Матч за 3-тє місце", fa:from(prev[0], false), fb:from(prev[1], false) }));
    out.push(...now);
    prev = now;
  }
  return out;
}
// Дві поразки: верхня й нижня сітка. final: false для групи, з якої виходять двоє
function double(block, n, { final = true, group = "", low:L = "l", word = "нижньої" } = {}){
  const out = [], key = group ? `${block}-${group}` : block, name = (up)=>group ? `Група ${group}` : up;
  const add = (side, col, size, stage, feed)=>{ const l = Array.from({ length:size }, (_, i)=>match(`${key}-${side}${col}-${i}`, block, { group, side, col, stage:name(stage), ...feed(i) })); out.push(...l); return l; };
  let up = add("u", 0, n / 2, `${NAMES[n / 2]} верхньої сітки`, ()=>({}));
  let low = n > 2 ? add(L, 0, n / 4, `Раунд 1 ${word} сітки`, i=>({ fa:from(up[i * 2], false), fb:from(up[i * 2 + 1], false) })) : [];
  for(let size = n / 4, col = 1, lc = 1; size >= 1; size /= 2, col++){
    const was = up;
    up = add("u", col, size, `${NAMES[size]} верхньої сітки`, i=>({ fa:from(was[i * 2]), fb:from(was[i * 2 + 1]) }));
    const l = low, u = up;
    // хто впав згори, грає з іншої половини, щоб та сама пара не зустрілася одразу
    low = add(L, lc, size, size === 1 ? `Фінал ${word} сітки` : `Раунд ${lc + 1} ${word} сітки`, i=>({ fa:from(u[size - 1 - i], false), fb:from(l[i]) }));
    lc++;
    if(size > 1){ const p = low; low = add(L, lc, size / 2, `Раунд ${lc + 1} ${word} сітки`, i=>({ fa:from(p[i * 2]), fb:from(p[i * 2 + 1]) })); lc++; }
  }
  if(final) out.push(match(`${block}-f`, block, { side:"f", stage:"Гранд-фінал", bo:5, fa:from(up[0]), fb:from(low[0]) }));
  return out;
}
/* Три поразки: верхня, середня й нижня сітка. Хто програв у верхній, іде в середню, хто програв у середній, іде в нижню.
   Переможці середньої й нижньої грають між собою за місце в гранд-фіналі */
function triple(block, n){
  const out = double(block, n, { final:false, low:"m", word:"середньої" }), up = out.filter(m=>m.side === "u").pop();
  const drops = [];
  for(const m of out) if(m.side === "m") (drops[m.col] ||= []).push(m);
  let col = 0, cur = [];
  const add = (size, feed)=>{ const last = size === 1 && drops.length === 0, l = Array.from({ length:size }, (_, i)=>match(`${block}-l${col}-${i}`, block, { side:"l", col, stage:last ? "Фінал нижньої сітки" : `Раунд ${col + 1} нижньої сітки`, ...feed(i, size) })); col++; out.push(...l); return l; };
  const mid = drops[drops.length - 1][0], first = drops.shift(), second = drops.shift();
  // навхрест, щоб та сама пара не зустрілася одразу
  cur = add(first.length, (i, k)=>({ fa:from(first[i], false), fb:from(second[k - 1 - i], false) }));
  while(cur.length > 1 || drops.length){
    if(cur.length > 1){ const p = cur; cur = add(p.length / 2, i=>({ fa:from(p[i * 2]), fb:from(p[i * 2 + 1]) })); }
    for(let k = 0; k < 2 && drops.length; k++){ const p = cur, d = drops.shift(); cur = add(d.length, (i, z)=>({ fa:from(d[z - 1 - i], false), fb:from(p[i]) })); }
  }
  const semi = match(`${block}-f0`, block, { side:"f", col:0, stage:"Матч за гранд-фінал", fa:from(mid), fb:from(cur[0]) });
  out.push(semi, match(`${block}-f`, block, { side:"f", col:1, stage:"Гранд-фінал", bo:5, fa:from(up), fb:from(semi) }));
  return out;
}
// Швейцарка: скільки перемог, щоб пройти далі, і скільки поразок, щоб вилетіти
const SWISS = { 8:2, 16:3, 32:3 };
// Пари першого раунду задають, решту раундів бот складає за рахунком (swiss нижче). mix: bo3 лише там, де хтось проходить або вилітає
function rounds(block, n, mix){
  const to = SWISS[n], out = [];
  let pool = { "0-0":n };
  for(let col = 0; Object.keys(pool).length; col++){
    const next = {};
    for(const rec of Object.keys(pool).sort().reverse()){
      const [w, l] = rec.split("-").map(Number), size = pool[rec] / 2;
      for(let i = 0; i < size; i++) out.push(match(`${block}-s${col}${w}${l}-${i}`, block, { side:"s", col, rec, stage:`Раунд ${col + 1}${col ? ` (${w}–${l})` : ""}`, bo:!mix || w === to - 1 || l === to - 1 ? 3 : 1 }));
      if(w + 1 < to) next[`${w + 1}-${l}`] = (next[`${w + 1}-${l}`] || 0) + size;
      if(l + 1 < to) next[`${w}-${l + 1}`] = (next[`${w}-${l + 1}`] || 0) + size;
    }
    pool = next;
  }
  return out;
}
// Група, де кожен грає з кожним. legs: 1 або 2 кола
function round(block, group, teams, legs = 1){
  const l = [...teams], out = [];
  if(l.length % 2) l.push("");
  for(let r = 0; r < l.length - 1; r++){
    for(let i = 0; i < l.length / 2; i++) if(l[i] && l[l.length - 1 - i]) out.push(match(`${block}-${group}-r${r}-${i}`, block, { group, side:"r", col:r, stage:`Група ${group}`, a:l[i], b:l[l.length - 1 - i] }));
    l.splice(1, 0, l.pop());
  }
  if(legs === 2) for(const m of [...out]){ const col = m.col + l.length - 1; out.push(match(m.id.replace(/r\d+-(\d+)$/, `r${col}-$1`), block, { group, side:"r", col, stage:m.stage, a:m.b, b:m.a })); }
  return out;
}
// Формат етапу одним словом: single, double, triple, round, swiss, gsl
/* Дві поразки без фіналу: cut раундів верхньої сітки після першого, і стільки нижньої, скільки до них належить.
   Так грають групи: 1 означає, що з кожних чотирьох команд далі йдуть дві, 2: з кожних восьми три */
const trim = (l, k)=>k ? l.filter(m=>m.side === "u" ? m.col <= k : m.side === "l" && m.col < k * 2).map(m=>m.side === "u" && !m.group ? { ...m, stage:`Раунд ${m.col + 1} верхньої сітки` } : m) : l;
const format = (b)=>b.type !== "groups" ? b.type : b.mode === "double" ? "gsl" : "round";
/* Етап турніру -> його матчі. type: single, double, triple, swiss, groups
   groups: [{ name, teams }], mode: round (кожен з кожним, legs кіл) або double (GSL: дві поразки, по 4 команди) */
function build(b){
  if(b.type === "single") return seed(single(b.id, b.size, b.third), b.teams);
  if(b.type === "double") return seed(trim(double(b.id, b.size), b.cut), b.teams);
  if(b.type === "triple") return seed(triple(b.id, b.size), b.teams);
  if(b.type === "swiss") return seed(rounds(b.id, b.size, b.mix), b.teams);
  return b.groups.flatMap(g=>b.mode === "double" ? seed(trim(double(b.id, g.teams.length > 4 ? 8 : 4, { final:false, group:g.name }), b.cut), g.teams) : round(b.id, g.name, g.teams, b.legs));
}
// Матч, пару якого задають, коли складають етап
const opens = (m)=>(m.side === "u" || m.side === "s") && m.col === 0;
// Місце команди, яка починає з другого раунду
const bye = (m)=>m.side === "u" && m.col === 1 && !m.fa && !!m.fb;
const seed = (l, teams = [])=>{ const f = l.filter(opens); f.forEach((m, i)=>{ m.a = teams[i * 2] || ""; m.b = teams[i * 2 + 1] || ""; }); l.filter(bye).forEach((m, i)=>{ m.a = teams[f.length * 2 + i] || ""; }); return l; };

const played = (m)=>m.x !== "" && m.y !== "" && +m.x !== +m.y;
/* ---------- ШВЕЙЦАРКА ----------
   Пари за правилами мейджорів Valve: грають команди з однаковим рахунком, посів за складністю суперників, потім за початковим місцем.
   github.com/ValveSoftware/counter-strike_rules_and_regs, major-supplemental-rulebook.md */
const SIX = ["162534", "162435", "152634", "152436", "142635", "142536", "162345", "152346", "132645", "132546", "142356", "132456", "123645", "123546", "123456"];
// Команди за посівом -> пари без повторних зустрічей. late: раунди після третього
function pairUp(l, met, late){
  if(late && l.length === 6) for(const row of SIX){
    const p = [0, 2, 4].map(i=>[l[row[i] - 1], l[row[i + 1] - 1]]);
    if(p.every(([a, b])=>!met(a, b))) return p;
  }
  const go = (rest)=>{
    if(rest.length < 2) return [];
    const [top, ...others] = rest;
    for(let i = others.length - 1; i >= 0; i--) if(!met(top, others[i])){ const tail = go(others.filter((_, j)=>j !== i)); if(tail) return [[top, others[i]], ...tail]; }
    return null;
  };
  // Без повторів не виходить (таке буває після ручних змін): перший з останнім
  return go(l) || l.slice(0, l.length >> 1).map((t, i)=>[t, l[l.length - 1 - i]]);
}
// Команди етапу з перемогами, поразками й складністю суперників (diff), за посівом
function ranks(list){
  const rows = new Map(), row = (t)=>rows.get(t) || rows.set(t, { team:t, win:0, lose:0, foes:[], seed:rows.size }).get(t), first = list.filter(m=>m.col === 0);
  for(const side of ["ta", "tb"]) for(const m of first) if(m[side]) row(m[side]);
  for(const m of list) if(m.won){ const a = row(m.ta), b = row(m.tb); a.foes.push(m.tb); b.foes.push(m.ta); (m.won === 1 ? a : b).win++; (m.won === 1 ? b : a).lose++; }
  for(const r of rows.values()) r.diff = r.foes.reduce((n, t)=>n + rows.get(t).win - rows.get(t).lose, 0);
  return [...rows.values()].sort((a, b)=>b.win - a.win || a.lose - b.lose || b.diff - a.diff || a.seed - b.seed);
}
/* Матчі швейцарки з командами. Коли відомі всі результати, що ведуть до рахунку, пари складаються самі.
   Збережена пара (a, b) лишається, доки обидві команди мають цей рахунок; вписана вручну лишається завжди */
function swiss(list){
  const done = [];
  for(let col = 0; ; col++){
    const now = list.filter(m=>m.col === col);
    if(!now.length) return done;
    const table = ranks(done), met = (a, b)=>table.find(r=>r.team === a).foes.includes(b);
    for(const rec of new Set(now.map(m=>m.rec))){
      const [w, l] = rec.split("-").map(Number), slots = now.filter(m=>m.rec === rec);
      const known = col > 0 && done.filter(m=>m.col === col - 1 && (m.rec === `${w - 1}-${l}` || m.rec === `${w}-${l - 1}`)).every(m=>m.won);
      const pool = known ? table.filter(r=>r.win === w && r.lose === l).map(r=>r.team) : [], used = new Set(), got = new Map(slots.map(m=>[m, ["", ""]]));
      const take = (m, i, t)=>{ if(t && !used.has(t)){ used.add(t); got.get(m)[i] = t; } };
      for(const m of slots){ if(m.pa) take(m, 0, m.a); if(m.pb) take(m, 1, m.b); }
      for(const m of slots){
        const fits = (t)=>!known || pool.includes(t), own = [m.pa ? "" : m.a, m.pb ? "" : m.b];
        if(own.every(t=>!t || fits(t) && !used.has(t))) own.forEach((t, i)=>take(m, i, t));
      }
      const rest = ()=>pool.filter(t=>!used.has(t));
      for(const m of slots){
        const g = got.get(m), i = g[0] ? 1 : 0, mate = g[1 - i];
        if(!mate || g[i]) continue;
        const free = rest().reverse(), known_ = table.some(r=>r.team === mate);
        take(m, i, free.find(t=>!known_ || !met(mate, t)) || free[0]);
      }
      const pairs = pairUp(rest(), met, col > 2);
      for(const m of slots) if(!got.get(m)[0] && !got.get(m)[1] && pairs.length) pairs.shift().forEach((t, i)=>take(m, i, t));
      for(const m of slots){
        const [ta, tb] = got.get(m), stale = m.a && m.b && (m.a !== ta || m.b !== tb);
        done.push({ ...m, ta, tb, won:played(m) && ta && tb && !stale ? +m.x > +m.y ? 1 : 2 : 0 });
      }
    }
  }
}
/* Матчі з командами, які вже відомі з попередніх результатів. ta, tb: команди, won: 1, 2 або 0
   pa, pb: команду вписано вручну, результат попереднього матчу її не замінює
   wait: справжньої пари ще не оголошено, тому команд не показуємо. all: показати й ті, що стоять там за схемою */
function resolve(matches, all){
  const by = new Map(matches.map(m=>[m.id, m])), ready = new Map();
  const cups = new Map();
  for(const m of matches) if(m.rec) cups.set(m.block, [...(cups.get(m.block) || []), m]);
  for(const l of cups.values()) for(const m of swiss(l)) ready.set(m.id, m);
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
  return matches.map(m=>{
    const r = get(m);
    return !all && m.wait && !r.won ? { ...r, ta:m.pa || !m.fa && !m.rec ? r.ta : "", tb:m.pb || !m.fb && !m.rec ? r.tb : "" } : r;
  });
}
// Команди етапу так, як вони стоять зараз: пари першого раунду могли змінити у вікні матчу
function seeds(b, matches){
  const list = matches.filter(m=>m.block === b.id), first = (l)=>[...l.filter(opens).flatMap(m=>[m.a, m.b]), ...l.filter(bye).map(m=>m.a)];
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
  const slots = (l)=>{ const n = {}, out = new Map(); for(const m of l){ const k = m.group ? m.id : m.stage; n[k] = (n[k] || 0) + 1; out.set(m, `${k}#${n[k]}`); } return out; };
  const was = slots(old), now = slots(next), at = new Map(old.map(m=>[was.get(m), m]));
  const names = (l)=>new Set(l.flatMap(m=>m.rec && m.col ? [] : [!m.fa && m.a, !m.fb && m.b]).filter(Boolean)), before = names(old), after = names(next);
  // Вписані вручну команди лишаються, якщо їх не прибрали з етапу
  for(const m of next){
    const o = at.get(now.get(m)), stay = (t)=>t && (after.has(t) || !before.has(t));
    if(o && m.fa && stay(o.a)){ m.a = o.a; m.pa = o.pa; }
    if(o && m.fb && stay(o.b)){ m.b = o.b; m.pb = o.pb; }
    if(o && m.rec && m.col && [o.a, o.b].every(t=>!t || stay(t))) Object.assign(m, { a:o.a, b:o.b, pa:o.pa, pb:o.pb });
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
/* ---------- МАПИ ---------- */
const POOL = ["ancient", "anubis", "cache", "dust2", "inferno", "mirage", "nuke"];      // пул із 8 липня 2026, доки власник не вибрав свій
// Порядок вето для пулу з n мап. Остання мапа, що лишилася, вирішальна. null: мап замало
function veto(bo, n){
  const picks = bo - 1, bans = n - bo;
  if(bans < 0) return null;
  const first = picks ? Math.min(2, bans) : bans;
  return [...Array(first).fill("ban"), ...Array(picks).fill("pick"), ...Array(bans - first).fill("ban")];
}
// Анонс під розкладом за зразком t.me/zbr4_cast/3680: смайл, турнір і стадія. Першого дня ще фраза про початок.
// Трансляції власник додає кнопками в редакторі. stage порожня, якщо стадії в дня різні
const SMILE = "{🏆:5398033026393347567}";
function hello(cup, day, stage = "", smile = SMILE){
  const first = Object.keys(byDay(cup.matches)).sort()[0], name = [cup.name, stage && stage[0].toUpperCase() + stage.slice(1)].filter(Boolean).join(" - ").replace(/[*_[\]{}]/g, " ").replace(/\s+/g, " ").trim();
  return `${smile} *${name}*` + (day === first && (!cup.start || Date.parse(day) - Date.parse(cup.start) <= 864e5) ? "\n\nПочинаємо! Стежимо за всіма матчами турніру." : "");
}
const core = { POOL, veto, SWISS, format, build, rebuild, seeds, ranks, resolve, standings, byDay, hello, match };
if(typeof module === "object") module.exports = core; else window.cupCore = core;
}
