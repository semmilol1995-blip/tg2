// Блок «Турнір за посиланням» у категорії «Розклад». dash-app.js лишає порожній #events і після кожного малювання шле подію «drawn»
{
const esc = (s)=>String(s ?? "").replace(/[&<>"']/g, c=>({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);
const plural = (n, a, b, c)=>{ const d = n % 10, h = n % 100; return d === 1 && h !== 11 ? a : d > 1 && d < 5 && (h < 12 || h > 14) ? b : c; };
const day = (d)=>new Date(d + "T12:00:00Z").toLocaleDateString("uk-UA", { day:"numeric", month:"short", timeZone:"UTC" });
const date = (t)=>t ? new Date(t).toLocaleDateString("uk-UA", { day:"numeric", month:"short" }) : "";
const STATUS = { published:["ok", "вийшло"], skipped:["", "пропущено"] };
let data = null, at = 0, url = "", note = "", choose = [], busy = "", asking = "";

async function call(name, body){
  const r = await fetch("/api/" + name, { method:"POST", headers:{ "X-Dash":"1" }, body:JSON.stringify(body || {}) }).catch(()=>{ throw new Error("Немає зв'язку з сервером"); });
  const d = await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(d.error || "Помилка " + r.status);
  return d;
}
const off = ()=>busy ? "disabled" : "";
const item = (e)=>`<li><h3><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.name)}</a></h3>${e.done ? `<span class="badge">завершено</span>` : ""}
  <div class="meta wide">${e.days.map(d=>{ const [c, t] = STATUS[d.status] || ["run", `${d.count} ${plural(d.count, "матч", "матчі", "матчів")}`]; return `<span>${day(d.day)} <span class="badge ${c}">${t}</span></span>`; }).join("") || "<span>Матчів у розкладі ще немає. Бот перевіряє щопівгодини.</span>"}</div>
  ${e.error ? `<p class="err wide">Не вдалося оновити: ${esc(e.error)}</p>` : ""}
  <div class="btns wide">${asking === e.id
    ? `<button class="btn main" data-ev="remove" data-id="${esc(e.id)}" ${off()}>Прибрати разом із чернетками</button><button class="btn" data-ev="keep">Лишити</button>`
    : `<button class="btn" data-ev="refresh" data-id="${esc(e.id)}" ${off()}>${busy === e.id ? "Оновлюю…" : "Оновити"}</button><button class="btn" data-ev="ask" data-id="${esc(e.id)}" ${off()}>Прибрати</button>`}</div></li>`;

function draw(){
  const box = document.querySelector("#events");
  if(!box || !data) return;
  const focus = document.activeElement?.id === "ev-url";
  box.innerHTML = `<section class="panel"><div class="head"><div><h2>Турнір за посиланням</h2><p class="soft">Чернетка розкладу на кожен день до кінця турніру</p></div></div>
    ${data.ready ? `<form id="ev-form"><div><label for="ev-url">Посилання на турнір з HLTV</label><div class="find"><input id="ev-url" type="url" inputmode="url" autocomplete="off" placeholder="https://www.hltv.org/events/…" value="${esc(url)}" required><button class="btn main" ${off()}>${busy === "add" ? "Шукаю…" : "Створити"}</button></div></div></form>`
      : `<div class="empty"><b>Потрібен ключ PandaScore</b>Додайте PANDASCORE_TOKEN у Railway, і тут з'явиться поле для посилання.</div>`}
    ${note ? `<p class="soft" role="status" style="margin-top:12px">${esc(note)}</p>` : ""}
    ${choose.length ? `<div class="btns" style="margin-top:12px">${choose.map(c=>`<button class="btn" data-ev="pick" data-id="${c.id}" ${off()}>${esc(c.name)}${c.begin ? `, ${date(c.begin)}${c.end ? " – " + date(c.end) : ""}` : ""}</button>`).join("")}</div>` : ""}
    ${data.events.length ? `<ul class="list" style="margin-top:16px">${data.events.map(item).join("")}</ul>` : ""}</section>`;
  if(focus) document.querySelector("#ev-url")?.focus();
}
async function pull(){ at = Date.now(); try{ data = await call("events"); }catch(e){ at = 0; if(!data) return; note = e.message; } draw(); }
async function run(name, fn){
  busy = name; note = ""; asking = ""; draw();
  try{ await fn(); }catch(e){ note = e.message; }
  busy = "";
  await pull();
  document.dispatchEvent(new Event("changed"));        // чернетки змінилися: сторінці варто перечитати їх
}
const add = (serie)=>run("add", async ()=>{
  const r = await call("event-add", { url, serie });
  choose = r.choose || [];
  if(r.choose){ note = "Точного збігу немає. Який це турнір?"; return; }
  note = r.event.days.length ? `Готово: ${r.event.name}, чернеток ${r.event.days.length}` : `${r.event.name} додано. Матчів ще немає, чернетки з'являться самі.`;
  url = "";
});

document.addEventListener("drawn", ()=>{ if(!document.querySelector("#events")) return; draw(); if(Date.now() - at > 30e3) pull(); });
document.addEventListener("input", (e)=>{ if(e.target.id === "ev-url") url = e.target.value; });
document.addEventListener("submit", (e)=>{ if(e.target.id !== "ev-form") return; e.preventDefault(); choose = []; if(!busy) add(); });
document.addEventListener("click", (e)=>{
  const b = e.target.closest("[data-ev]"), id = b?.dataset.id;
  if(!b || busy) return;
  ({ pick:()=>add(+id), refresh:()=>run(id, ()=>call("event-refresh", { id })), remove:()=>run(id, ()=>call("event-remove", { id })), ask:()=>{ asking = id; draw(); }, keep:()=>{ asking = ""; draw(); } })[b.dataset.ev]();
});
}
