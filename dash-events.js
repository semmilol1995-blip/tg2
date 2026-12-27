// Блок «Розклад турніру з HLTV» у категорії «Розклад». dash-app.js лишає порожній #events і після кожного малювання шле подію «drawn»
{
const esc = (s)=>String(s ?? "").replace(/[&<>"']/g, c=>({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);
const plural = (n, a, b, c)=>{ const d = n % 10, h = n % 100; return d === 1 && h !== 11 ? a : d > 1 && d < 5 && (h < 12 || h > 14) ? b : c; };
const day = (d)=>new Date(d + "T12:00:00Z").toLocaleDateString("uk-UA", { day:"numeric", month:"short", timeZone:"UTC" });
const STATUS = { published:["ok", "вийшло"], skipped:["", "пропущено"] };
let data = null, at = 0, url = "", text = "", zone = "", date = "", notes = [], busy = "", asking = "";

async function call(name, body){
  const r = await fetch("/api/" + name, { method:"POST", headers:{ "X-Dash":"1" }, body:JSON.stringify(body || {}) }).catch(()=>{ throw new Error("Немає зв'язку з сервером"); });
  const d = await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(d.error || "Помилка " + r.status);
  return d;
}
const off = ()=>busy ? "disabled" : "";
const item = (e)=>`<li><h3>${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.name)}</a>` : esc(e.name)}</h3>${e.done ? `<span class="badge">завершено</span>` : ""}
  <div class="meta wide">${e.days.map(d=>{ const [c, t] = STATUS[d.status] || ["run", `${d.count} ${plural(d.count, "матч", "матчі", "матчів")}`]; return `<span>${day(d.day)} <span class="badge ${c}">${t}</span></span>`; }).join("")}</div>
  <div class="btns wide">${asking === e.id
    ? `<button class="btn main" data-ev="remove" data-id="${esc(e.id)}" ${off()}>Прибрати разом із чернетками</button><button class="btn" data-ev="keep">Лишити</button>`
    : `<button class="btn" data-ev="again" data-v="${esc(e.url)}" ${off()}>Новіший список</button><button class="btn" data-ev="ask" data-id="${esc(e.id)}" ${off()}>Прибрати</button>`}</div></li>`;

function draw(){
  const box = document.querySelector("#events");
  if(!box || !data) return;
  const focus = document.activeElement?.id, field = /^ev-/.test(focus || "") && document.getElementById(focus), sel = field && field.selectionStart, top = field?.scrollTop;
  box.innerHTML = `<section class="panel"><div class="head"><div><h2>Розклад турніру з HLTV</h2><p class="soft">Чернетка на кожен день до кінця турніру</p></div></div>
    <form id="ev-form"><div><label for="ev-text">Список матчів</label><textarea id="ev-text" rows="5" placeholder="Скопіюйте матчі з HLTV і вставте сюди" required>${esc(text)}</textarea></div>
    <div><label for="ev-url">Посилання на турнір <small>якщо у списку їх кілька</small></label><input id="ev-url" type="text" inputmode="url" autocapitalize="off" autocorrect="off" autocomplete="off" placeholder="https://www.hltv.org/events/…" value="${esc(url)}"></div>
    <div><label for="ev-date">Дата першого матчу <small>якщо її немає в тексті</small></label><input id="ev-date" type="date" value="${esc(date)}"></div>
    <div><label for="ev-zone">Час у списку</label><select id="ev-zone"><option value="kyiv">Київський</option><option value="cet" ${(zone || data.zone) === "cet" ? "selected" : ""}>Європейський (Київ −1 год)</option></select></div>
    <button class="btn main" ${off()}>${busy === "add" ? "Читаю список…" : data.events.some(e=>same(e.url, url)) ? "Оновити дні" : "Створити чернетки"}</button></form>
    ${notes.length ? `<p class="soft" role="status" style="margin-top:12px">${notes.map(esc).join("<br>")}</p>` : ""}
    ${data.events.length ? `<ul class="list" style="margin-top:16px">${data.events.map(item).join("")}</ul>` : ""}</section>`;
  if(!field) return;
  const now = document.getElementById(focus);
  now?.focus({ preventScroll:true });
  if(now && typeof sel === "number") now.setSelectionRange(sel, sel);
  if(now) now.scrollTop = top;
}
const same = (a, b)=>{ const id = (u)=>(String(u).match(/events\/(\d+)/) || [])[1]; return !!id(b) && id(a) === id(b); };
async function pull(){ at = Date.now(); try{ data = await call("events"); }catch(e){ at = 0; if(!data) return; notes = [e.message]; } draw(); }
async function run(name, fn){
  busy = name; notes = []; asking = ""; draw();
  try{ await fn(); }catch(e){ notes = [e.message]; }
  busy = "";
  await pull();
  document.dispatchEvent(new Event("changed"));        // чернетки змінилися: сторінці варто перечитати їх
}
const add = ()=>run("add", async ()=>{
  const r = await call("event-add", { url, text, zone:zone || data.zone, day:date }), n = r.event.days.length;
  notes = [`${r.event.name}: ${n} ${plural(n, "чернетка", "чернетки", "чернеток")}. Перевірте в них час і команди.`, ...r.notes];
  url = text = date = "";
});

document.addEventListener("drawn", ()=>{ if(!document.querySelector("#events")) return; draw(); if(Date.now() - at > 30e3) pull(); });
document.addEventListener("input", (e)=>{ if(e.target.id === "ev-url") url = e.target.value; if(e.target.id === "ev-text") text = e.target.value; if(e.target.id === "ev-date") date = e.target.value; if(e.target.id === "ev-zone") zone = e.target.value; });
document.addEventListener("submit", (e)=>{ if(e.target.id !== "ev-form") return; e.preventDefault(); if(!busy) add(); });
document.addEventListener("click", (e)=>{
  const b = e.target.closest("[data-ev]"), id = b?.dataset.id;
  if(!b || busy) return;
  ({ again:()=>{ url = b.dataset.v; text = ""; notes = []; draw(); document.querySelector("#ev-text").focus(); }, remove:()=>run(id, ()=>call("event-remove", { id })), ask:()=>{ asking = id; draw(); }, keep:()=>{ asking = ""; draw(); } })[b.dataset.ev]();
});
}
