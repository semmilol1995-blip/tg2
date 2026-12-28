// Інтерфейс дашборда. Дані приходять з /api/state, дії йдуть через act().
{
const $ = (s, r = document)=>r.querySelector(s);
const esc = (s)=>String(s ?? "").replace(/[&<>"']/g, c=>({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);
const link = (u)=>/^https:\/\//.test(u || "") ? esc(u) : "";
// Преміум-емодзі картинкою. Без картинки лишається звичайний символ
const smile = (id, char)=>`<img class="em" data-emoji="${esc(id)}" src="/api/emoji/${esc(id)}.webp" alt="${esc(char)}" draggable="false">`;
const pics = (html)=>html.replace(/<tg-emoji emoji-id="(\d+)">([^<]*)<\/tg-emoji>/g, (_, id, char)=>smile(id, char));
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
// Турнірна частина стоїть у меню окремо. На телефоні вона одна кнопка, а розділи всередині
const ARENA = { cups:"Турніри", teams:"Команди", players:"Гравці" };
const I = (d)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = { film:I('<rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 11 6-3.500v9L15 13"/>'), smile:I('<circle cx="12" cy="12" r="9"/><path d="M8.500 14.500a4.500 4.500 0 0 0 7 0M9 9.500h.01M15 9.500h.01"/>'), teams:I('<path d="M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6z"/>'), players:I('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.500 3.500-7 8-7s8 2.500 8 7"/>'), cups:I('<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 4 5M17 6h3c0 3-1 5-4 5M12 14v4M8 20h8"/>'), home:I('<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>'), channels:I('<path d="M5 20v-7M12 20V4M19 20v-11"/>'), niche:I('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
  undo:I('<path d="M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3"/>'), pen:I('<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>'), clock:I('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>'), bin:I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>'),
  link:I('<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>'), quote:I('<path d="M9 7H5v5h4zM9 12c0 3-1 4-3 5M19 7h-4v5h4zM19 12c0 3-1 4-3 5"/>'), list:I('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'), advice:I('<path d="M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-.7.7-1 1.3-1 2H9c0-.7-.3-1.3-1-2z"/>'), posts:I('<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>'),
  setup:I('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'), close:I('<path d="M6 6l12 12M18 6 6 18"/>'), refresh:I('<path d="M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5"/>'), eye:I('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'), clock:I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), go:I('<path d="m9 5 7 7-7 7"/>') };

let fresh = false;                // чекаємо, поки бот підготує свіжі новини
let S = null, net = "telegram", days = 30, feed = "", queue = "wait", cat = "news", drawn = "";

/* ---------- ЗВ'ЯЗОК ---------- */
const server = {
  async call(path, opt = {}){
    const r = await fetch(path, { ...opt, headers:{ "X-Dash":"1", ...opt.headers } }).catch(()=>{ throw new Error("Немає зв'язку з сервером"); });
    const d = await r.json().catch(()=>({}));
    if(!r.ok) throw Object.assign(new Error(d.error || "Помилка " + r.status), { status:r.status });
    return d;
  },
  state(){ return this.call("/api/state"); },
  emoji(){ return this.call("/api/emoji"); },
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
    S = await api.state(); window.baseRev = S.known?.rev || 0; editor.sync();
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
    const film = (d)=>`<button class="btn film" data-do="film" data-v="${d.id}" aria-pressed="${!!d.video}">${ICON.film}${d.video ? "У черзі на відео" : "Створити відео"}</button>`;
    const news = (d)=>`<article class="post"><button class="open" type="button" data-do="edit" data-v="${d.id}" aria-label="Редагувати: ${esc(d.title)}"><img loading="lazy" src="${esc(api.image(d))}" alt=""></button><div><div class="meta"><span class="name" style="font-weight:500">${dot("telegram")}Telegram</span>${d.source ? `<a href="${link(d.sourceUrl)}" target="_blank" rel="noopener">${esc(d.source)}</a>` : ""}${d.publishAt ? `${badge("run", "Вийде " + full(d.publishAt))}` : ""}${d.ua.length ? `<span class="ua">Українці: ${esc(d.ua.join(", "))}</span>` : ""}${d.translated ? "" : badge("mid", "Без перекладу")}</div>${d.onCard ? "" : `<h3>${esc(d.title)}</h3>`}<div class="tg">${pics(d.caption)}</div>${d.error ? `<p class="err">${esc(d.error)}</p>` : ""}
      ${isEditor() ? `<div class="btns"><button class="btn main" data-do="edit" data-v="${d.id}">Редагувати</button></div>` : `<div class="btns row"><button class="btn main" data-do="pub" data-v="${d.id}">Опублікувати</button><button class="icon" data-do="edit" data-v="${d.id}" aria-label="Редагувати">${ICON.pen}</button><button class="icon" data-do="when" data-v="${d.id}" aria-label="${d.publishAt ? "Змінити час" : "Запланувати"}">${ICON.clock}</button><button class="icon" data-do="skip" data-v="${d.id}" aria-label="Пропустити">${ICON.bin}</button></div>${S.forms[d.tpl]?.group === "news" ? film(d) : ""}`}</div></article>`;
    if(isEditor()) return { body:`<div class="btns"><button class="btn main" data-do="new-news">Новий пост</button></div>
      <section>${w.length ? `<div class="posts">${w.map(news).join("")}</div>` : `<div class="panel">${empty("Тут поки порожньо", "Нові новини з'являться самі. Можна створити й свою.")}</div>`}</section>` };
    const video = (v)=>`<article class="post"><div><div class="meta"><span>Відео, ${(v.size / 1048576).toFixed(1).replace(".", ",")} МБ</span>${v.publishAt ? `${badge("run", "Вийде " + full(v.publishAt))}` : `<span>${full(v.created)}</span>`}</div><h3>${esc(v.title)}</h3>${v.text ? `<p>${esc(v.text.slice(0, 200))}</p>` : ""}
      <ul class="state">${Object.entries(v.targets).map(([k, t])=>`<li><span class="name">${dot(k)}${NETS[k]}</span><span>${link(t.url) ? `<a href="${link(t.url)}" target="_blank" rel="noopener">${ST[t.status]}</a>` : ST[t.status]}</span>${t.error ? `<small class="err" style="grid-column:1/-1">${esc(t.error)}</small>` : ""}${t.status === "draft" ? `<small style="grid-column:1/-1">Відкрийте сповіщення в TikTok і натисніть «Опублікувати» там.</small>` : ""}${v.file && ["failed", "unsure"].includes(t.status) ? `<button class="btn" style="grid-column:1/-1" data-do="retry" data-v="${v.id}" data-t="${k}">Спробувати ще раз</button>` : ""}</li>`).join("")}</ul>
      <div class="btns">${v.publishAt ? `<button class="btn main" data-do="video-now" data-v="${v.id}">Опублікувати зараз</button>` : ""}<button class="btn" data-do="video-delete" data-v="${v.id}">${v.publishAt ? "Скасувати" : "Прибрати зі списку"}</button></div></div></article>`;
    const noise = S.drafts.filter(d=>d.status === "filtered");
    const isNews = (x)=>"raw" in x;
    // категорії ті самі, що й типи карток, плюс відео
    const cats = { ...S.groups, video:"Відео" }, isVideo = cat === "video", inCat = (x)=>isNews(x) ? S.forms[x.tpl]?.group === cat : isVideo;
    const active = [...w, ...live.filter(v=>v.publishAt)], tally = (k)=>active.filter(x=>isNews(x) ? S.forms[x.tpl]?.group === k : k === "video").length;
    const lists = isVideo ? { wait:S.videos.filter(v=>!v.publishAt), plan:plan.filter(inCat), want:S.drafts.filter(d=>d.video).sort((a, b)=>b.video - a.video) }
      : { wait:w.filter(d=>!d.publishAt && inCat(d)), plan:plan.filter(inCat), done:S.drafts.filter(d=>["published", "unsure"].includes(d.status) && inCat(d)), ...(cat === "news" && { noise }) };
    lists.plan.sort((a, b)=>a.publishAt - b.publishAt);
    if(!lists[queue]) queue = "wait";
    const l = lists[queue], names = Object.fromEntries(Object.entries({ wait:isVideo ? "Усі" : "Чекають", plan:"Заплановані", want:"З новин", done:"Опубліковані", noise:"Відсіяні" }).filter(([k])=>lists[k]).map(([k, n])=>[k, k === "done" || !lists[k].length ? n : `${n} (${lists[k].length})`]));
    const make = isVideo ? `<button class="btn main" data-do="new-video">Нове відео</button>`
      : `${cat === "schedule" ? `<div id="events"></div>` : ""}${cat === "news" ? `<div class="btns start3"><button class="btn main" data-do="new-news">Новий пост</button><button class="btn" data-do="latest" ${S.can.claude && !S.busy.includes("latest") ? "" : "disabled"}>${S.busy.includes("latest") ? "Готую новини…" : "Свіжі новини"}</button><button class="btn" data-do="check">Перевірити джерела</button><button class="btn" data-do="digest" ${S.can.claude ? "" : "disabled"}>Сформувати дайджест</button></div>` : `<section class="panel"><h2 style="margin-bottom:12px">Створити</h2>${tiles(cat, "", "new-news")}</section>`}`;
    return { body:`<div class="cats">${pick("cat", Object.fromEntries(Object.entries(cats).map(([k, n])=>[k, `${n}${tally(k) ? ` <i>${tally(k)}</i>` : ""}`])), cat)}</div>${make}
      <section><div class="queue">${pick("queue", names, queue)}${!isVideo && queue === "wait" && l.length ? `<button class="btn" data-do="clear">${ICON.bin}Очистити</button>` : ""}</div>${!l.length ? `<div class="panel">` + empty({ wait:"Тут поки порожньо", plan:"Нічого не заплановано", want:"Новин для відео ще немає", done:"Публікацій ще немає", noise:"Нічого не відсіяно" }[queue], { wait:cat === "news" ? "Бот сам приносить новини з джерел у налаштуваннях. Можна створити й свою." : isVideo ? "Одне відео можна надіслати одразу в YouTube, TikTok і Telegram." : "Виберіть картку вгорі: команди, час і мапи вибираються кнопками.", plan:"Відкрийте пост і натисніть «Запланувати».", want:"Натисніть «Створити відео» під новиною, і вона чекатиме тут.", done:"Тут буде все, що вийшло в канал.", noise:"Тут будуть реклама й повтори з Telegram-каналів та сайтів." }[queue]) + `</div>`
        : queue === "done" ? `<div class="panel">${table(["Назва", "Канал", "Дата", "", "Статус"], l.map(d=>`<tr><td>${esc(d.title)}${d.error ? `<br><small class="err">${esc(d.error)}</small>` : ""}</td><td>${label("telegram")}</td><td>${d.publishedAt ? full(d.publishedAt) : ""}</td><td>${cat === "news" ? film(d) : ""}</td><td>${d.status === "published" ? badge("ok", "Опубліковано") : badge("no", "Невідомо")}</td></tr>`))}</div>`
        : queue === "want" ? `<div class="panel"><p class="soft">Відео поки не створюється: монтаж ще не підключено. Новини чекають тут, навіть якщо їх опубліковано або прибрано з борду.</p><ul class="list" style="margin-top:14px">${l.map(d=>`<li><h3>${esc(d.title)}</h3><button class="btn" data-do="film" data-v="${d.id}">Прибрати</button><div class="meta wide"><span>Додано ${full(d.video)}</span><span>${d.status === "published" ? "Опубліковано в каналі" : d.status === "new" ? "Чекає в новинах" : "Прибрано з борду"}</span></div></li>`).join("")}</ul></div>`
        : queue === "noise" ? `<div class="panel"><ul class="list">${l.map(d=>`<li><h3>${esc(d.title)}</h3><button class="btn" data-do="restore" data-v="${d.id}">Взяти</button><div class="meta wide"><a href="${link(d.sourceUrl)}" target="_blank" rel="noopener">${esc(d.source)}</a>${d.ua.length ? `<span class="ua">Українці: ${esc(d.ua.join(", "))}</span>` : ""}<span>${esc(d.reason)}</span></div></li>`).join("")}</ul></div>`
        : `<div class="posts">${l.map(x=>isNews(x) ? news(x) : video(x)).join("")}</div>`}</section>` };
  },

  cups:()=>({ body:`<div id="cups"></div>` }),
  teams:()=>({ body:`<div id="squads" data-kind="teams"></div>` }),
  players:()=>({ body:`<div id="squads" data-kind="players"></div>` }),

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
        ${t("w-ua", "Українці в новинах", [S.settings.news.ua.join(", ")], "Гравці, тренери й команди, через кому. Бот не пропускає їх у тексті новини, рідше відсіює такі новини й позначає їх у «Постах».")}
        ${t("w-links", "Посилання в кінці кожної новини", S.settings.news.links.map(l=>`${l.text} | ${l.url}`), "Назва, риска |, адреса. Емодзі навколо посилань бот додає сам.")}
        <label class="check"><input type="checkbox" name="button" ${S.settings.news.button ? "checked" : ""}><span>Кнопка під дописом<small>Кольорова, веде за другим посиланням зі списку</small></span></label>
        <label class="check"><input type="checkbox" name="digest" ${S.settings.news.digest !== false ? "checked" : ""}><span>Ранковий дайджест о 8:00<small>Чернетка з 5 найпопулярнішими новинами, що вийшли в каналі напередодні. У канал сама не виходить.${S.style?.digest ? " " + esc(S.style.digest) : ""}</small></span></label>
        <button class="btn main">Зберегти</button></form></section>
      <section class="panel"><div class="head"><div><h2>Ваш стиль</h2><p class="soft">Бот порівнює свій текст із тим, що ви опублікували після правок, і складає правила, за якими пише далі. ${S.style?.total ? `Враховано правок: ${num(S.style.total)}.` : "Правок ще не було."}</p></div></div><form id="style-form" data-was="${esc(JSON.stringify(S.style?.rules || []))}">
        ${t("y-rules", "Правила", S.style?.rules || [], "Одне в рядку. Можна виправити, прибрати або дописати своє. Прибране бот не поверне.")}
        <button class="btn main">Зберегти</button></form></section>
      <section class="btns"><button class="btn" data-do="logout">Вийти</button></section>` };
  }
};

/* ---------- ПОКАЗ ---------- */
const isEditor = ()=>S.role === "editor";      // вхід редактора: лише новини, без публікації. Межі тримає сервер
const tab = ()=>{ if(isEditor()) return "posts"; const h = location.hash.slice(1); return VIEW[h] ? h : "home"; };
function render(force){
  if(!S) return;
  const t = tab();
  charts.clear();
  const { body } = VIEW[t](), n = waiting().length, busy = S.busy.includes("stats");
  const last = Math.max(0, ...Object.values(S.platforms).map(p=>p.at || 0));
  const html = `${window.DEMO_API ? `<p class="demo">Приклад: усі числа й дописи тут вигадані. Ваші з'являться після запуску.</p>` : ""}
    <nav aria-label="Розділи"><span class="brand">Смугастий</span>${Object.entries(isEditor() ? { posts:"Новини" } : TABS).map(([k, v])=>`<a href="#${k}" ${k === t ? 'aria-current="page"' : ""}>${ICON[k]}${v}${k === "posts" && n ? `<i>${n}</i>` : ""}</a>`).join("")}${isEditor() ? "" : Object.entries(ARENA).map(([k, v], i)=>`<a href="#${k}" class="arena ${i ? "more" : t in ARENA ? "on" : ""}" ${k === t ? 'aria-current="page"' : ""}>${ICON[k]}${v}</a>`).join("")}${isEditor() ? "" : `<a class="gear" href="#setup" ${t === "setup" ? 'aria-current="page"' : ""}>${ICON.setup}Налаштування</a>`}</nav>
    <main><header><div><h1>${isEditor() ? "Новини" : t === "setup" ? "Налаштування" : TABS[t] || ARENA[t]}</h1><p class="soft">${isEditor() ? "Правки зберігаються самі, публікує власник" : busy ? "Оновлюю статистику…" : last ? "Оновлено " + ago(last) : "Перша перевірка"}</p></div><div class="btns" style="flex-wrap:nowrap">${isEditor() ? `<button class="btn" data-do="logout">Вийти</button>` : `<button class="icon" data-do="refresh" aria-label="Оновити статистику" ${busy ? "disabled" : ""}>${ICON.refresh}</button><a class="icon gear" href="#setup" aria-label="Налаштування">${ICON.setup}</a>`}</div></header><div class="wrap">${t in ARENA ? `<div class="pick sub">${Object.entries(ARENA).map(([k, v])=>`<button type="button" data-do="arena" data-v="${k}" aria-pressed="${k === t}">${v}</button>`).join("")}</div>` : ""}${body}</div></main>`;
  if(html === drawn && !force) return;
  drawn = html;
  const y = scrollY;
  ro.disconnect();
  $("#app").innerHTML = html;
  document.querySelectorAll(".chart").forEach(c=>ro.observe(c));
  scrollTo(0, y);
  if(!isEditor()) document.dispatchEvent(new Event("drawn"));   // блоки з інших файлів заповнюють своє місце
}
document.addEventListener("changed", ()=>refresh(true));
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

// Клавіатура айфона перекриває сторінку, а не стискає її, тож вікна розміщуємо у видимій частині екрана.
// А ще iOS часом лишає сайт із початкового екрана нижчим за екран на висоту рядка стану (WebKit 313800): тоді клас short.
const vv = window.visualViewport, root = document.documentElement;
const probe = document.createElement("i");
probe.style.cssText = "position:fixed;visibility:hidden;height:env(safe-area-inset-top)";
document.body.append(probe);
let keys = false, tries = 0;
const isShort = ()=>{
  const tall = innerHeight > innerWidth, lost = Math[tall ? "max" : "min"](screen.width, screen.height) - root.clientHeight;
  return !!navigator.standalone && probe.offsetHeight > 20 && lost > 20 && lost <= 100;
};
// Повернути висоту допомагає лише повна перебудова сторінки; якщо двічі не вийшло, більше не блимаємо
function heal(){
  if(keys || !isShort() || tries >= 2) return;
  tries++;
  const app = $("#app"), y = scrollY;
  app.style.display = "none"; app.offsetHeight; app.style.display = "";
  scrollTo(0, y);
  requestAnimationFrame(()=>{ if(!isShort()) tries = 0; fit(); });
}
function fit(){
  if(!vv || vv.scale > 1.01) return;
  const was = keys;
  keys = root.clientHeight - vv.height > 150;
  root.style.setProperty("--h", vv.height + "px"); root.style.setProperty("--y", vv.offsetTop + "px");
  root.classList.toggle("keys", keys); root.classList.toggle("tight", keys && vv.height < 560);
  root.classList.toggle("short", isShort());
  const f = document.activeElement;
  if(keys && !was && sheet.contains(f) && f.matches("input,textarea")) f.scrollIntoView({ block:"nearest" });
  if(was && !keys) setTimeout(heal, 200);
}
vv?.addEventListener("resize", fit); vv?.addEventListener("scroll", fit); addEventListener("resize", fit);
document.addEventListener("visibilitychange", ()=>{ if(!document.hidden) setTimeout(()=>{ fit(); heal(); }, 300); });
fit(); setTimeout(heal, 500);
function open(title, html, submit, label){
  sheet.classList.remove("wide");
  sheet.innerHTML = `<form><div class="top"><h2 id="sheet-title">${title}</h2><button class="icon" type="button" id="sheet-no" aria-label="Закрити">${ICON.close}</button></div>${html}<div class="foot"><p class="err" role="alert"></p><div class="btns" id="sheet-do"><button class="btn main" id="sheet-ok">${label}</button><button class="btn" type="button" id="sheet-cancel">Скасувати</button></div></div></form>`;
  const leave = ()=>sheet.close();
  $("#sheet-no").onclick = $("#sheet-cancel").onclick = leave;
  sheet.oncancel = null; document.onkeydown = null;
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
const local = (t)=>{ const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const nextHour = ()=>Math.ceil((Date.now() + 6e5) / 36e5) * 36e5;
const at = (id)=>{ const t = new Date($(id).value).getTime(); if(!(t > Date.now())) throw new Error("Оберіть час у майбутньому"); return t; };
async function send(input){
  const f = $(input).files[0];
  if(!f) return "";
  $("#bar").hidden = false;
  try{ return await api.upload(f, v=>{ $("#bar").value = v; }); }finally{ $("#bar").hidden = true; }
}
window.cupsPage({ $, esc, api, open, sheet, toast, ICON, state:()=>S });
window.squadsPage({ $, esc, api, open, sheet, toast, ICON });
const editor = window.newsEditor({ smile, pics, $, esc, link, api, sheet, toast, send, local, nextHour, full, ICON, refresh:(f)=>refresh(f), state:()=>S, queue:(q)=>{ queue = q; },
  closed:()=>{ if(inTelegram){ inTelegram = false; telegram("web_app_close"); } },
  forms:{ parse, join, ready, blankCard, emptyRow, isPlayer, tiles, lookTiles, lookKey, groups:(g)=>pick("", S.groups, g).replace(/data-do="" data-v=/g, `type="button" data-group=`) } });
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
    cat = "video"; queue = later ? "plan" : "wait"; toast(later ? "Відео заплановано" : "Відео публікується");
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
  digest:()=>open("Сформувати дайджест", `<p>5 новин, які набрали в каналі найбільше переглядів, або всі, якщо їх менше. Дайджест прийде чернеткою і сам у канал не вийде.</p>
    <fieldset><legend>За який день</legend>${[["yesterday", "За вчора"], ["today", "За сьогодні"]].map(([k, n], i)=>`<label class="check"><input type="radio" name="day" value="${k}" ${i ? "" : "checked"}><span>${n}${i ? "<small>Лише те, що вже вийшло</small>" : ""}</span></label>`).join("")}</fieldset>`,
    async ()=>{ toast("Claude складає дайджест, це до хвилини"); const r = await api.act("digest", { day:$("[name=day]:checked", sheet).value }); queue = "wait"; toast(`Дайджест готовий, новин у ньому: ${r.news}`); }, "Сформувати"),
  check:async ()=>{ toast("Перевіряю джерела, це може тривати кілька хвилин"); const r = await api.act("news-check"); toast(r.made ? `Нових чернеток: ${r.made}` : "Нових новин немає"); refresh(true); },
  watch:(v)=>go("settings", { ...S.settings, youtube:[...S.settings.youtube, v] }, "Канал додано"),
  disconnect:(v)=>ask("Від'єднати акаунт?", "Статистика перестане оновлюватися. Зібрані дані залишаться.", "Від'єднати", ()=>api.act("disconnect", { app:v })),
  logout:async ()=>{ await api.act("logout"); refresh(true); },
  arena:(v)=>{ location.hash = v; }, cat:(v)=>{ cat = v; queue = "wait"; render(true); }, "new-news":(v)=>v ? editor.edit(null, { tpl:v }) : editor.create(), "new-video":videoForm, edit:(v)=>editor.edit(S.drafts.find(d=>d.id === v)),
  pub:(v)=>{ const d = S.drafts.find(x=>x.id === v); ask("Опублікувати в канал?", `«${esc(d.title)}» одразу побачать усі підписники Telegram.`, "Опублікувати", async ()=>{ await api.act("draft-publish", { id:v }); toast("Опубліковано"); }); },
  when:(v)=>{ const d = S.drafts.find(x=>x.id === v);
    open("Коли опублікувати?", `<div><label for="p-at">Дата й час</label><input id="p-at" type="datetime-local" required value="${local(d.publishAt || nextHour())}"></div>${d.publishAt ? `<button class="btn" type="button" id="p-off">Зняти з розкладу</button>` : ""}`,
      async ()=>{ await api.act("draft-schedule", { id:v, at:at("#p-at") }); queue = "plan"; toast("Заплановано"); }, "Запланувати");
    const off = $("#p-off");
    if(off) off.onclick = async ()=>{ try{ await api.act("draft-schedule", { id:v, at:0 }); sheet.close(); queue = "wait"; refresh(true); }catch(e){ $(".err[role]", sheet).textContent = e.message; } }; },
  restore:async (v)=>{ toast("Claude готує новину"); await go("draft-restore", { id:v }, "Новина в черзі"); },
  film:(v)=>{ const on = !S.drafts.find(d=>d.id === v)?.video; return go("draft-video", { id:v, on }, on ? "Новина чекає у «Відео», «З новин». Саме відео поки не створюється" : "Відео для цієї новини скасовано"); },
  skip:(v)=>go("draft-skip", { id:v }, "Новину пропущено"),
  clear:()=>{
    // у «Новинах» прибираємо всі зібрані ботом, навіть якщо картка потрапила в іншу категорію
    const here = (d)=>S.forms[d.tpl]?.group === cat, l = S.drafts.filter(d=>d.status === "new" && !d.publishAt && (here(d) || cat === "news" && !d.own)), own = l.filter(d=>d.own).length, rest = l.length - own, away = l.filter(d=>!here(d)).length;
    if(!l.length) return;
    open(cat === "news" ? "Очистити новини?" : "Очистити чернетки?", `<p>${rest ? `Буде прибрано новин: ${rest}${away ? `, з них в інших категоріях: ${away}` : ""}.` : `Буде прибрано ваших чернеток: ${own}.`} Заплановане й опубліковане залишиться.</p>${rest && own ? `<label class="check"><input type="checkbox" id="c-own"><span>Прибрати й мої чернетки: ${own}</span></label>` : ""}`,
      async ()=>{ const r = await api.act("draft-clear", { ids:l.map(d=>d.id), own:!rest || !!$("#c-own")?.checked }); toast(`Прибрано: ${r.gone}`); }, "Очистити");
  },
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
document.addEventListener("input", (e)=>{ const f = e.target.closest("#setup-form,#news-form,#style-form"); if(f) f.dataset.dirty = 1; });
document.addEventListener("submit", async (e)=>{
  if(!["setup-form", "news-form", "style-form"].includes(e.target.id)) return;
  e.preventDefault();
  const l = (id)=>$(id).value.split("\n").map(s=>s.trim()).filter(Boolean);
  if(e.target.id === "style-form"){
    const now = l("#y-rules");
    try{ await api.act("style", { was:JSON.parse(e.target.dataset.was), now }); toast("Збережено"); refresh(true); }catch(x){ toast(x.message); }
    return;
  }
  if(e.target.id === "news-form"){
    const on = (k)=>$(`[name=${k}]`, e.target).checked;
    const links = l("#w-links").map(x=>{ const [text, ...url] = x.split("|"); return { text:text.trim(), url:url.join("|").trim() }; });
    try{ await api.act("news-settings", { hltv:on("hltv"), dust2:on("dust2"), steam:on("steam"), button:on("button"), digest:on("digest"), telegram:l("#w-telegram"), links, ua:$("#w-ua").value.split(/[,\n]/).map(s=>s.trim()).filter(Boolean) }); toast("Збережено"); refresh(true); }catch(x){ toast(x.message); }
    return;
  }
  try{ await api.act("settings", { youtube:l("#s-youtube"), telegram:l("#s-telegram"), queries:l("#s-queries"), days:+$("#s-days").value }); toast("Збережено"); refresh(true); }catch(x){ toast(x.message); }
});

const back = new URLSearchParams(location.search);
if(back.has("ok") || back.has("err")){ toast(back.get("err") || "Акаунт підключено"); history.replaceState(null, "", location.pathname + location.hash); }
// Відкрито кнопкою в боті: Telegram передає в адресі підписані дані, хто відкрив, а ?edit веде одразу до новини, ?new до нової картки
const query = new URLSearchParams(location.search), launch = new URLSearchParams(location.hash.slice(1)).get("tgWebAppData"), wanted = query.get("edit"), blank = query.get("new");
function telegram(type, data){ window.TelegramWebviewProxy?.postEvent(type, JSON.stringify(data || {})); }
let inTelegram = !!launch;
(async ()=>{
  if(launch){
    telegram("web_app_ready"); telegram("web_app_expand"); telegram("web_app_setup_swipe_behavior", { allow_vertical_swipe:false });
    await api.act("telegram-login", { data:launch }).catch(e=>console.log(e.message));
  }
  if(launch || wanted || blank) history.replaceState(null, "", "/#posts");
  await refresh(true);
  const d = wanted && S?.drafts.find(x=>x.id === wanted && x.status === "new");
  if(S && Object.hasOwn(S.forms, blank || "")) editor.edit(null, { tpl:blank, bo:query.get("bo") });
  else if(d) editor.edit(d);
  else if(wanted && S) toast("Цю новину вже оброблено");
})();
}
