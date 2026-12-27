/* Вкладка «Турніри»: команди, матчі за днями, групи й сітка. Турнір лежить на сервері (events.js), кожна зміна зберігається сама.
   Правила сіток спільні із сервером: dash-cup-core.js. cupStore бере редактор постів, щоб підтягнути матчі */
{
const K = window.cupCore;
const store = window.cupStore = { cups:[], at:0, zone:"kyiv", load:null };

window.cupsPage = (app)=>{
const { $, esc, api, sheet, toast, ICON } = app;
let id = "", view = "days", busy = false;

const cup = ()=>store.cups.find(c=>c.id === id);
const known = ()=>app.state()?.known.clubs || [];
const pad = (n)=>String(n).padStart(2, "0");
const iso = (d)=>`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const show = (d, o = { day:"numeric", month:"long" })=>d ? new Date(d + "T12:00:00").toLocaleDateString("uk-UA", o) : "";
const span = (c)=>c.start && c.end && c.start !== c.end ? `${show(c.start, { day:"numeric", month:"short" })} – ${show(c.end, { day:"numeric", month:"short" })}` : show(c.start || c.end) || "Дати не вказано";
const logo = (t)=>`<img src="/api/logo/${encodeURIComponent(t)}.webp" alt="" loading="lazy">`;
const plural = (n, a, b, c)=>{ const d = n % 10, h = n % 100; return d === 1 && h !== 11 ? a : d > 1 && d < 5 && (h < 12 || h > 14) ? b : c; };
const uid = ()=>Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

/* ---------- ДАНІ ---------- */
store.load = async (force)=>{
  if(!force && Date.now() - store.at < 60e3) return store.cups;
  store.at = Date.now();
  try{ const r = await api.act("cups"); store.cups = r.cups; store.zone = r.zone; }catch(e){ store.at = 0; throw e; }
  return store.cups;
};
// Зберігає копію зі змінами; на сторінці вони з'являються лише після відповіді сервера
async function save(change, c = cup()){
  const next = structuredClone(c);
  change(next);
  const r = await api.act("cup-save", next), i = store.cups.findIndex(x=>x.id === r.cup.id);
  if(i < 0) store.cups.unshift(r.cup); else store.cups[i] = r.cup;
  if(r.notes.length) toast(r.notes.join(" "));
  draw();
  return r.cup;
}

/* ---------- ВИГЛЯД ---------- */
const side = (t, score, won, lost)=>`<div class="side ${won ? "up" : ""} ${lost || !t ? "off" : ""}">${t ? logo(t) : "<i></i>"}<span>${esc(t || "TBD")}</span><em>${esc(score)}</em></div>`;
const sides = (m)=>`<div class="sides">${side(m.ta, m.won ? m.x : "", m.won === 1, m.won === 2)}${side(m.tb, m.won ? m.y : "", m.won === 2, m.won === 1)}</div>`;
const row = (m, date)=>`<button class="rowline" type="button" data-cup-match="${esc(m.id)}"><time>${date && m.day ? show(m.day, { day:"2-digit", month:"2-digit" }) : m.time || "–"}</time>${sides(m)}<small class="soft">${esc(m.stage)}${m.stage ? "<br>" : ""}bo${m.bo}</small></button>`;
const node = (m)=>`<div class="slot"><button class="node" type="button" data-cup-match="${esc(m.id)}">${sides(m)}<small class="soft">${m.day ? `${show(m.day, { day:"numeric", month:"short" })}, ${m.time || "час?"}` : "Час не вказано"}, bo${m.bo}${m.pa || m.pb ? ", вручну" : ""}</small></button></div>`;
// Стовпці сітки. Якщо в наступному вдвічі менше матчів, пари з'єднуються
function tree(list){
  const cols = [];
  for(const m of list) (cols[m.col] ||= []).push(m);
  const l = cols.filter(Boolean);
  return `<div class="tree">${l.map((c, i)=>`<div class="col ${l[i + 1] && l[i + 1].length < c.length ? "join" : ""}"><small class="soft">${esc(c[0].group ? "" : c[0].stage.replace(/ (верхньої|нижньої) сітки/, ""))}</small><div class="slots">${c.map(node).join("")}</div></div>`).join("")}</div>`;
}
function bracket(all){
  const of = (s)=>all.filter(m=>m.side === s), up = of("u"), low = of("l"), last = of("f"), third = of("t");
  const end = last.map(m=>({ ...m, col:Math.max(...up.map(x=>x.col)) + 1 }));
  return `${low.length ? "<h4>Верхня сітка</h4>" : ""}${tree([...up, ...end])}${low.length ? `<h4>Нижня сітка</h4>${tree(low)}` : ""}${third.length ? `<h4>Матч за 3-тє місце</h4>${tree(third.map(m=>({ ...m, col:0 })))}` : ""}`;
}
function block(b, all){
  const list = all.filter(m=>m.block === b.id), names = { single:"Плейоф", double:"Плейоф, дві поразки", groups:"Групи" };
  const head = (t)=>`<div class="head"><h2>${esc(t)}</h2><div class="btns"><button class="btn" type="button" data-cup-do="redo" data-v="${esc(b.id)}">Змінити</button><button class="btn" type="button" data-cup-do="cut" data-v="${esc(b.id)}">Прибрати</button></div></div>`;
  if(b.type !== "groups") return `<section class="panel">${head(b.name || names[b.type])}${bracket(list)}</section>`;
  return `<section class="panel">${head(b.name || names.groups)}<div class="days">${b.groups.map(g=>{ const l = list.filter(m=>m.group === g.name), t = K.standings(l, [...new Set([...g.teams, ...l.flatMap(m=>[m.ta, m.tb])])].filter(Boolean));
    return `<div><h4>Група ${esc(g.name)}</h4><table class="mini board"><tr><th>Команда</th><th class="num">В–П</th><th class="num">Мапи</th></tr>${t.map((r, i)=>`<tr class="${i < 2 && r.win ? "in" : ""}"><td>${logo(r.team)}${esc(r.team)}</td><td class="num">${r.win}–${r.lose}</td><td class="num">${r.diff > 0 ? "+" : ""}${r.diff}</td></tr>`).join("")}</table>
      ${b.mode === "double" ? `<div style="margin-top:12px">${bracket(l)}</div>` : `<details><summary>Матчі групи (${l.length})</summary>${l.map(m=>row(m, true)).join("")}</details>`}</div>`; }).join("")}</div></section>`;
}
function page(c){
  const all = K.resolve(c.matches), days = K.byDay(c.matches), loose = all.filter(m=>!m.day || !m.time), today = iso(new Date());
  const body = view === "teams" ? `<section class="panel"><div class="head"><h2>Команди</h2><button class="btn" type="button" data-cup-do="edit">Змінити</button></div>${c.teams.length ? `<div class="clubs">${c.teams.map(t=>`<span class="chip-team" style="cursor:default">${logo(t)}${esc(t)}</span>`).join("")}</div>` : `<div class="empty"><b>Команд ще немає</b>Додайте їх, щоб складати групи й сітку.</div>`}</section>`
    : view === "tree" ? `${c.blocks.map(b=>block(b, all)).join("")}<section class="panel"><div class="head"><div><h2>${c.blocks.length ? "Додати ще етап" : "Групи й сітка"}</h2><p class="soft">Впишіть рахунок, і команда сама перейде далі</p></div></div><div class="btns"><button class="btn ${c.blocks.length ? "" : "main"}" type="button" data-cup-do="groups">Груповий етап</button><button class="btn ${c.blocks.length ? "" : "main"}" type="button" data-cup-do="playoff">Плейоф</button></div></section>`
    : `<div class="btns"><button class="btn main" type="button" data-cup-do="match">Додати матч</button><button class="btn" type="button" data-cup-do="paste">Вставити список з HLTV</button></div>
      ${Object.keys(days).length || loose.length ? `<div class="days">${Object.entries(days).map(([d, l])=>`<section class="panel day"><h3>${show(d, { weekday:"long", day:"numeric", month:"long" })}${d === today ? " · сьогодні" : ""}</h3>${l.map(m=>row(m)).join("")}</section>`).join("")}${loose.length ? `<section class="panel day"><h3>Без дати й часу</h3>${loose.map(m=>row(m, true)).join("")}</section>` : ""}</div>` : `<section class="panel"><div class="empty"><b>Матчів ще немає</b>Додайте їх по одному, вставте списком або складіть сітку.</div></section>`}`;
  return `<div class="cup"><section class="panel"><div class="cup-head"><button class="icon" type="button" data-cup-do="back" aria-label="Усі турніри"><span style="display:grid;transform:scaleX(-1)">${ICON.go}</span></button><h2>${esc(c.name)}<br><small class="soft" style="font-weight:400;letter-spacing:0">${span(c)}, ${c.teams.length} ${plural(c.teams.length, "команда", "команди", "команд")}</small></h2><div class="btns"><button class="icon" type="button" data-cup-do="edit" aria-label="Назва, дати й команди">${ICON.pen}</button><button class="icon" type="button" data-cup-do="remove" aria-label="Прибрати турнір">${ICON.bin}</button></div></div>
    <label class="check"><input type="checkbox" data-cup-auto ${c.auto ? "checked" : ""}><span>Готувати чернетки розкладу на кожен день<small>З'являться в «Постах» і оновлюватимуться самі, коли ви щось тут зміните</small></span></label></section>
    <div class="pick">${[["days", "Матчі"], ["tree", "Групи й сітка"], ["teams", "Команди"]].map(([k, n])=>`<button type="button" data-cup-view="${k}" aria-pressed="${k === view}">${n}</button>`).join("")}</div>${body}</div>`;
}
function draw(){
  const box = $("#cups");
  if(!box) return;
  const c = cup(), kept = [...box.querySelectorAll(".tree")].map(t=>t.scrollLeft);
  if(c) box.innerHTML = page(c);
  else{
    const today = iso(new Date()), old = (x)=>x.end && x.end < today;
    box.innerHTML = `<div class="btns"><button class="btn main" type="button" data-cup-do="new">Додати турнір</button><button class="btn" type="button" data-cup-do="paste">Вставити список з HLTV</button></div>
      ${store.cups.length ? `<div class="cup-list">${[...store.cups].sort((a, b)=>old(a) - old(b)).map(x=>{ const n = x.matches.length; return `<button class="cup-card" type="button" data-cup-open="${esc(x.id)}"><b>${esc(x.name)}</b><span class="meta"><span>${span(x)}</span><span>${n} ${plural(n, "матч", "матчі", "матчів")}</span>${old(x) ? `<span class="badge">завершено</span>` : x.start && x.start <= today ? `<span class="badge ok">триває</span>` : ""}</span>${x.teams.length ? `<span class="logos">${x.teams.slice(0, 12).map(logo).join("")}</span>` : ""}</button>`; }).join("")}</div>`
        : store.at ? `<section class="panel"><div class="empty"><b>Турнірів ще немає</b>Додайте турнір, і його матчі можна буде брати в пости.</div></section>` : `<p class="soft">Завантажую турніри…</p>`}`;
  }
  box.querySelectorAll(".tree").forEach((t, i)=>{ if(kept[i]) t.scrollLeft = kept[i]; });
}

/* ---------- ВІКНА ---------- */
// Вибір команд: торкнулися, щоб додати або прибрати. list живе, доки відкрите вікно
function chooser(box, list, options, changed = ()=>{}){
  let q = "";
  const chip = (t, on)=>`<button class="chip-team" type="button" data-t="${esc(t)}" aria-pressed="${on}">${logo(t)}${esc(t)}</button>`;
  const found = ()=>{ const s = q.toLowerCase(), l = options().filter(t=>!list.includes(t) && t.toLowerCase().includes(s)); return `${l.slice(0, q ? 12 : 10).map(t=>chip(t, false)).join("")}${q.trim() && ![...l, ...list].some(t=>t.toLowerCase() === s.trim()) ? `<button class="chip-team" type="button" data-t="${esc(q.trim())}">Додати «${esc(q.trim())}»</button>` : ""}`; };
  const paint = ()=>{ $("[data-on]", box).innerHTML = list.map(t=>chip(t, true)).join(""); $("[data-off]", box).innerHTML = found(); };
  box.innerHTML = `<div class="clubs" data-on></div><input type="text" aria-label="Знайти команду" placeholder="Знайти або вписати команду" autocomplete="off" autocapitalize="off" maxlength="40" style="margin:10px 0"><div class="clubs" data-off></div>`;
  $("input", box).oninput = (e)=>{ q = e.target.value; $("[data-off]", box).innerHTML = found(); };
  $("input", box).onkeydown = (e)=>{ if(e.key === "Enter") e.preventDefault(); };
  box.onclick = (e)=>{
    const t = e.target.closest("[data-t]")?.dataset.t;
    if(!t) return;
    if(list.includes(t)) list.splice(list.indexOf(t), 1); else list.push(t);
    q = $("input", box).value = "";
    paint(); changed();
  };
  paint();
}
function edit(c){
  const teams = [...(c?.teams || [])];
  app.open(c ? "Змінити турнір" : "Новий турнір", `<div class="fields"><div><label for="c-name">Назва</label><input id="c-name" maxlength="60" value="${esc(c?.name || "")}" placeholder="BLAST Open Lisbon 2027" autocomplete="off" required></div>
    <div class="pair" style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div><label for="c-start">Початок</label><input id="c-start" type="date" value="${c?.start || iso(new Date())}"></div><div><label for="c-end">Кінець</label><input id="c-end" type="date" value="${c?.end || ""}"></div></div>
    <div><label>Команди</label><div id="c-teams"></div></div></div>`, async ()=>{
      const v = { name:$("#c-name").value, start:$("#c-start").value, end:$("#c-end").value, teams };
      const r = await save(x=>Object.assign(x, v), c || { blocks:[], matches:[], auto:false });
      id = r.id;
    }, c ? "Зберегти" : "Створити");
  chooser($("#c-teams"), teams, known);
}
function editMatch(c, mid){
  const m = mid && K.resolve(c.matches).find(x=>x.id === mid), was = [m?.ta || "", m?.tb || ""], pick = [...was], fed = [m?.fa, m?.fb];
  // Хто стоїть тут за результатами попередніх матчів, без вписаного вручну
  const bare = m && K.resolve(c.matches.map(x=>x.id === mid ? { ...x, a:"", b:"", pa:false, pb:false } : x)).find(x=>x.id === mid), auto = [bare?.ta || "", bare?.tb || ""];
  const last = [...c.matches].filter(x=>x.day).sort((a, b)=>a.day + a.time < b.day + b.time ? -1 : 1).pop();
  let at = pick[0] && !pick[1] ? 1 : 0, bo = m?.bo || 3;
  const wait = (f)=>{ const s = c.matches.find(x=>x.id === f?.m); return s ? `${f.win ? "Переможець" : "Хто програє"}: ${s.stage}` : ""; };
  app.open(m ? m.stage || "Матч" : "Новий матч", `<div class="fields"><div><div id="m-duo" class="duo"></div><small class="soft" id="m-hint" style="display:block;margin-top:8px" hidden></small></div><div id="m-teams"></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div><label for="m-day">Дата</label><input id="m-day" type="date" value="${m?.day || (m ? "" : last?.day || c.start || iso(new Date()))}"></div><div><label for="m-time">Час за Києвом</label><input id="m-time" type="time" value="${m?.time || ""}"></div></div>
    <div><label>Формат</label><div class="seg" id="m-bo"></div></div>
    ${m?.block ? "" : `<div><label for="m-st">Стадія <small>за бажанням</small></label><input id="m-st" maxlength="40" value="${esc(m?.stage || "")}" placeholder="Півфінал" autocomplete="off"></div>`}
    ${m ? `<div><label>Рахунок <small>коли матч зіграно</small></label><div class="score"><input class="num" id="m-x" inputmode="numeric" maxlength="2" value="${esc(m.x)}" aria-label="Рахунок першої команди"><b>:</b><input class="num" id="m-y" inputmode="numeric" maxlength="2" value="${esc(m.y)}" aria-label="Рахунок другої команди"></div></div>` : ""}
    ${m && !m.block ? `<button class="btn" type="button" id="m-cut">Прибрати матч</button>` : ""}</div>`, async ()=>{
      const v = { day:$("#m-day").value, time:$("#m-time").value, bo, ...($("#m-st") && { stage:$("#m-st").value }), ...(m && { x:$("#m-x").value.trim(), y:$("#m-y").value.trim() }) };
      if((v.x || v.y) && (v.x === v.y || !v.x || !v.y)) throw new Error("Рахунок має показувати переможця, наприклад 2 і 1");
      if(pick[0] && pick[0] === pick[1]) throw new Error("Команда не може грати сама з собою");
      if(v.x && !(pick[0] && pick[1])) throw new Error("Спершу виберіть обидві команди");
      if(!m && !pick[0] && !pick[1] && !v.time) throw new Error("Виберіть команди або час");
      await save(x=>{
        let t = m && x.matches.find(y=>y.id === mid);
        if(!t) x.matches.push(t = K.match("m" + uid(), "", {}));
        Object.assign(t, v);
        [["a", "pa"], ["b", "pb"]].forEach(([k, pin], i)=>{
          if(fed[i] && pick[i] === was[i]) return;
          t[k] = fed[i] && pick[i] === auto[i] ? "" : pick[i];
          t[pin] = !!(fed[i] && t[k]);
        });
        for(const p of pick) if(p && !x.teams.includes(p)) x.teams.push(p);
      });
    }, "Зберегти");
  const paint = ()=>{
    $("#m-duo").innerHTML = [0, 1].map(i=>`<button type="button" class="team" data-side="${i}" aria-pressed="${i === at}">${pick[i] ? `${logo(pick[i])}<span>${esc(pick[i])}</span>` : `<i>+</i><span class="soft">${esc(wait(i ? m?.fb : m?.fa) || "Команда")}</span>`}</button>`).join("<i>VS</i>");
    const own = [0, 1].filter(i=>fed[i] && pick[i] && pick[i] !== auto[i]);
    $("#m-hint").hidden = !own.length;
    $("#m-hint").textContent = own.length ? `${own.map(i=>pick[i]).join(" і ")}: вписано вручну, результат попереднього матчу цього не змінить. Щоб повернути як у сітці, виберіть команду вгорі й торкніться ще раз.` : "";
    $("#m-bo").innerHTML = [1, 3, 5].map(n=>`<button type="button" data-bo="${n}" aria-pressed="${n === bo}">BO${n}</button>`).join("");
  };
  $("#m-duo").onclick = (e)=>{ const b = e.target.closest("[data-side]"); if(b){ const i = +b.dataset.side; if(i === at) pick[i] = fed[i] ? auto[i] : ""; at = i; paint(); } };
  $("#m-bo").onclick = (e)=>{ const b = e.target.closest("[data-bo]"); if(b){ bo = +b.dataset.bo; paint(); } };
  {
    const box = $("#m-teams"), options = ()=>[...new Set([...c.teams, ...(c.teams.length ? [] : known())])];
    const none = [];
    chooser(box, none, ()=>$("input", box)?.value ? [...new Set([...c.teams, ...known()])] : options(), ()=>{ const t = none.pop(); if(!t) return; pick[at] = t; if(!pick[1 - at]) at = 1 - at; paint(); $("[data-on]", box).innerHTML = ""; });
  }
  if($("#m-cut")) $("#m-cut").onclick = async ()=>{ try{ await save(x=>{ x.matches = x.matches.filter(y=>y.id !== mid); }); sheet.close(); }catch(e){ toast(e.message); } };
  paint();
}
const seg = (name, list, cur)=>`<div class="seg" data-seg="${name}">${list.map(([v, n])=>`<button type="button" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${n}</button>`).join("")}</div>`;
/* Розставити команди. rows: групи або пари, останній рядок: команди, які не грають у цьому етапі.
   Торкнулися двох: помінялися місцями. to: рядки, куди вибрану команду можна просто перенести */
function arrange(box, rows, html, changed, to = ()=>false){
  let first = null;
  const chip = (g, i)=>{ const t = rows[g][i]; return `<button class="chip-team" type="button" data-at="${g}:${i}" aria-pressed="${!!first && first[0] === g && first[1] === i}">${t ? logo(t) : ""}${esc(t || "TBD")}</button>`; };
  const line = (g)=>`<div class="clubs" style="margin-top:6px">${rows[g].map((_, i)=>chip(g, i)).join("")}${first && first[0] !== g && to(g) ? `<button class="chip-team" type="button" data-to="${g}">+ Сюди</button>` : ""}</div>`;
  const paint = ()=>{ box.innerHTML = html(chip, line); };
  box.onclick = (e)=>{
    const b = e.target.closest("button"), d = b?.dataset;
    if(d?.at){
      const [g, i] = d.at.split(":").map(Number);
      if(!first){ first = [g, i]; return paint(); }
      const [h, j] = first;
      [rows[g][i], rows[h][j]] = [rows[h][j], rows[g][i]];
    }else if(d?.to && first) rows[d.to].push(...rows[first[0]].splice(first[1], 1));
    else return;
    first = null; changed(); paint();
  };
  return ()=>{ first = null; changed(); paint(); };
}
// Пошук команди, якої ще немає в турнірі: вона стає в останній рядок
const extra = (box, rows, repaint)=>{ const one = []; chooser(box, one, ()=>$("input", box)?.value.trim() ? known().filter(t=>!rows.flat().includes(t)) : [], ()=>{ const t = one.pop(); $("[data-on]", box).innerHTML = ""; if(t && !rows.flat().includes(t)){ rows[rows.length - 1].unshift(t); repaint(); } }); };
// Етап b зберігається: новий додається, змінений стає на місце старого
const put = (b, placed)=>save(x=>{
  const i = x.blocks.findIndex(y=>y.id === b.id);
  if(i < 0){ x.blocks.push(b); x.matches.push(...K.build(b)); }
  else{ const { matches } = K.rebuild(b, x.matches); x.blocks[i] = b; x.matches = [...x.matches.filter(m=>m.block !== b.id), ...matches]; }
  for(const t of placed) if(t && !x.teams.includes(t)) x.teams.push(t);
});
// Що буде з уже вписаними рахунками, якщо зберегти етап таким
function warn(c, old, b){
  const el = $("#s-lost"), had = old && K.resolve(c.matches).some(m=>m.block === old.id && m.won), n = had ? K.rebuild(b, c.matches).lost : 0;
  el.hidden = !had;
  el.textContent = n ? `Після зміни зникне ${n} ${plural(n, "рахунок", "рахунки", "рахунків")}: ці пари більше не грають. Решта лишиться.` : "Усі вписані рахунки лишаться.";
}
const LOST = `<p class="soft" id="s-lost" hidden></p>`;
function playoff(c, old){
  const all = K.resolve(c.matches), v = { type:"single", size:[4, 8, 16].find(n=>n >= Math.min(c.teams.length || 8, 16)) || 8 };
  // Після груп у плейоф ідуть двоє найкращих: перше місце однієї групи проти другого місця іншої
  const groups = c.blocks.filter(b=>b.type === "groups").flatMap(b=>b.groups.map(g=>K.standings(all.filter(m=>m.block === b.id && m.group === g.name), g.teams).slice(0, 2)));
  if(groups.length > 1) v.size = [4, 8, 16].find(n=>n >= groups.length * 2) || 16;
  const complete = groups.length > 1 && c.blocks.filter(b=>b.type === "groups").every(b=>all.filter(m=>m.block === b.id).every(m=>m.won));
  let start = complete ? groups.flatMap((g, i)=>[g[0], (groups[i ^ 1] || g)[1]]).map(r=>r?.team || "") : groups.length ? [] : c.teams;
  if(old){ start = K.seeds(old, c.matches); v.type = old.type; v.size = start.length; }
  const third = old && c.matches.some(m=>m.block === old.id && m.side === "t"), id_ = old?.id || "b" + uid(), rows = [[], []];
  const make = ()=>({ id:id_, type:v.type, size:v.size, name:old?.name || "", teams:rows[0], third:v.type === "single" && $("#p-third").checked });
  app.open(old ? "Змінити плейоф" : "Плейоф", `<div class="fields"><div><label>Скільки команд</label>${seg("size", [...new Set([v.size, 4, 8, 16])].sort((a, b)=>a - b).map(n=>[n, n]), v.size)}</div><div><label>Правила</label>${seg("type", [["single", "Одна поразка"], ["double", "Дві поразки"]], v.type)}</div>
    <label class="check" data-third><input type="checkbox" id="p-third" ${third ? "checked" : ""}><span>Матч за 3-тє місце</span></label><div><label>Пари першого раунду</label><small class="soft" style="display:block;margin-bottom:10px">Торкніться двох команд, щоб поміняти їх місцями. Команди, яких ще не знаєте, лишіть як TBD.</small><div id="p-pairs"></div><div id="p-more"></div></div>${LOST}</div>`, ()=>put(make(), rows[0]), old ? "Зберегти" : "Створити сітку");
  // Унизу завжди є один TBD, щоб можна було звільнити місце
  const changed = ()=>{ rows[1] = [...rows[1].filter(Boolean), ""]; $("[data-third]", sheet).hidden = v.type !== "single"; warn(c, old, make()); };
  const paint = arrange($("#p-pairs"), rows, (chip, line)=>`${rows[0].map((_, i)=>i % 2 ? "" : `<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">${chip(0, i)}<small>VS</small>${chip(0, i + 1)}</div>`).join("")}<div style="margin-top:14px"><b>Не в сітці</b>${line(1)}</div>`, changed);
  const size = ()=>{
    const l = rows[0].length ? rows.flat() : start;
    if(rows[0].length !== v.size){
      rows[0] = Array.from({ length:v.size }, (_, i)=>l[i] || "");
      rows[1] = [...new Set([...l, ...c.teams])].filter(t=>t && !rows[0].includes(t));
    }
    paint();
  };
  segs(v, size); size(); extra($("#p-more"), rows, paint);
}
function segs(v, paint){
  sheet.querySelectorAll("[data-seg]").forEach(s=>{ s.onclick = (e)=>{ const b = e.target.closest("[data-v]"); if(!b) return; const k = s.dataset.seg; v[k] = typeof v[k] === "number" ? +b.dataset.v : b.dataset.v; s.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed", x === b)); paint(); }; });
}
function groups(c, old){
  if(!old && c.teams.length < 3) throw new Error("Спершу додайте команди турніру");
  const now = old && K.seeds(old, c.matches), v = { n:old ? now.length : Math.min(8, Math.max(1, Math.round(c.teams.length / 4))), mode:old?.mode || "round" };
  const sizes = [1, 2, 4, 8].filter(n=>c.teams.length / n >= 3 || n === now?.length);
  if(!sizes.includes(v.n)) if(old) sizes.push(v.n); else v.n = sizes[sizes.length - 1];
  const id_ = old?.id || "b" + uid(), spread = (l)=>Array.from({ length:v.n }, (_, g)=>l.filter((_, i)=>i % v.n === g));
  const rows = old ? [...now, c.teams.filter(t=>!now.flat().includes(t))] : [...spread(c.teams), []];
  const make = ()=>({ id:id_, type:"groups", mode:v.mode, name:old?.name || "", groups:rows.slice(0, -1).map((l, i)=>({ name:"ABCDEFGH"[i], teams:l.filter(Boolean) })) });
  app.open(old ? "Змінити групи" : "Груповий етап", `<div class="fields"><div><label>Скільки груп</label>${seg("n", sizes.map(n=>[n, n]), v.n)}</div><div><label>Як грають у групі</label>${seg("mode", [["round", "Кожен з кожним"], ["double", "Дві поразки"]], v.mode)}</div>
    <div><small class="soft" style="display:block;margin-bottom:10px">Торкніться двох команд, щоб поміняти їх місцями, або команди й «Сюди», щоб перенести її в іншу групу.</small><div id="g-list"></div><div id="g-more"></div></div>${LOST}</div>`, async ()=>{
      const b = make();
      if(v.mode === "double" && b.groups.some(x=>x.teams.length !== 4)) throw new Error("Для двох поразок у кожній групі має бути 4 команди");
      if(b.groups.some(x=>x.teams.length < 2 || x.teams.length > 12)) throw new Error("У групі має бути від 2 до 12 команд");
      await put(b, b.groups.flatMap(x=>x.teams));
    }, old ? "Зберегти" : "Створити групи");
  const paint = arrange($("#g-list"), rows, (chip, line)=>`<div style="display:grid;gap:12px">${rows.map((_, g)=>`<div><b>${g < rows.length - 1 ? `Група ${"ABCDEFGH"[g]}` : "Не грають у групах"}</b>${line(g)}</div>`).join("")}</div>`, ()=>{ if(old) warn(c, old, make()); }, ()=>true);
  segs(v, ()=>{ if(v.n !== rows.length - 1){ const pool = rows[rows.length - 1], l = [], all = rows.slice(0, -1); for(let i = 0; all.some(g=>i < g.length); i++) for(const g of all) if(g[i]) l.push(g[i]); rows.splice(0, rows.length, ...spread(l), pool); } paint(); });
  paint(); extra($("#g-more"), rows, paint);
}
function paste(c){
  app.open("Список матчів з HLTV", `<div class="fields"><div><label for="v-text">Список матчів</label><textarea id="v-text" rows="7" placeholder="Скопіюйте матчі з HLTV і вставте сюди" required></textarea></div>
    ${c ? "" : `<div><label for="v-url">Посилання на турнір <small>якщо у списку їх кілька</small></label><input id="v-url" type="text" inputmode="url" autocapitalize="off" autocomplete="off" placeholder="https://www.hltv.org/events/…"></div>`}
    <div><label for="v-day">Дата першого матчу <small>якщо її немає в тексті</small></label><input id="v-day" type="date"></div>
    <div><label for="v-zone">Час у списку</label><select id="v-zone"><option value="kyiv">Київський</option><option value="cet" ${store.zone === "cet" ? "selected" : ""}>Європейський (Київ −1 год)</option></select></div></div>`, async ()=>{
      const r = await api.act("event-add", { text:$("#v-text").value, url:$("#v-url")?.value || "", day:$("#v-day").value, zone:$("#v-zone").value, cup:c?.id || "" });
      await store.load(true);
      id = r.event.id; view = "days";
      if(r.notes.length) toast(r.notes.join(" "));
      draw();
    }, "Прочитати список");
}
function sure(title, text, label, fn){ app.open(title, `<p>${text}</p>`, fn, label); }

const DO = {
  "new":()=>edit(null), edit:()=>edit(cup()), back:()=>{ id = ""; draw(); scrollTo(0, 0); }, match:()=>editMatch(cup()), paste:()=>paste(cup()), groups:()=>groups(cup()), playoff:()=>playoff(cup()),
  remove:()=>{ const c = cup(); sure("Прибрати турнір?", `«${esc(c.name)}» зникне разом із матчами й чернетками розкладу, які ще не вийшли.`, "Прибрати", async ()=>{ await api.act("cup-remove", { id:c.id }); store.cups = store.cups.filter(x=>x.id !== c.id); id = ""; draw(); }); },
  redo:(v)=>{ const c = cup(), b = c.blocks.find(x=>x.id === v); (b.type === "groups" ? groups : playoff)(c, b); },
  cut:(v)=>sure("Прибрати етап?", "Його матчі й результати теж зникнуть.", "Прибрати", ()=>save(x=>{ x.blocks = x.blocks.filter(b=>b.id !== v); x.matches = x.matches.filter(m=>m.block !== v); }))
};
document.addEventListener("click", (e)=>{
  if(!e.target.closest("#cups")) return;
  const b = e.target.closest("button"), d = b?.dataset;
  if(!d) return;
  if(d.cupOpen){ id = d.cupOpen; view = "days"; draw(); scrollTo(0, 0); }
  else if(d.cupView){ view = d.cupView; draw(); }
  else if(d.cupMatch) editMatch(cup(), d.cupMatch);
  else if(d.cupDo) try{ DO[d.cupDo](d.v); }catch(x){ toast(x.message); }
});
document.addEventListener("change", async (e)=>{
  if(!("cupAuto" in e.target.dataset) || busy) return;
  busy = true;
  const on = e.target.checked;
  try{ await save(x=>{ x.auto = on; }); toast(on ? "Чернетки з'являться в «Постах», категорія «Розклад»" : "Чернетки розкладу прибрано"); }catch(x){ toast(x.message); draw(); }
  busy = false;
});
document.addEventListener("drawn", ()=>{ draw(); store.load().then(draw).catch(x=>{ if($("#cups")) toast(x.message); }); });
};
}
