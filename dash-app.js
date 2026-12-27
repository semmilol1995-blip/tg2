// Інтерфейс дашборда. Дані приходять з /api/state, дії йдуть через act().
{
const $ = (s, r = document)=>r.querySelector(s);
const esc = (s)=>String(s ?? "").replace(/[&<>"']/g, c=>({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);
const link = (u)=>/^https:\/\//.test(u || "") ? esc(u) : "";
const num = (n)=>Math.round(n || 0).toLocaleString("uk-UA");
const one = (n)=>n.toFixed(1).replace(/\.0$/, "").replace(".", ",");
const big = (n)=>n >= 1e6 ? one(n / 1e6) + " млн" : n >= 1e5 ? Math.round(n / 1e3) + " тис." : n >= 1e4 ? one(n / 1e3) + " тис." : num(n);
const plural = (n, a, b, c)=>{ n = Math.abs(n); const d = n % 10, h = n % 100; return d === 1 && h !== 11 ? a : d > 1 && d < 5 && (h < 12 || h > 14) ? b : c; };
const day = (t)=>new Date(t).toLocaleDateString("uk-UA", { day:"numeric", month:"short" });
const full = (t)=>new Date(t).toLocaleString("uk-UA", { day:"numeric", month:"short", hour:"2-digit", minute:"2-digit" });
const dur = (s)=>s >= 3600 ? `${Math.floor(s / 3600)} год ${Math.floor(s % 3600 / 60)} хв` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const shown = ()=>Object.fromEntries(Object.entries(NETS).filter(([k])=>k !== "youtube" || !S.platforms.youtube.need));
const ago = (t)=>{ const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? "щойно" : m < 60 ? `${m} хв тому` : m < 1440 ? `${Math.round(m / 60)} год тому` : full(t); };
const median = (a)=>{ if(!a.length) return 0; const s = [...a].sort((x, y)=>x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const NETS = { telegram:"Telegram", youtube:"YouTube", tiktok:"TikTok", twitch:"Twitch" };
const TABS = { home:"Огляд", channels:"Канали", niche:"Ніша", advice:"Поради", posts:"Пости" };
const I = (d)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = { home:I('<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>'), channels:I('<path d="M5 20v-7M12 20V4M19 20v-11"/>'), niche:I('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
  advice:I('<path d="M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-.7.7-1 1.3-1 2H9c0-.7-.3-1.3-1-2z"/>'), posts:I('<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>'),
  setup:I('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'), close:I('<path d="M6 6l12 12M18 6 6 18"/>'), refresh:I('<path d="M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5"/>'), eye:I('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'), clock:I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), go:I('<path d="m9 5 7 7-7 7"/>') };

let fresh = false;                // чекаємо, поки бот підготує свіжі новини
let S = null, net = "telegram", days = 30, feed = "", queue = "wait", group = "news", drawn = "";

/* ---------- ЗВ'ЯЗОК ---------- */
const server = {
  async call(path, opt = {}){
    const r = await fetch(path, { ...opt, headers:{ "X-Dash":"1", ...opt.headers } }).catch(()=>{ throw new Error("Немає зв'язку з сервером"); });
    const d = await r.json().catch(()=>({}));
    if(!r.ok) throw Object.assign(new Error(d.error || "Помилка " + r.status), { status:r.status });
    return d;
  },
  state(){ return this.call("/api/state"); },
  act(name, body){ return this.call("/api/" + name, { method:"POST", body:JSON.stringify(body || {}) }); },
  image:(d)=>`/api/draft/${d.id}.webp?v=${d.v || ""}`,
  card:(k)=>`/api/card/${k}.jpg?${S.look}`,
  upload:(file, progress)=>new Promise((done, fail)=>{
    const x = new XMLHttpRequest();
    x.open("PUT", "/api/media?name=" + encodeURIComponent(file.name));
    x.setRequestHeader("X-Dash", "1");
    x.setRequestHeader("Content-Type", file.type || (/\.mov$/i.test(file.name) ? "video/quicktime" : "video/mp4"));
    x.upload.onprogress = (e)=>e.lengthComputable && progress(e.loaded / e.total);
    x.onload = ()=>{ let d = {}; try{ d = JSON.parse(x.response); }catch(e){} x.status === 200 ? done(d.id) : fail(new Error(d.error || "Помилка " + x.status)); };
    x.onerror = ()=>fail(new Error("Завантаження обірвалося, спробуйте ще раз"));
    x.send(file);
  })
};
const api = window.DEMO_API || server;

// Картинка не завантажилась: ще дві спроби, потім кнопка. error не спливає, тому ловимо на захопленні
addEventListener("error", (e)=>{
  const img = e.target;
  if(img.tagName !== "IMG" || !/^\/api\//.test(img.getAttribute("src") || "")) return;
  const src = img.getAttribute("src"), n = +img.dataset.tries || 0, box = img.parentElement;
  const again = ()=>{ if(img.isConnected && img.getAttribute("src") === src){ img.removeAttribute("src"); img.src = src; } };
  if(n < 2){ img.dataset.tries = n + 1; return setTimeout(again, 2500 * (n + 1)); }
  img.classList.add("bad");
  if(box.tagName === "SPAN") return;                 // плитка типу картки: лишається її смугасте тло
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn retry"; b.textContent = "Показати картинку ще раз";
  b.onclick = ()=>{ b.remove(); img.classList.remove("bad"); img.dataset.tries = 0; again(); };
  if(!box.querySelector(":scope>.retry")) img.after(b);
}, true);

let toastTimer;
function toast(t){ $("#toast").textContent = t; clearTimeout(toastTimer); toastTimer = setTimeout(()=>{ $("#toast").textContent = ""; }, 4500); }

let timer;
async function refresh(force){
  clearTimeout(timer);
  let next = 60e3;
  try{
    S = await api.state();
    if(fresh && !S.busy.includes("latest")){ fresh = false; toast(S.latest); }
    const typing = tab() === "setup" && $("form[data-dirty]", $("#app"));
    if(force || !typing) render(force);
    if(S.busy.length || S.videos.some(v=>Object.values(v.targets).some(t=>t.status === "working"))) next = 4000;
  }catch(e){
    if(e.status === 401) return login();
    if(!S) $("#app").innerHTML = `<p class="boot">${esc(e.message)}<br><br><button class="btn" data-do="reload">Спробувати ще раз</button></p>`;
    else toast(e.message);
  }
  timer = setTimeout(()=>document.hidden || refresh(), next);
}
document.addEventListener("visibilitychange", ()=>{ if(!document.hidden && S) refresh(); });

function login(){
  S = null; drawn = "";
  $("#app").innerHTML = `<div class="login"><form id="login"><h1>Смугастий дашборд</h1><div><label for="pw">Пароль</label><input id="pw" type="password" autocomplete="current-password" required></div><p class="err" role="alert"></p><button class="btn main">Увійти</button></form></div>`;
  $("#login").onsubmit = async (e)=>{ e.preventDefault(); try{ await api.act("login", { password:$("#pw").value }); refresh(true); }catch(x){ $("#login .err").textContent = x.message; } };
}

/* ---------- ОБЧИСЛЕННЯ ---------- */
const hist = (k)=>Object.entries(S.platforms[k].history).sort(([a], [b])=>a < b ? -1 : 1).map(([d, v])=>({ t:Date.parse(d + "T12:00:00"), ...v }));
function growth(k, n){              // зміна підписників: порівнюємо з найближчим знімком не пізніше n днів тому
  const h = hist(k);
  if(h.length < 2) return null;
  const last = h[h.length - 1], from = h.filter(x=>x.t <= last.t - n * 864e5).pop() || h[0];
  return { diff:last.f - from.f, days:Math.round((last.t - from.t) / 864e5) };
}
const signed = (n, t)=>`<span class="${n > 0 ? "good" : n < 0 ? "bad" : ""}">${n > 0 ? "+" : n < 0 ? "−" : ""}${t}</span>`;
const delta = (g)=>`<small>${g ? `${signed(g.diff, num(Math.abs(g.diff)))} за ${g.days} ${plural(g.days, "день", "дні", "днів")}` : "історія почнеться завтра"}</small>`;
// Порівняння з попереднім таким самим періодом; без старих даних не вигадуємо відсоток
const versus = (now, was)=>`<small>${was ? `${signed(now - was, Math.round(Math.abs(now / was - 1) * 100) + "%")} до попередніх ${days} днів` : `за ${days} днів`}</small>`;
const posts = (k, n = days)=>(S.platforms[k].posts || []).filter(p=>!p.forwarded && p.date > Date.now() - n * 864e5);
const before = (k)=>{ const p = (S.platforms[k].posts || []).filter(p=>!p.forwarded), a = Date.now() - days * 864e5, b = a - days * 864e5; return p.some(x=>x.date <= b) ? p.filter(x=>x.date > b && x.date <= a) : []; };
const waiting = ()=>S.drafts.filter(d=>d.status === "new");

/* ---------- ГРАФІКИ ---------- */
const charts = new Map();
const chart = (id, o)=>{ charts.set(id, o); return `<div class="chart" id="${id}" role="img" aria-label="${esc(o.label)}"><div class="tip" hidden></div></div>`; };
function scale(lo, hi){             // круглі поділки осі
  const span = hi - lo || hi || 1, raw = span / 3, p = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 5, 10].find(m=>m * p >= raw) * p);
  const a = Math.floor(lo / step) * step, out = [];
  for(let v = a; ; v += step){ out.push(v); if(v >= hi) break; }
  return out;
}
function draw(box, o){
  const w = box.clientWidth, h = 220, b = 24, line = o.type === "line", d = o.data;
  if(!w) return;
  const vals = d.map(x=>x.y), ticks = scale(line && !o.zero ? Math.min(...vals) : 0, Math.max(...vals, 1));
  const L = Math.max(...ticks.map(t=>big(t).length)) * 7.5 + 10, lo = ticks[0], hi = ticks[ticks.length - 1];
  const y = (v)=>8 + (h - b - 8) * (1 - (v - lo) / (hi - lo || 1));
  const slot = (w - L) / d.length, x = (i)=>line ? L + 6 + (w - L - 12) * (d.length > 1 ? i / (d.length - 1) : .5) : L + slot * (i + .5);
  const bw = Math.max(2, Math.min(o.wide ? 64 : 24, slot - 2)), pts = d.map((p, i)=>[x(i), y(p.y)]);
  // плавна лінія, яка не вилазить за справжні значення
  const curve = pts.map(([a, c], i)=>i ? `C${(pts[i - 1][0] + a) / 2} ${pts[i - 1][1]} ${(pts[i - 1][0] + a) / 2} ${c} ${a} ${c}` : `M${a} ${c}`).join("");
  const marks = line
    ? `<defs><linearGradient id="g-${box.id}" x2="0" y2="1"><stop stop-color="${o.color}" stop-opacity=".38"/><stop offset="1" stop-color="${o.color}" stop-opacity=".03"/></linearGradient></defs><path fill="url(#g-${box.id})" d="${curve}L${x(d.length - 1)} ${h - b}L${x(0)} ${h - b}z"/><path fill="none" stroke="${o.color}" stroke-width="2" d="${curve}"/><circle cx="${x(d.length - 1)}" cy="${y(vals[vals.length - 1])}" r="5" fill="${o.color}" stroke="var(--card)" stroke-width="2"/>`
    : d.map((p, i)=>{ const t = y(p.y), r = Math.min(4, bw / 2, h - b - t); return p.y ? `<path fill="${p.c || o.color}" d="M${x(i) - bw / 2} ${h - b}V${t + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${h - b}z"/>` : ""; }).join("");
  box.querySelector("svg")?.remove();
  box.insertAdjacentHTML("afterbegin", `<svg viewBox="0 0 ${w} ${h}">${ticks.map(t=>`<line x1="${L}" x2="${w}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${big(t)}</text>`).join("")}${marks}${o.wide ? d.map((p, i)=>`<text x="${x(i)}" y="${h - 4}" text-anchor="middle">${esc(p.x)}</text>`).join("") : `<text x="${L}" y="${h - 4}">${esc(d[0].x)}</text>${d.length > 1 ? `<text x="${w}" y="${h - 4}" text-anchor="end">${esc(d[d.length - 1].x)}</text>` : ""}`}<line class="cur" y1="8" y2="${h - b}" stroke="var(--text)" visibility="hidden"/></svg>`);
  const tip = box.querySelector(".tip"), cur = box.querySelector(".cur");
  const hide = ()=>{ tip.hidden = true; cur.setAttribute("visibility", "hidden"); };
  box.onpointermove = box.onpointerdown = (e)=>{
    const px = e.clientX - box.getBoundingClientRect().left;
    let i = 0;
    for(let j = 1; j < d.length; j++) if(Math.abs(x(j) - px) < Math.abs(x(i) - px)) i = j;
    tip.textContent = d[i].tip; tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(w - tip.offsetWidth, x(i) - tip.offsetWidth / 2)) + "px";
    cur.setAttribute("x1", x(i)); cur.setAttribute("x2", x(i)); cur.setAttribute("visibility", "visible");
  };
  box.onpointerleave = hide; hide();
}
const ro = new ResizeObserver(es=>es.forEach(e=>charts.has(e.target.id) && draw(e.target, charts.get(e.target.id))));

/* ---------- СПІЛЬНІ БЛОКИ ---------- */
const dot = (k)=>`<span class="dot" style="--c:var(--${k})"></span>`;
const pick = (act, all, cur)=>`<div class="pick">${Object.entries(all).map(([k, v])=>`<button data-do="${act}" data-v="${k}" aria-pressed="${k === String(cur)}">${v}</button>`).join("")}</div>`;
const label = (k, t)=>`<span class="name" style="font-weight:500">${dot(k)}${esc(t || NETS[k])}</span>`;
const badge = (c, t)=>`<span class="badge ${c}">${t}</span>`;
const name = (p)=>link(p.url) ? `<a href="${link(p.url)}" target="_blank" rel="noopener">${esc(p.title)}</a>` : esc(p.title);
// Рядок таблиці публікацій. last: що показати в останній колонці
const table = (heads, rows)=>`<table class="rows"><tr>${heads.map(h=>`<th${h === "Перегляди" || h === "Глядачі" ? ' class="num"' : ""}>${h}</th>`).join("")}</tr>${rows.join("")}</table>`;
const row = (p, k, last)=>`<tr><td>${name(p)}</td><td>${k ? label(k, p.channel) : ""}</td><td>${p.date ? day(p.date) : ""}${p.sec ? `${p.date ? ", " : ""}${dur(p.sec)}` : ""}</td><td class="num" data-u="${plural(Math.round(p.views), "перегляд", "перегляди", "переглядів")}">${num(p.views)}</td><td>${last || ""}</td></tr>`;
// Статус відносно типового допису цього ж каналу
function rate(p, base){
  if(Date.now() - p.date < 864e5) return badge("run", "Набирає");
  if(!base) return "";
  return p.views >= base * 1.3 ? badge("ok", "Вище норми") : p.views < base * .7 ? badge("mid", "Нижче норми") : badge("", "Норма");
}
const panel = (title, sub, body, side = "")=>`<section class="panel"><div class="head"><div><h2>${title}</h2>${sub ? `<p class="soft">${sub}</p>` : ""}</div>${side}</div>${body}</section>`;
const period = ()=>pick("days", { 7:"7 днів", 30:"30 днів", 90:"90 днів" }, days);
const empty = (t, d, b = "")=>`<div class="empty"><b>${t}</b>${d}${b ? `<div class="btns" style="margin-top:14px">${b}</div>` : ""}</div>`;
const toSetup = `<a class="btn main" href="#setup">Підключити</a>`;
const x1 = (r)=>"×" + r.toFixed(1).replace(".", ",");
const hitsPanel = (n)=>!n?.tg?.hits.length ? "" : panel("Вистрілили сильніше за звичайне", "У скільки разів допис конкурента обігнав звичайний для свого каналу", `<ul class="list">${n.tg.hits.map(h=>`<li><h3>${name(h)}</h3>${badge("ok", x1(h.ratio))}<div class="meta wide"><span>${esc(h.channel)}</span><span>${num(h.views)} ${plural(h.views, "перегляд", "перегляди", "переглядів")}</span><span>${esc(h.kind)}</span></div></li>`).join("")}</ul>`);
// Аналіз Telegram-каналів зі списку конкурентів поруч із власним
function rivalsPanel(){
  const n = S.niche, l = (n?.channels || []).filter(c=>c.platform === "telegram"), me = S.me;
  if(!l.length) return panel("Ви та конкуренти", "", empty("Немає з ким порівняти", "Додайте Telegram-канали конкурентів у налаштуваннях.", `<a class="btn" href="#setup">Налаштування</a>`));
  const li = (c, own)=>`<li><h3>${link(c.url) ? `<a href="${link(c.url)}" target="_blank" rel="noopener">${esc(c.name)}</a>` : esc(c.name)}</h3>${own ? badge("run", "Ви") : ""}<div class="meta wide"><span>${big(c.followers)} підписників</span><span>типово ${big(c.median)} переглядів</span>${c.followers ? `<span>бачать ${Math.round(c.median / c.followers * 100)}%</span>` : ""}<span>${String(c.perWeek).replace(".", ",")} дописів на тиждень</span></div></li>`;
  const bars = (t, g, f)=>g?.length ? `<h3 style="margin-top:18px">${t}</h3><ul class="words" style="margin-top:8px">${g.map(k=>`<li><b>${f(k.key)}</b><div><i style="width:${Math.min(100, k.ratio / Math.max(...g.map(y=>y.ratio)) * 100)}%"></i></div><span>${x1(k.ratio)}</span></li>`).join("")}</ul>` : "";
  return `<div class="two">${panel("Ви та конкуренти", `Telegram за ${S.settings.days} днів. «Бачать» це частка підписників, яка дивиться типовий допис`, `<ul class="list">${me ? li(me, true) : ""}${[...l].sort((a, b)=>b.median - a.median).map(c=>li(c)).join("")}</ul>`)}
    ${panel("Що працює в конкурентів", n.tg?.posts ? `Дописів у розрахунку: ${num(n.tg.posts)}. ×1,0 це звичайний допис каналу.${[...n.tg.kinds, ...n.tg.hours].every(k=>k.ratio < 1.15) ? " Формат і час помітної різниці не дають." : ""}` : "", n.tg?.posts ? bars("Формат", n.tg.kinds, esc) + bars("Час публікації", [...n.tg.hours].sort((a, b)=>a.key - b.key), h=>`${h}:00–${h + 3}:00`) + bars("Теми", n.tg.words, esc) : empty("Замало дописів", "Потрібно щонайменше 8 дописів каналу за вибраний період."))}</div>${hitsPanel(n)}`;
}
const tip = (a)=>`<li><div class="name soft">${dot(a.platform)}${NETS[a.platform]}</div><h3>${esc(a.title)}</h3><p class="soft">${esc(a.why)}</p>${link(a.url) ? `<a href="${link(a.url)}" target="_blank" rel="noopener">Відкрити допис</a>` : ""}</li>`;

/* ---------- ЕКРАНИ ---------- */
const VIEW = {
  home(){
    const on = Object.keys(shown()).filter(k=>S.platforms[k].followers), n = waiting().length, sum = (a, f)=>a.reduce((s, x)=>s + f(x), 0);
    const now = on.flatMap(k=>posts(k).map(p=>({ ...p, k }))), was = on.flatMap(before), g = on.map(k=>growth(k, days)).filter(Boolean);
    const base = Object.fromEntries(on.map(k=>[k, median(posts(k, 90).map(p=>p.views))])), views = sum(now, p=>p.views), live = on.find(k=>S.platforms[k].live);
    const kpi = [["channels", "Підписники", num(sum(on, k=>S.platforms[k].followers)), g.length ? delta({ diff:sum(g, x=>x.diff), days:Math.max(...g.map(x=>x.days)) }) : delta(null)],
      ["eye", "Перегляди", big(views), versus(views, sum(was, p=>p.views))], ["posts", "Публікації", num(now.length), versus(now.length, was.length)],
      ["clock", "Чекають рішення", num(n), `<small>${n ? "новини в черзі" : "черга порожня"}</small>`]];
    const step = days > 30 ? 7 : 1, size = Math.ceil(days / step);
    const flow = Array.from({ length:size }, (_, i)=>{ const to = Date.now() - (size - 1 - i) * step * 864e5, l = now.filter(p=>p.date <= to && p.date > to - step * 864e5), v = sum(l, p=>p.views); return { x:day(to), y:v, tip:`${step > 1 ? "Тиждень до " : ""}${day(to)}: ${num(v)}` }; });
    const last = [...now].sort((a, b)=>b.date - a.date).slice(0, 8);
    return { body:`<div class="bar2">${period()}</div>
      ${live ? `<a class="call" href="${link(S.platforms[live].url) || "#channels"}"><span>В ефірі: ${esc(S.platforms[live].live.title)}, глядачів ${num(S.platforms[live].live.viewers)}</span>${ICON.go}</a>` : ""}
      <dl class="kpis">${kpi.map(([i, a, b, c])=>`<div><dt class="ic">${ICON[i]}${a}</dt><dd>${b}</dd>${c}</div>`).join("")}</dl>
      ${on.length ? `<div class="two">${panel("Перегляди", "Скільки набрали дописи, що вийшли цього " + (step > 1 ? "тижня" : "дня"), chart("c-flow", { type:"line", zero:true, color:"var(--link)", label:"Перегляди дописів за датою виходу", data:flow }))}
      ${panel("Підписники за каналами", "Зараз", chart("c-nets", { type:"bar", wide:true, label:"Підписники за каналами", data:on.map(k=>({ x:NETS[k], y:S.platforms[k].followers, c:`var(--${k})`, tip:`${NETS[k]}: ${num(S.platforms[k].followers)}` })) }))}</div>` : ""}
      <section class="kpis three" aria-label="Мої канали">${Object.keys(shown()).map(k=>{ const p = S.platforms[k];
        return `<a href="#${p.need ? "setup" : "channels"}" data-net="${k}"><span class="name">${dot(k)}${NETS[k]}</span>${p.followers ? `<b>${big(p.followers)}</b>${delta(growth(k, days))}` : `<small>${p.need ? "Підключити" : p.error ? "Не вдалося оновити" : "Збираю дані…"}</small>`}</a>`; }).join("")}</section>
      ${panel("Що зробити зараз", "Висновки з ваших чисел і ніші", S.advice.length ? `<ul class="tips">${S.advice.slice(0, 3).map(tip).join("")}</ul>` : empty("Порад ще немає", "Вони з'являться, коли набереться щонайменше 8 дописів, старших за добу."), `<a class="btn" href="#advice">Усі поради</a>`)}
      ${panel("Останні публікації", "", last.length ? table(["Назва", "Канал", "Дата", "Перегляди", "Статус"], last.map(p=>row({ ...p, channel:"" }, p.k, rate(p, base[p.k])))) : empty("Дописів ще немає", "Підключіть канали, і вони з'являться тут."))}` };
  },

  channels(){
    if(S.platforms[net].need && net === "youtube") net = "telegram";
    const p = S.platforms[net], h = hist(net).filter(x=>x.t > Date.now() - days * 864e5), all = posts(net), c = `var(--${net})`;
    const head = `<div class="bar2">${pick("net", Object.fromEntries(Object.entries(shown()).map(([k, v])=>[k, dot(k) + v])), net)}${period()}</div>`;
    if(!p.at) return { body:head + (p.error ? `<p class="warn">${esc(p.error)}</p>` : `<section class="panel">${p.need ? empty(`${NETS[net]} не підключено`, "Після підключення тут буде повна статистика каналу.", toSetup) : empty("Збираю дані", "Перша перевірка триває до хвилини.")}</section>`) };
    const total = (a, k)=>a.reduce((s, x)=>s + (x[k] || 0), 0), sum = (k)=>total(all, k), was = before(net), v = sum("views"), daily = (p.daily || []).slice(-days), ds = (k)=>total(daily, k);
    const live = S.streams.filter(s=>s.date > Date.now() - days * 864e5), mid = (a)=>median(a.map(x=>x.views));
    const kpi = [["Підписники", num(p.followers), delta(growth(net, days))], [net === "twitch" ? "Записи стримів" : "Публікації", num(all.length), versus(all.length, was.length)],
      ["Перегляди публікацій", big(v), versus(v, total(was, "views"))], ["Типово на публікацію", big(mid(all)), was.length ? versus(mid(all), mid(was)) : "<small>медіана переглядів</small>"]];
    if(net === "tiktok" || net === "youtube") kpi.push(["Лайки", big(sum("likes")), versus(sum("likes"), total(was, "likes"))], ["Коментарі", big(sum("comments")), versus(sum("comments"), total(was, "comments"))], ["Залучення", v ? ((sum("likes") + sum("comments") + sum("shares")) / v * 100).toFixed(1).replace(".", ",") + "%" : "0%", "<small>реакції до переглядів</small>"]);
    if(net === "tiktok") kpi.push(["Поширення", big(sum("shares")), versus(sum("shares"), total(was, "shares"))]);
    if(net === "youtube" && daily.length) kpi.push(["Перегляди каналу", big(ds("views")), "<small>усі відео за період</small>"], ["Час перегляду", big(ds("minutes") / 60) + " год", "<small>за період</small>"], ["Додивляються", ds("views") ? Math.round(daily.reduce((s, x)=>s + x.percent * x.views, 0) / ds("views")) + "%" : "0%", "<small>середня частка відео</small>"], ["Нові й втрачені", `+${num(ds("gained"))} / −${num(ds("lost"))}`, "<small>підписники</small>"]);
    if(net === "twitch" && live.length) kpi.push(["Середній онлайн", num(total(live, "avg") / live.length), `<small>${live.length} ${plural(live.length, "стрим", "стрими", "стримів")}</small>`], ["Піковий онлайн", num(Math.max(...live.map(x=>x.peak))), "<small>за період</small>"]);
    const line = (id, title, sub, data, zero)=>panel(title, sub, chart(id, { type:"line", zero, color:c, label:title, data }) + `<details><summary>Показати таблицею</summary><table class="mini"><tr><th>День</th><th class="num">Значення</th></tr>${[...data].reverse().map(x=>`<tr><td>${esc(x.x)}</td><td class="num">${num(x.y)}</td></tr>`).join("")}</table></details>`);
    const perDay = (k, u = "")=>daily.map(x=>({ x:day(x.day + "T12:00:00"), y:x[k], tip:`${day(x.day + "T12:00:00")}: ${num(x[k])}${u}` }));
    const recent = [...all].reverse().slice(-40), base = mid(posts(net, 90)), top = [...all].sort((a, b)=>b.views - a.views).slice(0, 15);
    return { body:head + (p.error ? `<p class="warn">Останнє оновлення не вдалося: ${esc(p.error)} Показано дані за ${full(p.at)}.</p>` : "") + (p.note ? `<p class="warn">${esc(p.note)}</p>` : "") + `
      <dl class="kpis">${kpi.map(([a, b, d])=>`<div><dt>${a}</dt><dd>${b}</dd>${d}</div>`).join("")}</dl>
      <div class="two">${h.length > 1 ? line("c-subs", "Підписники", "Кількість щодня", h.map(x=>({ x:day(x.t), y:x.f, tip:`${day(x.t)}: ${num(x.f)}` }))) : panel("Підписники", "", empty("Графік почнеться завтра", "Дашборд запам'ятовує кількість підписників раз на день."))}
      ${recent.length ? panel("Перегляди публікацій", "Останні дописи по черзі", chart("c-posts", { type:"bar", color:c, label:"Перегляди останніх публікацій", data:recent.map(x=>({ x:day(x.date), y:x.views, tip:`${num(x.views)}: ${x.title.slice(0, 70)}` })) })) : ""}
      ${daily.length > 1 ? line("c-daily", "Перегляди каналу", "Усі відео, за день", perDay("views"), true) + line("c-watch", "Хвилини перегляду", "За день", perDay("minutes", " хв"), true) : ""}</div>
      ${net === "twitch" && live.length ? panel("Онлайн на стримах", "Дашборд рахує його сам, поки триває ефір", table(["Стрим", "", "Дата", "Глядачі", "Пік"], live.slice(0, 10).map(s=>`<tr><td>${esc(s.title)}</td><td></td><td>${full(s.date)}</td><td class="num" data-u="у середньому">${num(s.avg)}</td><td>${badge("", "пік " + num(s.peak))}</td></tr>`))) : ""}
      ${panel("Найпопулярніші публікації", `За ${days} днів`, top.length ? table(["Назва", "", "Дата", "Перегляди", "Статус"], top.map(x=>row(x, "", rate(x, base)))) : empty("За цей період порожньо", "Оберіть довший період."))}
      ${p.clips?.length ? panel("Кліпи глядачів", "", table(["Назва", "", "Дата", "Перегляди", ""], p.clips.slice(0, 8).map(x=>row(x, "")))) : ""}` };
  },

  niche(){
    const n = S.niche, feeds = { youtube:"YouTube", twitchClips:"Кліпи Twitch", twitchLive:"Зараз на Twitch", telegram:"Telegram" };
    if(!feed) feed = ["telegram", "youtube", "twitchClips"].find(f=>n?.[f]?.length) || "telegram";
    const l = n?.[feed] || [], k = feed.startsWith("twitch") ? "twitch" : feed, topics = feed === "telegram" ? (n?.tg?.words || []).map(w=>({ word:w.key, ratio:w.ratio })) : S.topics, max = Math.max(...topics.map(t=>t.ratio), 1), watched = new Set(S.settings.youtube);
    const why = { youtube:S.can.youtubeNiche ? "За вашими запитами нічого не знайдено." : "Додайте YOUTUBE_API_KEY, щоб бачити відео конкурентів. Власний YouTube-канал для цього не потрібен.", twitchClips:S.can.twitchNiche ? "Цього тижня серед популярних кліпів немає українських." : "Додайте ключі Twitch.", twitchLive:S.can.twitchNiche ? "На момент перевірки ніхто не стримив українською." : "Додайте ключі Twitch.", telegram:"Додайте канали конкурентів у налаштуваннях." }[feed];
    const busy = S.busy.includes("niche"), live = feed === "twitchLive";
    return { body:`<div class="bar2">${pick("feed", feeds, feed)}<button class="btn main" data-do="niche" ${busy ? "disabled" : ""}>${busy ? "Аналізую…" : "Оновити нішу"}</button></div>
      ${n?.errors.length ? `<p class="warn">${n.errors.map(esc).join("<br>")}</p>` : ""}
      ${panel("Найбільші перегляди", n ? `Оновлено ${ago(n.at)}, період ${S.settings.days} днів` : "", l.length ? table(["Назва", "Канал", "Дата", live ? "Глядачі" : "Перегляди", ""], l.slice(0, 25).map(p=>row(p, k, feed === "youtube" && p.channelId ? watched.has(p.channelId) ? badge("ok", "Стежу") : `<button class="btn" data-do="watch" data-v="${esc(p.channelId)}">Стежити</button>` : p.ratio ? badge(p.ratio >= 1.5 ? "ok" : "", x1(p.ratio)) : ""))) : empty("Поки порожньо", why, `<a class="btn" href="#setup">Налаштування</a>`))}
      ${feed === "telegram" ? hitsPanel(n) : ""}
      <div class="two">${panel("Теми, що набирають більше", feed === "telegram" ? "У скільки разів дописи з цим словом сильніші за звичайні" : "У скільки разів вони популярніші за типове відео ніші", topics.length ? `<ul class="words">${topics.map(t=>`<li><b>${esc(t.word)}</b><div><i style="width:${t.ratio / max * 100}%"></i></div><span>×${t.ratio.toFixed(1).replace(".", ",")}</span></li>`).join("")}</ul>` : empty("Замало даних", feed === "telegram" ? "Жодне слово поки не дає помітно більше переглядів." : "Теми з'являться, коли одне слово повториться у відео трьох різних каналів."))}
      ${panel("Канали, за якими стежу", "", n?.channels.length ? `<ul class="list">${n.channels.map(c=>`<li><h3>${link(c.url) ? `<a href="${link(c.url)}" target="_blank" rel="noopener">${esc(c.name)}</a>` : esc(c.name)}</h3>${label(c.platform)}<div class="meta wide"><span>${big(c.followers)} підписників</span><span>типово ${big(c.median)} переглядів</span><span>${String(c.perWeek).replace(".", ",")} дописів на тиждень</span></div></li>`).join("")}</ul>` : empty("Список порожній", "Додайте канали конкурентів, щоб порівнювати темп і перегляди."), `<a class="btn" href="#setup">Змінити</a>`)}</div>
      <p class="soft">TikTok не дає застосункам дивитися чужу статистику, тому його тут немає.</p>` };
  },

  advice(){
    const busy = S.busy.includes("plan");
    return { body:`${panel("З ваших чисел", "Кожна порада показує, на чому вона тримається", S.advice.length ? `<ul class="tips">${S.advice.map(tip).join("")}</ul>` : empty("Порад ще немає", "Потрібно щонайменше 8 дописів, старших за добу, або дані ніші."))}
      ${rivalsPanel()}
      ${panel("Ідеї на тиждень від Claude", S.plan ? `Складено ${full(S.plan.at)}. Перевіряйте факти перед публікацією.` : "", S.plan ? `<ul class="tips">${S.plan.ideas.map(i=>`<li>${label(i.platform)}<h3>${esc(i.title)}</h3>${i.hook ? `<p>Початок: «${esc(i.hook)}»</p>` : ""}<p class="soft">${esc(i.why)}</p></li>`).join("")}</ul>` : empty(S.can.claude ? "Плану ще немає" : "Потрібен ключ Claude", S.can.claude ? "Claude прочитає вашу статистику й нішу та запропонує шість тем." : "Додайте ANTHROPIC_API_KEY у Railway. Це той самий ключ, яким бот перекладає новини."),
        `<button class="btn main" data-do="plan" ${busy || !S.can.claude ? "disabled" : ""}>${busy ? "Думаю…" : S.plan ? "Нові ідеї" : "Скласти план"}</button>`)}` };
  },

  posts(){
    const w = waiting(), live = S.videos.filter(v=>v.file), plan = [...w.filter(d=>d.publishAt), ...live.filter(v=>v.publishAt)];
    const ST = { wait:badge("", "Чекає"), working:badge("run", "Завантажується"), done:badge("ok", "Опубліковано"), draft:badge("mid", "У чернетках TikTok"), failed:badge("no", "Не вийшло"), unsure:badge("no", "Невідомо") };
    const news = (d)=>`<article class="post"><img loading="lazy" src="${esc(api.image(d))}" alt="Картка: ${esc(d.title)}"><div><div class="meta"><span class="name" style="font-weight:500">${dot("telegram")}Telegram</span>${d.source ? `<a href="${link(d.sourceUrl)}" target="_blank" rel="noopener">${esc(d.source)}</a>` : ""}${d.publishAt ? `${badge("run", "Вийде " + full(d.publishAt))}` : ""}${d.translated ? "" : badge("mid", "Без перекладу")}</div>${d.onCard ? "" : `<h3>${esc(d.title)}</h3>`}<div class="tg">${d.caption}</div>${d.error ? `<p class="err">${esc(d.error)}</p>` : ""}
      <div class="btns"><button class="btn main" data-do="pub" data-v="${d.id}">Опублікувати</button><button class="btn" data-do="when" data-v="${d.id}">${d.publishAt ? "Змінити час" : "Запланувати"}</button><button class="btn" data-do="edit" data-v="${d.id}">Редагувати</button><button class="btn" data-do="skip" data-v="${d.id}">Пропустити</button></div></div></article>`;
    const video = (v)=>`<article class="post"><div><div class="meta"><span>Відео, ${(v.size / 1048576).toFixed(1).replace(".", ",")} МБ</span>${v.publishAt ? `${badge("run", "Вийде " + full(v.publishAt))}` : `<span>${full(v.created)}</span>`}</div><h3>${esc(v.title)}</h3>${v.text ? `<p>${esc(v.text.slice(0, 200))}</p>` : ""}
      <ul class="state">${Object.entries(v.targets).map(([k, t])=>`<li><span class="name">${dot(k)}${NETS[k]}</span><span>${link(t.url) ? `<a href="${link(t.url)}" target="_blank" rel="noopener">${ST[t.status]}</a>` : ST[t.status]}</span>${t.error ? `<small class="err" style="grid-column:1/-1">${esc(t.error)}</small>` : ""}${t.status === "draft" ? `<small style="grid-column:1/-1">Відкрийте сповіщення в TikTok і натисніть «Опублікувати» там.</small>` : ""}${v.file && ["failed", "unsure"].includes(t.status) ? `<button class="btn" style="grid-column:1/-1" data-do="retry" data-v="${v.id}" data-t="${k}">Спробувати ще раз</button>` : ""}</li>`).join("")}</ul>
      <div class="btns">${v.publishAt ? `<button class="btn main" data-do="video-now" data-v="${v.id}">Опублікувати зараз</button>` : ""}<button class="btn" data-do="video-delete" data-v="${v.id}">${v.publishAt ? "Скасувати" : "Прибрати зі списку"}</button></div></div></article>`;
    const noise = S.drafts.filter(d=>d.status === "filtered");
    const isNews = (x)=>"raw" in x;
    const lists = { wait:w.filter(d=>!d.publishAt), plan:plan.sort((a, b)=>a.publishAt - b.publishAt), video:S.videos.filter(v=>!v.publishAt), done:S.drafts.filter(d=>["published", "unsure"].includes(d.status)), noise };
    const l = lists[queue], names = { wait:`Чекають (${lists.wait.length})`, plan:`Заплановані (${lists.plan.length})`, video:`Відео (${lists.video.length})`, done:"Опубліковані", noise:`Відсіяні (${noise.length})` };
    return { body:`<section class="panel"><div class="head"><h2>Створити пост</h2>${pick("group", S.groups, group)}</div>${tiles(group, "", "new-news")}</section>
      <div class="btns"><button class="btn main" data-do="new-video">Нове відео</button><button class="btn" data-do="latest" ${S.can.claude && !S.busy.includes("latest") ? "" : "disabled"}>${S.busy.includes("latest") ? "Готую новини…" : "Свіжі новини"}</button><button class="btn" data-do="check">Перевірити джерела</button></div>
      <section>${pick("queue", names, queue)}<div style="height:14px"></div>${!l.length ? `<div class="panel">` + empty({ wait:"Черга порожня", plan:"Нічого не заплановано", video:"Відео ще немає", done:"Публікацій ще немає", noise:"Нічого не відсіяно" }[queue], { wait:"Бот сам приносить новини з джерел у налаштуваннях. Можна створити й свою.", plan:"Натисніть «Запланувати» на новині або оберіть час для відео.", video:"Одне відео можна надіслати одразу в YouTube, TikTok і Telegram.", done:"Тут буде все, що вийшло в канал.", noise:"Тут будуть реклама й повтори з Telegram-каналів та сайтів." }[queue]) + `</div>`
        : queue === "done" ? `<div class="panel">${table(["Назва", "Канал", "Дата", "", "Статус"], l.map(d=>`<tr><td>${esc(d.title)}${d.error ? `<br><small class="err">${esc(d.error)}</small>` : ""}</td><td>${label("telegram")}</td><td>${d.publishedAt ? full(d.publishedAt) : ""}</td><td></td><td>${d.status === "published" ? badge("ok", "Опубліковано") : badge("no", "Невідомо")}</td></tr>`))}</div>`
        : queue === "noise" ? `<div class="panel"><ul class="list">${l.map(d=>`<li><h3>${esc(d.title)}</h3><button class="btn" data-do="restore" data-v="${d.id}">Взяти</button><div class="meta wide"><a href="${link(d.sourceUrl)}" target="_blank" rel="noopener">${esc(d.source)}</a><span>${esc(d.reason)}</span></div></li>`).join("")}</ul></div>`
        : `<div class="posts">${l.map(x=>isNews(x) ? news(x) : video(x)).join("")}</div>`}</section>` };
  },

  setup(){
    const acc = (k, on, d, b = "")=>`<li><h3 class="name">${dot(k)}${NETS[k]}</h3>${on ? badge("ok", "Підключено") : badge("", k === "youtube" ? "Можна додати потім" : "Не підключено")}<div class="wide soft">${d}</div>${b ? `<div class="wide btns">${b}</div>` : ""}</li>`;
    const oauth = (a, name)=>{ const c = S.connect[a]; return c.on ? `<button class="btn" data-do="disconnect" data-v="${a}">Від'єднати</button>` : c.ready && c.redirect ? `<a class="btn main" href="/auth/${a}">Увійти через ${name}</a>` : ""; };
    const need = (a, keys)=>S.connect[a].on ? "" : S.connect[a].ready ? "Ключі є, залишилося увійти." : `Додайте в Railway: ${keys}.${S.connect[a].redirect ? ` Адреса повернення: ${esc(S.connect[a].redirect)}` : " Також додайте PUBLIC_URL."}`;
    const t = (id, label, v, hint)=>`<div><label for="${id}">${label}</label><textarea id="${id}">${esc(v.join("\n"))}</textarea><small>${hint}</small></div>`;
    return { body:`<section class="panel"><div class="head"><h2>Підключення</h2></div><ul class="list">
      ${acc("telegram", !S.platforms.telegram.error && S.platforms.telegram.at, S.can.telegram ? "Бот публікує в канал, перегляди беруться з його публічної сторінки." : "Додайте CHANNEL_ID, щоб публікувати з дашборда.")}
      ${acc("youtube", !S.platforms.youtube.need, need("google", "GOOGLE_CLIENT_ID і GOOGLE_CLIENT_SECRET") || "Статистика, час перегляду й публікація відео.", oauth("google", "Google"))}
      ${acc("tiktok", !S.platforms.tiktok.need, need("tiktok", "TIKTOK_CLIENT_KEY і TIKTOK_CLIENT_SECRET") || "Статистика й надсилання відео в чернетки.", oauth("tiktok", "TikTok"))}
      ${acc("twitch", !S.platforms.twitch.need, S.platforms.twitch.need ? "Додайте в Railway: TWITCH_CLIENT_ID і TWITCH_CLIENT_SECRET." : "Підписники, стрими, онлайн і кліпи.")}</ul></section>
      <section class="panel"><div class="head"><h2>Мої конкуренти</h2></div><form id="setup-form">
        ${t("s-youtube", "Канали YouTube", S.settings.youtube, "Посилання або @нік, по одному в рядку, до 15.")}${t("s-telegram", "Канали Telegram", S.settings.telegram, "Лише публічні канали, до 15.")}${t("s-queries", "Що шукати на YouTube", S.settings.queries, "До 5 запитів. За ними дашборд знаходить найпопулярніші відео ніші.")}
        <div><label for="s-days">Період</label><select id="s-days">${[7, 30, 90].map(d=>`<option value="${d}" ${d === S.settings.days ? "selected" : ""}>${d} днів</option>`).join("")}</select></div>
        <button class="btn main">Зберегти й оновити нішу</button></form></section>
      <section class="panel"><div class="head"><div><h2>Новини</h2><p class="soft">${S.can.claude ? `Claude цього місяця: ${num(S.claude.calls)} ${plural(S.claude.calls, "звернення", "звернення", "звернень")}${S.claude.usd === null ? "" : `, приблизно $${S.claude.usd.toFixed(2).replace(".", ",")}`}. Сьогодні ${S.claude.today} із ${S.claude.limit}.` : "Щоб брати новини з Telegram і перекладати, додайте ANTHROPIC_API_KEY у Railway."}</p></div></div><form id="news-form">
        <fieldset><legend>Звідки брати</legend>${[["hltv", "HLTV"], ["dust2", "dust2.us"], ["steam", "Steam, оновлення гри"]].map(([k, v])=>`<label class="check"><input type="checkbox" name="${k}" ${S.settings.news[k] ? "checked" : ""}><span>${v}</span></label>`).join("")}</fieldset>
        ${t("w-telegram", "Telegram-канали", S.settings.news.telegram, "Лише публічні, по одному в рядку, до 15. Claude прибере рекламу й повтори та перепише новину своїми словами.")}
        ${t("w-links", "Посилання в кінці кожної новини", S.settings.news.links.map(l=>`${l.text} | ${l.url}`), "Назва, риска |, адреса. Емодзі навколо посилань бот додає сам.")}
        <label class="check"><input type="checkbox" name="button" ${S.settings.news.button ? "checked" : ""}><span>Кнопка під дописом<small>Кольорова, веде за другим посиланням зі списку</small></span></label>
        <button class="btn main">Зберегти</button></form></section>
      <section class="btns"><button class="btn" data-do="logout">Вийти</button></section>` };
  }
};

/* ---------- ПОКАЗ ---------- */
const tab = ()=>{ const h = location.hash.slice(1); return VIEW[h] ? h : "home"; };
function render(force){
  if(!S) return;
  const t = tab();
  charts.clear();
  const { body } = VIEW[t](), n = waiting().length, busy = S.busy.includes("stats");
  const last = Math.max(0, ...Object.values(S.platforms).map(p=>p.at || 0));
  const html = `${window.DEMO_API ? `<p class="demo">Приклад: усі числа й дописи тут вигадані. Ваші з'являться після запуску.</p>` : ""}
    <nav aria-label="Розділи"><span class="brand">Смугастий</span>${Object.entries(TABS).map(([k, v])=>`<a href="#${k}" ${k === t ? 'aria-current="page"' : ""}>${ICON[k]}${v}${k === "posts" && n ? `<i>${n}</i>` : ""}</a>`).join("")}<a class="gear" href="#setup" ${t === "setup" ? 'aria-current="page"' : ""}>${ICON.setup}Налаштування</a></nav>
    <main><header><div><h1>${t === "setup" ? "Налаштування" : TABS[t]}</h1><p class="soft">${busy ? "Оновлюю статистику…" : last ? "Оновлено " + ago(last) : "Перша перевірка"}</p></div><div class="btns" style="flex-wrap:nowrap"><button class="icon" data-do="refresh" aria-label="Оновити статистику" ${busy ? "disabled" : ""}>${ICON.refresh}</button><a class="icon gear" href="#setup" aria-label="Налаштування">${ICON.setup}</a></div></header><div class="wrap">${body}</div></main>`;
  if(html === drawn && !force) return;
  drawn = html;
  const y = scrollY;
  ro.disconnect();
  $("#app").innerHTML = html;
  document.querySelectorAll(".chart").forEach(c=>ro.observe(c));
  scrollTo(0, y);
}
addEventListener("hashchange", ()=>{ render(true); scrollTo(0, 0); });

/* ---------- ТИПИ КАРТОК ---------- */
// Плитки з прикладами: на сторінці постів (act) і в редакторі (cur)
const tiles = (g, cur, act)=>`<div class="tiles">${Object.entries(S.forms).filter(([, f])=>f.group === g).map(([k, f])=>`<button type="button" class="tile" ${act ? `data-do="${act}" data-v="${k}"` : `data-tpl="${k}" aria-pressed="${k === cur}"`}><span>${api.card ? `<img loading="lazy" src="${esc(api.card(k))}" alt="">` : ""}</span>${esc(f.name)}</button>`).join("")}</div>`;
// Дизайни одного типу картки. Перший лежить під назвою типу, решта під «тип_номер»
const lookKey = (k, n)=>n > 1 ? `${k}_${n}` : k;
const lookTiles = (k, cur)=>`<div class="tiles">${S.forms[k].looks.map((name, i)=>`<button type="button" class="tile" data-look="${i + 1}" aria-pressed="${i + 1 === cur}"><span>${api.card ? `<img loading="lazy" src="${esc(api.card(lookKey(k, i + 1)))}" alt="">` : ""}</span>${esc(name)}</button>`).join("")}</div>`;
const today = ()=>new Date().toLocaleDateString("uk-UA", { day:"numeric", month:"long", timeZone:"Europe/Kyiv" });
const isPlayer = (x)=>x.type === "player" || x.type === "hero";
// Рядки картки <-> поля. Порядок такий самий, як у команді бота
const halves = (line)=>{ const m = line.match(/^(.+?)\s*\|\s*(.*)$/) || line.match(/^(\S*)\s*(.*)$/); return [m[1], m[2]]; };
function parse(f, lines){
  const l = lines.split("\n"), rest = l.slice(f.fields.length).map(x=>x.trim()).filter(Boolean);
  return { fields:f.fields.map((_, i)=>l[i] || ""), rows:f.rows ? rest.map(x=>f.rows.cols.length > 1 ? halves(x) : [x]) : [] };
}
const join = (x)=>[...x.fields, ...x.rows.filter(r=>r.some(Boolean)).map(([a, b])=>b === undefined ? a : `${a}${/\s/.test(a) ? " |" : ""} ${b}`)].join("\n");
const ready = (f, x)=>f.fields.every((c, i)=>c.opt || x.fields[i]) && (!f.rows || x.rows.filter(r=>r.every(Boolean)).length >= f.rows.min && x.rows.every(r=>r.every(Boolean) || !r.some(Boolean)));
const emptyRow = (f)=>f.rows.cols.map(()=>"");
function blankCard(f, hero){
  const first = f.fields.findIndex(isPlayer);
  return { fields:f.fields.map((x, i)=>i === first && hero ? hero : x.type === "date" ? today() : x.def || ""), rows:Array.from({ length:f.rows?.min || 0 }, ()=>emptyRow(f)) };
}

/* ---------- ВІКНА ---------- */
const sheet = $("#sheet");
// dirty: є що втратити, тоді хрестик і Esc спершу питають
function open(title, html, submit, label, wide, dirty = ()=>false){
  sheet.classList.toggle("wide", !!wide);
  sheet.innerHTML = `<form><div class="top"><h2 id="sheet-title">${title}</h2><button class="icon" type="button" id="sheet-no" aria-label="Закрити">${ICON.close}</button></div>${html}<div class="foot"><p class="err" role="alert"></p><div class="btns" id="sheet-do"><button class="btn main" id="sheet-ok">${label}</button>${wide ? "" : `<button class="btn" type="button" id="sheet-cancel">Скасувати</button>`}</div>
    <div id="sheet-ask" hidden><p>Закрити без збереження? Зміни зникнуть.</p><div class="btns"><button class="btn main" type="button" id="sheet-back">Повернутися</button><button class="btn" type="button" id="sheet-drop">Не зберігати</button></div></div></div></form>`;
  const asking = (on)=>{ $("#sheet-ask").hidden = !on; $("#sheet-do").hidden = on; $(on ? "#sheet-back" : "#sheet-no").focus(); };
  const leave = ()=>dirty() ? asking(true) : sheet.close();
  $("#sheet-no").onclick = leave;
  if(!wide) $("#sheet-cancel").onclick = leave;
  $("#sheet-back").onclick = ()=>asking(false);
  $("#sheet-drop").onclick = ()=>sheet.close();
  sheet.oncancel = (e)=>{ if(e.target !== sheet) return; e.preventDefault(); leave(); };
  // друге Esc поспіль браузер не дає зупинити в cancel, тому ловимо саму клавішу
  document.onkeydown = (e)=>{ if(sheet.open && e.key === "Escape"){ e.preventDefault(); $("#sheet-ask").hidden ? leave() : asking(false); } };
  $("form", sheet).onsubmit = async (e)=>{
    e.preventDefault();
    const b = $("#sheet-ok"), err = $(".err[role]", sheet);
    b.disabled = true; err.textContent = "";
    try{ await submit(); sheet.close(); await refresh(true); }
    catch(x){ err.textContent = x.message; }
    b.disabled = false;
  };
  if(!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
const wideScreen = matchMedia("(min-width:700px)"), narrow = ()=>!wideScreen.matches;
const local = (t)=>{ const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const nextHour = ()=>Math.ceil((Date.now() + 6e5) / 36e5) * 36e5;
const at = (id)=>{ const t = new Date($(id).value).getTime(); if(!(t > Date.now())) throw new Error("Оберіть час у майбутньому"); return t; };
async function send(input){
  const f = $(input).files[0];
  if(!f) return "";
  $("#bar").hidden = false;
  try{ return await api.upload(f, v=>{ $("#bar").value = v; }); }finally{ $("#bar").hidden = true; }
}
// Редактор новини на вкладках. Готовий вигляд завжди ліворуч, а на телефоні це перша вкладка
function newsForm(d, type){
  let picked = !!type, advice = "", data = null, g = "";   // picked: тип вибрав власник, тож Claude його не змінює; data: поля картки lines
  const kept = {};                                         // тип -> уже введене, щоб повернутися без втрат
  let media, credit = d?.credit || "", hasPhoto = !!d?.hasPhoto, turn = 0, busy = null;   // media: undefined лишає фото, "" прибирає
  const forms = S.forms, all = [...S.known.players, ...S.known.teams, ...S.known.maps], v = (id)=>$(id).value.trim();
  const opt = (k, name, cur)=>`<option value="${esc(k)}" ${k === cur ? "selected" : ""}>${esc(name)}</option>`;
  const row = (id, kinds, html)=>`<div id="${id}" data-kinds="${kinds}">${html}</div>`;
  const claude = (name)=>`<button class="btn" type="button" id="n-ai" ${S.can.claude ? "" : "disabled"}>${S.can.claude ? name : "Для Claude потрібен ANTHROPIC_API_KEY"}</button>`;
  const panel = (k, html)=>`<div class="fields" id="p-${k}" role="tabpanel" aria-labelledby="t-${k}" data-panel="${k}">${html}</div>`;
  let own = 0;                     // дизайн, який вибрав власник, 0: за чергою або порадою бота
  let tip = {};                    // дизайн, з яким сервер намалював картку
  const lookNow = ()=>own || (tip.tpl === v("#n-tpl") ? tip.look : 0) || (d?.tpl === v("#n-tpl") ? d.look : S.looks?.[v("#n-tpl")]) || 1;
  let start = "";                  // яким усе було при відкритті
  open(d ? "Редагувати новину" : "Нова новина", `<div class="editor"><div class="pick tabs" role="tablist">${Object.entries({ look:"Вигляд", text:"Текст", card:"Картка", photo:"Фото" }).map(([k, n])=>`<button type="button" role="tab" id="t-${k}" aria-controls="p-${k}" data-tab="${k}">${n}</button>`).join("")}</div>
    <div class="show" id="p-look" role="tabpanel" aria-labelledby="t-look" data-panel="look"><div class="shot"><img id="n-card" alt="Картка новини" hidden><span class="badge run" id="n-example">Приклад</span></div><p class="err" id="n-err"></p><p id="n-caption"></p></div>
    ${panel("text", `${d?.original ? `<details class="box"><summary>Оригінал: ${esc(d.source)}</summary>${link(d.originalImage) ? `<img src="${link(d.originalImage)}" alt="Картинка з джерела" referrerpolicy="no-referrer">` : ""}${d.seen ? `<p class="soft">На картинці: ${esc(d.seen)}</p>` : ""}<p>${esc(d.original)}</p>${link(d.sourceUrl) ? `<p><a href="${link(d.sourceUrl)}" target="_blank" rel="noopener">Відкрити джерело</a></p>` : ""}${claude("Переписати через Claude")}</details>`
      : `<details class="box" ${d ? "" : "open"}><summary>Написати через Claude</summary><textarea id="n-raw" maxlength="4000" aria-label="Текст для Claude" placeholder="Вставте новину будь-якою мовою"></textarea>${claude("Написати")}</details>`}
      <div><label for="n-lead">Перший рядок допису</label><input id="n-lead" maxlength="300" value="${esc(d?.lead || "")}" placeholder="Новий факт, а не повтор заголовка"></div>
      <div><label for="n-text">Текст допису</label><div class="marks"><button class="btn" type="button" data-mark="*|*">Жирне</button><button class="btn" type="button" data-mark="[|](https://)">Лінк</button><button class="btn" type="button" data-mark="&gt; |">Цитата</button><button class="btn" type="button" data-mark="- |">Список</button></div><textarea id="n-text" maxlength="900">${esc(d?.text || "")}</textarea><small>Емодзі біля відомих команд, гравців і турнірів бот ставить сам.${d?.sourceUrl ? " [Слово] у дужках веде на джерело." : ""}</small></div>
      <details class="box"><summary>Додатково</summary><div><label for="n-emoji">Емодзі на початку</label><select id="n-emoji">${opt("", "Без емодзі", d?.emoji || "")}${S.emoji.map(e=>opt(e, e, d?.emoji)).join("")}</select></div>
        ${d?.sourceUrl ? `<label class="check"><input type="checkbox" id="n-source" ${d.showSource ? "checked" : ""}><span>Посилання на джерело<small>${esc(d.source)}</small></span></label>` : ""}</details>`)}
    ${panel("card", `<div class="types"><div class="head"><h3>Тип картки</h3><div id="n-groups"></div></div><div id="n-types"></div><p class="soft" id="n-advice" hidden></p><input type="hidden" id="n-tpl" value="${esc(d?.tpl || type || "news16")}"></div>
      <div class="types" id="n-design" hidden><h3>Дизайн</h3><div id="n-looks"></div><small id="n-lookhint"></small></div>
      ${row("r-lines", "lines", `<div class="fields" id="n-fields"></div>`)}
      <div><label for="n-title" id="l-title">Заголовок</label><input id="n-title" maxlength="140" value="${esc(d?.raw || "")}"><small data-kinds="news fact quote">*Слова в зірочках* стануть фіолетовими.</small></div>
      ${row("r-author", "quote", `<label for="n-author">Чия цитата</label><input id="n-author" maxlength="40" value="${esc(d?.author || "")}">`)}
      ${row("r-tag", "news frame", `<label for="n-tag">Рубрика</label><input id="n-tag" maxlength="20" value="${esc(d?.tag || "НОВИНА")}">`)}`)}
    ${panel("photo", `${row("r-hero", "news fact quote", `<label for="n-hero">Гравець, команда або мапа з бази</label><input id="n-hero" maxlength="40" list="n-names" value="${esc(d?.hero || "")}" autocomplete="off"><datalist id="n-names">${all.map(n=>`<option value="${esc(n)}">`).join("")}</datalist><small>Якщо додати фото нижче, на картці буде воно.</small>`)}
      <fieldset><legend>Фото з інтернету або пристрою</legend><div class="now"><p class="soft" id="n-state"></p><button class="btn" type="button" id="n-off">Прибрати</button></div>
        <div class="find"><input id="n-find" aria-label="Що шукати" placeholder="Слова або посилання" enterkeyhint="search"><button class="btn" type="button" id="n-go">Шукати</button></div><small>Порожнє поле: пошук за заголовком новини. Фото гравців у вільних базах трапляються рідко, тож можна вставити посилання або взяти фото з галереї.</small>
        ${S.can.webPhotos ? `<label class="check"><input type="checkbox" id="n-free"><span>Лише фото, які можна використовувати<small>Решта фото з інтернету зазвичай має власника, і він може попросити прибрати допис.</small></span></label>` : ""}<div class="found" id="n-found"></div>
        <label class="btn file"><input id="n-photo" type="file" accept="image/png,image/jpeg,image/webp">Взяти з галереї або файлів</label><progress id="bar" value="0" hidden></progress></fieldset>`)}</div>`,
  async ()=>{
    await busy;                      // фото ще може завантажуватися
    if(!body().title) tab("card");
    await api.act("draft", body());
    queue = d?.publishAt ? "plan" : "wait"; toast("Збережено. Новина чекає в черзі.");
  }, "Зберегти чернетку", true, ()=>!!busy || now() !== start);

  // На широкому екрані «Вигляд» видно завжди, тож там відкрито одну з решти вкладок
  const tab = (k)=>{
    sheet.querySelectorAll("[data-tab]").forEach(b=>b.setAttribute("aria-selected", b.dataset.tab === k));
    sheet.querySelectorAll("[data-panel]").forEach(x=>x.classList.toggle("on", x.dataset.panel === k));
    if(k === "card") drawTypes();
  };
  wideScreen.onchange = ()=>{ if(!narrow() && $("#p-look")?.classList.contains("on")) tab("text"); };   // iPad повернули
  sheet.querySelector(".tabs").onclick = (e)=>{ const b = e.target.closest("[data-tab]"); if(b) tab(b.dataset.tab); };
  const now = ()=>JSON.stringify([body(), $("#n-raw") ? v("#n-raw") : ""]);
  const body = ()=>({ id:d?.id, tpl:v("#n-tpl"), tag:v("#n-tag"), title:v("#n-title") || autoTitle(), lead:v("#n-lead"), text:v("#n-text"), author:v("#n-author"), hero:v("#n-hero"), emoji:$("#n-emoji").value, lines:data ? join(data) : d?.lines || "", showSource:$("#n-source")?.checked, media, look:own });
  const err = $("#n-err"), img = $("#n-card");
  const layout = ()=>{
    const f = forms[v("#n-tpl")];
    sheet.querySelectorAll("[data-kinds]").forEach(x=>{ x.hidden = !x.dataset.kinds.split(" ").some(k=>k === f.kind || k === "photo" && f.photo); });
    $("#l-title").textContent = { news:"Заголовок на картці", fact:"Факт", quote:"Цитата" }[f.kind] || "Заголовок поста";
    $("#n-title").placeholder = data ? autoTitle() || "Складеться з даних картки" : "";
    $("#n-advice").hidden = !advice || advice === v("#n-tpl");
    if(advice) $("#n-advice").innerHTML = `Claude радить тип <button class="btn" type="button" data-tpl="${esc(advice)}">${esc(forms[advice].name)}</button>`;
    $("#n-state").textContent = hasPhoto ? credit || "Фото додано" : "Фото не додано";
    $("#t-photo").hidden = !f.photo && !["news", "fact", "quote"].includes(f.kind);
    if($("#t-photo").hidden && $("#p-photo").classList.contains("on")) tab("card");
    $("#n-off").hidden = !hasPhoto;
  };
  // Показуємо тільки відповідь на останню зміну
  const show = async ()=>{
    layout();
    $(".foot .err", sheet).textContent = "";
    const me = ++turn;
    // Поки даних замало, показуємо приклад цього типу
    if(data ? !ready(forms[v("#n-tpl")], data) : !v("#n-title")){
      if(api.card) img.src = api.card(lookKey(v("#n-tpl"), lookNow()));
      img.hidden = !api.card; img.style.opacity = .6; $("#n-example").hidden = false; err.textContent = "";
      $("#n-caption").innerHTML = `<span class="soft">Заповніть поля, і тут з'явиться ваша картка з дописом.</span>`;
      return;
    }
    img.style.opacity = .5;
    try{
      const r = await api.act("draft-preview", body());
      if(me !== turn || !img.isConnected) return;
      img.src = r.image; img.hidden = false; $("#n-example").hidden = true; err.textContent = ""; $("#n-caption").innerHTML = r.caption;
      tip = { tpl:v("#n-tpl"), look:r.look };
      if($(`#n-looks [data-look="${lookNow()}"]`)?.ariaPressed === "false") drawLooks();
      sheet.querySelectorAll("#n-caption a").forEach(a=>{ a.target = "_blank"; a.rel = "noopener"; });
    }catch(x){ if(me === turn && img.isConnected) err.textContent = x.message; }
    if(me === turn) img.style.opacity = 1;
  };
  const setPhoto = (id, by = "")=>{ media = id; credit = by; hasPhoto = !!id; };
  const work = async (b, wait, fn)=>{
    const was = b.textContent;
    b.disabled = true; b.textContent = wait; err.textContent = "";
    try{ await (busy = fn()); }catch(x){ if(b.isConnected) err.textContent = x.message; }finally{ busy = null; b.disabled = false; b.textContent = was; }
  };
  // Гравець спільний для всіх типів, щоб не вводити його знову
  const heroOf = ()=>data ? data.fields[forms[v("#n-tpl")].fields.findIndex(isPlayer)] || "" : v("#n-hero") || v("#n-author");
  const autoTitle = ()=>{ const f = forms[v("#n-tpl")]; return data && f.auto && ready(f, data) ? f.auto.replace(/{(\d)}/g, (_, i)=>data.fields[i]).replace(/\*/g, "").trim().slice(0, 140) : ""; };
  const lists = { player:S.known.players, team:S.known.teams, hero:[...S.known.players, ...S.known.teams] };
  const datalist = (id, l)=>`<datalist id="${id}">${l.map(n=>`<option value="${esc(n)}">`).join("")}</datalist>`;
  const input = (id, listId, value, hint, name)=>`<input id="${id}" ${listId ? `list="${listId}"` : ""} maxlength="140" value="${esc(value)}" placeholder="${esc(hint)}" aria-label="${esc(name)}" autocomplete="off" autocapitalize="off">`;
  const drawFields = ()=>{
    const f = forms[v("#n-tpl")];
    if(!data){ $("#n-fields").innerHTML = ""; return; }
    const ex = parse(f, f.example), own = (x, i)=>x.list ? `l-f${i}` : lists[x.type] ? `l-${x.type}` : "";
    $("#n-fields").innerHTML = Object.entries(lists).map(([k, l])=>datalist("l-" + k, l)).join("") + f.fields.map((x, i)=>x.list ? datalist(`l-f${i}`, x.list) : "").join("")
      + `<div class="pair">${f.fields.map((x, i)=>`<div><label for="f-${i}">${esc(x.label)}${x.opt ? ` <small>за бажанням</small>` : ""}</label>${input(`f-${i}`, own(x, i), data.fields[i], ex.fields[i], x.label)}</div>`).join("")}</div>`
      + (f.rows ? `<fieldset><legend>${esc(f.rows.label)}</legend>${data.rows.map((r, i)=>`<div class="line c${r.length}">${r.map((c, j)=>input(`r-${i}-${j}`, !j && f.rows.type ? "l-" + f.rows.type : "", c, ex.rows[i % ex.rows.length][j] || "", `${f.rows.cols[j]}, рядок ${i + 1}`)).join("")}<button class="icon" type="button" data-cut="${i}" aria-label="Прибрати рядок ${i + 1}" ${data.rows.length <= f.rows.min ? "disabled" : ""}>×</button></div>`).join("")}${data.rows.length < f.rows.max ? `<button class="btn" type="button" id="n-more">Додати рядок</button>` : ""}</fieldset>` : "")
      + (f.hint ? `<small>${esc(f.hint)}</small>` : "");
  };
  const drawTypes = ()=>{
    $("#n-groups").innerHTML = pick("", S.groups, g).replace(/data-do="" data-v=/g, `type="button" data-group=`);
    $("#n-types").innerHTML = tiles(g, v("#n-tpl"));
    const t = $("#n-types [aria-pressed=true]");
    if(t) t.parentElement.scrollLeft = t.offsetLeft - t.parentElement.offsetLeft - 40;
    drawLooks();
  };
  const drawLooks = ()=>{
    const { looks, advise } = forms[v("#n-tpl")];
    $("#n-design").hidden = !looks;
    if(!looks) return;
    $("#n-looks").innerHTML = lookTiles(v("#n-tpl"), lookNow());
    $("#n-lookhint").textContent = advise ? "Бот радить дизайн під матч. Якщо вибрати тут, він лишить ваш." : "Бот сам чергує дизайни. Якщо вибрати тут, він лишить ваш.";
  };
  // Заголовок, текст і фото лишаються, змінюються лише картка та її поля
  const setType = (k, lines)=>{
    const hero = heroOf(), f = forms[k];
    if(data) kept[v("#n-tpl")] = data;
    if(k !== v("#n-tpl")) own = 0;
    $("#n-tpl").value = k; g = f.group;
    data = f.kind !== "lines" ? null : lines ? parse(f, lines) : kept[k] || (d?.lines && d.tpl === k ? parse(f, d.lines) : blankCard(f, hero));
    if(data && f.rows) while(data.rows.length < f.rows.min) data.rows.push(emptyRow(f));
    if(!data && !v("#n-hero") && all.includes(hero)) $("#n-hero").value = hero;
    if(f.kind === "quote" && !v("#n-author")) $("#n-author").value = hero;
    drawTypes(); drawFields(); show();
  };
  sheet.querySelector(".types").onclick = (e)=>{
    const t = e.target.closest("[data-tpl]"), b = e.target.closest("[data-group]");
    if(b){ g = b.dataset.group; drawTypes(); }
    if(t && t.dataset.tpl !== v("#n-tpl")){ picked = true; setType(t.dataset.tpl); }
  };
  $("#n-looks").onclick = (e)=>{ const b = e.target.closest("[data-look]"); if(b){ own = +b.dataset.look; drawTypes(); show(); } };
  $("#n-fields").oninput = (e)=>{
    const [kind, a, b] = e.target.id.split("-"), x = e.target.value.replace(/\|/g, " ").trim();
    if(kind === "f") data.fields[a] = x; else data.rows[a][b] = x;
  };
  $("#n-fields").onchange = ()=>show();
  $("#n-fields").onclick = (e)=>{
    const cut = e.target.closest("[data-cut]"), more = e.target.id === "n-more";
    if(cut) data.rows.splice(+cut.dataset.cut, 1);
    else if(more) data.rows.push(emptyRow(forms[v("#n-tpl")]));
    else return;
    drawFields(); show();
    if(more) $(`#r-${data.rows.length - 1}-0`).focus();
  };
  sheet.querySelectorAll("input:not([type=file],[type=hidden],#n-find,#n-free),select,textarea:not(#n-raw)").forEach(x=>{ x.onchange = show; });
  sheet.querySelector(".marks").onclick = (e)=>{
    const b = e.target.closest("[data-mark]"), x = $("#n-text");
    if(!b) return;
    const [before, after] = b.dataset.mark.split("|"), row = !after, from = row ? x.value.lastIndexOf("\n", x.selectionStart - 1) + 1 : x.selectionStart, picked = x.value.slice(from, x.selectionEnd);
    x.setRangeText(row ? picked.split("\n").map(l=>before + l).join("\n") : before + (picked || "текст") + after, from, x.selectionEnd, "end");
    x.focus(); show();
  };
  $("#n-off").onclick = ()=>{ setPhoto(""); show(); };
  $("#n-photo").onchange = (e)=>work($("#n-off"), "Завантажую…", async ()=>{ const id = await send("#n-photo"); if(id){ setPhoto(id); show(); } });
  const takePhoto = (r)=>{ setPhoto(r.media, r.credit); show(); };
  const find = ()=>work($("#n-go"), "Шукаю…", async ()=>{
    if(/^https?:\/\//i.test(v("#n-find"))) return takePhoto(await api.act("photo-link", { url:v("#n-find") }));
    const { photos } = await api.act("photo-search", { query:v("#n-find"), news:v("#n-title") || v("#n-lead"), free:!!$("#n-free")?.checked });
    $("#n-found").innerHTML = photos.map(p=>`<div><button type="button" data-photo="${esc(p.id)}"><img src="${link(p.thumb)}" alt="${esc(p.title)}" referrerpolicy="no-referrer"></button><small>${p.width}×${p.height}</small><small><a href="${link(p.page)}" target="_blank" rel="noopener">${esc(p.source)}</a></small>${p.free ? `<small class="free">Вільне фото</small>` : ""}</div>`).join("") || `<p class="soft">HD-фото не знайдено. Спробуйте коротший запит: назву арени, турніру, команди або нік.</p>`;
    // Прев'ю чужого сайту не відкрилося: таке фото, найімовірніше, теж не завантажиться
    $("#n-found").querySelectorAll("img").forEach(x=>{ x.onerror = ()=>x.closest("div").remove(); });
  });
  $("#n-go").onclick = find;
  if($("#n-free")) $("#n-free").onchange = ()=>{ if(v("#n-find")) find(); };
  $("#n-find").onkeydown = (e)=>{ if(e.key === "Enter"){ e.preventDefault(); find(); } };
  $("#n-found").onclick = (e)=>{ const b = e.target.closest("[data-photo]"); if(b) work($("#n-go"), "Беру фото…", async ()=>{ const r = await api.act("photo-take", { id:b.dataset.photo }); takePhoto(r); }); };
  $("#n-ai").onclick = ()=>work($("#n-ai"), "Claude пише, це до хвилини…", async ()=>{
    const r = await api.act("draft-rewrite", { id:d?.original ? d.id : "", text:$("#n-raw") ? v("#n-raw") : "" });
    for(const k of ["tag", "title", "lead", "text", "author", "hero", "emoji"]) $("#n-" + k).value = r[k];
    setPhoto(r.media || "", r.credit);
    advice = r.tpl;
    if(!picked || r.tpl === v("#n-tpl")) setType(r.tpl, r.lines);
    else{ if(r.lines) kept[r.tpl] = parse(forms[r.tpl], r.lines); show(); }
    tab(narrow() ? "look" : "text");
  });
  setType(v("#n-tpl"));
  tab(!narrow() ? "text" : d ? "look" : type ? "card" : "text");
  start = now();
}
function videoForm(){
  const c = S.can, t = (k, name, hint)=>`<label class="check"><input type="checkbox" name="to" value="${k}" ${c[k] ? "" : "disabled"}><span>${name}<small>${c[k] ? hint : "Спершу підключіть у налаштуваннях"}</small></span></label>`;
  open("Нове відео", `<div><label for="v-file">Відео</label><input id="v-file" type="file" accept="video/mp4,video/quicktime,video/webm" required><progress id="bar" value="0" hidden></progress><small>MP4, MOV або WebM до ${S.maxMb} МБ. Не закривайте сторінку, поки файл завантажується.</small></div>
    <div><label for="v-title">Назва</label><input id="v-title" maxlength="100" required></div><div><label for="v-text">Опис</label><textarea id="v-text" maxlength="4000"></textarea></div>
    <fieldset><legend>Куди</legend>${t("youtube", "YouTube", "Вертикальне коротке відео YouTube сам покаже як Shorts")}${t("tiktok", "TikTok", "Потрапить у чернетки, опублікувати треба в застосунку TikTok")}${t("telegram", "Telegram", "До 50 МБ")}</fieldset>
    <div><label for="v-privacy">Доступ на YouTube</label><select id="v-privacy"><option value="public">Для всіх</option><option value="unlisted">За посиланням</option><option value="private">Лише я</option></select></div>
    <div><label for="v-mode">Коли</label><select id="v-mode"><option value="now">Одразу після завантаження</option><option value="later">У вибраний час</option></select></div>
    <div id="v-when" hidden><label for="v-at">Дата й час</label><input id="v-at" type="datetime-local" value="${local(nextHour())}"></div>`,
  async ()=>{
    const targets = [...sheet.querySelectorAll("[name=to]:checked")].map(x=>x.value), later = $("#v-mode").value === "later";
    if(!targets.length) throw new Error("Оберіть, куди публікувати");
    if($("#v-file").files[0].size > S.maxMb * 1048576) throw new Error(`Відео має бути до ${S.maxMb} МБ`);
    if(targets.includes("telegram") && $("#v-file").files[0].size > 50 * 1048576) throw new Error("Для Telegram відео має бути до 50 МБ");
    if(later) at("#v-at");
    const media = await send("#v-file");
    await api.act("video", { media, title:$("#v-title").value, text:$("#v-text").value, privacy:$("#v-privacy").value, targets, at:later ? at("#v-at") : 0 });
    queue = later ? "plan" : "video"; toast(later ? "Відео заплановано" : "Відео публікується");
  }, "Опублікувати відео");
  const label = ()=>{ const later = $("#v-mode").value === "later"; $("#v-when").hidden = !later; $("#sheet-ok").textContent = later ? "Запланувати відео" : "Опублікувати відео"; };
  $("#v-mode").onchange = label;
}
const ask = (title, body, label, fn)=>open(title, `<p>${body}</p>`, fn, label);

/* ---------- ДІЇ ---------- */
const DO = {
  reload:()=>refresh(true), net:(v)=>{ net = v; render(true); }, days:(v)=>{ days = +v; render(true); }, feed:(v)=>{ feed = v; render(true); }, queue:(v)=>{ queue = v; render(true); },
  refresh:()=>go("refresh", { what:"stats" }, "Оновлюю статистику"), niche:()=>go("refresh", { what:"niche" }, "Аналізую нішу"),
  plan:async ()=>{ toast("Claude складає план, це до хвилини"); await go("plan", {}, "План готовий"); },
  latest:async ()=>{ await api.act("news-latest"); fresh = true; queue = "wait"; toast("Готую до 4 свіжих новин з HLTV і dust2.us. Вони з'являтимуться тут по одній."); await refresh(true); },
  check:async ()=>{ toast("Перевіряю джерела, це може тривати кілька хвилин"); const r = await api.act("news-check"); toast(r.made ? `Нових чернеток: ${r.made}` : "Нових новин немає"); refresh(true); },
  watch:(v)=>go("settings", { ...S.settings, youtube:[...S.settings.youtube, v] }, "Канал додано"),
  disconnect:(v)=>ask("Від'єднати акаунт?", "Статистика перестане оновлюватися. Зібрані дані залишаться.", "Від'єднати", ()=>api.act("disconnect", { app:v })),
  logout:async ()=>{ await api.act("logout"); refresh(true); },
  group:(v)=>{ group = v; render(true); }, "new-news":(v)=>newsForm(null, v), "new-video":videoForm, edit:(v)=>newsForm(S.drafts.find(d=>d.id === v)),
  pub:(v)=>{ const d = S.drafts.find(x=>x.id === v); ask("Опублікувати в канал?", `«${esc(d.title)}» одразу побачать усі підписники Telegram.`, "Опублікувати", async ()=>{ await api.act("draft-publish", { id:v }); toast("Опубліковано"); }); },
  when:(v)=>{ const d = S.drafts.find(x=>x.id === v);
    open("Коли опублікувати?", `<div><label for="p-at">Дата й час</label><input id="p-at" type="datetime-local" required value="${local(d.publishAt || nextHour())}"></div>${d.publishAt ? `<button class="btn" type="button" id="p-off">Зняти з розкладу</button>` : ""}`,
      async ()=>{ await api.act("draft-schedule", { id:v, at:at("#p-at") }); queue = "plan"; toast("Заплановано"); }, "Запланувати");
    const off = $("#p-off");
    if(off) off.onclick = async ()=>{ try{ await api.act("draft-schedule", { id:v, at:0 }); sheet.close(); queue = "wait"; refresh(true); }catch(e){ $(".err[role]", sheet).textContent = e.message; } }; },
  restore:async (v)=>{ toast("Claude готує новину"); await go("draft-restore", { id:v }, "Новина в черзі"); },
  skip:(v)=>go("draft-skip", { id:v }, "Новину пропущено"),
  retry:(v, b)=>ask("Надіслати ще раз?", "Спершу перевірте, чи відео не з'явилося там: інакше вийде двічі.", "Надіслати", ()=>api.act("video-retry", { id:v, target:b.dataset.t })),
  "video-now":(v)=>ask("Опублікувати зараз?", "Відео піде на всі вибрані майданчики.", "Опублікувати", ()=>api.act("video-now", { id:v })),
  "video-delete":(v)=>ask("Прибрати відео?", "Файл зникне з дашборда. Те, що вже опубліковано, залишиться.", "Прибрати", ()=>api.act("video-delete", { id:v }))
};
async function go(name, body, msg){ const p = api.act(name, body); if(name === "plan") setTimeout(()=>refresh(true), 500); await p; toast(msg); await refresh(true); }
document.addEventListener("click", async (e)=>{
  const n = e.target.closest("[data-net]");
  if(n) net = n.dataset.net;
  const b = e.target.closest("[data-do]");
  if(!b) return;
  b.disabled = true;
  try{ await DO[b.dataset.do](b.dataset.v, b); }catch(x){ toast(x.message); if(x.status === 401) login(); }
  b.disabled = false;
});
document.addEventListener("input", (e)=>{ const f = e.target.closest("#setup-form,#news-form"); if(f) f.dataset.dirty = 1; });
document.addEventListener("submit", async (e)=>{
  if(!["setup-form", "news-form"].includes(e.target.id)) return;
  e.preventDefault();
  const l = (id)=>$(id).value.split("\n").map(s=>s.trim()).filter(Boolean);
  if(e.target.id === "news-form"){
    const on = (k)=>$(`[name=${k}]`, e.target).checked;
    const links = l("#w-links").map(x=>{ const [text, ...url] = x.split("|"); return { text:text.trim(), url:url.join("|").trim() }; });
    try{ await api.act("news-settings", { hltv:on("hltv"), dust2:on("dust2"), steam:on("steam"), button:on("button"), telegram:l("#w-telegram"), links }); toast("Збережено"); refresh(true); }catch(x){ toast(x.message); }
    return;
  }
  try{ await api.act("settings", { youtube:l("#s-youtube"), telegram:l("#s-telegram"), queries:l("#s-queries"), days:+$("#s-days").value }); toast("Збережено"); refresh(true); }catch(x){ toast(x.message); }
});

const back = new URLSearchParams(location.search);
if(back.has("ok") || back.has("err")){ toast(back.get("err") || "Акаунт підключено"); history.replaceState(null, "", location.pathname + location.hash); }
refresh(true);
}
