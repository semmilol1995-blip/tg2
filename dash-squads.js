/* Вкладки «Команди» й «Гравці»: база, з якої картки беруть логотипи, теги, склади й фото. На сервері це squads.js */
window.squadsPage = (app)=>{
const { $, esc, api, sheet, toast, ICON } = app;
let base = null, at = 0, loading = null, more = 60;
const q = { teams:"", players:"" }, only = { teams:"", players:"" };

const kind = ()=>$("#squads")?.dataset.kind || "";
const img = (type, id)=>`/api/${type}/${encodeURIComponent(id)}.webp?v=${base.rev}`;
const logo = (t)=>`<img src="${img("logo", t.name)}" alt="" loading="lazy">`;
// Немає фото: перша літера ніка
const face = (p)=>`<span class="face" data-letter="${esc(p.nick[0].toUpperCase())}">${p.face ? `<img src="${img("face", p.id)}" alt="" loading="lazy">` : ""}</span>`;
const person = (id)=>base.players.find(p=>p.id === id);
const teamOf = (id)=>base.teams.find(t=>t.players.includes(id) || t.coach === id);
const has = (text, s)=>text.toLowerCase().includes(s.trim().toLowerCase());
const byName = (a, b)=>a.localeCompare(b, "uk", { sensitivity:"base" });

const load = (force)=>loading ||= (async ()=>{
  try{ if(force || !base || Date.now() - at > 60e3){ base = await api.act("squads"); at = Date.now(); } }finally{ loading = null; }
})();
// Вікно після збереження закриє саме застосунок, він же перечитає списки для редактора постів
async function send(name, body){
  const r = await api.act(name, body);
  base = r.base; window.baseRev = base.rev; at = Date.now(); draw();
  if(r.note) toast(r.note);
  return r;
}

/* ---------- СПИСКИ ---------- */
// Склад змінено вручну, а в рейтингу Valve він інший
const differs = (t)=>!!(t.hand && t.valve?.length && [...t.valve].sort().join() !== [...t.players].sort().join());
const day = (d)=>new Date(d.length > 10 ? d : d + "T12:00:00").toLocaleDateString("uk-UA", { day:"numeric", month:"long", year:"numeric" }).replace(/\s*р\.$/, "");
function source(){
  const v = base.valve;
  return `<div class="head" style="margin:0"><div><h2>Склади з рейтингу Valve</h2><p class="soft">${v ? `Станом на ${day(v.day)}. Новий виходить приблизно раз на місяць, бот перевіряє його щодня.` : "Ще не завантажено."}</p></div><button class="btn" type="button" data-check>Перевірити зараз</button></div>
    ${v?.diff.length ? `<details><summary>Змінилося складів: ${v.diff.length}</summary><ul class="moves">${v.diff.map(d=>`<li><b>${esc(d.team)}</b>${d.in.length ? `<span class="good">+ ${esc(d.in.join(", "))}</span>` : ""}${d.out.length ? `<span class="soft">− ${esc(d.out.join(", "))}</span>` : ""}</li>`).join("")}</ul></details>` : ""}`;
}
const FILTERS = {
  teams:{ "":["Усі", ()=>true], logo:["Без лого", (t)=>!t.hasLogo], five:["Без гравців", (t)=>!t.players.length], other:["Інший у рейтингу", (t)=>differs(t)] },
  players:{ "":["Усі", ()=>true], face:["Без фото", (p)=>!p.face], free:["Без команди", (p)=>!teamOf(p.id)] }
};
const teamCard = (t)=>`<button class="unit" type="button" data-team="${t.id}">${logo(t)}<span><b>${esc(t.name)}</b><small>${esc([t.tag && `[${t.tag}]`, !t.hasLogo && "немає лого"].filter(Boolean).join(" "))}</small><small>${t.players.length ? esc(t.players.map(id=>person(id).nick).join(", ")) : "Склад порожній"}</small>${t.coach ? `<small>Тренер: ${esc(person(t.coach).nick)}</small>` : ""}${differs(t) ? `<small class="late">У рейтингу інший склад</small>` : ""}</span></button>`;
const playerCard = (p)=>{ const t = teamOf(p.id); return `<button class="unit" type="button" data-player="${p.id}">${face(p)}<span><b>${esc(p.nick)}</b>${p.name ? `<small>${esc(p.name)}</small>` : ""}<small>${t ? `${esc(t.name)}${t.coach === p.id ? ", тренер" : ""}` : "Без команди"}</small></span></button>`; };
function rows(k){
  const s = q[k], fits = FILTERS[k][only[k]][1];
  const l = k === "teams" ? base.teams.filter(t=>fits(t) && [t.name, t.tag, ...t.players.map(id=>person(id).nick)].some(x=>has(x, s))).sort((a, b)=>byName(a.name, b.name))
    : base.players.filter(p=>fits(p) && [p.nick, p.name, teamOf(p.id)?.name || ""].some(x=>has(x, s))).sort((a, b)=>byName(a.nick, b.nick));
  if(!l.length) return `<section class="panel"><div class="empty"><b>Нічого не знайдено</b>Змініть пошук або додайте ${k === "teams" ? "нову команду" : "нового гравця"}.</div></section>`;
  return `<div class="units">${l.slice(0, more).map(k === "teams" ? teamCard : playerCard).join("")}</div>${l.length > more ? `<button class="btn" type="button" data-more>Показати ще ${l.length - more}</button>` : ""}`;
}
function fill(){
  const k = kind(), box = $("#squads [data-rows]");
  if(box && base) box.innerHTML = rows(k);
}
function draw(){
  const k = kind();
  if(!k) return;
  const box = $("#squads");
  if(!base){ box.innerHTML = `<p class="soft">Завантажую…</p>`; return; }
  if(!$("[data-rows]", box)){
    box.innerHTML = `<div class="btns"><button class="btn main" type="button" data-new>${k === "teams" ? "Нова команда" : "Новий гравець"}</button>${k === "players" ? `<button class="btn" type="button" data-import>Імпорт фото списком</button>` : ""}</div>${k === "teams" ? `<section class="panel source" data-source></section>` : `<section class="panel source" data-job hidden></section>`}
      <input type="search" aria-label="Пошук" placeholder="${k === "teams" ? "Назва, тег або гравець" : "Нік, ім'я або команда"}" autocomplete="off" autocapitalize="off" value="${esc(q[k])}">
      <div class="pick" data-only></div><div data-rows style="display:grid;gap:16px"></div>`;
    if(k === "players") watch();
    $("input", box).oninput = (e)=>{ q[k] = e.target.value; more = 60; fill(); };
    box.onclick = (e)=>{
      const b = e.target.closest("button"), d = b?.dataset;
      if(!d) return;
      if("new" in d) k === "teams" ? team() : player();
      else if("import" in d) importList();
      else if("stop" in d) api.act("photos-stop").then(r=>showJob(r.job));
      else if("hide" in d){ hidden = job?.total + ":" + job?.ok; showJob(job); }
      else if("check" in d) check(b);
      else if("more" in d){ more += 120; fill(); }
      else if("f" in d){ only[k] = d.f; more = 60; draw(); }
      else if(d.team) team(base.teams.find(t=>t.id === d.team));
      else if(d.player) player(person(d.player));
    };
  }
  const src = $("[data-source]", box), shown = $("details", src || box)?.open;
  if(src){ src.innerHTML = source(); if(shown) $("details", src).open = true; }
  $("[data-only]", box).innerHTML = Object.entries(FILTERS[k]).filter(([f, [, fits]])=>f !== "other" || only[k] === f || base[k].some(fits)).map(([f, [n, fits]])=>`<button type="button" data-f="${f}" aria-pressed="${f === only[k]}">${n} <span>${base[k].filter(fits).length}</span></button>`).join("");
  fill();
}

async function check(b){
  b.disabled = true; b.textContent = "Перевіряю…";
  try{ const r = await send("rosters", {}); toast(r.fresh ? "Склади оновлено" : "Новішого рейтингу ще немає"); document.dispatchEvent(new Event("changed")); }
  catch(x){ toast("Не вдалося перевірити рейтинг, спробуйте пізніше"); draw(); }
}

/* ---------- ВІКНА ---------- */
// Поле з картинкою: показує вибраний файл одразу. value(): id завантаженого, "" щоб прибрати своє, undefined без змін
function picture(box, now, own, label){
  let url = "", clear = false;
  box.innerHTML = `<span class="now-pic">${now}</span><div class="btns"><label class="btn file"><input type="file" accept="image/png,image/jpeg,image/webp"><span>${label}</span></label>${own ? `<button class="btn" type="button" data-clear>Прибрати моє</button>` : ""}<input type="url" data-link inputmode="url" aria-label="Посилання на зображення" placeholder="або вставте посилання" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="1500"></div>`;
  const file = $("input[type=file]", box), web = $("[data-link]", box), shot = $(".now-pic", box);
  file.onchange = ()=>{ if(!file.files[0]) return; clear = false; web.value = ""; URL.revokeObjectURL(url); url = URL.createObjectURL(file.files[0]); shot.innerHTML = `<img src="${url}" alt="">`; };
  // Посилання показуємо одразу. Сторінку замість фото браузер не намалює, її сервер розбере під час збереження
  web.oninput = ()=>{
    $(".err[role]", sheet).textContent = "";
    const link = web.value.trim();
    if(!link) return void (shot.innerHTML = now);
    file.value = ""; clear = false;
    shot.innerHTML = `<small class="soft">З'явиться після збереження</small>`;
    if(!/^https:\/\/\S+$/.test(link)) return;
    const img = new Image();
    img.referrerPolicy = "no-referrer"; img.alt = "";
    img.onload = ()=>{ if(web.value.trim() === link) shot.replaceChildren(img); };
    img.src = link;
  };
  web.onkeydown = (e)=>{ if(e.key === "Enter") e.preventDefault(); };
  if(own) $("[data-clear]", box).onclick = ()=>{ file.value = web.value = ""; clear = true; shot.innerHTML = `<small class="soft">Буде прибрано</small>`; };
  let sent = null;                 // після помилки в іншому полі те саме фото не вантажимо вдруге
  return async ()=>{
    const f = file.files[0], link = web.value.trim();
    if(link){
      if(!/^https:\/\//.test(link)) throw new Error("Посилання має починатися з https://");
      if(sent?.f !== link) sent = { f:link, id:(await api.act("photo-cutout", { url:link })).media };
      return sent.id;
    }
    if(!f) return clear ? "" : undefined;
    if(sent?.f !== f) sent = { f, id:await api.upload(f, ()=>{}) };
    return sent.id;
  };
}
// Перше торкання лише перепитує
const removal = (b, sure, act)=>{ if(b) b.onclick = async ()=>{
  if(!b.dataset.sure){ b.dataset.sure = 1; b.textContent = sure; return; }
  b.disabled = true;
  try{ await act(); sheet.close(); document.dispatchEvent(new Event("changed")); }catch(x){ $(".err[role]", sheet).textContent = x.message; }
  b.disabled = false;
}; };

/* Імпорт фото списком: вставили, подивилися, кого знайдено, підтвердили. Далі сервер вантажить сам, навіть якщо сторінку закрити */
let job = null, hidden = "", polling = 0;
// Гравці команд без фото, спершу з вищих у рейтингу
const faceless = ()=>[...base.teams].sort((a, b)=>(a.rank || 999) - (b.rank || 999)).flatMap(t=>t.players.map(person).filter(p=>!p.face).map(p=>`${p.nick}, ${t.name}, `));
function importList(old = ""){
  const need = faceless();
  app.open("Імпорт фото списком", `<div class="fields"><p class="soft">У кожному рядку нік і посилання на фото. Якщо нік мають двоє, допишіть команду. Підійде й файл CSV, TXT або JSON.</p>
    <div><label for="i-text">Список</label><textarea id="i-text" rows="9" spellcheck="false" autocapitalize="off" autocorrect="off" placeholder="apEX https://…/apex.png&#10;story https://…/story.png SAW">${esc(old)}</textarea></div>
    <label class="btn file"><input type="file" accept=".txt,.csv,.json,text/plain,text/csv,application/json"><span>Взяти з файла</span></label>${need.length ? `<button class="btn" type="button" data-need>Вставити ніки без фото: ${need.length}</button>` : ""}</div>`, async ()=>{
      const text = $("#i-text").value;
      if(!text.trim()) throw new Error("Вставте список або виберіть файл");
      if(text.length > 180000) throw new Error("Список завеликий, розділіть його на частини");
      const plan = await api.act("photos-check", { text });
      sheet.addEventListener("close", ()=>setTimeout(()=>preview(text, plan)), { once:true });
    }, "Перевірити");
  if(need.length) $("[data-need]", sheet).onclick = ()=>{ const t = $("#i-text"); t.value = (t.value.trim() ? t.value.trim() + "\n" : "") + need.join("\n"); t.focus(); t.setSelectionRange(0, 0); t.scrollTop = 0; };
  const file = $("input[type=file]", sheet);
  file.onchange = async ()=>{ if(file.files[0]) $("#i-text").value = await file.files[0].text(); };
}
function preview(text, p){
  const part = (name, l, line, open)=>l.length ? `<details ${open ? "open" : ""}><summary>${name}: ${l.length}</summary><ul class="hits">${l.map(x=>`<li>${line(x)}</li>`).join("")}</ul></details>` : "";
  const who = (x)=>`<b>${esc(x.nick)}</b> <span class="soft">${esc(x.team || "без команди")}</span>${x.other ? ` <span class="late">у списку ${esc(x.other)}, перевірте, чи це не тезка</span>` : ""}`;
  const go = p.ready.length;
  app.open("Що знайшлося", `<div class="fields source"><div>
    ${part("Додамо фото", [...p.ready].sort((a, b)=>!!b.other - !!a.other), who, go < 9 || p.ready.some(x=>x.other))}
    ${part("Уже мають ваше фото, не чіпаємо", p.own, who)}
    ${part("Кілька гравців з таким ніком, допишіть команду", p.twins, x=>`<b>${esc(x.nick)}</b> <span class="soft">${esc(x.teams.join(", "))}</span>`, true)}
    ${part("Немає в базі", p.unknown, x=>`<b>${esc(x)}</b>`, true)}
    ${part("Рядки без посилання, пропускаємо", p.empty, x=>esc(x))}
    ${part("Не вдалося прочитати", p.bad, x=>esc(x), true)}</div>
    ${go && p.sites.length ? `<label class="check"><input type="checkbox" id="i-ok"><span>Маю дозвіл на ці фото<small>Правила ${p.sites.map(s=>`<a href="${esc(s.rules)}" target="_blank" rel="noopener">${esc(s.site)}</a>`).join(" і ")} забороняють копіювати вміст сайту без дозволу</small></span></label>` : ""}
    <button class="btn" type="button" data-back>Змінити список</button></div>`, async ()=>{
      if(!go) throw new Error("У списку немає кому додати фото");
      if($("#i-ok") && !$("#i-ok").checked) throw new Error("Підтвердьте, що маєте дозвіл на ці фото");
      job = await api.act("photos-start", { text, allowed:!!$("#i-ok")?.checked });
      hidden = ""; showJob(job); watch();
    }, go ? `Додати фото: ${go}` : "Додати");
  $("#sheet-ok").disabled = !go;
  $("[data-back]", sheet).onclick = ()=>importList(text);
}
function showJob(j){
  job = j;
  const box = $("#squads [data-job]");
  if(!box) return;
  box.hidden = !j || !j.on && hidden === j.total + ":" + j.ok;
  if(box.hidden) return;
  const shown = $("details", box)?.open;
  box.innerHTML = `<div class="head" style="margin:0"><div><h2>${j.on ? "Додаю фото" : j.stopped ? "Зупинено" : "Готово"}</h2><p class="soft">${j.on ? `Оброблено ${j.done} з ${j.total}` : `Додано ${j.ok} з ${j.total}`}</p></div><button class="btn" type="button" ${j.on ? "data-stop" : "data-hide"}>${j.on ? "Зупинити" : "Сховати"}</button></div>
    ${j.on ? `<progress max="${j.total}" value="${j.done}" style="width:100%"></progress>` : ""}${j.failed.length ? `<details ${shown ? "open" : ""}><summary>Не вийшло: ${j.failed.length}</summary><ul class="hits">${j.failed.map(f=>`<li><b>${esc(f.nick)}</b> <span class="soft">${esc(f.why)}</span></li>`).join("")}</ul></details>` : ""}`;
}
async function watch(){
  clearTimeout(polling);
  if(kind() !== "players") return;
  const was = job?.on, r = await api.act("photos-status").catch(()=>null);
  if(!r) return void (polling = setTimeout(watch, 5000));
  showJob(r.job);
  if(r.job?.on) polling = setTimeout(watch, 1500);
  else if(was){ await load(true); draw(); document.dispatchEvent(new Event("changed")); }
}

function player(p){
  let media;
  app.open(p ? esc(p.nick) : "Новий гравець", `<div class="fields"><div data-shot class="photo-field"></div>
    <div><label for="p-nick">Нік</label><input id="p-nick" maxlength="24" value="${esc(p?.nick || "")}" placeholder="s1mple" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" required></div>
    <div><label for="p-name">Ім'я та прізвище <small>за бажанням</small></label><input id="p-name" maxlength="60" value="${esc(p?.name || "")}" placeholder="Олександр Костилєв" autocomplete="off"></div>
    <p class="soft">Найкраще підходить PNG, де гравця вирізано з тла, від 900 пікселів завширшки.</p>
    ${p ? `<button class="btn" type="button" data-cut>Видалити гравця</button>` : ""}</div>`,
    async ()=>{ const v = { id:p?.id, nick:$("#p-nick").value, name:$("#p-name").value }; await send("player-save", { ...v, media:await media() }); }, p ? "Зберегти" : "Додати");
  media = picture($("[data-shot]", sheet), p ? face(p) : `<span class="face" data-letter="?"></span>`, p?.ownPhoto, p?.face ? "Замінити фото" : "Додати фото");
  removal($("[data-cut]", sheet), "Точно видалити?", ()=>send("player-remove", { id:p.id }));
}

function team(t){
  const list = [...(t?.players || [])];
  let coach = t?.coach || "", media, auto = false;
  app.open(t ? esc(t.name) : "Нова команда", `<div class="fields"><div data-shot class="photo-field"></div>
    <div class="named"><div><label for="t-name">Повна назва</label><input id="t-name" maxlength="30" value="${esc(t?.name || "")}" placeholder="Natus Vincere" autocomplete="off" autocorrect="off" spellcheck="false" required></div>
    <div><label for="t-tag">Тег</label><input id="t-tag" maxlength="12" value="${esc(t?.tag || "")}" placeholder="${t ? "" : "NAVI"}" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"></div></div>
    <div><label>Ростер <small data-count></small></label><div data-list></div><div data-add></div><div data-valve></div></div>
    <div><label>Тренер</label><div data-coach></div><div data-add-coach></div></div>
    ${t ? `<button class="btn" type="button" data-cut>Видалити команду</button>` : ""}</div>`,
    async ()=>{ const v = { id:t?.id, name:$("#t-name").value, tag:$("#t-tag").value, players:list, coach, auto }; await send("team-save", { ...v, media:await media() }); }, t ? "Зберегти" : "Створити");
  media = picture($("[data-shot]", sheet), t ? logo(t) : "", t?.ownLogo, t?.hasLogo ? "Замінити лого" : "Додати лого");
  removal($("[data-cut]", sheet), "Точно видалити? Гравці залишаться", ()=>send("team-remove", { id:t.id }));

  const line = (id, i)=>{ const p = person(id); return `<div class="member">${face(p)}<span><b>${esc(p.nick)}</b>${p.name ? `<small>${esc(p.name)}</small>` : ""}</span>${i > 0 ? `<button class="icon" type="button" data-up="${id}" aria-label="${esc(p.nick)}: вище"><span style="display:grid;transform:rotate(-90deg)">${ICON.go}</span></button>` : ""}<button class="icon" type="button" data-off="${id}" aria-label="Прибрати ${esc(p.nick)}">${ICON.close}</button></div>`; };
  const paint = ()=>{
    $("[data-count]", sheet).textContent = list.length > 1 ? "на картках перші п'ять, перший у центрі" : "";
    $("[data-list]", sheet).innerHTML = list.map(line).join("");
    $("[data-coach]", sheet).innerHTML = coach ? line(coach, 0) : "";
    addMain(); addCoach();
    const five = (t?.valve || []).filter(id=>id !== coach), was = five.length && !auto && [...five].sort().join() !== [...list].sort().join();
    $("[data-valve]", sheet).innerHTML = t?.hand && was ? `<p class="soft">Цей склад змінили ви, тому бот його не чіпає. У рейтингу Valve: ${esc(five.map(id=>person(id).nick).join(", "))}.</p><button class="btn" type="button" data-take>Взяти склад із рейтингу</button>`
      : t?.hand || !t?.listed ? "" : `<p class="soft">Склад із рейтингу Valve, оновлюється сам. Якщо зміните його, далі бот цю команду не чіпатиме.</p>`;
    const take = $("[data-take]", sheet);
    if(take) take.onclick = ()=>{ list.splice(0, list.length, ...five); auto = true; paint(); };
  };
  const addMain = search($("[data-add]", sheet), "Додати гравця", ()=>list.length < 12, (id)=>{ list.push(id); auto = false; paint(); });
  const addCoach = search($("[data-add-coach]", sheet), "Вибрати тренера", ()=>!coach, (id)=>{ coach = id; paint(); });
  // Пошук людини у списку. Кого немає, того можна додати одразу за ніком
  function search(box, hint, open, take){
    box.innerHTML = `<input type="text" aria-label="${hint}" placeholder="${hint}: нік або ім'я" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="24"><div class="clubs"></div>`;
    const input = $("input", box), out = $(".clubs", box);
    const show = ()=>{
      box.hidden = !open();
      const s = input.value.trim();
      const l = !s ? [] : base.players.filter(p=>!list.includes(p.id) && p.id !== coach && (has(p.nick, s) || has(p.name, s))).sort((a, b)=>!has(a.nick.slice(0, s.length), s) - !has(b.nick.slice(0, s.length), s) || byName(a.nick, b.nick)).slice(0, 8);
      out.innerHTML = l.map(p=>{ const now = teamOf(p.id); return `<button class="chip-team" type="button" data-id="${p.id}">${face(p)}<span>${esc(p.nick)}${now && now.id !== t?.id ? `<small>${esc(now.name)}</small>` : ""}</span></button>`; }).join("")
        + (s && !base.players.some(p=>p.nick.toLowerCase() === s.toLowerCase()) ? `<button class="chip-team" type="button" style="padding-left:12px" data-fresh>+ Новий гравець «${esc(s)}»</button>` : "");
    };
    input.oninput = show;
    input.onkeydown = (e)=>{ if(e.key === "Enter") e.preventDefault(); };
    out.onclick = async (e)=>{
      const b = e.target.closest("button");
      if(!b) return;
      let id = b.dataset.id;
      if(!id) try{ b.disabled = true; id = (await send("player-save", { nick:input.value })).id; }catch(x){ b.disabled = false; return toast(x.message); }
      input.value = ""; take(id);
    };
    return show;
  }
  const tap = (e)=>{
    const d = e.target.closest("button")?.dataset;
    if(d?.up){ const i = list.indexOf(d.up); list.splice(i - 1, 0, ...list.splice(i, 1)); }
    else if(d?.off){ if(coach === d.off) coach = ""; else list.splice(list.indexOf(d.off), 1); }
    else return;
    if(d.up || coach !== d.off) auto = false;
    paint();
  };
  $("[data-list]", sheet).onclick = $("[data-coach]", sheet).onclick = tap;
  paint();
}

// Портрет не завантажився: лишається літера
document.addEventListener("error", (e)=>{ if(e.target.matches?.(".face img")) e.target.remove(); }, true);
document.addEventListener("drawn", ()=>{ if(!kind()) return; draw(); load().then(draw).catch(x=>toast(x.message)); });
};
