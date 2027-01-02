/* Редактор поста. Ліворуч (на телефоні вгорі) сам пост: торкнулися тексту, він редагується на місці. Поруч усе про картку.
   Кожна зміна зберігається сама, тож закрити вікно можна будь-коли. Допоміжні функції дає dash-app.js */
window.newsEditor = (app)=>{
const { smile, pics, $, esc, link, api, sheet, toast, refresh, forms:F, send, local, nextHour, full, ICON } = app;
const M = window.matchCard(app);
const wide = matchMedia("(min-width:700px)");

/* ---------- ТЕКСТ: НАША РОЗМІТКА <-> ОФОРМЛЕННЯ ---------- */
// {🇺🇦:123} преміум-емодзі, *жирне*, [слово](адреса), [слово] на джерело, «> » цитата, «- » список
function toHtml(src, own){
  const inline = (s)=>s.split(/(\[[^\s[\]][^[\]\n]{0,159}\](?:\(https?:\/\/[^\s()]+\))?)/).map((p, i)=>{
    const m = i % 2 && p.match(/^\[(.+?)\](?:\((.+)\))?$/);
    if(m && (m[2] || !own)) return `<a ${m[2] ? `href="${esc(m[2])}"` : `data-source="1" href="#"`}>${bold(m[1])}</a>`;
    return bold(p);
  }).join("");
  const bold = (s)=>esc(s).replace(/(^|[^\p{L}\p{N}_])__(?=\S)([^_\n]*[^_\s])__(?![\p{L}\p{N}_])/gu, "$1<u><b>$2</b></u>").replace(/(^|[^\p{L}\p{N}])\*(?=\S)([^*\n]*?[^*\s])\*/gu, "$1<b>$2</b>").replace(/\{([^\s{}:]{1,16}):(\d{10,25})\}/gu, (_, char, id)=>smile(id, char));
  const rows = String(src || "").split("\n");
  let html = "";
  for(let i = 0; i < rows.length; i++){
    if(!/^>/.test(rows[i])){ const r = inline(rows[i].replace(/^[-•] /, "— ")) || "<br>"; html += `<div>${/^\{[^\s{}:]+:\d{10,}\} — /u.test(rows[i]) ? `<i>${r}</i>` : r}</div>`; continue; }
    const q = [];
    while(i < rows.length && /^>/.test(rows[i])) q.push(inline(rows[i++].replace(/^> ?/, "")));
    i--;
    html += `<blockquote>${q.map(x=>`<div>${x || "<br>"}</div>`).join("")}</blockquote>`;
  }
  return html;
}
function toMarkup(root){
  const lines = [];
  let line = [];
  const flush = (quote)=>{
    const parts = [];
    for(const s of line){ const last = parts.at(-1); if(last && last.b === s.b && last.u === s.u && last.a === s.a) last.t += s.t; else parts.push({ ...s }); }
    const text = parts.map(({ t, b, u, a })=>{
      const [, l, w, r] = t.match(/^(\s*)([^]*?)(\s*)$/);
      if(!w) return t;
      const x = u ? `__${w}__` : b ? `*${w}*` : w;
      return l + (a ? `[${x}]${a === "source" ? "" : `(${a})`}` : x) + r;
    }).join("").replace(/\u00a0/g, " ").replace(/[ \t]+$/, "");
    lines.push((quote ? "> " : "") + text.replace(/^[—•] /, "- "));
    line = [];
  };
  const walk = (n, st)=>{
    if(n.nodeName === "IMG"){ if(n.dataset.emoji) line.push({ t:`{${n.alt}:${n.dataset.emoji}}`, b:st.b, u:st.u, a:st.a }); return; }
    if(n.nodeType === 3){ const t = n.data.replace(/[\n\r\u200b]+/g, ""); if(t) line.push({ t, b:st.b, u:st.u, a:st.a }); return; }
    if(n.nodeName === "BR") return flush(st.q);
    const block = /^(DIV|P|BLOCKQUOTE|LI|UL|OL|H\d)$/.test(n.nodeName), weight = n.style?.fontWeight;
    const s = { b:/^(B|STRONG)$/.test(n.nodeName) || (weight ? weight === "bold" || weight >= 600 : st.b), u:st.u || n.nodeName === "U" || /underline/.test(n.style?.textDecoration || ""), a:n.nodeName === "A" ? n.dataset.source ? "source" : n.getAttribute("href") : st.a, q:st.q || n.nodeName === "BLOCKQUOTE" };
    if(block && line.length) flush(st.q);
    n.childNodes.forEach(c=>walk(c, s));
    if(block && line.length) flush(s.q);
  };
  root.childNodes.forEach(n=>walk(n, { b:false, u:false, a:"", q:false }));
  if(line.length) flush(false);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/* ---------- ТРАНСЛЯЦІЇ ---------- */
// Кожен канал звичайним рядком, без цитати (просив власник): смайл показує платформу, посилання завжди одне слово «Трансляція»
const CAST = { twitch:"{🎬:5251644632386796149}", youtube:"{📹:5249094950821332648}" };
const castLine = (c)=>`${CAST[/twitch\.tv/i.test(c.url) ? "twitch" : "youtube"]} [*Трансляція*](${c.url})`;
// Рядок, у якому, крім смайла й розділових знаків, є лише посилання на цей канал. Підпис у ньому власник міг змінити
const isCast = (row, c)=>row.includes(`](${c.url})`) && /^(?:> ?)?(\{[^\s{}:]+:\d{10,25}\}\s*)*\[[^[\]]*\]\([^\s()]+\)[^\p{L}\p{N}]*$/u.test(row);
const castsIn = (body, casts)=>casts.filter(c=>String(body).split("\n").some(r=>isCast(r.trim(), c)));
// Лишає в тексті рядки саме цих каналів: на тому місці, де вони стояли, або в кінці
function putCasts(body, casts, urls){
  const rows = String(body || "").split("\n"), had = new Map(), rest = [];
  let at = -1;
  for(const r of rows){
    const c = casts.find(c=>isCast(r.trim(), c));
    if(!c){ rest.push(r); continue; }
    if(at < 0) at = rest.length;
    had.set(c.url, r.trim().replace(/^> ?/, ""));
  }
  const block = casts.filter(c=>urls.includes(c.url)).map(c=>had.get(c.url) || castLine(c));
  if(at < 0 && block.length){ while(rest.length && !rest.at(-1).trim()) rest.pop(); if(rest.length) rest.push(""); at = rest.length; }
  if(block.length) rest.splice(at, 0, ...block);
  return rest.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/* ---------- ВІКНО ---------- */
function window_(html){
  sheet.classList.add("wide");
  sheet.innerHTML = html;
  sheet.oncancel = (e)=>{ if(e.target === sheet) e.preventDefault(); };
  if(!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
const opt = (k, name, cur)=>`<option value="${esc(k)}" ${k === cur ? "selected" : ""}>${esc(name)}</option>`;

// Новий пост: або текст для Claude, або тип картки
function create(g = "news"){
  const S = app.state();
  let busy = false;
  window_(`<form class="ed start"><div class="top"><h2 id="sheet-title">Новий пост</h2><button class="icon" type="button" id="e-close" aria-label="Закрити">${ICON.close}</button></div>
    <div class="ed-scroll"><section class="sec"><h3>З готової новини</h3><textarea id="e-raw" maxlength="14000" aria-label="Текст новини" placeholder="Вставте новину будь-якою мовою. Claude перекладе її, напише допис і підбере картку" ${S.can.claude ? "" : "disabled"}></textarea>
      <button class="btn main" id="e-write" ${S.can.claude ? "" : "disabled"}>${S.can.claude ? "Написати через Claude" : "Для Claude потрібен ANTHROPIC_API_KEY"}</button><p class="err" role="alert"></p></section>
    <section class="sec"><h3>Або почати з картки</h3><div id="e-groups"></div><div id="e-types"></div></section></div></form>`);
  const types = ()=>{ $("#e-groups").innerHTML = F.groups(g); $("#e-types").innerHTML = F.tiles(g, ""); };
  const leave = ()=>{ if(!busy) sheet.close(); };
  types();
  $("#e-close").onclick = leave;
  document.onkeydown = (e)=>{ if(sheet.open && e.key === "Escape"){ e.preventDefault(); leave(); } };
  $("form", sheet).onclick = (e)=>{
    const group = e.target.closest("[data-group]"), type = e.target.closest("[data-tpl]");
    if(group){ g = group.dataset.group; types(); }
    if(type && !busy) edit(null, { tpl:type.dataset.tpl });
  };
  $("form", sheet).onsubmit = async (e)=>{
    e.preventDefault();
    const b = $("#e-write"), err = $(".err", sheet);
    if(busy || !$("#e-raw").value.trim()) return;
    busy = b.disabled = true; b.textContent = "Claude пише, це до хвилини…"; err.textContent = "";
    try{ const r = await api.act("draft-rewrite", { text:$("#e-raw").value }); if(b.isConnected) edit(null, r); }
    catch(x){ err.textContent = x.message; b.disabled = false; b.textContent = "Написати через Claude"; }
    busy = false;
  };
}

/* ---------- РЕДАКТОР ---------- */
let live = null;
const PARTS = { title:"Заголовок", look:"Дизайн", photo:"Фото", type:"Картка", cast:"Трансляція", ai:"Claude" };
const WISHES = { "Коротше":"Скороти допис до найважливішого, 1-2 речення.", "Живіше":"Зроби мову живішою, як у розмові з підписниками каналу, без зміни змісту.", "Інший заголовок":"Запропонуй інший, чіпкіший заголовок для картки. Допис не змінюй.", "Простіше":"Спрости речення, щоб читалося з першого разу. Зміст не змінюй." };

// d: чернетка зі списку або null; seed: з чого почати нову
function edit(d, seed = {}){
  const S = app.state(), forms = S.forms, casts = S.casts || [], editor = S.role === "editor", from = { ...(d ? { ...d, title:d.raw } : {}), ...seed };
  const source = d?.sourceUrl || "", origin = d?.origin, names = [...S.known.players, ...S.known.teams, ...S.known.maps];
  let id = d?.id || "", own = 0, look = d?.look || 0, data = null, g = "news", advice = "";
  const cur = { tpl:forms[from.tpl] ? from.tpl : "news16", tag:from.tag || "НОВИНА", title:from.title || "", body:from.body || "", author:from.author || "", hero:from.hero || "", emoji:from.emoji || "", written:from.written || "", lines:from.lines || "", m:null, showSource:from.showSource !== false, showOrigin:!!from.showOrigin, media:from.media ?? from.photo ?? "", credit:from.credit || "" };
  const kept = {};                 // тип -> уже введене, щоб повернутися без втрат
  const form = ()=>forms[cur.tpl];
  const isMatch = ()=>M.has(cur.tpl);
  const setData = ()=>{ const f = form(); if(isMatch()){ data = null; cur.m ||= M.read(cur.tpl, cur.lines); return; } cur.m = null; data = f.kind === "lines" ? cur.lines ? F.parse(f, cur.lines) : F.blankCard(f, cur.hero) : null; if(data && f.rows) while(data.rows.length < f.rows.min) data.rows.push(F.emptyRow(f)); if(data) cur.lines = F.join(data); };
  setData();
  if(cur.m && ["bo1", "bo3", "bo5"].includes(seed.bo)) cur.m.bo = seed.bo;

  const part = (k, html)=>`<section class="sec" data-part="${k}" aria-label="${PARTS[k]}">${html}</section>`;
  const row = (kinds, html)=>`<div data-kinds="${kinds}">${html}</div>`;
  window_(`<form class="ed" data-mode="post"><div class="top"><button class="icon" type="button" id="e-close" aria-label="Закрити">${ICON.close}</button><div class="ed-name"><h2 id="sheet-title">${d ? "Пост" : "Новий пост"}</h2><p id="e-status" role="status"></p></div><button class="icon" type="button" id="e-undo" aria-label="Скасувати зміну" disabled>${ICON.undo}</button></div>
  <div class="ed-main"><div class="ed-post"><div class="bubble"><div class="shot"><img id="e-card" alt="Картка поста"><span class="badge run" id="e-example" hidden>Приклад</span></div>
      <div class="chips" role="group" aria-label="Що змінити">${Object.entries(PARTS).map(([k, n])=>`<button type="button" data-chip="${k}" aria-pressed="false">${n}</button>`).join("")}</div>
      <p class="err" id="e-err" role="alert"></p>
      <div class="ed-view tg" id="e-view" role="button" tabindex="0" aria-label="Редагувати текст"></div>
      <div class="ed-text" id="e-text" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Текст допису" hidden></div>
      <div class="ed-pen"><button class="btn" type="button" id="e-pen">${ICON.pen}Змінити текст</button>${S.can.claude ? `<button class="btn" type="button" id="e-spell">${ICON.spell}<span>Перевірити правопис</span></button>` : ""}</div>
      <p class="ed-fixes" id="e-fixes" role="status" hidden></p></div></div>
    <div class="ed-side">
    ${part("title", `<div data-lines><div class="fields" id="e-fields"></div></div>
      <div data-kinds="news fact quote frame"><label for="e-title" id="l-title">Заголовок на картці</label><textarea id="e-title" class="one" rows="2" maxlength="140"></textarea><small data-kinds="news fact quote">*Слова в зірочках* стануть фіолетовими.</small></div>
      ${row("quote", `<label for="e-author">Чия цитата</label><input id="e-author" maxlength="40">`)}
      <div class="pair">${row("news frame", `<label for="e-tag">Рубрика</label><input id="e-tag" maxlength="20" list="e-tags"><datalist id="e-tags">${["НОВИНА", "ТРАНСФЕР", "ОНОВЛЕННЯ", "РЕЗУЛЬТАТ", "ТУРНІР", "ЧУТКИ"].map(t=>`<option value="${t}">`).join("")}</datalist>`)}</div>
      ${origin ? `<label class="check"><input type="checkbox" id="e-origin"><span>Посилання на першоджерело<small>${esc(origin.name)}${link(origin.url) ? `, <a href="${link(origin.url)}" target="_blank" rel="noopener">відкрити</a>` : ""}</small></span></label>` : ""}
      ${source ? `<label class="check"><input type="checkbox" id="e-source"><span>Посилання на джерело<small>${esc(d.source)}</small></span></label>` : ""}`)}
    ${part("look", `<h3>Дизайн</h3><div id="e-looks"></div><small id="e-lookhint"></small>`)}
    ${part("photo", `<div class="now"><h3>Фото</h3><button class="btn" type="button" id="e-off">Прибрати</button></div><p class="soft" id="e-state"></p>
      ${row("news fact quote", `<label for="e-hero">Гравець, команда або мапа з бази</label><input id="e-hero" maxlength="40" autocomplete="off" autocapitalize="off" placeholder="donk"><div class="hints" id="e-hints"></div>`)}
      <label class="btn file"><input id="e-file" type="file" accept="image/png,image/jpeg,image/webp">Взяти з галереї</label><progress id="bar" value="0" hidden></progress>
      <div><label for="e-find">Знайти в інтернеті</label><div class="find"><input id="e-find" placeholder="Слова або посилання на фото" enterkeyhint="search"><button class="btn" type="button" id="e-go">Шукати</button></div></div>
      ${S.can.webPhotos ? `<label class="check"><input type="checkbox" id="e-free"><span>Лише фото, які можна використовувати</span></label>` : ""}<div class="found" id="e-found"></div>`)}
    ${part("type", `${S.can.claude ? `<div class="own"><button class="btn" type="button" id="e-own"></button><small data-kinds="news fact quote frame lines">Claude складе картку саме під цю новину. Потім можна повернутися до свого шаблону.</small>
      <div data-kinds="own"><label for="e-ownwish">Що змінити на картці</label><div class="find"><input id="e-ownwish" maxlength="300" placeholder="Наприклад: більше про FURIA" enterkeyhint="send"><button class="btn" type="button" id="e-owngo">Змінити</button></div></div></div>` : ""}
      <h3>Тип картки</h3><div id="e-groups"></div><div id="e-types"></div><p class="soft" id="e-advice" hidden></p>`)}
    ${part("cast", `<div data-kinds="lines" id="e-helloes"><button class="btn" type="button" id="e-hello">Оформити як анонс</button><small>Claude напише текст із команд дня. Ваш теперішній текст замінить, але його можна повернути кнопкою «Скасувати» вгорі.</small></div><h3>Трансляція</h3>${casts.length ? `<div class="hints" id="e-casts"></div><small>Рядок із посиланням і преміум-смайлом з'явиться в кінці тексту. Натисніть ще раз, щоб прибрати. Канали міняються в меню «Трансляція».</small>` : `<p class="soft">Додайте канали в меню «Трансляція».</p>`}`)}
    ${part("ai", `<h3>Змінити через Claude</h3>${S.can.claude ? `<div class="hints">${Object.keys(WISHES).map(w=>`<button type="button" data-wish="${w}">${w}</button>`).join("")}</div>
      <div class="find"><input id="e-wish" maxlength="300" aria-label="Що змінити" placeholder="Або напишіть, що змінити" enterkeyhint="send"><button class="btn" type="button" id="e-ask">Змінити</button></div>` : `<p class="soft">Потрібен ANTHROPIC_API_KEY.</p>`}
      ${d?.waits && S.can.claude ? `<button class="btn" type="button" id="e-read">Прочитати джерело й написати</button><small>Claude відкриє повну статтю на сайті й напише текст із неї.</small>` : ""}
      ${d?.original ? `<details class="box"><summary>Оригінал: ${esc(d.source)}</summary>${link(d.originalImage) ? `<img src="${link(d.originalImage)}" alt="Картинка з джерела" referrerpolicy="no-referrer">` : ""}<p>${esc(d.original)}</p>${link(source) ? `<p><a href="${link(source)}" target="_blank" rel="noopener">Відкрити джерело</a></p>` : ""}${S.can.claude ? `<button class="btn" type="button" id="e-again">Написати заново з оригіналу</button>` : ""}</details>` : ""}`)}
    </div></div>
  <div class="ed-tools"><div class="tools" id="e-tools"><button type="button" data-mark="bold" aria-label="Жирне"><b>Ж</b></button><button type="button" data-mark="underline" aria-label="Підкреслене"><u>П</u></button><button type="button" data-mark="link" aria-label="Посилання">${ICON.link}</button><button type="button" data-mark="quote" aria-label="Цитата">${ICON.quote}</button><button type="button" data-mark="list" aria-label="Список">${ICON.list}</button><button type="button" data-mark="emoji" aria-label="Преміум-смайл">${ICON.smile}</button><span id="e-count"></span><button type="button" class="ok" id="e-ok">Готово</button></div>
    <div class="tools" id="e-link" hidden>${origin ? `<button type="button" class="ok" data-href="origin">На першоджерело</button>` : ""}${source ? `<button type="button" class="ok" data-href="source">На джерело</button>` : ""}<input id="e-url" type="url" inputmode="url" placeholder="https://" aria-label="Адреса посилання"><button type="button" class="ok" data-href="url">Додати</button><button type="button" data-href="off" aria-label="Без посилання">${ICON.close}</button></div></div>
  <div class="foot"><div class="btns" id="e-do"><button class="icon" type="button" id="e-skip" aria-label="Пропустити новину">${ICON.bin}</button><button class="btn" type="button" id="e-when"></button><button class="btn main" id="e-pub">Опублікувати</button></div>
    <div id="e-ask-pub" hidden><p>Пост одразу побачать усі підписники каналу.</p><div class="btns"><button class="btn" type="button" data-back>Ще ні</button><button class="btn main" type="button" id="e-yes">Так, опублікувати</button></div></div>
    <div id="e-ask-when" hidden><div class="hints" id="e-slots"></div><div class="find"><input id="e-at" type="datetime-local" aria-label="Дата й час"><button class="btn main" type="button" id="e-plan">Запланувати</button></div><div class="btns"><button class="btn" type="button" data-back>Назад</button><button class="btn" type="button" id="e-unplan">Зняти з розкладу</button></div></div></div></form>`);

  const root = $("form", sheet), text = $("#e-text"), view = $("#e-view"), img = $("#e-card"), err = $("#e-err");
  let planned = d?.publishAt || 0, gone = false;
  const status = (t, bad)=>{ if(!root.isConnected) return; $("#e-status").textContent = t; $("#e-status").classList.toggle("bad", !!bad); };
  const autoTitle = ()=>{ const f = form(), v = isMatch() ? missing() ? null : cur.lines.split("\n") : data && F.ready(f, data) && data.fields; return v && f.auto ? f.auto.replace(/{(\d)}/g, (_, i)=>v[i] || "").replace(/\s*\|\s*(\d+\.\d+)/, ", $1").replace(/\*/g, "").replace(/[:\s]+$/, "").trim().slice(0, 140) : ""; };
  const missing = ()=>isMatch() ? M.missing(cur.tpl, cur.m) : "";
  const complete = ()=>isMatch() ? !missing() : data ? F.ready(form(), data) : !!cur.title.trim() && !(form().kind === "frame" && !cur.media);

  /* збереження: по одному запиту, остання зміна завжди доходить */
  const snap = ()=>JSON.stringify({ ...cur, look:own || look });
  const past = [];
  let last = snap(), saving = null, again = false, failed = "", dirty = !d;
  async function store(){
    if(!complete()){ example(); status(missing() || (d || id ? "Заповніть картку, щоб зберегти" : "Збережеться, щойно заповните картку")); failed = missing() || "Заповніть дані картки"; return; }
    status("Зберігаю…"); img.classList.add("wait");
    const sent = { ...cur };
    try{
      const r = await api.act("draft", { ...cur, placed:true, id, title:autoTitle() || cur.title, look:own });
      id = r.id; look = r.look;
      if(!again && r.tpl !== cur.tpl && forms[r.tpl]){ cur.tpl = r.tpl; own = 0; }     // розклад на один матч сервер робить афішею
      failed = ""; dirty = again;
      if(cur.media === sent.media){ cur.media = r.photo; cur.credit = r.credit; }
      if(!again) last = snap();
      if(!root.isConnected) return;
      err.textContent = ""; $("#e-example").hidden = true;
      const src = api.image({ id, v:r.v });
      if(img.getAttribute("src") !== src){ img.src = src; await img.decode().catch(()=>{}); }     // стара картка не сходить за готову
      if(!root.isConnected) return;
      caption(r.caption); draw(); status("Збережено");
    }catch(x){ failed = x.message; if(root.isConnected){ err.textContent = x.message; status("Не збережено", true); } }
    img.classList.remove("wait");
  }
  function save(){
    dirty = true;
    if(saving){ again = true; return saving; }
    return saving = (async ()=>{ do{ again = false; await store(); }while(again); })().finally(()=>{ saving = null; });
  }
  // Викликати після будь-якої зміни cur
  let timer = 0, fixed = "";
  function changed(){
    clearTimeout(timer);
    const s = snap();
    if(fixed && s !== fixed){ fixed = ""; $("#e-fixes").hidden = true; }
    if(s === last) return;
    past.push(last); last = s; $("#e-undo").disabled = false;
    save();
  }
  const settle = async ()=>{ finish(); if(document.activeElement !== document.body) document.activeElement?.blur?.(); changed(); if(dirty && !saving) save(); await saving; if(failed) throw new Error(failed); };
  $("#e-undo").onclick = ()=>{
    finish();
    if(!past.length) return;
    const { look:was, ...v } = JSON.parse(past.pop());
    Object.assign(cur, v); own = form().looks ? was : 0; setData(); g = form().group;
    last = snap(); $("#e-undo").disabled = !past.length; $("#e-fixes").hidden = true;
    fill(); draw(); caption(""); save();
  };
  function example(){
    if(!root.isConnected) return;
    img.src = api.card ? api.card(F.lookKey(cur.tpl, own || look || S.looks?.[cur.tpl] || 1)) : ""; $("#e-example").hidden = false; err.textContent = "";
    caption("");
  }
  let shown = ["", null];         // останній вигляд допису з сервера і текст, до якого він належить
  const caption = (html)=>{
    if(html) shown = [html, cur.body]; else if(shown[1] === cur.body) html = shown[0];
    view.innerHTML = html ? pics(html) : (cur.body ? toHtml(cur.body, !source) : "");
    if(!cur.body) view.insertAdjacentHTML("afterbegin", `<span class="soft">Торкніться, щоб написати текст</span>\n\n`);
    view.querySelectorAll("a").forEach(a=>{ a.tabIndex = -1; });
  };

  /* поля */
  function fill(){
    $("#e-title").value = cur.title; $("#e-author").value = cur.author; $("#e-tag").value = cur.tag; $("#e-hero").value = cur.hero;
    if($("#e-source")) $("#e-source").checked = cur.showSource;
    if($("#e-origin")) $("#e-origin").checked = cur.showOrigin;
    drawFields();
  }
  const lists = { player:S.known.players, team:["TBD", ...S.known.clubs], map:S.known.maps, hero:[...S.known.players, ...S.known.teams] };
  function drawFields(){
    const f = form(), box = $("#e-fields");
    if(isMatch()){ box.innerHTML = M.html(cur.tpl, cur.m); return; }
    if(!data){ box.innerHTML = ""; return; }
    const ex = F.parse(f, f.example);
    const input = (i, type, value, hint, name)=>lists[type] ? `<button type="button" class="team" id="${i}" data-pick="${type}">${value ? `${S.known.players.includes(value) ? "" : M.img("logo", value)}<span>${esc(value)}</span>` : `<i>+</i><span class="soft">Вибрати</span>`}</button>` : `<input id="${i}" maxlength="140" value="${esc(value)}" placeholder="${esc(hint)}" aria-label="${esc(name)}" autocomplete="off" autocapitalize="off">`;
    box.innerHTML = `<div class="pair">${f.fields.map((x, i)=>`<div><label for="f-${i}">${esc(x.label)}${x.opt ? ` <small>за бажанням</small>` : ""}</label>${x.list ? `<div class="hints">${x.list.map(o=>`<button type="button" data-field="${i}" data-v="${esc(o)}" aria-pressed="${o === data.fields[i]}">${esc(o)}</button>`).join("")}</div>` : input(`f-${i}`, x.type, data.fields[i], ex.fields[i], x.label)}</div>`).join("")}</div>`
      + (f.rows ? `<fieldset><legend>${esc(f.rows.label)}</legend>${data.rows.map((r, i)=>`<div class="line c${r.length}">${r.map((c, j)=>input(`r-${i}-${j}`, j ? "" : f.rows.type, c, ex.rows[i % ex.rows.length][j] || "", `${f.rows.cols[j]}, рядок ${i + 1}`)).join("")}<button class="icon" type="button" data-cut="${i}" aria-label="Прибрати рядок ${i + 1}" ${data.rows.length <= f.rows.min ? "disabled" : ""}>×</button></div>`).join("")}${data.rows.length < f.rows.max ? `<button class="btn" type="button" id="e-more">Додати рядок</button>` : ""}</fieldset>` : "")
      + (f.hint ? `<small>${esc(f.hint)}</small>` : "");
  }
  // Усе, що залежить від типу картки й дизайну
  function draw(){
    const f = form(), photo = f.photo || ["news", "fact", "quote"].includes(f.kind);
    sheet.querySelectorAll("[data-kinds]").forEach(x=>{ x.hidden = !x.dataset.kinds.split(" ").includes(f.kind); });
    $("[data-lines]", sheet).hidden = !data && !isMatch();
    $("#l-title").textContent = { fact:"Факт на картці", quote:"Цитата на картці", news:"Заголовок на картці" }[f.kind] || "Заголовок поста";
    $('[data-wish="Інший заголовок"]', sheet)?.toggleAttribute("hidden", f.kind === "lines");
    $("[data-chip=title]", sheet).textContent = isMatch() ? cur.tpl === "news6" ? "Вето" : "Матч" : data ? "Дані" : f.kind === "quote" ? "Цитата" : PARTS.title;
    for(const [k, on] of [["look", !!f.looks], ["photo", photo]]){ $(`[data-part=${k}]`, sheet).hidden = !on; $(`[data-chip=${k}]`, sheet).hidden = !on; if(!on && root.dataset.open === k) mode("post"); }
    if(f.looks){
      const now = own || look || S.looks?.[cur.tpl] || 1, drawn = `${cur.tpl} ${now}`;
      if($("#e-looks").dataset.now !== drawn){ $("#e-looks").dataset.now = drawn; $("#e-looks").innerHTML = F.lookTiles(cur.tpl, now); }
      $("#e-lookhint").textContent = S.looks?.[cur.tpl] ? "Бот чергує дизайни сам, поки ви не виберете свій." : "Бот радить дизайн за змістом, поки ви не виберете свій.";
    }
    $("#e-helloes").hidden = !["news8", "news25"].includes(cur.tpl) || !complete();
    drawCasts();
    const own_ = f.kind === "own";
    $("[data-chip=title]", sheet).hidden = own_ && !source && !origin;
    if($("#e-own")) $("#e-own").textContent = own_ ? "Інший варіант" : "Унікальна картка";
    const type = `${cur.tpl} ${g}`;
    if($("#e-types").dataset.now !== type){ $("#e-types").dataset.now = type; $("#e-groups").innerHTML = F.groups(g); $("#e-types").innerHTML = F.tiles(g, cur.tpl); }
    $("#e-advice").hidden = !advice || advice === cur.tpl;
    if(advice) $("#e-advice").innerHTML = `Claude радить тип <button class="btn" type="button" data-tpl="${esc(advice)}">${esc(forms[advice].name)}</button>`;
    $("#e-state").textContent = cur.media ? cur.credit || "На картці ваше фото" : f.kind === "lines" || f.kind === "frame" ? "Фото не додано" : cur.hero ? `На картці ${cur.hero} з бази` : "Бот сам підбере гравця або логотип за заголовком";
    $("#e-off").hidden = !cur.media && !(cur.hero && f.kind !== "lines");
    $("#e-when").textContent = planned ? "Вийде " + full(planned) : "Запланувати";
    $("#e-skip").hidden = !d || editor; $("#e-when").hidden = editor;
  }
  function drawCasts(){
    const on = castsIn(cur.body, casts);
    if($("#e-casts")) $("#e-casts").innerHTML = casts.map(c=>`<button type="button" data-cast="${esc(c.url)}" aria-pressed="${on.includes(c)}">${esc(c.name)}</button>`).join("");
  }
  function setType(k){
    if(k === cur.tpl) return;
    if(data || cur.m) kept[cur.tpl] = [cur.lines, cur.m];
    const hero = cur.hero || cur.author || (data ? data.fields[form().fields.findIndex(F.isPlayer)] || "" : "");
    cur.tpl = k; own = 0; look = 0; [cur.lines, cur.m] = kept[k] || [k === "news20" && from.stats || "", null]; g = form().group;
    if(!data && !cur.hero && names.includes(hero)) cur.hero = hero;
    setData();
    if(form().kind === "quote" && !cur.author) cur.author = hero;
    fill(); draw(); changed();
    if(!complete() && !wide.matches) mode(form().kind === "frame" ? "photo" : "title");
  }

  /* частини: на телефоні одна за раз під картинкою, ширше всі поруч */
  function mode(k){
    const on = PARTS[k] ? k : "";
    root.dataset.mode = on ? "side" : k; root.dataset.open = on;
    sheet.querySelectorAll("[data-chip]").forEach(b=>b.setAttribute("aria-pressed", b.dataset.chip === on));
    sheet.querySelectorAll("[data-part]").forEach(p=>p.classList.toggle("on", p.dataset.part === on));
    if(on) $(".ed-side", sheet).scrollTop = 0;
    const tile = on && $(`[data-part=${on}] [aria-pressed=true].tile`, sheet);
    if(tile) tile.parentElement.scrollLeft = tile.offsetLeft - tile.parentElement.offsetLeft - 40;
  }
  $(".chips", sheet).onclick = (e)=>{ const b = e.target.closest("[data-chip]"); if(b) mode(root.dataset.open === b.dataset.chip ? "post" : b.dataset.chip); };
  $(".shot", sheet).onclick = ()=>{ if(!wide.matches) mode(root.dataset.mode === "side" ? "post" : "title"); };

  /* текст на місці */
  const writing = ()=>root.dataset.mode === "text";
  const count = ()=>{ const n = text.innerText.trim().length + 2 * text.querySelectorAll("img").length; $("#e-count").textContent = n > 700 ? `${n}/900` : n; $("#e-count").classList.toggle("bad", n > 900); };
  function write(){
    if(writing()) return;
    mode("text"); text.classList.toggle("nolink", !cur.showSource && !cur.showOrigin);
    text.innerHTML = toHtml(cur.body, !source) || "<div><br></div>";
    view.hidden = $("#e-pen").hidden = true; text.hidden = false; text.focus();
    getSelection().selectAllChildren(text); getSelection().collapseToEnd();
    count();
  }
  const read = ()=>{ cur.body = toMarkup(text); };
  function finish(){
    if(!writing()) return;
    read(); text.hidden = true; view.hidden = $("#e-pen").hidden = false; $("#e-link").hidden = true; $("#e-tools").hidden = false;
    mode("post"); caption(""); drawCasts(); changed();
    // У новому дописі смайли біля назв один раз ставить бот, далі їх видно в тексті й можна міняти
    if(!unplaced || !cur.body) return;
    unplaced = false;
    const was = cur.body;
    if(!/\{[^\s{}:]+:\d{10,}\}/.test(putCasts(was, casts, []))) placing = api.act("draft-emoji", { id, body:was, showSource:cur.showSource }).then(r=>{ if(root.isConnected && !writing() && cur.body === was && r.body !== was){ cur.body = r.body; caption(""); changed(); } }).catch(()=>{});
  }
  let unplaced = !d, placing = null;
  view.onclick = (e)=>{ e.preventDefault(); write(); };
  view.onkeydown = (e)=>{ if(e.key === "Enter"){ e.preventDefault(); write(); } };
  $("#e-pen").onclick = write;
  $("#e-ok").onclick = finish;
  text.oninput = ()=>{ count(); clearTimeout(timer); timer = setTimeout(()=>{ read(); changed(); }, 1200); };
  // Новий текст замість виділеного не переймає жирне від першого слова
  text.addEventListener("beforeinput", (e)=>{
    const s = getSelection();
    if(e.inputType !== "insertText" || !e.data || s.isCollapsed) return;
    const at = s.getRangeAt(0).commonAncestorContainer, box = at.nodeType === 1 ? at : at.parentElement;
    if(box.closest("b,strong,i,em")) return;
    e.preventDefault();
    document.execCommand("delete");
    for(const k of ["bold", "italic"]) if(document.queryCommandState(k)) document.execCommand(k);
    document.execCommand("insertText", false, e.data);
  });
  text.onpaste = (e)=>{ 
    e.preventDefault();
    // Скопійоване тут само повертається зі смайлами, чужий текст лише літерами
    const html = e.clipboardData.getData("text/html"), page = html.includes("data-emoji") && new DOMParser().parseFromString(html, "text/html");
    if(page) document.execCommand("insertHTML", false, toHtml(toMarkup(page.body), !source).replace(/^<div>|<\/div>$/g, ""));
    else document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
  };
  text.onclick = (e)=>{ if(e.target.closest("a")) e.preventDefault(); };
  // Кнопки не мають забирати курсор із тексту
  $(".ed-tools", sheet).onmousedown = (e)=>{ if(e.target.closest("button")) e.preventDefault(); };
  root.addEventListener("click", (e)=>{ if(writing() && !e.target.closest(".ed-text,.ed-tools,.ed-view,#e-pen,.picker")) finish(); }, true);
  const inside = (tag)=>getSelection().anchorNode?.parentElement?.closest(tag);
  let range = null;
  $("#e-tools").onclick = (e)=>{
    const k = e.target.closest("[data-mark]")?.dataset.mark;
    if(!k) return;
    text.focus();
    if(k === "emoji") return smiles();
    if(k === "bold" || k === "underline") document.execCommand(k);
    if(k === "quote") document.execCommand("formatBlock", false, inside("blockquote") ? "div" : "blockquote");
    if(k === "list"){
      const s = getSelection();
      s.modify("move", "backward", "lineboundary"); document.execCommand("insertText", false, "— ");
      s.modify("move", "forward", "lineboundary");
    }
    if(k === "link"){
      if(inside("a")) document.execCommand("unlink");
      else if(getSelection().isCollapsed) toast("Спершу виділіть слово");
      else{ range = getSelection().getRangeAt(0).cloneRange(); $("#e-tools").hidden = true; $("#e-link").hidden = false; if(!source) $("#e-url").focus(); }
    }
    text.oninput();
  };
  $("#e-link").onclick = (e)=>{
    const k = e.target.closest("[data-href]")?.dataset.href;
    if(!k) return;
    const url = $("#e-url").value.trim();
    if(k === "url" && !/^https?:\/\/[^\s()]+$/.test(url)) return toast("Адреса починається з https://");
    $("#e-link").hidden = true; $("#e-tools").hidden = false; $("#e-url").value = "";
    text.focus(); getSelection().removeAllRanges(); getSelection().addRange(range);
    if(k !== "off"){
      // [слово] без адреси веде на першоджерело, а джерело поруч із ним має свою адресу. Кожне посилання стоїть на одному слові
      const main = k === "origin" || k === "source" && !origin, on = { origin:"showOrigin", source:"showSource" }[k];
      if(on){
        text.querySelectorAll(main ? "a[data-source]" : `a[href="${CSS.escape(source)}"]`).forEach(a=>{ if(!range.intersectsNode(a)) a.replaceWith(...a.childNodes); });
        if(!cur[on]){ cur[on] = true; text.classList.remove("nolink"); fill(); }
      }
      document.execCommand("createLink", false, main ? "#source" : k === "source" ? source : url);
      text.querySelectorAll('a[href="#source"]').forEach(a=>{ a.dataset.source = 1; });
      text.querySelectorAll("a[data-source]").forEach(a=>{ if(!/^#/.test(a.getAttribute("href"))) delete a.dataset.source; });
    }
    text.oninput();
  };

  // Анонс пише сервер: команди дня, турнір, акцент на українцях. Рядки трансляцій лишаються, старий текст повертає «Скасувати»
  $("#e-hello").onclick = ()=>work($("#e-hello"), "Пишу анонс…", async ()=>{
    status("Claude пише анонс, це до хвилини…"); finish();
    const was = cur.body, on = castsIn(was, casts).map(c=>c.url);
    try{
      const r = await api.act("draft-hello", { lines:cur.lines });
      if(!root.isConnected) return;
      if(writing() || cur.body !== was) return toast("Текст змінився, поки писався анонс. Натисніть ще раз");
      cur.body = putCasts(r.body, casts, on); unplaced = false;
      caption(""); drawCasts(); changed();
    }finally{ if(!saving) status(""); }
  });
  if($("#e-casts")) $("#e-casts").onclick = (e)=>{
    const url = e.target.closest("[data-cast]")?.dataset.cast, on = castsIn(cur.body, casts).map(c=>c.url);
    if(!url) return;
    cur.body = putCasts(cur.body, casts, on.includes(url) ? on.filter(u=>u !== url) : [...on, url]);
    caption(""); drawCasts(); changed();
  };

  /* решта полів */
  for(const k of ["title", "author", "tag", "hero"]) $("#e-" + k).oninput = (e)=>{ cur[k] = e.target.value.replace(/\n/g, " ").trimStart(); if(k === "hero") hints(); clearTimeout(timer); if(k !== "hero") timer = setTimeout(changed, 900); };
  for(const k of ["title", "author", "tag", "hero"]) $("#e-" + k).onchange = ()=>{ cur[k] = cur[k].trim(); changed(); };
  $("#e-title").onkeydown = (e)=>{ if(e.key === "Enter"){ e.preventDefault(); e.target.blur(); } };
  if($("#e-origin")) $("#e-origin").onchange = (e)=>{ cur.showOrigin = e.target.checked; changed(); };
  if($("#e-source")) $("#e-source").onchange = (e)=>{ cur.showSource = e.target.checked; changed(); };
  const hints = ()=>{
    const q = $("#e-hero").value.trim().toLowerCase(), hit = !q ? [] : names.filter(n=>n.toLowerCase().startsWith(q)).concat(names.filter(n=>n.toLowerCase().indexOf(q) > 0)).slice(0, 8);
    $("#e-hints").innerHTML = hit.length === 1 && hit[0].toLowerCase() === q ? "" : hit.map(n=>`<button type="button" data-hero="${esc(n)}">${esc(n)}</button>`).join("");
  };
  $("#e-hints").onmousedown = (e)=>e.preventDefault();
  $("#e-hints").onclick = (e)=>{ const b = e.target.closest("[data-hero]"); if(b){ cur.hero = b.dataset.hero; cur.media = cur.credit = ""; $("#e-hero").value = cur.hero; $("#e-hints").innerHTML = ""; $("#e-hero").blur(); changed(); } };
  $("#e-looks").onclick = (e)=>{ const b = e.target.closest("[data-look]"); if(b && +b.dataset.look !== (own || look)){ own = +b.dataset.look; draw(); changed(); } };
  $("[data-part=type]", sheet).onclick = (e)=>{ const b = e.target.closest("[data-group]"), t = e.target.closest("[data-tpl]"); if(b){ g = b.dataset.group; draw(); } if(t) setType(t.dataset.tpl); };
  const put = ()=>{ cur.lines = F.join(data); };
  const matched = ()=>{ if(cur.tpl === "news25" && cur.m.rows.length > 1){ cur.tpl = "news8"; own = look = 0; } cur.lines = missing() ? cur.lines : M.write(cur.tpl, cur.m); };
  // Перемальовуємо кнопки, але не забираємо курсор із поля, у якому пишуть
  const redraw = ()=>{
    const left = [...$("#e-fields").querySelectorAll(".slide")].map(x=>x.scrollLeft), { id:was, dataset:{ path } = {} } = document.activeElement || {}, det = [...$("#e-fields").querySelectorAll("details")].map(x=>x.open); drawFields(); $("#e-fields").querySelectorAll("details").forEach((x, i)=>{ x.open = !!det[i]; }); const slid = [...$("#e-fields").querySelectorAll(".slide")]; slid.forEach((x, i)=>{ x.scrollLeft = left[i] || 0; });
    const x = path ? $(`#e-fields input[data-path="${path}"]`) : was && $("#e-fields #" + CSS.escape(was)); x?.focus?.({ preventScroll:true }); };
  $("#e-fields").oninput = (e)=>{ if(isMatch()){ if(["date", "time"].includes(e.target.type)) return; if(M.input(e, cur.tpl, cur.m)) redraw(); matched(); clearTimeout(timer); timer = setTimeout(changed, 1000); return; } const [kind, a, b] = e.target.id.split("-"), x = e.target.value.replace(/\|/g, " ").trim(); if(kind === "f") data.fields[a] = x; else data.rows[a][b] = x; put(); };
  $("#e-fields").onchange = (e)=>{ if(isMatch()){ M.input(e, cur.tpl, cur.m); matched(); if(e.target.type === "date") redraw(); } changed(); };
  $("#e-fields").onclick = (e)=>{
    const p = e.target.closest("[data-pick]"), chip = e.target.closest("[data-field]");
    if(p) return choose(p.dataset.pick, p.dataset.pick === "map" && M.maps(cur.m) || lists[p.dataset.pick], (name)=>{
      if(isMatch()) { M.put(cur.tpl, cur.m, p.dataset.path, name); matched(); }
      else{ const [kind, a, b] = p.id.split("-"); if(kind === "f") data.fields[a] = name; else data.rows[a][b] = name; put(); }
      redraw(); draw(); changed();
    });
    if(chip){ data.fields[chip.dataset.field] = chip.dataset.v; put(); redraw(); return changed(); }
    if(isMatch()){ if(M.click(e, cur.tpl, cur.m)){ matched(); redraw(); draw(); changed(); } return; }
    const cut = e.target.closest("[data-cut]"), more = e.target.id === "e-more";
    if(cut) data.rows.splice(+cut.dataset.cut, 1); else if(more) data.rows.push(F.emptyRow(form())); else return;
    put(); drawFields(); changed();
    if(more) $(`#r-${data.rows.length - 1}-0`).focus();
  };

  /* вибір зі списку: команда, гравець, мапа. Часті вгорі, решта за пошуком */
  function choose(kind, list, done){
    const box = document.createElement("div"), key = "last-" + kind, map = kind === "map";
    const last = (()=>{ try{ return JSON.parse(localStorage.getItem(key)) || []; }catch(e){ return []; } })().filter(n=>list.includes(n));
    box.className = "picker";
    box.innerHTML = `<div class="top"><h2>${{ team:"Команда", player:"Гравець", hero:"Гравець або команда", map:"Мапа" }[kind]}</h2><button class="icon" type="button" data-shut aria-label="Закрити">${ICON.close}</button></div>${map ? "" : `<div class="ask"><input type="search" placeholder="Пошук або своя назва" aria-label="Пошук" autocomplete="off" autocapitalize="off" enterkeyhint="done"></div>`}<div class="ed-scroll"><div class="grid of-${kind}"></div></div>`;
    root.append(box);
    const q = $("input", box), grid = $(".grid", box);
    const show = ()=>{
      const s = q?.value.trim().toLowerCase() || "", all = [...new Set([...last, ...list])], hit = (s ? all.filter(n=>n.toLowerCase().includes(s)).sort((a, b)=>b.toLowerCase().startsWith(s) - a.toLowerCase().startsWith(s)) : all).slice(0, 80);
      if(s && !hit.some(n=>n.toLowerCase() === s)) hit.push(q.value.trim());
      grid.innerHTML = hit.map(n=>`<button type="button" data-name="${esc(n)}">${map ? M.img("map", n) : S.known.players.includes(n) ? "" : M.img("logo", n)}<span>${esc(n)}</span></button>`).join("");
    };
    show();
    if(q){ q.oninput = show; q.onkeydown = (e)=>{ if(e.key === "Enter"){ e.preventDefault(); grid.firstElementChild?.click(); } }; if(wide.matches) q.focus(); }
    box.onclick = (e)=>{
      const b = e.target.closest("[data-name]");
      if(!b && !e.target.closest("[data-shut]")) return;
      box.remove();
      if(!b) return;
      try{ localStorage.setItem(key, JSON.stringify([b.dataset.name, ...last.filter(n=>n !== b.dataset.name)].slice(0, 8))); }catch(x){}
      done(b.dataset.name);
    };
  }

  /* вибір смайла: спершу для назв із тексту, далі недавні й самі набори */
  let packs = null;
  async function smiles(){
    const s = getSelection(), at = s.rangeCount && text.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null, box = document.createElement("div");
    const last = (()=>{ try{ return JSON.parse(localStorage.getItem("last-emoji")) || []; }catch(e){ return []; } })();
    box.className = "picker smiles";
    box.innerHTML = `<div class="top"><h2>Смайли</h2><button class="icon" type="button" data-shut aria-label="Закрити">${ICON.close}</button></div><div class="ask"><input type="search" placeholder="Команда, гравець, турнір або 🔥" aria-label="Пошук смайла" autocomplete="off" autocapitalize="off"></div><div class="slide tabs" role="group" aria-label="Набори"></div><div class="ed-scroll" aria-live="polite"><p class="soft">Завантажую…</p></div><div class="foot"><button class="btn" type="button" data-auto>Розставити біля назв</button></div>`;
    text.blur(); root.append(box);
    const q = $("input", box), body = $(".ed-scroll", box), tabs = $(".tabs", box);
    const one = ([id, char, name])=>`<button type="button" data-id="${esc(id)}" data-char="${esc(char)}" aria-label="${esc(name || char)}">${smile(id, char).replace("<img ", '<img loading="lazy" ')}${name ? `<span>${esc(name)}</span>` : ""}</button>`;
    const group = (title, list)=>list.length ? `<h3>${esc(title)}</h3><div class="emo${list[0][2] ? " named" : ""}">${list.map(one).join("")}</div>` : "";
    let tab = -1;
    const show = ()=>{
      const s = q.value.trim().toLowerCase(), plain = text.innerText, words = { has:(n)=>new RegExp(`(^|[^\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(plain) };
      tabs.innerHTML = [["Для тексту", -1], ...packs.sets.map((x, i)=>[x.title, i])].map(([n, i])=>`<button type="button" data-tab="${i}" aria-pressed="${!s && i === tab}">${esc(n)}</button>`).join("");
      body.innerHTML = s ? group("Назви", packs.known.filter(x=>x.slice(2).some(n=>n.toLowerCase().includes(s)))) + packs.sets.map(x=>group(x.title, x.items.filter(e=>s.includes(e[1])))).join("") || `<p class="soft">Нічого не знайдено. Спробуйте назву латиницею або звичайний смайл.</p>`
        : tab < 0 ? group("У цьому дописі", packs.known.filter(x=>x.slice(2).some(n=>words.has(n)))) + group("Недавні", last) + group(packs.sets[0]?.title || "", packs.sets[0]?.items || [])
        : group(packs.sets[tab].title, packs.sets[tab].items);
      body.scrollTop = 0;
    };
    const back = ()=>{ box.remove(); text.focus(); if(at){ const s = getSelection(); s.removeAllRanges(); s.addRange(at); } };
    box.onclick = async (e)=>{
      const b = e.target.closest("[data-id]"), t = e.target.closest("[data-tab]");
      if(e.target.closest("[data-shut]")) return back();
      if(t){ tab = +t.dataset.tab; q.value = ""; const x = tabs.scrollLeft; show(); tabs.scrollLeft = x; return; }
      if(b){
        const { id:pick, char } = b.dataset;
        try{ localStorage.setItem("last-emoji", JSON.stringify([[pick, char], ...last.filter(x=>x[0] !== pick)].slice(0, 16))); }catch(x){}
        back(); document.execCommand("insertHTML", false, smile(pick, char)); return text.oninput();
      }
      if(e.target.closest("[data-auto]")){
        e.target.disabled = true;
        try{ read(); const r = await api.act("draft-emoji", { id, body:cur.body, showSource:cur.showSource }); box.remove(); text.innerHTML = toHtml(r.body, !source) || "<div><br></div>"; text.focus(); getSelection().selectAllChildren(text); getSelection().collapseToEnd(); text.oninput(); }
        catch(x){ e.target.disabled = false; toast(x.message); }
      }
    };
    q.oninput = ()=>{ if(packs) show(); };
    q.onkeydown = (e)=>{ if(e.key === "Enter") e.preventDefault(); };
    try{ packs ||= await api.emoji(); if(box.isConnected) show(); if(!packs.sets.length) packs = null; }catch(x){ body.innerHTML = `<p class="err">${esc(x.message)}</p>`; }
  }

  /* фото й Claude */
  const work = async (b, wait, fn)=>{
    const was = b.textContent;
    b.disabled = true; b.textContent = wait; err.textContent = "";
    try{ await fn(); }catch(x){ if(root.isConnected){ err.textContent = x.message; toast(x.message); } }finally{ b.disabled = false; b.textContent = was; }
  };
  const takePhoto = (media, credit = "")=>{ if(!root.isConnected) return; cur.media = media; cur.credit = credit; draw(); changed(); };
  $("#e-off").onclick = ()=>{ if(cur.media) takePhoto(""); else{ cur.hero = ""; $("#e-hero").value = ""; draw(); changed(); } };
  $("#e-file").onchange = async ()=>{ status("Завантажую фото…"); try{ const f = await send("#e-file"); if(f) takePhoto(f); }catch(x){ err.textContent = x.message; status(""); } };
  const find = ()=>work($("#e-go"), "Шукаю…", async ()=>{
    const q = $("#e-find").value.trim();
    if(/^https?:\/\//i.test(q)){ const r = await api.act("photo-link", { url:q }); return takePhoto(r.media, r.credit); }
    const { photos } = await api.act("photo-search", { query:q, news:cur.title || cur.body.slice(0, 200), free:!!$("#e-free")?.checked });
    if(!root.isConnected) return;
    $("#e-found").innerHTML = photos.map(p=>`<div><button type="button" data-photo="${esc(p.id)}"><img src="${link(p.thumb)}" alt="${esc(p.title)}" referrerpolicy="no-referrer"></button><small>${p.width}×${p.height}</small><small><a href="${link(p.page)}" target="_blank" rel="noopener">${esc(p.source)}</a></small></div>`).join("") || `<p class="soft">HD-фото не знайдено. Спробуйте коротший запит або вставте посилання на фото.</p>`;
    $("#e-found").querySelectorAll("img").forEach(x=>{ x.onerror = ()=>x.closest("div").remove(); });
  });
  $("#e-go").onclick = find;
  $("#e-find").onkeydown = (e)=>{ if(e.key === "Enter"){ e.preventDefault(); find(); } };
  $("#e-found").onclick = (e)=>{ const b = e.target.closest("[data-photo]"); if(b) work($("#e-go"), "Беру фото…", async ()=>{ const r = await api.act("photo-take", { id:b.dataset.photo }); takePhoto(r.media, r.credit); }); };
  // Унікальна картка: Claude складає її заново або міняє за побажанням
  const unique = (b, wish)=>work(b, "Складаю…", async ()=>{
    status("Claude складає картку, це до хвилини…"); finish();
    try{
      const r = await api.act("draft-card", { id, tpl:cur.tpl, lines:cur.lines, title:cur.title || autoTitle(), body:putCasts(cur.body, casts, []), wish });
      if(!root.isConnected) return;
      if(cur.tpl !== "own"){ if(data || cur.m) kept[cur.tpl] = [cur.lines, cur.m]; cur.title ||= autoTitle(); }
      cur.tpl = "own"; cur.lines = r.lines; own = look = 0; g = form().group;
      setData(); $("#e-ownwish").value = ""; fill(); draw(); changed();
      if(!saving) status("Claude запропонував таку саму картку");
    }catch(x){ status(""); throw x; }
  }).then(()=>root.isConnected && draw());
  if($("#e-own")){
    $("#e-own").onclick = (e)=>unique(e.target, "");
    $("#e-owngo").onclick = (e)=>{ const w = $("#e-ownwish").value.trim(); if(w) unique(e.target, w); };
    $("#e-ownwish").onkeydown = (e)=>{ if(e.key === "Enter"){ e.preventDefault(); $("#e-owngo").click(); } };
  }
  // Правопис: слова лишаються, міняються тільки помилки. Попередній текст повертає «Скасувати»
  if($("#e-spell")) $("#e-spell").onclick = ()=>work($("#e-spell span"), "Перевіряю…", async ()=>{
    const b = $("#e-spell"), note = $("#e-fixes");
    finish(); b.disabled = true; note.hidden = true; status("Claude перевіряє правопис…");
    try{
      await placing;
      const was = cur.body, head = ["news", "fact", "quote", "frame"].includes(form().kind) ? cur.title : "";
      const r = await api.act("draft-spell", { title:head, body:was });
      if(!root.isConnected) return;
      if(writing() || cur.body !== was || head && cur.title !== head) return toast("Текст змінився, поки тривала перевірка. Натисніть ще раз");
      cur.body = r.body; if(head) cur.title = r.title;
      fill(); caption(""); changed();
      fixed = snap();
      note.innerHTML = r.fixes.length ? `<b>Виправлено: ${r.fixes.length}</b>${r.fixes.map(x=>`<span><s>${esc(x.was)}</s> ${esc(x.now)}</span>`).join("")}` : "<b>Помилок не знайдено</b>";
      note.hidden = false; note.scrollIntoView({ block:"nearest" });
    }finally{ b.disabled = false; status(saving ? "Зберігаю…" : ""); }
  });
  const ask = async (wish, read)=>{
    status(read ? "Claude читає статтю й пише, це до двох хвилин…" : "Claude пише, це до хвилини…");
    root.querySelectorAll("[data-wish],#e-ask,#e-again,#e-read").forEach(b=>{ b.disabled = true; });
    // Рядки трансляцій Claude не бачить, тож не переписує їх і не губить
    const on = castsIn(cur.body, casts), kept = on.length ? cur.body.split("\n").filter(r=>on.some(c=>isCast(r.trim(), c))).join("\n") : "";
    try{
      if(wish){ const r = await api.act("draft-revise", { id, title:cur.title, body:putCasts(cur.body, casts, []), showSource:cur.showSource, wish }); cur.title = r.title; cur.body = r.body; }
      else{
        const r = await api.act("draft-rewrite", { id, read });
        for(const k of ["tag", "title", "body", "author", "hero", "emoji", "written"]) cur[k] = r[k];
        cur.media = r.media || ""; cur.credit = r.credit || ""; advice = r.tpl; from.stats = r.stats || from.stats;
      }
      if(kept) cur.body = [cur.body, kept].filter(Boolean).join("\n\n");
      if(!root.isConnected) return;
      if($("#e-wish")) $("#e-wish").value = "";
      fill(); caption(""); draw(); changed(); mode("post"); status(saving ? "Зберігаю…" : "Claude нічого не змінив");
    }catch(x){ if(root.isConnected){ err.textContent = x.message; status(""); } }
    root.querySelectorAll("[data-wish],#e-ask,#e-again,#e-read").forEach(b=>{ b.disabled = false; });
  };
  $("[data-part=ai]", sheet).onclick = (e)=>{
    const w = e.target.closest("[data-wish]")?.dataset.wish;
    if(w) ask(WISHES[w]);
    if(e.target.id === "e-ask" && $("#e-wish").value.trim()) ask($("#e-wish").value.trim());
    if(e.target.id === "e-again") ask("");
    if(e.target.id === "e-read") ask("", true);
  };
  if($("#e-wish")) $("#e-wish").onkeydown = (e)=>{ if(e.key === "Enter"){ e.preventDefault(); $("#e-ask").click(); } };

  /* закрити, запланувати, опублікувати */
  const close = async (msg)=>{ gone = true; sheet.close(); if(msg) toast(msg); await refresh(true); app.closed(); };
  const leave = async ()=>{
    if(gone) return;
    if(complete() || past.length || d){ try{ await settle(); }catch(x){ if(!leave.asked){ leave.asked = true; toast(`Не збережено: ${x.message}. Натисніть ще раз, щоб закрити без збереження`); return; } } }
    await close();
  };
  $("#e-close").onclick = leave;
  document.onkeydown = (e)=>{ if(!sheet.open || e.key !== "Escape" || !root.isConnected) return; e.preventDefault(); if($(".picker", root)) return $(".picker", root).remove(); writing() ? finish() : root.dataset.mode === "side" ? mode("post") : leave(); };
  const foot = (k)=>{ for(const x of ["e-do", "e-ask-pub", "e-ask-when"]) $("#" + x).hidden = x !== k; };
  sheet.querySelectorAll("[data-back]").forEach(b=>{ b.onclick = ()=>foot("e-do"); });
  const act = async (b, fn)=>{ b.disabled = true; try{ await settle(); await fn(); }catch(x){ err.textContent = x.message; toast(x.message); foot("e-do"); } b.disabled = false; };
  root.onsubmit = (e)=>e.preventDefault();
  if(editor) $("#e-pub").textContent = "Готово";
  $("#e-pub").onclick = editor ? leave : ()=>foot("e-ask-pub");
  $("#e-yes").onclick = (e)=>act(e.target, async ()=>{ await api.act("draft-publish", { id }); await close("Опубліковано"); });
  $("#e-skip").onclick = (e)=>act(e.currentTarget, async ()=>{ await api.act("draft-skip", { id }); await close("Новину пропущено"); });
  const day = (n, h)=>{ const t = new Date(); t.setDate(t.getDate() + n); t.setHours(h, 0, 0, 0); return t.getTime(); };
  $("#e-when").onclick = ()=>{
    const slots = [["За годину", Date.now() + 36e5], ["Сьогодні 20:00", day(0, 20)], ["Завтра 10:00", day(1, 10)], ["Завтра 14:00", day(1, 14)], ["Завтра 20:00", day(1, 20)]].filter(([, t])=>t > Date.now() + 6e4);
    $("#e-slots").innerHTML = slots.map(([n, t])=>`<button type="button" data-at="${t}">${n}</button>`).join("");
    $("#e-at").value = local(planned || nextHour()); $("#e-unplan").hidden = !planned;
    foot("e-ask-when");
  };
  const plan = (b, t)=>act(b, async ()=>{ if(t && !(t > Date.now())) throw new Error("Оберіть час у майбутньому"); await api.act("draft-schedule", { id, at:t }); app.queue(t ? "plan" : "wait"); await close(t ? `Вийде ${full(t)}` : "Знято з розкладу"); });
  $("#e-slots").onclick = (e)=>{ const b = e.target.closest("[data-at]"); if(b) plan(b, +b.dataset.at); };
  $("#e-plan").onclick = (e)=>plan(e.target, new Date($("#e-at").value).getTime() || 1);
  $("#e-unplan").onclick = (e)=>plan(e.target, 0);

  // Пост змінився деінде, поки вікно відкрите, а тут ще нічого не правили: показуємо свіжий, щоб старий текст його не затер
  live = ()=>{
    const n = d && !gone && root.isConnected && !past.length && !saving && !writing() && snap() === last && app.state().drafts.find(x=>x.id === d.id);
    if(n && n.status === "new" && (n.raw !== d.raw || n.body !== d.body || n.v !== d.v)){ edit(n); toast("Пост оновився, показую свіжий"); }
  };
  g = form().group;
  fill(); draw();
  if(d){ img.src = api.image(d); caption(d.caption); status(planned ? "Вийде " + full(planned) : "Зміни зберігаються самі"); }
  else{ example(); if(complete()){ save(); if(seed.hello) $("#e-hello").click(); } else{ status("Збережеться, щойно заповните картку"); if(!wide.matches) mode(form().kind === "frame" ? "photo" : "title"); } }
}
return { create, edit, sync:()=>live?.(), _test:{ toHtml, toMarkup, castsIn, putCasts } };
};
