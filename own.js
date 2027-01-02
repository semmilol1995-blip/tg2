// Унікальна картка за кнопкою в редакторі: Claude описує її блоками під зміст новини, а верстку й розміри рахує код. Тому кожна картка інша, а стиль і поля однакові.
const { esc, strip, twoTone } = require("./render");
const A = require("./assets");

class SpecError extends Error {}
const KINDS = { items:[1, 6], tiles:[2, 6], bars:[2, 6], rank:[2, 8], list:[1, 5], versus:[1, 5], big:[1, 1] };
const HEROES = ["none", "team", "players", "logos", "map"], PLACES = ["top", "left", "right"];
const LIMIT = 4000;                                      // стільки знаків займає найбільший опис
const cut = (s, n)=>String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const up = (s)=>esc(strip(s).toUpperCase());
const club = (n)=>up(A.hasLogo(n) ? A.tag(n) : n);

/* ---------- ПЕРЕВІРКА ---------- */
// Опис від Claude або з диска -> безпечний опис. Невідомі герої зникають, а картка без даних це помилка
async function clean(spec){
  const s = typeof spec === "string" ? parse(spec) : spec || {}, hero = s.hero || {}, names = [];
  const kind = HEROES.includes(hero.kind) ? hero.kind : "none", max = { none:0, team:1, map:1, players:5, logos:4 }[kind];
  for(const n of (Array.isArray(hero.names) ? hero.names : []).map(n=>cut(n, 40)).filter(Boolean)){
    if(names.length < max && !names.includes(n) && await ({ team:()=>A.hasLogo(n), logos:()=>A.hasLogo(n), map:()=>A.hasMap(n), players:()=>A.findPlayer(n) })[kind]()) names.push(n);
  }
  // Один логотип у великій рамці порожній: якщо в базі є портрети складу, стають гравці
  const crew = kind === "logos" && names.length === 1 && await A.teamPlayers(names[0]);
  const blocks = (Array.isArray(s.blocks) ? s.blocks : []).slice(0, 3).filter(b=>b && Object.hasOwn(KINDS, b.kind)).map(b=>{
    const [min, most] = KINDS[b.kind], need = b.kind === "versus" ? ["value", "note"] : b.kind === "big" ? ["value"] : ["list", "items"].includes(b.kind) ? ["name"] : ["name", "value"];
    const items = (Array.isArray(b.items) ? b.items : []).map(x=>({ name:cut(x?.name || b.kind === "list" && (x?.value || x?.note), { list:90, tiles:30, items:60 }[b.kind] || 44), value:cut(x?.value, 14), note:cut(x?.note, b.kind === "versus" ? 14 : 30), main:!!x?.main })).filter(x=>need.every(k=>x[k])).slice(0, most);
    return items.length < min || b.kind === "versus" && !(cut(b.left, 24) && cut(b.right, 24)) ? null : { kind:b.kind, half:!!b.half && !(b.kind === "tiles" && items.length > 4), head:cut(b.head, 40), left:cut(b.left, 24), right:cut(b.right, 24), items };
  }).filter(Boolean);
  // Предмети самі герої картки: людей поруч немає. Без зображення хоч одного з них це звичайний рейтинг або список
  const shelf = blocks.find(b=>b.kind === "items");
  if(shelf){
    if((await missing(shelf)).length){ shelf.kind = shelf.items.length > 1 && shelf.items.every(x=>x.value) ? "rank" : "list"; shelf.items = shelf.items.slice(0, 5).map(x=>({ ...x, name:A.items.label(x.name).name })); }
    else{ shelf.half = false; names.length = 0; blocks.sort((a, b)=>(b === shelf) - (a === shelf)); blocks.splice(2); }
  }
  const title = cut(s.title, 60);
  if(!strip(title)) throw new SpecError("немає заголовка картки");
  if(!blocks.length) throw new SpecError("немає жодного повного блоку з даними");
  return { title, sub:cut(s.sub, 54), scene:s.scene === "dark" ? "dark" : "bright", hero:names.length ? { kind:crew ? "team" : kind, names, place:PLACES.includes(hero.place) ? hero.place : "top" } : { kind:"none", names:[], place:"top" }, blocks };
}
const missing = async (b)=>(await Promise.all(b.items.map(async x=>await A.items.find(x.name) ? "" : x.name))).filter(Boolean);
// Предмети, які Claude назвав не так, як у грі
const unknown = async (spec)=>(await Promise.all((Array.isArray(spec.blocks) ? spec.blocks : []).filter(b=>b?.kind === "items" && Array.isArray(b.items)).map(b=>missing({ items:b.items.filter(x=>x?.name) })))).flat();
// Які з названих речей є кейсами чи скінами. Просто зброя в руках гравця не рахується
const known = async (list)=>(await Promise.all((Array.isArray(list) ? list : []).slice(0, 12).map(async n=>(await A.items.find(n))?.name))).filter(n=>/ \| |Case$/.test(n || ""));
function parse(line){ try{ return JSON.parse(line); }catch(e){ throw new SpecError("опис картки пошкоджено"); } }
// Числа на картці мають бути в самій новині. Повертає ті, яких там немає
const digits = (s)=>(String(s).replace(/(\d)[\s\u00a0](?=\d{3}(?!\d))/g, "$1").match(/\d+(?:[.,:]\d+)?/g) || []).map(n=>n.replace(",", "."));
function invented(spec, source){
  const known = new Set(digits(source).flatMap(n=>[n, ...n.split(":")]));
  return [...new Set([spec.title, spec.sub, ...spec.blocks.flatMap(b=>[b.head, ...b.items.flatMap(x=>[x.name, x.value, x.note])])].flatMap(digits))].filter(n=>!known.has(n));
}

/* ---------- БЛОКИ ---------- */
// Легка верстка: темне тло, тонкі лінії, колір лише на підписах і головному пункті. Кожен блок каже, скільки місця хоче (size), і малюється в w на h
const HEAD = 44, GAP = 34;
const colsOf = (n, w, z = 1)=>w > 700 ? n === 4 ? z > 1 ? 2 : 4 : Math.min(n, 3) : w > 360 ? 2 : 1;
const px = (n)=>`${Math.round(n)}px`;
const fit = (cls, w, size, html)=>`<span class="${cls} fit" data-w="${Math.round(w)}" style="font-size:${px(size)}">${html}</span>`;
const box = (cls, w, h, size, html, min = 18)=>`<p class="${cls} fitbox" data-h="${Math.round(h)}" data-min="${min}" style="width:${px(w)};font-size:${px(size)}">${html}</p>`;
const label = (w, html, z = 1)=>`<b class="label">${fit("", w, 21 * z, html)}</b>`;
// Логотип команди або обличчя гравця біля назви
async function mark(name, size){
  if(!name) return "";
  const logo = (n)=>`<img class="mk" style="width:${px(size)};height:${px(size)}" src="${A.getLogo(n)}">`;
  if(A.hasLogo(name)) return logo(name);
  const p = await A.findPlayer(name), src = p && await A.playerPhoto(p);
  return src ? `<i class="mk face" style="width:${px(size)};height:${px(size)}"><img src="${src}"></i>` : p && A.hasLogo(p.team) ? logo(p.team) : "";
}
const number = (v)=>{ const n = parseFloat(String(v).replace(/[^\d.,-]/g, "").replace(/,(?=\d{3}\b)/g, "").replace(",", ".")); return Number.isFinite(n) ? Math.abs(n) : 0; };

// Предмет на підсвіченій плиті: зображення праворуч, більше за плиту, ліворуч назва, число й підпис. lead: головний, у світлій рамці
async function shelf(x, i, w, h, lead, ranked){
  const src = await A.items.photo(x.name), { top, name } = A.items.label(x.name), pad = lead ? 44 : 28, over = !x.value || w < 330 || lead && h > w * .55;
  const pw = over ? w - 2 * pad : w * (lead ? .5 : .46), tw = over ? w - 2 * pad : w - pw - pad - 44, room = over ? h * (x.value ? .46 : .24) : h - 2 * (lead ? 34 : 18), ph = over ? h - room - 30 : h * (lead ? .98 : .88);
  // рядки тексту ділять свою висоту: назва, число, підпис
  const big = Math.min(lead ? 190 : 104, room * (top ? .4 : x.note ? .5 : .58)), nm = Math.min(lead ? x.value ? 62 : 90 : 38, room * (x.value ? top ? .2 : .24 : .6));
  const text = `<div class="txt" style="width:${px(tw)};left:${px(pad)};${over ? `height:${px(room)};top:auto;bottom:10px` : ""}">${top ? fit("gun", tw, nm * .55, up(top)) : ""}${fit("oswald", tw, nm, (ranked ? `<em>${i + 1}</em>` : "") + up(name))}${x.value ? fit("num3", tw, big, up(x.value)) : ""}${x.note && room > 120 ? label(tw - 44, up(x.note), lead ? 1.25 : .9) : ""}</div>`;
  return `<div class="thing ${lead ? "lead" : ""} ${over ? "over" : ""}" style="width:${px(w)};height:${px(h)}">${text}${src ? `<img style="width:${px(pw)};height:${px(ph)}" src="${src}">` : ""}</div>`;
}
// z: у скільки разів більші підписи й межі чисел (кадр TikTok просторіший за квадрат)
const BLOCK = {
  items:{ size:(b)=>b.items.length > 3 ? 760 : b.items.length > 1 ? 700 : 560,
    async draw(b, w, h, z){
      // великим угорі стоїть перший із рейтингу (числа йдуть від більшого) або позначений main, решта під ним
      const ranked = b.items.length > 1 && b.items.every((x, i)=>x.value && (!i || number(x.value) <= number(b.items[i - 1].value))), first = Math.max(0, b.items.findIndex(x=>x.main)), list = ranked ? b.items : [b.items[first], ...b.items.filter((x, i)=>i !== first)], rest = list.slice(1), n = rest.length, gap = 22;
      if(!n) return shelf(list[0], 0, w, h, true, false);
      const c = z > 1 ? (n > 3 ? 2 : 1) : n === 3 ? 3 : Math.min(n, 2), rows = Math.ceil(n / c), lh = Math.round(h * (rows > 2 ? .37 : rows > 1 ? .42 : n === 1 ? .56 : .58)), rh = (h - lh - rows * gap) / rows;
      const cells = await Promise.all(rest.map((x, i)=>{ const inRow = i >= (rows - 1) * c ? n - (rows - 1) * c : c; return shelf(x, i + 1, (w - (inRow - 1) * gap) / inRow, rh, false, ranked); }));
      return `<div class="shelf" style="gap:${px(gap)}">${await shelf(list[0], 0, w, lh, true, ranked)}${cells.join("")}</div>`;
    } },
  tiles:{ size:(b, w, z)=>Math.ceil(b.items.length / colsOf(b.items.length, w, z)) * 178,
    draw(b, w, h, z){
      const n = b.items.length, c = colsOf(n, w, z), rows = Math.ceil(n / c), gx = c === 4 || w < 460 ? 22 : 36, cw = Math.floor(Math.min(330 * z, (w - (c - 1) * gx) / c)) - 1, ch = Math.min(230 * z, (h - (rows - 1) * 34) / rows);
      return `<div class="tls" style="gap:${px(Math.max(34, Math.min(56, (h - ch * rows) / Math.max(rows - 1, 1))))} ${px(gx)}">${b.items.map(x=>`<div class="tile ${x.main ? "main" : ""}" style="width:${px(cw)};height:${px(ch - 17)}"><div class="mid" style="height:${px(ch - 34)}">${fit("num3", cw - 40, Math.min(112 * z, (ch - 34) * .74), esc(x.value))}</div>${x.name ? label(cw - (x.name.length > 20 ? 34 : cw < 230 ? 62 : 84), up(x.name), z) : ""}</div>`).join("")}</div>`;
    } },
  bars:{ size:(b)=>b.items.length * 84,
    async draw(b, w, h, z){
      const n = b.items.length, rh = h / n, top = Math.max(...b.items.map(x=>number(x.value))) || 1, m = Math.min(46 * z, rh * .52);
      return (await Promise.all(b.items.map(async x=>`<div class="bar ${x.main ? "main" : ""}" style="height:${px(rh)}"><div class="lab">${await mark(x.name, m)}${fit("nm", w - m - 170, Math.min(32 * z, rh * .36), club(x.name))}${fit("num3 pt", 140, Math.min(46 * z, rh * .52), esc(x.value))}</div><div class="rail"><i style="width:${Math.max(4, number(x.value) / top * 100).toFixed(1)}%"></i></div></div>`))).join("");
    } },
  rank:{ size:(b)=>b.items.length * 76,
    async draw(b, w, h, z){
      const n = b.items.length, rh = h / n, m = Math.min(54 * z, rh * .64);
      return (await Promise.all(b.items.map(async (x, i)=>{ const inner = w - m - 320, note = x.note && x.note !== x.value; return `<div class="rank ${x.main ? "main" : ""}" style="height:${px(rh)}"><span class="num3 pos">${i + 1}</span>${await mark(x.name, m)}<div class="who">${fit("nm", inner, Math.min(34 * z, rh * .4), club(x.name))}${note ? fit("nt", inner, 20 * z, esc(x.note)) : ""}</div>${fit("num3 pt", 200, Math.min(50 * z, rh * .58), esc(x.value))}</div>`; }))).join("");
    } },
  list:{ size:(b, w)=>b.items.length * (w > 700 ? 92 : 124),
    draw(b, w, h, z){
      const n = b.items.length, rh = h / n;
      return b.items.map((x, i)=>`<div class="item ${x.main ? "main" : ""}" style="height:${px(rh)}">${n > 1 ? `<i class="num3">${i + 1}</i>` : ""}${box("", w - (n > 1 ? 74 : 0), rh - 26, Math.min(33 * z, rh * (z > 1 ? .42 : .32)), esc(x.name))}</div>`).join("");
    } },
  versus:{ size:(b)=>104 + b.items.length * 84,
    async draw(b, w, h, z){
      const n = b.items.length, hh = Math.min(120 * z, h * .3), rh = (h - hh) / n, side = w * .26, m = hh * .72;
      return `<div class="vs" style="height:${px(hh)}"><div>${await mark(b.left, m)}${fit("oswald", w / 2 - m - 70, 46 * z, club(b.left))}</div><em>VS</em><div>${fit("oswald", w / 2 - m - 70, 46 * z, club(b.right))}${await mark(b.right, m)}</div></div>`
        + b.items.map(x=>{ const l = number(x.value), r = number(x.note), f = Math.min(66 * z, rh * .66); return `<div class="duel" style="height:${px(rh)}"><span style="width:${px(side)}" class="${l < r ? "less" : ""}">${fit("num3", side, f, esc(x.value))}</span>${label(w - 2 * side - 60, up(x.name), z)}<span style="width:${px(side)}" class="${r < l ? "less" : ""}">${fit("num3", side, f, esc(x.note))}</span></div>`; }).join("");
    } },
  big:{ size:()=>230,
    draw(b, w, h, z){
      const [x] = b.items, f = Math.min(220 * z, (h - 60) * .8);
      return `<div class="huge" style="height:${px(h)}">${fit("num3 p", w - 40, f, esc(x.value))}${x.name ? label(w - 80, up(x.name), z) : ""}</div>`;
    } }
};
const natural = (b, w, z)=>BLOCK[b.kind].size(b, w, z) + (b.head ? HEAD : 0);
async function place(b, x, y, w, h, z){
  const top = b.head ? HEAD : 0;
  return `<section class="abs b-${b.kind}" style="left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)}">${b.head ? `<h3>${fit("", w, 24 * z, up(b.head))}</h3>` : ""}<div class="body" style="height:${px(h - top)}">${await BLOCK[b.kind].draw(b, w, h - top, z)}</div></section>`;
}
// Дві половинки поруч стають в один ряд, решта на всю ширину
function rowsOf(blocks, w, z){
  const rows = [];
  for(const b of blocks){
    const last = rows.at(-1);
    if(w > 700 && b.half && last?.length === 1 && last[0].half) last.push(b); else rows.push([b]);
  }
  return rows.map(r=>({ r, w:(w - (r.length - 1) * 44) / r.length })).map(({ r, w })=>({ r, w, nat:Math.max(...r.map(b=>natural(b, w, z))) }));
}

/* ---------- ГЕРОЙ ---------- */
// Гравці в рамці: зліва (%), висота відносно рамки, зсув голови вгору, шар, яскравість. Крайні менші й темніші, тому ряд має глибину
const SPOT = { 1:[[50, 1.7, -34, 5, 1]], 2:[[30, 1.62, -26, 5, 1], [70, 1.62, -26, 5, 1]], 3:[[50, 1.74, -36, 5, 1], [21, 1.5, -4, 4, .86], [79, 1.5, -4, 4, .86]], 4:[[37, 1.64, -28, 5, 1], [63, 1.64, -28, 5, 1], [12, 1.42, 6, 4, .84], [88, 1.42, 6, 4, .84]], 5:[[50, 1.76, -38, 5, 1], [28.5, 1.54, -12, 4, .9], [71.5, 1.54, -12, 4, .9], [9.5, 1.36, 8, 3, .8], [90.5, 1.36, 8, 3, .8]] };
async function heroOf({ kind, names, place:at }, y, w, h, x){
  const frame = (html, cls = "")=>`<div class="abs hero ${cls}" style="left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)}">${html}</div>`, s = Math.min(w, h), top = at === "top";
  const logo = (n, left, up_, size)=>`<img class="crest" style="left:${left}%;top:${up_}%;width:${px(size)};height:${px(size)}" src="${A.getLogo(n)}">`;
  if(kind === "map") return frame(`<img class="photo" src="${await A.getMap(names[0])}"><span class="oswald name">${up(names[0])}</span>`, "map");
  if(kind === "logos") return frame(names.map((n, i)=>{ const c = (i + .5) / names.length * 100; return logo(n, top ? c : 50, top ? 50 : c, top ? Math.min(h * .62, w / names.length * .6) : Math.min(w * .6, h / names.length * .6)); }).join(""), "quiet");
  const team = kind === "team" ? names[0] : "", all = team ? await A.teamPlayers(team) || [] : await Promise.all(names.map(n=>A.findPlayer(n)));
  const list = top ? all : all.slice(0, team ? 3 : 2);
  const shots = (await Promise.all(list.map(async p=>({ p, src:await A.playerPhoto(p) })))).filter(x=>x.src), back = team || list.every(p=>p.team === list[0].team) && list[0]?.team;
  // портретів немає: замість порожньої рамки логотип
  if(!shots.length) return frame(back && A.hasLogo(back) ? logo(back, 50, 50, s * .6) : `<span class="oswald name">${up(names[0])}</span>`, "quiet");
  const spots = SPOT[shots.length], tall = top ? h : Math.min(h * .62, w * 1.24);
  return frame(`${back && A.hasLogo(back) ? `<img class="emblem" style="width:${px(s * .92)};height:${px(s * .92)}" src="${A.getLogo(back)}">` : ""}${shots.map(({ src }, i)=>{ const [l, k, dy, z, light] = spots[i], size = tall * k; return `<img class="cut" style="left:${l}%;top:${px(top ? dy : h - size * .9)};height:${px(size)};z-index:${z};--l:${light}" src="${src}">`; }).join("")}${!team && shots.length > 1 && top ? shots.map(({ p }, i)=>`<b class="label who2" style="left:${spots[i][0]}%"><span>${up(p.name)}</span></b>`).join("") : ""}`);
}

/* ---------- КАРТКА ---------- */
const BOTTOM = 962;                                      // нижче посилання й місце для лого партнерів
// tall: кадр для TikTok, 1080x1920. Важливе між y 140 і 1446, x 80-960: решту закриває інтерфейс TikTok. Герой завжди вгорі на всю ширину, блоки під ним
// facts: головне з тексту новини, стає списком під числами, якщо для нього є місце
async function build(line, tall = false, facts = []){
  const s = await clean(line);
  facts = facts.filter(f=>typeof f === "string");
  if(tall && facts.length && !s.blocks.some(b=>b.kind === "list")) s.blocks = [...s.blocks.slice(0, 2), { kind:"list", half:false, head:"", left:"", right:"", items:facts.slice(0, 2).map(t=>({ name:strip(t), value:"", note:"", main:false })) }];
  const hero = s.hero.kind !== "none", side = !tall && hero && s.hero.place !== "top", z = tall ? 1.3 : 1;
  if(tall) s.hero.place = "top";
  const head = strip(s.title).length > 18 ? 264 : 136, bottom = tall ? 1446 : BOTTOM, gap = tall ? 44 : GAP;
  const top = tall ? 140 + head + (s.sub ? 62 : 0) + (hero ? 56 : 24) : (s.sub ? 186 : 152) + (hero && !side ? 6 : 0), avail = bottom - top;
  const hw = side ? 380 : 0, wide = s.blocks[0].kind === "items", bw = side ? 540 : tall ? 880 : wide ? 960 : 860, bx = side ? s.hero.place === "left" ? 480 : 60 : tall ? 80 : wide ? 60 : 110;
  let rows = rowsOf(s.blocks, bw, z), above = hero && !side;
  const need = ()=>rows.reduce((n, r)=>n + r.nat, 0) + (rows.length - 1) * gap;
  // не вміщується: спершу прибираємо останній блок, бо без людей картка порожня, і лише потім героя
  const least = (["team", "players"].includes(s.hero.kind) ? 330 : 260) * (tall ? 1.1 : 1), tight = ()=>need() * .8 > avail - least - gap;
  while(above && tight() && (rows.length > 1 || rows[0].r.length > 1)) rows = rows.length > 1 ? rows.slice(0, -1) : rowsOf([rows[0].r[0]], bw, z);
  if(above && tight()) above = false;
  while(rows.length > 1 && need() * .68 > avail) rows = rows.slice(0, -1);
  const gaps = (rows.length - 1) * gap, sum = need() - gaps;
  const heroH = above ? Math.max(least, Math.min(tall ? 640 : 470, avail - gap - gaps - sum * (tall ? 1.3 : 1))) : 0, room = avail - (above ? heroH + gap : 0) - gaps, k = Math.min(room / sum, tall && !above ? 2.4 : side || tall ? 1.7 : 1.35), used = sum * k + gaps;
  let y = top + (above ? heroH + gap + (room - sum * k) / 2 : (avail - used) / 2);
  const parts = [];
  if(above) parts.push(await heroOf(s.hero, top, tall ? 880 : 960, heroH, tall ? 80 : 60));
  if(side) parts.push(await heroOf(s.hero, top, hw, avail, s.hero.place === "left" ? 60 : 640));
  for(const { r, w, nat } of rows){
    for(const [i, b] of r.entries()) parts.push(await place(b, bx + i * (w + 44), y, w, nat * k, z));
    y += nat * k + gap;
  }
  return { FILE:"own", SCENE:s.scene, PARTS:parts.join("\n"), TITLE:tall ? `<div class="head2 title" style="height:${head}px"><div class="oswald fitbox" data-h="${head}" data-min="40">${twoTone(s.title)}</div></div>` : `<div class="head2 oswald title fit" data-w="900">${twoTone(s.title)}</div>`, SUBTITLE:s.sub ? `<div class="head2 sub fit" data-w="860" ${tall ? `style="top:${140 + head + 8}px"` : ""}>${up(s.sub)}</div>` : "" };
}

/* ---------- ПАМ'ЯТЬ СТИЛЮ ---------- */
// Картки, які власник опублікував: новина коротко, опис картки і його побажання. Наступні Claude робить схожими
const KEEP = 24, SHOW = 6;
function remember(list, { about, spec, wishes = [] }){
  const s = parse(spec), sign = (x)=>[x.scene, x.hero.kind, x.hero.place, ...x.blocks.map(b=>b.kind + b.half)].join();
  // Та сама будова двічі не потрібна: лишається новіша
  return [...list.filter(x=>sign(x.spec) !== sign(s) || x.about === about), { about:cut(about, 160), spec:s, ...(wishes.length && { wishes:wishes.slice(-3) }), at:Date.now() }].slice(-KEEP);
}
// Перший зразок: картка підсумків, яку власник попросив 29.12.2026
const FIRST = { about:"Підсумки команди за рік: зіграні мапи, перемоги, поразки, вінрейт, K/D, рейтинг", spec:{ title:"Статистика *FURIA*", sub:"за 2026 рік", scene:"bright", hero:{ kind:"team", names:["FURIA"], place:"top" }, blocks:[{ kind:"tiles", half:false, head:"", left:"", right:"", items:[["мап зіграно", "246"], ["перемог", "145"], ["поразка", "101"], ["вінрейт", "59%"], ["загальне K/D", "1.06"], ["рейтинг 3.0", "1.07"]].map(([name, value])=>({ name, value, note:"", main:false })) }] } };
const examples = (list)=>[FIRST, ...list.slice(-SHOW)].map(({ about, spec, wishes })=>({ about, card:spec, ...(wishes && { wishes }) }));

module.exports = { clean, unknown, known, invented, digits, build, remember, examples, SpecError, KINDS, HEROES, PLACES, LIMIT };
