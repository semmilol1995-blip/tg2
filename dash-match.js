/* Картки матчів на кнопках: розклад, афіша, результати дня, результат матчу, вето.
   Власник торкається команд, мап, часу й формату, а рядки картки складаються самі. Команди й гравців вибирає зі списку pick() */
window.matchCard = ({ esc, state })=>{
const BO = ["bo1", "bo3", "bo5"], STAGES = ["Груповий етап", "Група A", "Група B", "Swiss", "Плей-оф", "1/8 фіналу", "Чвертьфінал", "Півфінал", "Матч за 3-тє місце", "Фінал"];
const LIST = ["news8", "news25", "news26"], KEYS = [...LIST, "news7", "news6"];
const POOL = ["ancient", "anubis", "cache", "dust2", "inferno", "mirage", "nuke"];      // пул мап з 8 липня 2026
const VETO = { bo1:["ban", "ban", "ban", "ban", "ban", "ban"], bo3:["ban", "ban", "pick", "pick", "ban", "ban"], bo5:["ban", "ban", "pick", "pick", "pick", "pick"] };
const pad = (n)=>String(n).padStart(2, "0");
const day = (n)=>{ const d = new Date(Date.now() + n * 864e5); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`; };
const count = (bo)=>+bo[2];
const remember = (k, v)=>{ try{ if(v === undefined) return JSON.parse(localStorage.getItem("match-" + k)); localStorage.setItem("match-" + k, JSON.stringify(v)); }catch(e){} };
const pool = ()=>{ const p = remember("pool"), all = state().known.maps; return Array.isArray(p) && p.length === 7 && p.every(m=>all.includes(m)) ? p : POOL.filter(m=>all.includes(m)); };

/* ---------- РЯДКИ <-> ПОЛЯ ---------- */
const blankRow = (last)=>{ const [h, m] = (last?.time || "12:30").split(":").map(Number), t = Math.min(h * 60 + m + 150, 1435); return { a:"", b:"", time:last ? `${pad(Math.floor(t / 60))}:${pad(t % 60)}` : "15:00", bo:last?.bo || "bo3", x:"", y:"" }; };
function read(tpl, lines){
  const l = String(lines || "").split("\n").map(x=>x.trim());
  if(LIST.includes(tpl)){
    const [, head, date] = l[0].match(/^(.*?)(?:\s*\|\s*(\d{1,2}\.\d{1,2}))?$/), [, cup, stage = ""] = head.match(/^(.*?)(?:\s*,\s*(.*))?$/);
    const rows = l.slice(1).filter(Boolean).map(r=>{
      const v = r.match(/^(.+?) vs (.+?) (\d{1,2}:\d{2})(?: (bo\d))?$/i), s = r.match(/^(.+?) (\d+)[:-](\d+) (.+)$/);
      return v ? { a:v[1], b:v[2], time:v[3].padStart(5, "0"), bo:(v[4] || "bo3").toLowerCase(), x:"", y:"" } : s ? { a:s[1], b:s[4], time:"15:00", bo:"bo3", x:s[2], y:s[3] } : blankRow();
    });
    return { cup:cup || (lines ? "" : remember("cup") || ""), stage, date:date || day(0), rows:rows.length ? rows : [blankRow()] };
  }
  const [a = "", b = ""] = l[0].split(/\s+vs\s+/i), bo = BO.includes((l[2] || "").toLowerCase()) ? l[2].toLowerCase() : "bo3", cup = l[1] || (lines ? "" : remember("cup") || "");
  if(tpl === "news7"){
    const [, x = "", y = ""] = (l[4] || "").match(/(\d+)\s*[-:]\s*(\d+)/) || [];
    const maps = l.slice(5).filter(Boolean).map(r=>{ const [map, s = "-", ...w] = r.split(/\s+/), [p = "", q = ""] = s === "-" ? [] : s.split(/[:-]/), win = w.join(" ").toLowerCase(); return { map, x:p, y:q, win:!win ? 0 : win === b.toLowerCase() ? 2 : 1 }; });
    return sized({ a, b, cup, bo, stage:l[3] || "", x, y, maps });
  }
  const steps = l.slice(3).filter(Boolean).map(r=>{ const [map, act, ...t] = r.split(/\s+/); return { map, act, side:t.join(" ").toLowerCase() === b.toLowerCase() ? 2 : 1 }; });
  const done = steps.filter(s=>s.act !== "decider"), used = steps.map(s=>s.map);
  return { a, b, cup, bo, first:done[0]?.side || 1, pool:used.length === 7 ? used : pool(), steps:done };
}
const sized = (m)=>{ const n = count(m.bo); m.maps = Array.from({ length:n }, (_, i)=>m.maps[i] || { map:"", x:"", y:"", win:0 }); return m; };
const full = (r, tpl)=>r.a && r.b && (tpl === "news26" ? r.x !== "" && r.y !== "" : r.time);
const empty = (r)=>!r.a && !r.b;
const left = (m)=>m.pool.filter(x=>!m.steps.some(s=>s.map === x));
function write(tpl, m){
  if(LIST.includes(tpl)) return [`${[m.cup, m.stage].filter(Boolean).join(", ")} | ${m.date}`, ...m.rows.filter(r=>full(r, tpl)).map(r=>tpl === "news26" ? `${r.a} ${r.x}:${r.y} ${r.b}` : `${r.a} vs ${r.b} ${r.time} ${r.bo}`)].join("\n");
  const head = [`${m.a} vs ${m.b}`, m.cup, m.bo];
  if(tpl === "news7") return [...head, m.stage, `${m.x}-${m.y}`, ...m.maps.filter(r=>r.map).map(r=>r.win ? `${r.map} ${r.x}:${r.y} ${r.win === 1 ? m.a : m.b}` : `${r.map} -`)].join("\n");
  return [...head, ...m.steps.map(s=>`${s.map} ${s.act} ${s.side === 1 ? m.a : m.b}`), ...(m.steps.length === 6 ? left(m).slice(0, 1).map(x=>`${x} decider`) : [])].join("\n");
}
// Чого бракує, "" якщо картку вже можна малювати
function missing(tpl, m){
  if(!m.cup) return "Впишіть турнір";
  if(LIST.includes(tpl)) return !m.rows.some(r=>full(r, tpl)) ? tpl === "news26" ? "Виберіть команди й рахунок" : "Виберіть команди" : m.rows.some(r=>!full(r, tpl) && !empty(r)) ? "Заповніть усі матчі" : "";
  if(!m.a || !m.b) return "Виберіть команди";
  if(tpl === "news7") return m.x === "" || m.y === "" ? "Впишіть рахунок" : m.maps.some(r=>r.map && r.win && (r.x === "" || r.y === "")) ? "Впишіть рахунок мапи" : m.maps.some(r=>!r.map && (r.x !== "" || r.y !== "")) ? "Виберіть мапу" : "";
  return m.steps.length < 6 ? "Пройдіть вето до кінця" : "";
}

/* ---------- ВИГЛЯД ---------- */
const img = (kind, name)=>`<img src="/api/${kind}/${encodeURIComponent(name)}.webp" alt="" loading="lazy">`;
const team = (path, name)=>`<button type="button" class="team" data-pick="team" data-path="${path}">${name ? `${img("logo", name)}<span>${esc(name)}</span>` : `<i>+</i><span class="soft">Команда</span>`}</button>`;
const seg = (path, list, cur, label)=>`<div class="seg" role="group" aria-label="${esc(label)}">${list.map(([v, n])=>`<button type="button" data-set="${path}" data-v="${esc(v)}" aria-pressed="${String(v) === String(cur)}">${esc(n)}</button>`).join("")}</div>`;
const number = (path, v, label)=>`<input class="num" inputmode="numeric" pattern="[0-9]*" maxlength="2" data-path="${path}" value="${esc(v)}" aria-label="${esc(label)}">`;
const bo = (path, cur)=>seg(path, BO.map(b=>[b, b.toUpperCase()]), cur, "Формат");
// Турніри з останніх чернеток, щоб не вписувати щоразу
function cups(){
  const out = [remember("cup")];
  for(const d of state().drafts) if(KEYS.includes(d.tpl)) out.push(read(d.tpl, d.lines).cup);
  return [...new Set(out.filter(Boolean))].slice(0, 4);
}
const cup = (m, stage)=>`<div><label for="m-cup">Турнір</label><input id="m-cup" data-path="cup" maxlength="60" value="${esc(m.cup)}" placeholder="BLAST Open Lisbon" autocomplete="off">
  <div class="hints">${cups().filter(c=>c !== m.cup).map(c=>`<button type="button" data-set="cup" data-v="${esc(c)}">${esc(c)}</button>`).join("")}</div></div>
  ${stage ? `<div><label for="m-stage">Стадія турніру</label><div class="hints slide">${STAGES.map(s=>`<button type="button" data-set="stage" data-v="${s}" aria-pressed="${s === m.stage}">${s}</button>`).join("")}</div><input id="m-stage" data-path="stage" maxlength="40" value="${esc(m.stage)}" placeholder="Іншої немає в списку? Впишіть" autocomplete="off"></div>` : ""}`;
/* Взяти матчі з вкладки «Турніри»: для розкладу й результатів дня вибирають день, для результату й вето матч */
const from = { on:false, id:"" };
const cupsNow = ()=>window.cupStore?.cups.filter(c=>c.matches.some(x=>x.day || x.a || x.b)) || [];
const short = (d)=>new Date(d + "T12:00:00").toLocaleDateString("uk-UA", { day:"numeric", month:"short" });
const taken = (tpl, l)=>(tpl === "news26" ? l.filter(x=>x.won) : l).slice(0, 12);
const pairs = (c)=>window.cupCore.resolve(c.matches).filter(x=>x.ta && x.tb).sort((a, b)=>(a.day || "9") + a.time < (b.day || "9") + b.time ? -1 : 1);
function fromCup(tpl){
  const l = cupsNow(), c = l.find(x=>x.id === from.id) || (l.length === 1 ? l[0] : null);
  if(!l.length) return "";
  if(!from.on) return `<button type="button" class="btn" data-cup-from="open">Взяти з турніру</button>`;
  const days = c && LIST.includes(tpl) ? Object.entries(window.cupCore.byDay(c.matches)).map(([d, x])=>[d, taken(tpl, x)]).filter(([, x])=>x.length) : [], games = c && !LIST.includes(tpl) ? pairs(c) : [];
  return `<div class="from-cup"><div class="now"><b>Взяти з турніру</b><button type="button" class="btn" data-cup-from="close">Сховати</button></div>
    ${l.length > 1 ? `<div class="hints">${l.map(x=>`<button type="button" data-cup-pick="${esc(x.id)}" aria-pressed="${x === c}">${esc(x.name)}</button>`).join("")}</div>` : `<span>${esc(c.name)}</span>`}
    ${!c ? "" : LIST.includes(tpl) ? days.length ? `<div class="hints">${days.map(([d, x])=>`<button type="button" data-cup-day="${d}" data-c="${esc(c.id)}">${short(d)} <small style="display:inline;margin:0">${x.length} матч.</small></button>`).join("")}</div>` : `<small>${tpl === "news26" ? "Зіграних матчів із рахунком ще немає" : "Матчів із датою й часом ще немає"}</small>`
      : games.length ? `<div class="hints">${games.map(x=>`<button type="button" data-cup-game="${esc(x.id)}" data-c="${esc(c.id)}">${esc(x.ta)} – ${esc(x.tb)}${x.won ? ` ${esc(x.x)}:${esc(x.y)}` : ""}${x.day ? ` <small style="display:inline;margin:0">${short(x.day)}</small>` : ""}</button>`).join("")}</div>` : `<small>Пар із відомими командами ще немає</small>`}</div>`;
}
function fill(tpl, m, d){
  const c = cupsNow().find(x=>x.id === d.c), name = c.name.replace(/,/g, " ");
  if(d.cupDay){
    const l = taken(tpl, window.cupCore.byDay(c.matches)[d.cupDay]), stages = new Set(l.map(x=>x.stage));
    Object.assign(m, { cup:name, stage:stages.size === 1 ? l[0].stage : "", date:d.cupDay.split("-").slice(1).reverse().join("."),
      rows:l.map(x=>({ a:x.ta || "TBD", b:x.tb || "TBD", time:x.time, bo:`bo${x.bo}`, x:x.won ? x.x : "", y:x.won ? x.y : "" })) });
  }else{
    const x = pairs(c).find(y=>y.id === d.cupGame);
    Object.assign(m, { a:x.ta, b:x.tb, cup:name, bo:`bo${x.bo}`, ...(tpl === "news7" ? { stage:x.stage, x:x.won ? x.x : "", y:x.won ? x.y : "", maps:[] } : { steps:[] }) });
    if(tpl === "news7") sized(m);
  }
  from.on = false;
}
function dates(m, res){
  const [d, mon] = m.date.split("."), now = new Date(), y = now.getFullYear() + (+mon < now.getMonth() - 5 ? 1 : +mon - 1 > now.getMonth() + 6 ? -1 : 0);
  return `<div><label for="m-date">Дата на картці</label><div class="hints slide">${(res ? [[0, "Сьогодні"], [-1, "Вчора"]] : [[0, "Сьогодні"], [1, "Завтра"], [2, "Післязавтра"]]).map(([n, t])=>`<button type="button" data-set="date" data-v="${day(n)}" aria-pressed="${day(n) === m.date}">${t}</button>`).join("")}<input id="m-date" type="date" data-path="date" value="${y}-${pad(mon)}-${pad(d)}"></div></div>`;
}
function html(tpl, m){
  if(LIST.includes(tpl)){
    const res = tpl === "news26";
    return `${fromCup(tpl)}${cup(m, true)}${dates(m, res)}<div class="matches"><h3>${m.rows.length > 1 || res ? "Матчі" : "Матч"}</h3>${m.rows.map((r, i)=>`<div class="match"><div class="duo">${team(`rows.${i}.a`, r.a)}${res ? `<div class="score">${number(`rows.${i}.x`, r.x, "Рахунок першої команди")}<b>:</b>${number(`rows.${i}.y`, r.y, "Рахунок другої команди")}</div>` : `<i>VS</i>`}${team(`rows.${i}.b`, r.b)}</div>
      <div class="opts">${res ? `<div class="seg" role="group" aria-label="Рахунок">${["2:0", "2:1", "1:2", "0:2"].map(s=>`<button type="button" data-score="${i}" data-v="${s}" aria-pressed="${s === `${r.x}:${r.y}`}">${s}</button>`).join("")}</div>` : `<input type="time" data-path="rows.${i}.time" value="${esc(r.time)}" aria-label="Час за Києвом">${bo(`rows.${i}.bo`, r.bo)}`}${m.rows.length > 1 ? `<button type="button" class="icon" data-cut-match="${i}" aria-label="Прибрати матч ${i + 1}">×</button>` : ""}</div></div>`).join("")}
      ${m.rows.length < 12 ? `<button type="button" class="btn" data-add-match>Додати матч</button>` : ""}</div>`;
  }
  const head = `${fromCup(tpl)}<div class="duo big">${team("a", m.a)}${tpl === "news7" ? `<div class="score">${number("x", m.x, "Рахунок першої команди")}<b>:</b>${number("y", m.y, "Рахунок другої команди")}</div>` : "<i>VS</i>"}${team("b", m.b)}</div><div><label>Формат</label>${bo("bo", m.bo)}</div>`;
  if(tpl === "news7") return `${head}<div class="matches"><h3>Мапи</h3><small>Переможець визначається за рахунком, а загальний рахунок складається сам. Якщо мапу не зіграли, лишіть рахунок порожнім.</small>${m.maps.map((r, i)=>`<div class="map">
      <button type="button" class="pic" data-pick="map" data-path="maps.${i}.map">${r.map ? img("map", r.map) : ""}<span>${r.map ? esc(r.map) : "Вибрати мапу"}</span></button>
      <div class="score">${number(`maps.${i}.x`, r.x, `Рахунок ${m.a || "першої команди"}`)}<b>:</b>${number(`maps.${i}.y`, r.y, `Рахунок ${m.b || "другої команди"}`)}</div>
      <div class="won" role="group" aria-label="Переможець мапи">${[[1, m.a], [2, m.b]].map(([n, t])=>`<button type="button" data-win="${i}" data-v="${n}" aria-pressed="${r.win === n}" aria-label="Перемогли ${esc(t || "?")}">${t ? img("logo", t) : n}</button>`).join("")}</div></div>`).join("")}</div>${cup(m, true)}`;
  const seq = VETO[m.bo], n = m.steps.length, now = ((m.first - 1 + n) % 2) + 1, who = (s)=>(s === 1 ? m.a : m.b) || (s === 1 ? "перша команда" : "друга команда"), rest = left(m);
  const state_ = (x)=>{ const i = m.steps.findIndex(s=>s.map === x); return i >= 0 ? { i, ...m.steps[i] } : n === 6 && rest[0] === x ? { act:"decider" } : null; };
  return `${head}${cup(m)}<div class="matches"><h3>Драфт мап</h3>
    ${n ? "" : `<div><label>Хто починає</label>${seg("first", [[1, who(1)], [2, who(2)]], m.first, "Хто починає")}</div>`}
    <p class="turn" role="status">${n < 6 ? `${m[now === 1 ? "a" : "b"] ? img("logo", who(now)) : ""}<b>${esc(who(now))}</b> ${seq[n] === "ban" ? "банить" : "вибирає"} мапу <small>${n + 1} з 6</small>` : "Готово, вирішальна мапа визначилась сама"}</p>
    <div class="pool">${m.pool.map(x=>{ const s = state_(x); return `<button type="button" class="pic ${s ? "is-" + s.act : ""}" data-veto="${esc(x)}" ${s ? "disabled" : ""}>${img("map", x)}${s?.side ? `<em>${s.i + 1}</em>` : ""}<span>${esc(x)}</span>${s ? `<b>${{ ban:"Бан", pick:"Пік", decider:"Десайдер" }[s.act]}${s.side ? ` ${esc(who(s.side))}` : ""}</b>` : ""}</button>`; }).join("")}</div>
    <div class="btns"><button type="button" class="btn" data-veto-back ${n ? "" : "disabled"}>Крок назад</button><button type="button" class="btn" data-veto-new ${n ? "" : "disabled"}>Спочатку</button></div>
    ${n ? `<details class="box"><summary>Інший порядок команд</summary><small>Торкніться кроку, щоб віддати його іншій команді.</small><div class="hints">${m.steps.map((s, i)=>`<button type="button" data-swap="${i}">${i + 1}. ${esc(s.map)}: ${esc(who(s.side))}</button>`).join("")}</div></details>`
      : `<details class="box"><summary>Мапи пулу</summary><small>Має бути рівно 7. Вибір запам'ятається.</small><div class="hints">${state().known.maps.map(x=>`<button type="button" data-pool="${esc(x)}" aria-pressed="${m.pool.includes(x)}">${esc(x)}</button>`).join("")}</div></details>`}</div>`;
}

/* ---------- ДІЇ ---------- */
function put(m, path, v){ const keys = path.split("."), last = keys.pop(); let o = m; for(const k of keys) o = o[k]; o[last] = v; }
// Переможця мапи й загальний рахунок рахуємо за рахунком мап
function settle(tpl, m, path = ""){
  if(tpl !== "news7") return;
  const at = path.match(/^maps\.(\d)\.[xy]$/), r = at && m.maps[at[1]];
  if(r) r.win = r.x === "" || r.y === "" || +r.x === +r.y ? 0 : +r.x > +r.y ? 1 : 2;
  const wins = m.maps.map(x=>x.win).filter(Boolean);
  if(wins.length && path !== "x" && path !== "y"){ m.x = String(wins.filter(w=>w === 1).length); m.y = String(wins.filter(w=>w === 2).length); }
}
// true: поле змінилося, треба перемалювати кнопки
function click(e, tpl, m){
  const b = e.target.closest("button"), d = b?.dataset;
  if(!d) return false;
  if(d.set){ const v = d.set === "first" ? +d.v : d.set === "stage" && m.stage === d.v ? "" : d.v; put(m, d.set, v); if(d.set === "bo"){ if(m.maps) sized(m); if(m.steps) m.steps = []; } if(d.set === "cup") remember("cup", v); }
  else if(d.cupFrom) from.on = d.cupFrom === "open";
  else if(d.cupPick) from.id = d.cupPick;
  else if(d.cupDay || d.cupGame) fill(tpl, m, d);
  else if(d.score){ [m.rows[d.score].x, m.rows[d.score].y] = d.v.split(":"); }
  else if(d.cutMatch) m.rows.splice(+d.cutMatch, 1);
  else if("addMatch" in d) m.rows.push(blankRow(m.rows.at(-1)));
  else if(d.win){ const r = m.maps[d.win]; r.win = r.win === +d.v ? 0 : +d.v; settle(tpl, m, "win"); }
  else if(d.veto){ m.steps.push({ map:d.veto, act:VETO[m.bo][m.steps.length], side:((m.first - 1 + m.steps.length) % 2) + 1 }); }
  else if("vetoBack" in d) m.steps.pop();
  else if("vetoNew" in d) m.steps = [];
  else if(d.swap) m.steps[d.swap].side = 3 - m.steps[d.swap].side;
  else if(d.pool){
    if(m.pool.includes(d.pool)) m.pool = m.pool.filter(x=>x !== d.pool); else if(m.pool.length < 7) m.pool.push(d.pool);
    if(m.pool.length === 7) remember("pool", m.pool);
  }else return false;
  return true;
}
// Введене з клавіатури. Повертає, чи змінилося ще щось, крім самого поля
function input(e, tpl, m){
  const { path } = e.target.dataset;
  if(!path) return false;
  let v = e.target.value.replace(/[|\n]/g, " ").trim();
  if(e.target.type === "date"){ if(!v) return false; v = v.split("-").slice(1).reverse().join("."); }
  if(e.target.classList.contains("num")) v = e.target.value = v.replace(/\D/g, "");
  if(path === "cup"){ v = v.replace(/,/g, " "); remember("cup", v); }
  put(m, path, v); settle(tpl, m, path);
  return tpl === "news7" && /^maps/.test(path);
}
return { has:(tpl)=>KEYS.includes(tpl), read, write, missing, html, click, input, put:(tpl, m, path, v)=>{ put(m, path, v); settle(tpl, m, path); }, img, team };
};
