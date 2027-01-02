/* Вкладка «Турніри»: команди, матчі за днями, групи й сітка. Турнір лежить на сервері (events.js), кожна зміна зберігається сама.
   Правила сіток спільні із сервером: dash-cup-core.js. cupStore бере редактор постів, щоб підтягнути матчі */
{
const K = window.cupCore;
const store = window.cupStore = { cups:[], pool:[], at:0, zone:"kyiv", load:null };

window.cupsPage = (app)=>{
const { $, esc, api, sheet, toast, ICON } = app;
let id = "", view = "days", busy = false, when = "now", tier = 0;

const cup = ()=>store.cups.find(c=>c.id === id);
const known = ()=>app.state()?.known.clubs || [];
const pad = (n)=>String(n).padStart(2, "0");
const iso = (d)=>`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const show = (d, o = { day:"numeric", month:"long" })=>d ? new Date(d + "T12:00:00").toLocaleDateString("uk-UA", o) : "";
const span = (c)=>c.start && c.end && c.start !== c.end ? `${show(c.start, { day:"numeric", month:"short" })} – ${show(c.end, { day:"numeric", month:"short" })}` : show(c.start || c.end) || "Дати не вказано";
const logo = (t)=>`<img src="/api/logo/${encodeURIComponent(t)}.webp?v=${window.baseRev || 0}" alt="" loading="lazy">`;
const plural = (n, a, b, c)=>{ const d = n % 10, h = n % 100; return d === 1 && h !== 11 ? a : d > 1 && d < 5 && (h < 12 || h > 14) ? b : c; };
const uid = ()=>Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

/* Формати: назва, що це, скільки команд буває. Групи складаються з рядків, решта з пар першого раунду */
const FORMATS = {
  single:["Single Elimination", "Виліт одразу після першої поразки"],
  double:["Double Elimination", "Верхня й нижня сітка, виліт після другої поразки"],
  triple:["Triple Elimination", "Три сітки, виліт після третьої поразки"],
  round:["Round Robin", "Кожен грає з кожним, один або два рази"],
  swiss:["Swiss System", "У кожному раунді грають команди з однаковим рахунком перемог і поразок"],
  gsl:["GSL", "Групи з 4 команд: дві перемоги, і команда проходить, дві поразки, і вилітає"]
};
const pools = (f)=>f === "round" || f === "gsl";
const formats = (cur, none)=>`<div class="clubs" data-format>${Object.entries({ ...(none && { "":["Без сітки"] }), ...FORMATS }).map(([k, [n]])=>`<button class="chip-team" type="button" style="padding:5px 12px" data-f="${k}" aria-pressed="${k === cur}">${n}</button>`).join("")}</div><small class="soft" data-about style="display:block;margin-top:8px"></small>`;
// Кнопки форматів у вікні. changed отримує вибраний
function pickFormat(cur, changed){
  const box = $("[data-format]", sheet), about = (f)=>{ $("[data-about]", sheet).textContent = FORMATS[f]?.[1] || "Матчі додаватимете вручну або списком з HLTV"; };
  box.onclick = (e)=>{ const b = e.target.closest("[data-f]"); if(!b) return; box.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed", x === b)); about(b.dataset.f); changed(b.dataset.f); };
  about(cur);
}
const formatOf = (c)=>c?.blocks[0] ? K.format(c.blocks[0]) : c?.format || "";

/* ---------- ДАНІ ---------- */
store.load = async (force)=>{
  if(!force && Date.now() - store.at < 60e3) return store.cups;
  store.at = Date.now();
  try{ const r = await api.act("cups"); store.cups = r.cups; store.zone = r.zone; store.pool = r.pool; store.feed = r.feed; }catch(e){ store.at = 0; throw e; }
  return store.cups;
};
// Чинний пул мап без турніру: його міняють у вето
store.setPool = (maps)=>{ store.pool = [...maps]; api.act("pool-save", { maps }).catch(x=>toast(x.message)); };
// Зберігає копію зі змінами; на сторінці вони з'являються лише після відповіді сервера
async function save(change, c = cup()){
  const next = structuredClone(c);
  change(next);
  const r = await api.act("cup-save", next).catch(async (e)=>{ if(/щойно оновився/.test(e.message)) await store.load(true).catch(()=>{}); throw e; }), i = store.cups.findIndex(x=>x.id === r.cup.id);
  if(i < 0) store.cups.unshift(r.cup); else store.cups[i] = r.cup;
  if(r.notes.length) toast(r.notes.join(" "));
  draw();
  return r.cup;
}

/* ---------- ВИГЛЯД ---------- */
const side = (t, score, won, lost)=>`<div class="side ${won ? "up" : ""} ${lost || !t ? "off" : ""}">${t ? logo(t) : "<i></i>"}<span>${esc(t || "TBD")}</span><em>${esc(score)}</em></div>`;
const sides = (m)=>`<div class="sides">${side(m.ta, m.won ? m.x : "", m.won === 1, m.won === 2)}${side(m.tb, m.won ? m.y : "", m.won === 2, m.won === 1)}</div>`;
/* Кнопка поста поруч із матчем: до гри афіша, після гри результат. Рядки картки складає draft, відкриває dash-app.js */
const poster = (m)=>m.cupId && m.ta && m.tb ? `<button class="btn sm" type="button" data-do="cup-post" data-v="${m.won ? "news7" : "news25"} ${esc(m.cupId)} ${esc(m.id)}">${m.won ? "Результат" : "Афіша"}</button>` : "";
const row = (m, date)=>`<div class="mrow"><button class="rowline" type="button" data-cup-match="${esc(m.id)}" data-of="${esc(m.cupId || "")}"><time>${date && m.day ? show(m.day, { day:"2-digit", month:"2-digit" }) : m.time || "–"}</time>${sides(m)}<small class="soft">${esc(m.stage)}${m.stage ? "<br> " : ""}bo${m.bo}</small></button>${poster(m)}</div>`;
const node = (m)=>`<div class="slot"><button class="node" type="button" data-cup-match="${esc(m.id)}">${sides(m)}<small class="soft">${m.day ? `${show(m.day, { day:"numeric", month:"short" })}, ${m.time || "час?"}` : "Час не вказано"}, bo${m.bo}${m.pa || m.pb ? ", вручну" : ""}</small>${m.mine ? `<small class="mine">${ICON.pen}Ваша правка</small>` : ""}</button></div>`;
// Стовпці сітки. Якщо в наступному вдвічі менше матчів, пари з'єднуються
function tree(list){
  const cols = [];
  for(const m of list) (cols[m.col] ||= []).push(m);
  const l = cols.filter(Boolean);
  // Матчі стоять навпроти того, куди йде переможець: справжні пари могли поміняти порядок
  for(let i = l.length - 2; i >= 0; i--){ const to = l[i + 1].flatMap(m=>[m.fa?.m, m.fb?.m]), at = new Map(l[i].map((m, k)=>[m, to.includes(m.id) ? to.indexOf(m.id) : 99 + k])); l[i].sort((a, b)=>at.get(a) - at.get(b)); }
  const lost = (i)=>l[i]?.some(m=>m.wait);
  return `<div class="tree">${l.map((c, i)=>`<div class="col ${l[i + 1] && l[i + 1].length < c.length ? "join" : ""} ${lost(i) ? "in" : ""} ${lost(i + 1) ? "out" : ""}"><small class="soft">${esc(c[0].group ? "" : c[0].stage.replace(/ (верхньої|середньої|нижньої) сітки/, ""))}</small><div class="slots">${c.map(node).join("")}</div></div>`).join("")}</div>`;
}
function bracket(all){
  const of = (s)=>all.filter(m=>m.side === s), up = of("u"), mid = of("m"), low = of("l"), last = of("f"), third = of("t");
  // У трьох сіток фінал складається з двох матчів, тому стоїть окремо
  const end = mid.length ? [] : last.map(m=>({ ...m, col:Math.max(...up.map(x=>x.col)) + 1 }));
  const part = (name, l)=>l.length ? `<h4>${name}</h4>${tree(l)}` : "";
  return `${low.length ? "<h4>Верхня сітка</h4>" : ""}${tree([...up, ...end])}${part("Середня сітка", mid)}${part("Нижня сітка", low)}${mid.length ? part("Фінал", last) : ""}${part("Матч за 3-тє місце", third.map(m=>({ ...m, col:0 })))}`;
}
// Швейцарка: стовпець на раунд, у ньому матчі за рахунком, під ним таблиця
function swiss(b, list){
  const cols = [], to = K.SWISS[b.size], rows = K.ranks(list);
  for(const m of list) ((cols[m.col] ||= {})[m.rec] ||= []).push(m);
  return `<div class="tree swiss">${cols.map((c, i)=>`<div class="col"><small class="soft">Раунд ${i + 1}</small>${Object.entries(c).map(([rec, l])=>`${i ? `<b class="rec">${rec.replace("-", "–")}</b>` : ""}${l.map(node).join("")}`).join("")}</div>`).join("")}</div>
    <table class="mini board" style="margin-top:14px"><tr><th>Команда</th><th class="num">В–П</th><th class="num">Buchholz</th></tr>${rows.map(r=>`<tr class="${r.win === to ? "in" : r.lose === to ? "out" : ""}"><td>${logo(r.team)}${esc(r.team)}</td><td class="num">${r.win}–${r.lose}</td><td class="num">${r.diff > 0 ? "+" : ""}${r.diff}</td></tr>`).join("")}</table>
    <p class="soft" style="margin-top:10px">${list.some(m=>m.wait) ? "" : "Щойно вписано всі рахунки раунду, наступні пари складаються за правилами мейджорів. Якщо жеребкування було інше, змініть команди в матчі."}</p>`;
}
function block(b, all){
  const list = all.filter(m=>m.block === b.id);
  const head = `<div class="head"><h2>${esc(b.name || FORMATS[K.format(b)][0])}</h2><div class="btns"><button class="btn" type="button" data-cup-do="redo" data-v="${esc(b.id)}">Змінити</button><button class="btn" type="button" data-cup-do="cut" data-v="${esc(b.id)}">Прибрати</button></div></div>`;
  if(b.type !== "groups") return `<section class="panel">${head}${b.type === "swiss" ? swiss(b, list) : bracket(list)}${list.some(m=>m.wait) ? `<p class="soft" style="margin-top:10px">TBD: справжню пару ще не оголошено. Вона з'явиться сама, щойно буде в розкладі.</p>` : ""}</section>`;
  return `<section class="panel">${head}<div class="days">${b.groups.map(g=>{ const l = list.filter(m=>m.group === g.name), t = K.standings(l, [...new Set([...g.teams, ...l.flatMap(m=>[m.ta, m.tb])])].filter(Boolean));
    return `<div><h4>Група ${esc(g.name)}</h4><table class="mini board"><tr><th>Команда</th><th class="num">В–П</th><th class="num">Мапи</th></tr>${t.map((r, i)=>`<tr class="${i < 2 && r.win ? "in" : ""}"><td>${logo(r.team)}${esc(r.team)}</td><td class="num">${r.win}–${r.lose}</td><td class="num">${r.diff > 0 ? "+" : ""}${r.diff}</td></tr>`).join("")}</table>
      ${b.mode === "double" ? `<div style="margin-top:12px">${bracket(l)}</div>` : `<details><summary>Матчі групи (${l.length})</summary>${l.map(m=>row(m, true)).join("")}</details>`}</div>`; }).join("")}</div></section>`;
}
function page(c){
  const all = K.resolve(c.matches), mine = (l)=>l.map(m=>({ ...m, cupId:c.id })), days = Object.fromEntries(Object.entries(K.byDay(c.matches)).map(([d, l])=>[d, mine(l)])), loose = mine(all.filter(m=>!m.day || !m.time)), today = iso(new Date());
  const body = view === "teams" ? `<section class="panel"><div class="head"><h2>Команди</h2><button class="btn" type="button" data-cup-do="edit">Змінити</button></div>${c.teams.length ? `<div class="clubs">${c.teams.map(t=>`<span class="chip-team" style="cursor:default">${logo(t)}${esc(t)}</span>`).join("")}${c.count > c.teams.length ? `<span class="chip-team tbd">${left(c)}</span>` : ""}</div>` : `<div class="empty"><b>Команд ще немає</b>Додайте їх, щоб складати групи й сітку.</div>`}</section><section class="panel"><div class="head"><div><h2>Мапи</h2><p class="soft">На них складається вето й результат матчів турніру</p></div><button class="btn" type="button" data-cup-do="edit">Змінити</button></div><div class="clubs">${c.maps.map(m=>`<span class="chip-team of-map" style="cursor:default"><img src="/api/map/${encodeURIComponent(m)}.webp" alt="" loading="lazy">${esc(m)}</span>`).join("")}</div></section>`
    : view === "tree" ? `${c.blocks.map(b=>block(b, all)).join("")}<section class="panel"><div class="head"><div><h2>${c.blocks.length ? "Ще один етап" : esc(FORMATS[c.format]?.[0] || "Групи й сітка")}</h2><p class="soft">${c.blocks.length ? "Наприклад, плейоф після Swiss чи груп. У нього свій формат" : "Впишіть рахунок, і команда сама перейде далі"}</p></div></div><div class="btns"><button class="btn ${c.blocks.length ? "" : "main"}" type="button" data-cup-do="stage">${c.blocks.length ? "Додати етап" : "Скласти сітку"}</button></div></section>`
    : `<div class="btns"><button class="btn main" type="button" data-cup-do="match">Додати матч</button><button class="btn" type="button" data-cup-do="paste">Вставити список з HLTV</button></div>
      ${Object.keys(days).length || loose.length ? `<div class="days">${[...Object.entries(days).filter(([d])=>d >= today), ...Object.entries(days).filter(([d])=>d < today).reverse()].map(([d, l])=>`<section class="panel day"><h3>${show(d, { weekday:"long", day:"numeric", month:"long" })}${d === today ? " · сьогодні" : ""}</h3>${l.map(m=>row(m)).join("")}</section>`).join("")}${loose.length ? `<section class="panel day"><h3>Без дати й часу</h3>${loose.map(m=>row(m, true)).join("")}</section>` : ""}</div>` : known_(c)}`;
  const facts = [span(c), c.place, `${c.teams.length || c.count} ${plural(c.teams.length || c.count, "команда", "команди", "команд")}`, formatOf(c) && FORMATS[formatOf(c)][0]].filter(Boolean).map(esc).join(", ");
  return `<div class="cup"><section class="panel"><div class="cup-head"><button class="icon" type="button" data-cup-do="back" aria-label="Усі турніри"><span style="display:grid;transform:scaleX(-1)">${ICON.go}</span></button><div class="cup-name"><h2>${esc(c.name)} ${rank(c)}</h2><p class="soft">${facts}</p></div><div class="btns"><button class="icon" type="button" data-cup-do="edit" aria-label="Назва, дати, мапи й команди">${ICON.pen}</button><button class="icon" type="button" data-cup-do="remove" aria-label="Прибрати турнір">${ICON.bin}</button></div></div>
    <label class="switch"><span><b>${c.feed === null ? "Чернетки розкладу на кожен день" : "Чернетки розкладу й результатів"}</b><small>З'являться в «Постах» і оновлюватимуться самі, коли матчі зміняться</small></span><input type="checkbox" role="switch" data-cup-auto ${c.auto ? "checked" : ""}></label>
    ${c.feed === null ? "" : `<label class="switch"><span><b>Оновлювати автоматично</b><small>Дати, команди, час і рахунки. Те, що ви змінили самі, лишається</small></span><input type="checkbox" role="switch" data-cup-feed ${c.feed ? "checked" : ""}></label>`}</section>
    <div class="pick">${[["days", "Матчі"], ["tree", "Групи й сітка"], ["teams", "Команди й мапи"]].map(([k, n])=>`<button type="button" data-cup-view="${k}" aria-pressed="${k === view}">${n}</button>`).join("")}</div>${body}</div>`;
}
// Скільки місць іще без команд
const left = (c)=>{ const n = c.count - c.teams.length; return `${n} ${plural(n, "місце чекає", "місця чекають", "місць чекають")}`; };
const rank = (c)=>c.tier ? `<span class="badge tier${c.tier}">Tier ${c.tier}</span>` : "";
// Поки матчів немає: що про турнір уже відомо, а чого чекаємо
function known_(c){
  const f = formatOf(c), li = (ok, b, note = "")=>`<li class="${ok ? "" : "late"}">${ok ? OK : ICON.clock}<span><b>${b}</b>${note ? `<small>${note}</small>` : ""}</span></li>`;
  const teams = c.count ? `${c.teams.length} з ${c.count}` : c.teams.length;
  return `<section class="panel"><h2>Що вже відомо</h2><ul class="have">${li(c.start, "Дати", esc(span(c)))}${li(f, "Формат", f ? FORMATS[f][0] : "Виберіть його, коли оголосять")}${li(c.teams.length && c.teams.length >= c.count, `Команди${teams ? `: ${teams}` : ""}`, c.teams.length && c.teams.length >= c.count ? "" : c.teams.length ? left(c) : "Ще не оголошено")}${li(false, "Матчі", "Додайте їх по одному, вставте списком або складіть сітку")}</ul></section>`;
}
const OK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>`;

/* ---------- СПИСОК ТУРНІРІВ ---------- */
const at = (m)=>m.day + " " + m.time;
const clock = ()=>new Date().toLocaleString("sv-SE", { timeZone:"Europe/Kyiv" }).slice(0, 16);
// Матч почався менш як три години тому, а рахунку ще немає
const going = (m)=>{ const now = clock(), from = new Date(Date.now() - 3 * 36e5).toLocaleString("sv-SE", { timeZone:"Europe/Kyiv" }).slice(0, 16); return !m.won && m.time && at(m) <= now && at(m) > from; };
// Кольори карток, що тривають, чергуються
function liveCard(c){
  const all = K.resolve(c.matches), stages = c.blocks.map(b=>{ const l = all.filter(m=>m.block === b.id); return { name:b.name || FORMATS[K.format(b)][0], share:l.filter(m=>m.won).length / (l.length || 1) }; }), now = stages.findIndex(s=>s.share < 1);
  const open = all.filter(m=>m.day && m.time && !m.won && (m.ta || m.tb)).sort((a, b)=>at(a) < at(b) ? -1 : 1), m = open.find(going) || open.find(m=>at(m) > clock());
  return `<button class="live-cup" type="button" data-cup-open="${esc(c.id)}"><span class="top"><span><b>${esc(c.name)}</b><small>${[span(c), c.place].filter(Boolean).map(esc).join(", ")}</small></span>${rank(c)}</span>
    ${stages.length ? `<span class="stages">${stages.map((s, i)=>`<span class="${i === now ? "cur" : ""}"><i style="--p:${Math.round(s.share * 100)}%"></i>${esc(s.name)}</span>`).join("")}</span>` : ""}
    <span class="next">${m ? `${[m.ta, m.tb].filter(Boolean).map(logo).join("")}<span><b>${esc(m.ta || "TBD")} – ${esc(m.tb || "TBD")}</b><small>${esc(m.stage) || "Матч"}, BO${m.bo}</small></span><strong>${going(m) ? "Триває" : m.day === iso(new Date()) ? m.time : show(m.day, { day:"numeric", month:"short" })}</strong>` : `<span>${c.matches.length ? "Найближчих матчів немає" : "Матчів ще немає"}</span>`}</span></button>`;
}
function item(c){
  const d = c.start || c.end, full = c.teams.length >= c.count, over = c.end && c.end < iso(new Date()), last = over && K.resolve(c.matches).filter(m=>m.won && m.block && (m.side === "f" || m.stage === "Фінал")).pop(), first = last && (last.won === 1 ? last.ta : last.tb);
  const state = first ? `${logo(first)}<span>Перемогли ${esc(first)}</span>` : c.teams.length ? `${c.teams.slice(0, 4).map(logo).join("")}<span>${full ? c.teams.length : `${c.teams.length} з ${c.count}`} ${full ? plural(c.teams.length, "команда", "команди", "команд") : "команд"}</span>` : `${ICON.clock}<span>Чекаємо команди</span>`;
  return `<button class="ev" type="button" data-cup-open="${esc(c.id)}"><span class="date">${d ? `<b>${+d.slice(8)}</b><small>${show(d, { month:"short" }).replace(".", "")}</small>` : "<b>?</b>"}</span><span class="ev-name"><b>${esc(c.name)} ${rank(c)}</b><small>${[span(c), c.place].filter(Boolean).map(esc).join(", ")}</small></span><span class="ev-state ${c.teams.length ? "" : "late"}">${state}</span>${ICON.go}</button>`;
}
function todayPanel(list){
  const today = iso(new Date()), groups = list.map(c=>[c, (K.byDay(c.matches)[today] || []).filter(m=>m.ta || m.tb)]).filter(([, l])=>l.length);
  return `<section class="panel"><div class="head"><h2>Сьогодні, ${show(today)}</h2></div>${groups.map(([c, l])=>`<div class="of-cup"><h3>${esc(c.name)}</h3>${l.some(m=>m.ta && m.tb) ? `<button class="btn sm" type="button" data-do="cup-post" data-v="news8 ${esc(c.id)}">Зробити розклад</button>` : ""}</div>${l.map(m=>row({ ...m, cupId:c.id, stage:going(m) ? "Триває" : m.stage })).join("")}`).join("") || `<p class="soft">Матчів сьогодні немає</p>`}</section>`;
}
const DOTS = { grid:"--main", base:"--warn", cup:"--warn", teams:"--main", score:"--good" };
const stamp = (t)=>{ const d = new Date(t); return iso(d) === iso(new Date()) ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`; };
const logPanel = ()=>store.feed?.log.length ? `<section class="panel cup-log"><div class="head"><h2>Що додалося саме</h2></div><ul class="feed">${store.feed.log.map(x=>`<li><time>${stamp(x.at)}</time><span class="dot" style="--c:var(${DOTS[x.type]})"></span><div><b>${esc(x.name)}</b><small>${esc(x.text)}</small></div></li>`).join("")}</ul></section>` : "";
function feedSheet(){
  const f = store.feed || {}, li = (ok, b, note)=>`<li class="${ok ? "" : "late"}">${ok ? OK : ICON.clock}<span><b>${b}</b><small>${note}</small></span></li>`;
  const sw = (k, b, note)=>`<label class="switch"><span><b>${b}</b><small>${note}</small></span><input type="checkbox" role="switch" name="${k}" ${f[k] ? "checked" : ""}></label>`;
  app.open("Автододавання турнірів", `${sw("t1", "Tier 1", "Мейджори, IEM, BLAST, PGL та інші події рівня S")}${sw("t2", "Tier 2", "Події рівня A")}${sw("tell", "Писати в чат бота", "Коли з'явився турнір або команди")}${sw("grid", "Складати сітку", "Коли відомі формат і всі пари. Вашу сітку бот не чіпає")}${sw("drafts", "Чернетки для нових турнірів", "Розклад на день і результат після матчу")}
    <ul class="have">${li(true, "Великі турніри", "Оголошений календар ESL, BLAST, PGL та інших")}${li(f.matches, "Матчі й рахунки", f.matches ? "GGScore, рахунки що 3 години" : "Впишіть GGSCORE_KEY у Railway")}</ul>${f.error ? `<p class="bad">${esc(f.error)}</p>` : ""}<p class="soft">Прибраний турнір сам не повертається.</p>`, async ()=>{
      const v = Object.fromEntries(["t1", "t2", "tell", "drafts", "grid"].map(k=>[k, $(`[name=${k}]`, sheet).checked]));
      store.feed = (await api.act("feed-save", v)).feed; draw(); toast("Збережено");
    }, "Зберегти");
}
function listPage(){
  const today = iso(new Date()), over = (c)=>c.end && c.end < today, on = (c)=>c.start && c.start <= today && !over(c), first = (a, b)=>(a.start || "9") < (b.start || "9") ? -1 : 1;
  const l = store.cups.filter(c=>!tier || c.tier === tier).sort(first), live = l.filter(on), soon = l.filter(c=>!on(c) && !over(c)), past = l.filter(over).reverse();
  const tools = `<div class="cup-tools"><div class="pick">${[[0, "Усі"], [1, "Tier 1"], [2, "Tier 2"]].map(([k, n])=>`<button type="button" data-cup-tier="${k}" aria-pressed="${k === tier}">${n}</button>`).join("")}</div><div class="btns"><button class="btn main" type="button" data-cup-do="new">Додати турнір</button><button class="btn" type="button" data-cup-do="paste">Список з HLTV</button><button class="btn" type="button" data-cup-do="feed" aria-label="Автододавання">${ICON.setup}<span>Автододавання</span></button></div></div>`;
  if(!store.cups.length) return tools + (store.at ? `<section class="panel"><div class="empty"><b>Турнірів ще немає</b>Додайте турнір, і його матчі можна буде брати в пости.</div></section>` : `<p class="soft">Завантажую турніри…</p>`);
  const none = (t)=>`<section class="panel"><p class="soft">${tier ? `У Tier ${tier} ${t}` : t[0].toUpperCase() + t.slice(1)}</p></section>`;
  if(when === "old") return tools + (past.length ? `<section class="panel evs">${past.map(item).join("")}</section>` : none("завершених турнірів ще немає"));
  if(when === "all"){
    const months = {};
    for(const c of l) (months[(c.start || c.end).slice(0, 7)] ||= []).push(c);
    return tools + (Object.entries(months).map(([k, x])=>`<section class="panel evs"><h2>${k ? show(k + "-01", { month:"long", year:"numeric" }).replace(" р.", "").replace(/^./, c=>c.toUpperCase()) : "Без дати"}</h2>${x.map(item).join("")}</section>`).join("") || none("турнірів немає"));
  }
  return `${tools}<div class="cup-cols"><div class="cup-main">${live.length ? `<div class="lives">${live.map(liveCard).join("")}</div>` : ""}${soon.length ? `<section class="panel evs"><h2>Скоро</h2>${soon.map(item).join("")}</section>` : live.length ? "" : none("найближчих турнірів немає")}</div><div class="cup-side">${todayPanel(l)}${logPanel()}</div></div>`;
}
function draw(){
  const box = $("#cups"), acts = $("#cups-acts");
  if(!box) return;
  const c = cup(), kept = [...box.querySelectorAll(".tree")].map(t=>t.scrollLeft);
  if(acts) acts.innerHTML = c ? "" : `<div class="pick">${[["now", "Зараз і скоро"], ["all", "Календар"], ["old", "Завершені"]].map(([k, n])=>`<button type="button" data-cup-when="${k}" aria-pressed="${k === when}">${n}</button>`).join("")}</div>`;
  box.innerHTML = c ? page(c) : listPage();
  box.querySelectorAll(".tree").forEach((t, i)=>{ if(kept[i]) t.scrollLeft = kept[i]; });
}
// Рядки картки для поста: «шаблон турнір матч», для розкладу дня без матчу
function draft(v){
  const [tpl, cid, mid] = v.split(" "), c = store.cups.find(x=>x.id === cid), name = c.name.replace(/,/g, " "), dm = (d)=>d ? ` | ${d.slice(8)}.${d.slice(5, 7)}` : "";
  const line = (m)=>`${m.ta} vs ${m.tb} ${m.time || "15:00"} bo${m.bo}`;
  if(tpl === "news8"){ const today = iso(new Date()), st = new Set(K.byDay(c.matches)[today].filter(m=>m.ta && m.tb).map(m=>m.stage || "")); return { tpl, body:K.hello(c, today, st.size === 1 ? [...st][0] : "", c.smile), lines:[name + dm(today), ...K.byDay(c.matches)[today].filter(m=>m.ta && m.tb).slice(0, 12).map(line)].join("\n") }; }
  const m = K.resolve(c.matches).find(x=>x.id === mid);
  return tpl === "news7" ? { tpl, lines:[`${m.ta} vs ${m.tb}`, name, `bo${m.bo}`, m.stage, `${m.x}-${m.y}`].join("\n") } : { tpl, lines:`${[name, m.stage].filter(Boolean).join(", ")}${dm(m.day)}\n${line(m)}` };
}

/* ---------- ВІКНА ---------- */
// Вибір команд: торкнулися, щоб додати або прибрати. list живе, доки відкрите вікно
function chooser(box, list, options, changed = ()=>{}, most = 10){
  let q = "";
  const chip = (t, on)=>`<button class="chip-team" type="button" data-t="${esc(t)}" aria-pressed="${on}">${logo(t)}${esc(t)}</button>`;
  const found = ()=>{ const s = q.toLowerCase(), l = options().filter(t=>!list.includes(t) && t.toLowerCase().includes(s)); return `${l.slice(0, q ? 12 : most).map(t=>chip(t, false)).join("")}${q.trim() && ![...l, ...list].some(t=>t.toLowerCase() === s.trim()) ? `<button class="chip-team" type="button" data-t="${esc(q.trim())}">Додати «${esc(q.trim())}»</button>` : ""}`; };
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
  const teams = [...(c?.teams || [])], had = formatOf(c);
  const lvl = { tier:c?.tier || 0 };
  let f = had, maps = [...(c?.maps || store.pool)];
  app.open(c ? "Змінити турнір" : "Новий турнір", `<div class="fields"><div><label for="c-name">Назва</label><input id="c-name" maxlength="60" value="${esc(c?.name || "")}" placeholder="BLAST Open Lisbon 2027" autocomplete="off" required></div>
    <div class="pair" style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div><label for="c-start">Початок</label><input id="c-start" type="date" value="${c?.start || iso(new Date())}"></div><div><label for="c-end">Кінець</label><input id="c-end" type="date" value="${c?.end || ""}"></div></div>
    <div class="pair" style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div><label for="c-place">Місце</label><input id="c-place" maxlength="40" value="${esc(c?.place || "")}" placeholder="Краків" autocomplete="off"></div><div><label for="c-size">Скільки команд <small>буде</small></label><input id="c-size" type="number" inputmode="numeric" min="0" max="64" value="${c?.count || ""}" placeholder="16"></div></div>
    <div><label>Рівень</label>${seg("tier", [[1, "Tier 1"], [2, "Tier 2"], [0, "Інший"]], lvl.tier)}</div>
    <div><label>Формат${c?.blocks.length > 1 ? " <small>першого етапу</small>" : ""}</label>${formats(f, !c?.blocks.length)}</div>
    <div><label>Мапи <small id="c-count"></small></label><div id="c-maps"></div></div>
    <div><label>Команди</label><div id="c-teams"></div></div></div>`, async ()=>{
      const v = { name:$("#c-name").value, start:$("#c-start").value, end:$("#c-end").value, place:$("#c-place").value, count:+$("#c-size").value || 0, tier:lvl.tier, teams, format:f, maps };
      if(maps.length < 3 || maps.length > 9) throw new Error("Виберіть від 3 до 9 мап");
      const r = await save(x=>Object.assign(x, v), c ? store.cups.find(x=>x.id === c.id) || c : { blocks:[], matches:[], auto:false });
      id = r.id;
      // Далі одразу складаємо етап під вибраний формат
      if(f && (f !== had || !c)){ view = "tree"; draw(); if(pools(f) && teams.length < 3) toast("Додайте команди, і групи можна буде скласти"); else sheet.addEventListener("close", ()=>setTimeout(()=>stage(cup(), cup().blocks[0], f)), { once:true }); }
    }, c ? "Зберегти" : "Створити");
  pickFormat(f, (v)=>{ f = v; });
  segs(lvl, ()=>{});
  chooser($("#c-teams"), teams, known);
  mapPicker($("#c-maps"), maps, ()=>{ $("#c-count").textContent = `вибрано ${maps.length}`; });
}
const mapChip = (m, on)=>`<button class="chip-team of-map" type="button" data-m="${esc(m)}" aria-pressed="${on}"><img src="/api/map/${encodeURIComponent(m)}.webp" alt="" loading="lazy">${esc(m)}</button>`;
// Мапи турніру: торкнулися, щоб додати або прибрати. Тут же додають нову мапу з фото
function mapPicker(box, list, changed){
  const about = ()=>app.state().known;
  box.innerHTML = `<div class="clubs" data-maps></div><div class="new-map" hidden><label for="n-map">Назва нової мапи</label><input id="n-map" type="text" maxlength="14" placeholder="Season" autocomplete="off" autocapitalize="off"><label class="btn file"><input type="file" accept="image/png,image/jpeg,image/webp"><span>Вибрати фото</span></label><div class="btns"><button class="btn main" type="button" data-save>Додати мапу</button><button class="btn" type="button" data-hide>Скасувати</button></div><p class="err" role="status"></p><p class="soft" data-own></p></div>`;
  const form = $(".new-map", box), name = $("#n-map"), file = $("input[type=file]", box), err = $(".err", box);
  const paint = ()=>{
    $("[data-maps]", box).innerHTML = about().maps.map(m=>mapChip(m, list.includes(m))).join("") + `<button class="chip-team" type="button" style="padding:5px 12px" data-new>+ Нова мапа</button>`;
    $("[data-own]", box).innerHTML = about().own?.length ? `Додані вами: ${about().own.map(m=>`<button class="btn" type="button" data-drop="${esc(m)}">Прибрати ${esc(m)}</button>`).join(" ")}` : "";
    changed();
  };
  const show = (on)=>{ form.hidden = !on; err.textContent = ""; if(on) name.focus(); };
  const take = (r)=>{ Object.assign(about(), { maps:r.maps, own:r.own }); for(const m of [...list]) if(!r.maps.includes(m)) list.splice(list.indexOf(m), 1); };
  const add = async (b)=>{
    err.textContent = ""; b.disabled = true;
    try{
      if(!name.value.trim()) throw new Error("Впишіть назву мапи");
      if(!file.files[0]) throw new Error("Додайте фото мапи");
      const r = await api.act("map-add", { name:name.value, media:await api.upload(file.files[0], ()=>{}) });
      take(r); if(list.length < 9) list.push(r.name);
      name.value = file.value = ""; $(".file span", box).textContent = "Вибрати фото"; show(false); paint();
    }catch(x){ err.textContent = x.message; }
    b.disabled = false;
  };
  file.onchange = ()=>{ $(".file span", box).textContent = file.files[0]?.name || "Вибрати фото"; };
  name.oninput = ()=>{ err.textContent = ""; };
  name.onkeydown = (e)=>{ if(e.key === "Enter"){ e.preventDefault(); add($("[data-save]", box)); } };
  box.onclick = async (e)=>{
    const b = e.target.closest("button"), d = b?.dataset;
    if(!d) return;
    if(d.m){ if(list.includes(d.m)) list.splice(list.indexOf(d.m), 1); else if(list.length < 9) list.push(d.m); else return toast("На картку вето вміщується до 9 мап"); paint(); }
    else if("new" in d) show(form.hidden);
    else if("hide" in d) show(false);
    else if("save" in d) add(b);
    // Перше торкання лише перепитує
    else if(d.drop && !d.sure){ d.sure = 1; b.textContent = `Точно прибрати ${d.drop}?`; }
    else if(d.drop) try{ take(await api.act("map-remove", { name:d.drop })); paint(); }catch(x){ err.textContent = x.message; }
  };
  paint();
}
function editMatch(c, mid){
  const m = mid && K.resolve(c.matches).find(x=>x.id === mid), was = [m?.ta || "", m?.tb || ""], pick = [...was], later = !!(m?.rec && m.col), fed = later ? [true, true] : [m?.fa, m?.fb];
  // Хто стоїть тут за результатами попередніх матчів, без вписаного вручну
  const bare = m && K.resolve(c.matches.map(x=>x.id === mid ? { ...x, a:"", b:"", pa:false, pb:false } : x)).find(x=>x.id === mid), auto = [bare?.ta || "", bare?.tb || ""];
  const last = [...c.matches].filter(x=>x.day).sort((a, b)=>a.day + a.time < b.day + b.time ? -1 : 1).pop();
  let at = pick[0] && !pick[1] ? 1 : 0, bo = m?.bo || 3;
  const wait = (f)=>{ if(later) return `Рахунок ${m.rec.replace("-", "–")}`; const s = c.matches.find(x=>x.id === f?.m); return s ? `${f.win ? "Переможець" : "Хто програє"}: ${s.stage}` : ""; };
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
        // У швейцарці пару зберігаємо цілою: час і рахунок належать саме їй
        if(later && pick[0] && pick[1]) Object.assign(t, { a:pick[0], b:pick[1], pa:pick[0] !== auto[0], pb:pick[1] !== auto[1] });
        else [["a", "pa"], ["b", "pb"]].forEach(([k, pin], i)=>{
          if(fed[i] && pick[i] === was[i]) return;
          t[k] = fed[i] && pick[i] === auto[i] ? "" : pick[i];
          t[pin] = !!(fed[i] && t[k]);
        });
        for(const p of pick) if(p && !x.teams.includes(p)) x.teams.push(p);
      });
    }, "Зберегти");
  const paint = ()=>{
    $("#m-duo").innerHTML = [0, 1].map(i=>`<button type="button" class="team" data-side="${i}" aria-pressed="${i === at}">${pick[i] ? `${logo(pick[i])}<span>${esc(pick[i])}</span>` : `<i>+</i><span class="soft">${esc(!m?.wait && wait(i ? m?.fb : m?.fa) || "Команда")}</span>`}</button>`).join("<i>VS</i>");
    const own = [0, 1].filter(i=>fed[i] && pick[i] && pick[i] !== auto[i]);
    $("#m-hint").hidden = !own.length;
    $("#m-hint").textContent = own.length ? `${own.map(i=>pick[i]).join(" і ")}: вписано вручну, результати попередніх матчів цього не змінять. Щоб повернути як у сітці, виберіть команду вгорі й торкніться ще раз.` : "";
    $("#m-bo").innerHTML = [1, 3, 5].map(n=>`<button type="button" data-bo="${n}" aria-pressed="${n === bo}">BO${n}</button>`).join("");
  };
  $("#m-duo").onclick = (e)=>{ const b = e.target.closest("[data-side]"); if(b){ const i = +b.dataset.side; if(i === at) pick[i] = fed[i] ? auto[i] : ""; at = i; paint(); } };
  $("#m-bo").onclick = (e)=>{ const b = e.target.closest("[data-bo]"); if(b){ bo = +b.dataset.bo; paint(); } };
  {
    const box = $("#m-teams"), equal = later ? K.resolve(c.matches).filter(x=>x.block === m.block && x.rec === m.rec).flatMap(x=>[x.ta, x.tb]).filter(Boolean) : [];
    // Швейцарка: спершу команди з тим самим рахунком
    const options = ()=>[...new Set([...equal, ...c.teams, ...(c.teams.length ? [] : known())])];
    const none = [];
    chooser(box, none, ()=>$("input", box)?.value ? [...new Set([...c.teams, ...known()])] : options(), ()=>{ const t = none.pop(); if(!t) return; pick[at] = t; if(!pick[1 - at]) at = 1 - at; paint(); $("[data-on]", box).innerHTML = ""; }, 64);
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
// Хто пройшов з останнього етапу, у порядку пар плейоф. Поки не всі матчі зіграно, порожньо; немає такого етапу: null
function passed(c){
  const b = c.blocks[c.blocks.length - 1], list = b && K.resolve(c.matches).filter(m=>m.block === b.id), done = list?.every(m=>m.won);
  if(b?.type === "swiss"){
    const l = done ? K.ranks(list).filter(r=>r.win === K.SWISS[b.size]).map(r=>r.team) : [], n = b.size / 2, order = [1];
    // Перший проти останнього, і двоє найсильніших зустрінуться лише у фіналі: 1-8, 4-5, 2-7, 3-6
    for(let k = 2; k <= n; k *= 2) for(let i = order.length - 1; i >= 0; i--) order.splice(i + 1, 0, k + 1 - order[i]);
    return { size:n, teams:l.length ? order.map(i=>l[i - 1]) : [] };
  }
  if(b?.type !== "groups" || b.groups.length < 2) return null;
  // Двоє найкращих із групи: перше місце проти другого місця сусідньої групи
  const g = b.groups.map(x=>K.standings(list.filter(m=>m.group === x.name), x.teams));
  return { size:g.length * 2, teams:done ? g.flatMap((x, i)=>[x[0], (g[i ^ 1] || x)[1]]).map(r=>r?.team || "") : [] };
}
/* Етап турніру: формат, потім його налаштування і команди. old: етап, який змінюємо, f: формат, вибраний раніше.
   rows: рядки команд, останній: хто не грає в етапі */
function stage(c, old, f = old ? K.format(old) : c.blocks.length ? "single" : c.format || "single"){
  const id_ = old?.id || "b" + uid(), was = old && K.seeds(old, c.matches), before = !old && passed(c), known_ = old && K.format(old);
  const v = { size:0, n:0, legs:old?.legs || 1, bo:"mix", third:!!old && c.matches.some(m=>m.block === old.id && m.side === "t") }, rows = [];
  const sizes = ()=>pools(f) ? [1, 2, 4, 8] : f === "swiss" ? [8, 16, 32] : [...new Set([...(v.size === 2 ? [2] : []), ...(f === "single" ? [4, 6, 8, 12, 16] : [4, 8, 16])])];
  const spread = (l)=>Array.from({ length:v.n }, (_, g)=>l.filter((_, i)=>i % v.n === g));
  // Команди етапу підряд і ті, хто поза ним
  const flat = ()=>{ const g = rows.slice(0, -1), l = []; for(let i = 0; g.some(x=>i < x.length); i++) for(const x of g) if(i < x.length) l.push(x[i]); return l; };
  const place = (l, rest)=>{
    let on;
    if(pools(f)){
      l = (l.some(Boolean) ? l : rest).filter(Boolean);
      on = spread(f === "gsl" ? l.slice(0, v.n * 4) : l);
    }else{
      // Місця, яких раніше не було, займають команди поза етапом
      const more = rest.filter(t=>t && !l.includes(t));
      on = [Array.from({ length:v.size }, (_, i)=>i < l.length ? l[i] : more[i - l.length] || "")];
    }
    rows.splice(0, rows.length, ...on, [...new Set([...l, ...rest])].filter(t=>t && !on.flat().includes(t)));
  };
  // Розмір етапу під n команд: групи приблизно по 4, у сітці всім є місце
  const count = (n)=>{
    const l = sizes();
    if(pools(f)) v.n = l.filter(x=>x <= Math.max(1, Math.round(n / 4)) && n / x >= (f === "gsl" ? 4 : 3)).pop() || 1;
    else v.size = l.find(x=>x >= n) || l[l.length - 1];
  };
  // У Swiss перша команда посіву грає з першою другої половини: 1-9, 2-10
  const halves = (l)=>f === "swiss" ? Array.from({ length:v.size }, (_, i)=>l[(i >> 1) + (i % 2 ? v.size / 2 : 0)] || "") : l;
  if(old && known_ === f){
    if(pools(f)){ v.n = was.length; rows.push(...was.map(l=>[...l]), c.teams.filter(t=>!was.flat().includes(t))); }
    else{ v.size = was.length; rows.push([...was], c.teams.filter(t=>!was.includes(t))); }
  }else{
    const l = old ? was.flat() : !before ? c.teams : before.teams.length ? before.teams : Array(before.size).fill("");
    count(l.length || 8);
    place(before || old ? l : halves(l), c.teams);
  }
  const make = ()=>{ const g = rows.slice(0, -1); return pools(f) ? { id:id_, type:"groups", mode:f === "gsl" ? "double" : "round", legs:v.legs, cut:known_ === f ? old.cut : 0, name:old?.name || "", groups:g.map((l, i)=>({ name:"ABCDEFGH"[i], teams:l.filter(Boolean) })) }
    : { id:id_, type:f, size:v.size, cut:known_ === f ? old.cut : 0, name:old?.name || "", teams:g[0], third:f === "single" && v.third, mix:v.bo === "mix" }; };
  app.open(old ? "Змінити етап" : c.blocks.length ? "Новий етап" : "Сітка турніру", `<div class="fields"><div><label>Формат</label>${formats(f)}</div><div id="s-set" class="fields"></div><div id="s-rows"></div><div id="s-more"></div><p class="soft" id="s-lost" hidden></p></div>`, async ()=>{
    const b = make();
    if(f === "gsl" && b.groups.some(x=>x.teams.length !== 4 && !(b.cut && x.teams.length === 8))) throw new Error("У GSL в кожній групі має бути 4 команди");
    if(f === "round" && b.groups.some(x=>x.teams.length < 2 || x.teams.length > 12)) throw new Error("У групі має бути від 2 до 12 команд");
    await put(b, rows.slice(0, -1).flat());
  }, old ? "Зберегти" : "Створити");
  // Унизу пар завжди є один TBD, щоб можна було звільнити місце
  const changed = ()=>{ if(!pools(f)) rows[1] = [...rows[1].filter(Boolean), ""]; warn(c, old, make()); };
  const paint = arrange($("#s-rows"), rows, (chip, line)=>pools(f)
    ? `<small class="soft" style="display:block;margin-bottom:10px">Торкніться двох команд, щоб поміняти їх місцями, або команди й «Сюди», щоб перенести її в іншу групу.</small><div style="display:grid;gap:12px">${rows.map((_, g)=>`<div><b>${g < rows.length - 1 ? `Група ${"ABCDEFGH"[g]}` : "Не грають у групах"}</b>${line(g)}</div>`).join("")}</div>`
    : `<label>Пари першого раунду</label><small class="soft" style="display:block;margin-bottom:10px">Торкніться двох команд, щоб поміняти їх місцями. Команди, яких ще не знаєте, лишіть як TBD.</small>${rows[0].map((_, i)=>f === "single" && rows[0].length % 3 === 0 && i >= rows[0].length / 3 * 2 ? `${i === rows[0].length / 3 * 2 ? `<label style="margin-top:12px">Починають із другого раунду</label>` : ""}<div style="margin-bottom:8px">${chip(0, i)}</div>` : i % 2 ? "" : `<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">${chip(0, i)}<small>VS</small>${chip(0, i + 1)}</div>`).join("")}<div style="margin-top:14px"><b>Поза етапом</b>${line(1)}</div>`, changed, ()=>pools(f));
  const settings = ()=>{
    const one = (label, html)=>`<div><label>${label}</label>${html}</div>`;
    $("#s-set").innerHTML = (pools(f) ? one("Скільки груп", seg("n", [...new Set([...sizes(), v.n])].sort((a, b)=>a - b).map(n=>[n, n]), v.n)) : one("Скільки команд", seg("size", sizes().map(n=>[n, n]), v.size)))
      + (f === "round" ? one("Скільки разів грає кожна пара", seg("legs", [[1, "Один"], [2, "Два"]], v.legs)) : "")
      + (f === "swiss" ? `<small class="soft">Щоб пройти далі, треба ${K.SWISS[v.size]} перемоги, ${K.SWISS[v.size]} поразки означають виліт.</small>${known_ === "swiss" ? "" : one("Формат матчів", seg("bo", [["mix", "BO1, вирішальні BO3"], ["all", "Усі BO3"]], v.bo))}` : "")
      + (f === "single" ? `<label class="check"><input type="checkbox" id="p-third" ${v.third ? "checked" : ""}><span>Матч за 3-тє місце</span></label>` : "");
    if($("#p-third")) $("#p-third").onchange = (e)=>{ v.third = e.target.checked; paint(); };
    segs(v, ()=>{ if(pools(f) ? v.n !== rows.length - 1 : v.size !== rows[0].length) place(flat(), rows[rows.length - 1]); settings(); paint(); });
  };
  pickFormat(f, (next)=>{ const l = flat(), rest = rows[rows.length - 1], same = !pools(f) && !pools(next); f = next; if(!same || !sizes().includes(v.size)) count(l.filter(Boolean).length || 8); place(l, rest); settings(); paint(); });
  settings(); paint(); extra($("#s-more"), rows, paint);
}
function segs(v, paint){
  sheet.querySelectorAll("[data-seg]").forEach(s=>{ s.onclick = (e)=>{ const b = e.target.closest("[data-v]"); if(!b) return; const k = s.dataset.seg; v[k] = typeof v[k] === "number" ? +b.dataset.v : b.dataset.v; s.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed", x === b)); paint(); }; });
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
  "new":()=>edit(null), edit:()=>edit(cup()), back:()=>{ id = ""; draw(); scrollTo(0, 0); }, match:()=>editMatch(cup()), paste:()=>paste(cup()), feed:feedSheet, stage:()=>stage(cup()),
  remove:()=>{ const c = cup(); sure("Прибрати турнір?", `«${esc(c.name)}» зникне разом із матчами й чернетками розкладу, які ще не вийшли.`, "Прибрати", async ()=>{ await api.act("cup-remove", { id:c.id }); store.cups = store.cups.filter(x=>x.id !== c.id); id = ""; draw(); }); },
  redo:(v)=>{ const c = cup(), b = c.blocks.find(x=>x.id === v); stage(c, b); },
  cut:(v)=>sure("Прибрати етап?", "Його матчі й результати теж зникнуть.", "Прибрати", ()=>save(x=>{ x.blocks = x.blocks.filter(b=>b.id !== v); x.matches = x.matches.filter(m=>m.block !== v); }))
};
document.addEventListener("click", (e)=>{
  if(!e.target.closest("#cups,#cups-acts")) return;
  const b = e.target.closest("button"), d = b?.dataset;
  if(!d) return;
  if(d.cupOpen){ id = d.cupOpen; view = "days"; draw(); scrollTo(0, 0); }
  else if(d.cupView){ view = d.cupView; draw(); }
  else if(d.cupWhen){ when = d.cupWhen; draw(); }
  else if(d.cupTier){ tier = +d.cupTier; draw(); }
  else if(d.cupMatch) editMatch(cup() || store.cups.find(c=>c.id === d.of), d.cupMatch);
  else if(d.cupDo) try{ DO[d.cupDo](d.v); }catch(x){ toast(x.message); }
});
document.addEventListener("change", async (e)=>{
  const auto = "cupAuto" in e.target.dataset;
  if(!auto && !("cupFeed" in e.target.dataset) || busy) return;
  busy = true;
  const on = e.target.checked;
  if(!auto){ try{ await save(x=>{ x.feed = on; }); toast(on ? "Турнір оновлюватиметься сам" : "Тепер турнір міняєте лише ви"); }catch(x){ toast(x.message); draw(); } busy = false; return; }
  try{ await save(x=>{ x.auto = on; }); toast(on ? "Чернетки з'являться в «Постах», категорія «Розклад»" : "Чернетки розкладу прибрано"); }catch(x){ toast(x.message); draw(); }
  busy = false;
});
// Огляд теж показує матчі, тож про нові дані дізнається подією «cups»
document.addEventListener("drawn", ()=>{ draw(); store.load().then(()=>{ draw(); document.dispatchEvent(new Event("cups")); }).catch(x=>{ if($("#cups")) toast(x.message); }); });
return { show:(x)=>{ id = x; view = "days"; }, draft };
};
}
