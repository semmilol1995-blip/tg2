// Унікальна картка за кнопкою в редакторі: Claude описує її блоками під зміст новини, а верстку й розміри рахує код. Тому кожна картка інша, а стиль і поля однакові.
const { esc, strip, twoTone } = require("./render");
const A = require("./assets");

class SpecError extends Error {}
const KINDS = { tiles:[2, 6], bars:[2, 6], rank:[2, 8], list:[1, 5], versus:[1, 5], big:[1, 1] };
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
  const blocks = (Array.isArray(s.blocks) ? s.blocks : []).slice(0, 3).filter(b=>b && Object.hasOwn(KINDS, b.kind)).map(b=>{
    const [min, most] = KINDS[b.kind], need = b.kind === "versus" ? ["value", "note"] : b.kind === "big" ? ["value"] : b.kind === "list" ? ["name"] : ["name", "value"];
    const items = (Array.isArray(b.items) ? b.items : []).map(x=>({ name:cut(x?.name, b.kind === "list" ? 90 : 44), value:cut(x?.value, 14), note:cut(x?.note, b.kind === "versus" ? 14 : 30), main:!!x?.main })).filter(x=>need.every(k=>x[k])).slice(0, most);
    return items.length < min || b.kind === "versus" && !(cut(b.left, 24) && cut(b.right, 24)) ? null : { kind:b.kind, half:!!b.half, light:!!b.light, head:cut(b.head, 40), left:cut(b.left, 24), right:cut(b.right, 24), items };
  }).filter(Boolean);
  const title = cut(s.title, 60);
  if(!strip(title)) throw new SpecError("немає заголовка картки");
  if(!blocks.length) throw new SpecError("немає жодного повного блоку з даними");
  return { title, sub:cut(s.sub, 54), scene:s.scene === "dark" ? "dark" : "bright", hero:names.length ? { kind, names, place:PLACES.includes(hero.place) ? hero.place : "top" } : { kind:"none", names:[], place:"top" }, blocks };
}
function parse(line){ try{ return JSON.parse(line); }catch(e){ throw new SpecError("опис картки пошкоджено"); } }
// Числа на картці мають бути в самій новині. Повертає ті, яких там немає
const digits = (s)=>(String(s).replace(/(\d)[\s\u00a0](?=\d{3}(?!\d))/g, "$1").match(/\d+(?:[.,:]\d+)?/g) || []).map(n=>n.replace(",", "."));
function invented(spec, source){
  const known = new Set(digits(source).flatMap(n=>[n, ...n.split(":")]));
  return [...new Set([spec.title, spec.sub, ...spec.blocks.flatMap(b=>[b.head, ...b.items.flatMap(x=>[x.name, x.value, x.note])])].flatMap(digits))].filter(n=>!known.has(n));
}

/* ---------- БЛОКИ ---------- */
// Кожен блок: скільки місця хоче (nat), мінімум і максимум, і як намалюватися в w на h
const HEAD = 46, GAP = 16;
const colsOf = (n, w)=>w > 700 ? n === 4 ? 4 : Math.min(n, 3) : w > 460 ? n === 3 ? 3 : 2 : 1;
const px = (n)=>`${Math.round(n)}px`;
const fit = (cls, w, size, html)=>`<span class="${cls} fit" data-w="${Math.round(w)}" style="font-size:${px(size)}">${html}</span>`;
const box = (cls, w, h, size, html, min = 18)=>`<p class="${cls} fitbox" data-h="${Math.round(h)}" data-min="${min}" style="width:${px(w)};font-size:${px(size)}">${html}</p>`;
// Логотип команди або обличчя гравця біля назви
async function mark(name, size){
  if(!name) return "";
  if(A.hasLogo(name)) return `<img class="mk" style="width:${px(size)};height:${px(size)}" src="${A.getLogo(name)}">`;
  const p = await A.findPlayer(name), src = p && await A.playerPhoto(p);
  return src ? `<i class="mk face" style="width:${px(size)};height:${px(size)}"><img src="${src}"></i>` : p && A.hasLogo(p.team) ? `<img class="mk" style="width:${px(size)};height:${px(size)}" src="${A.getLogo(p.team)}">` : "";
}
const number = (v)=>{ const n = parseFloat(String(v).replace(/[^\d.,-]/g, "").replace(/,(?=\d{3}\b)/g, "").replace(",", ".")); return Number.isFinite(n) ? Math.abs(n) : 0; };

const BLOCK = {
  tiles:{ size:(b, w)=>Math.ceil(b.items.length / colsOf(b.items.length, w)) * 156,
    draw(b, w, h){
      const n = b.items.length, c = colsOf(n, w), rows = Math.ceil(n / c), cw = (w - (c - 1) * 16) / c, ch = (h - (rows - 1) * 16) / rows, chip = Math.min(48, Math.max(34, ch * .27));
      const five = c === 3 && n === 5, odd = c === 2 && n % 2;
      return `<div class="tls" style="grid-template-columns:repeat(${five ? 6 : c},1fr)">${b.items.map((x, i)=>`<div class="tile ${b.light !== x.main ? "white" : ""}" style="${five ? `grid-column:${i === 3 ? "2/" : ""}span 2` : odd && i === n - 1 ? "grid-column:span 2" : ""}"><div class="mid" style="height:${px(x.name ? ch - chip : ch)}">${fit("num2", cw - 36, Math.min(170, (x.name ? ch - chip : ch) * .78), esc(x.value))}</div>${x.name ? `<b style="height:${px(chip)}">${fit("", cw * .88 - 30, chip * .54, up(x.name))}</b>` : ""}</div>`).join("")}</div>`;
    } },
  bars:{ size:(b)=>b.items.length * 78,
    async draw(b, w, h){
      const n = b.items.length, rh = (h - (n - 1) * 10) / n, top = Math.max(...b.items.map(x=>number(x.value))) || 1, wv = Math.min(170, w * .22), full = w - wv - 16;
      return (await Promise.all(b.items.map(async x=>`<div class="bar ${x.main ? "main" : ""}" style="height:${px(rh)}"><div class="rail" style="width:${px(full)}"><i style="width:${Math.max(6, number(x.value) / top * 100).toFixed(1)}%"></i><div class="lab">${await mark(x.name, rh * .72)}${fit("h", full - rh - 40, Math.min(38, rh * .46), club(x.name))}</div></div><div class="val" style="width:${px(wv)}">${fit("num2", wv, Math.min(62, rh * .8), esc(x.value))}</div></div>`))).join("");
    } },
  rank:{ size:(b)=>b.items.length * 72,
    async draw(b, w, h){
      const n = b.items.length, rh = (h - (n - 1) * 8) / n, wv = Math.min(200, w * .26);
      return (await Promise.all(b.items.map(async (x, i)=>{ const inner = w - rh - wv - rh - 40, note = x.note && x.note !== x.value; return `<div class="rank ${x.main ? "white" : ""}" style="height:${px(rh)}"><span class="num2 pos" style="width:${px(rh)};font-size:${px(rh * .56)}">${i + 1}</span>${await mark(x.name, rh * .74)}<div class="who">${fit("h", inner, Math.min(38, rh * (note ? .38 : .46)), club(x.name))}${note ? fit("nt", inner, Math.min(22, rh * .26), esc(x.note)) : ""}</div>${fit("num2 pt", wv, Math.min(60, rh * .68), esc(x.value))}</div>`; }))).join("");
    } },
  list:{ size:(b, w)=>b.items.length * (w > 700 ? 92 : 122),
    draw(b, w, h){
      const n = b.items.length, rh = (h - (n - 1) * 10) / n, num = n > 1;
      return b.items.map((x, i)=>`<div class="item ${x.main ? "white" : ""}" style="height:${px(rh)}">${num ? `<i class="num2" style="font-size:${px(Math.min(50, rh * .5))}">${i + 1}</i>` : ""}${box("", w - (num ? 118 : 52), rh - 20, Math.min(38, rh * .38), esc(x.name))}</div>`).join("");
    } },
  versus:{ size:(b)=>96 + b.items.length * 74,
    async draw(b, w, h){
      const n = b.items.length, hh = Math.min(120, h * .3), rh = (h - hh - n * 10) / n, side = w * .3;
      const best = (x)=>{ const l = number(x.value), r = number(x.note); return l === r ? 0 : l > r ? 1 : 2; };
      return `<div class="vs" style="height:${px(hh)}">${await mark(b.left, hh * .84)}${fit("oswald", w / 2 - hh - 60, hh * .5, club(b.left))}<em class="oswald" style="font-size:${px(hh * .34)}">VS</em>${fit("oswald", w / 2 - hh - 60, hh * .5, club(b.right))}${await mark(b.right, hh * .84)}</div>`
        + b.items.map(x=>{ const k = best(x); return `<div class="duel" style="height:${px(rh)}"><span class="pt2 ${k === 1 ? "white" : ""}" style="width:${px(side)}">${fit("num2", side - 24, Math.min(76, rh * .72), esc(x.value))}</span>${fit("h", w - 2 * side - 30, Math.min(30, rh * .34), up(x.name))}<span class="pt2 ${k === 2 ? "white" : ""}" style="width:${px(side)}">${fit("num2", side - 24, Math.min(76, rh * .72), esc(x.note))}</span></div>`; }).join("");
    } },
  big:{ size:()=>250,
    draw(b, w, h){
      const [x] = b.items, wide = w > 700 && x.name;
      return `<div class="huge ${wide ? "row" : ""} ${b.light ? "white" : ""}" style="height:${px(h)}">${fit("num2 " + (b.light ? "" : "p"), wide ? w * .46 : w - 60, Math.min(260, h * (wide ? .8 : .6)), esc(x.value))}${x.name ? box("h", wide ? w * .42 : w - 70, wide ? h - 50 : h * .26, wide ? 46 : 34, up(x.name)) : ""}</div>`;
    } }
};
const natural = (b, w)=>BLOCK[b.kind].size(b, w) + (b.head ? HEAD : 0);
async function place(b, x, y, w, h){
  const top = b.head ? HEAD : 0;
  return `<section class="abs b-${b.kind}" style="left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)}">${b.head ? `<h3>${fit("", w - 20, 26, up(b.head))}</h3>` : ""}<div class="body" style="height:${px(h - top)}">${await BLOCK[b.kind].draw(b, w, h - top)}</div></section>`;
}
// Дві половинки поруч стають в один ряд, решта на всю ширину
function rowsOf(blocks, w){
  const rows = [];
  for(const b of blocks){
    const last = rows.at(-1);
    if(w > 700 && b.half && last?.length === 1 && last[0].half) last.push(b); else rows.push([b]);
  }
  return rows.map(r=>({ r, w:(w - (r.length - 1) * 20) / r.length })).map(({ r, w })=>({ r, w, nat:Math.max(...r.map(b=>natural(b, w))) }));
}

/* ---------- ГЕРОЙ ---------- */
const SPOT = { 1:[[50, 1.62, 5]], 2:[[29, 1.56, 4], [71, 1.56, 4]], 3:[[50, 1.64, 5], [22, 1.5, 4], [78, 1.5, 4]], 4:[[36, 1.56, 5], [64, 1.56, 5], [13, 1.4, 4], [87, 1.4, 4]], 5:[[50, 1.68, 5], [29, 1.5, 4], [71, 1.5, 4], [9.5, 1.38, 3], [90.5, 1.38, 3]] };
async function heroOf({ kind, names, place:at }, y, w, h, x){
  const frame = (html)=>`<div class="abs cell hero" style="left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)}">${html}</div>`, s = Math.min(w, h);
  const logo = (n, left, size)=>`<img class="crest" style="left:${left}%;width:${px(size)};height:${px(size)};margin:${px(-size / 2)}" src="${A.getLogo(n)}">`;
  if(kind === "map") return frame(`<img class="photo" style="inset:0;width:100%;height:100%" src="${await A.getMap(names[0])}"><span class="oswald name" style="font-size:${px(Math.min(90, s * .24))}">${up(names[0])}</span>`);
  if(kind === "logos") return frame(names.map((n, i)=>at === "top" ? logo(n, (i + .5) / names.length * 100, Math.min(h * .72, w / names.length * .7)) : `<img class="crest" style="left:50%;top:${(i + .5) / names.length * 100}%;width:${px(Math.min(w * .7, h / names.length * .7))};height:${px(Math.min(w * .7, h / names.length * .7))};transform:translate(-50%,-50%)" src="${A.getLogo(n)}">`).join(""));
  const team = kind === "team" ? names[0] : "", all = team ? await A.teamPlayers(team) || [] : await Promise.all(names.map(n=>A.findPlayer(n)));
  const side = at !== "top", list = side && !team ? all.slice(0, 2) : side ? all.slice(0, 3) : all;
  const shots = (await Promise.all(list.map(async p=>({ p, src:await A.playerPhoto(p) })))).filter(x=>x.src), back = team || list.every(p=>p.team === list[0].team) && list[0]?.team;
  // портретів немає: замість порожньої рамки логотип
  if(!shots.length){ const l = back && A.hasLogo(back) ? back : ""; return frame(l ? logo(l, 50, s * .7) : `<span class="oswald name" style="font-size:${px(s * .2)}">${up(names[0])}</span>`); }
  const spots = SPOT[shots.length], tall = side ? Math.min(h * 1.25, w * 2.5) : h;
  return frame(`${back && A.hasLogo(back) ? `<img class="emblem" style="left:50%;top:50%;width:${px(s * .94)};height:${px(s * .94)};transform:translate(-50%,-50%)" src="${A.getLogo(back)}">` : ""}${shots.map(({ src }, i)=>{ const [l, k, z] = spots[i], size = tall * (side ? k / 1.62 : k), up_ = z === 5 ? -28 : z === 4 ? -6 : 14; return `<img class="cut" style="left:${l}%;top:${px(side ? Math.max(24, h - size * .86) : up_)};height:${px(size)};z-index:${z}" src="${src}">`; }).join("")}${!team && shots.length > 1 && !side ? shots.map(({ p }, i)=>`<b class="tagname" style="left:${spots[i][0]}%">${up(p.name)}</b>`).join("") : ""}`);
}

/* ---------- КАРТКА ---------- */
const BOTTOM = 976;                                      // нижче посилання й місце для лого партнерів
async function build(line){
  const s = await clean(line), long = strip(s.title).length > 24, X = 60, W = 960;
  const top = (long ? 40 + 172 : 40 + 110) + (s.sub ? 64 : 22), avail = BOTTOM - top, side = s.hero.kind !== "none" && s.hero.place !== "top" && s.blocks.length > 0;
  const hw = side ? 400 : 0, bw = W - (side ? hw + 20 : 0), bx = side && s.hero.place === "left" ? X + hw + 20 : X;
  let rows = rowsOf(s.blocks, bw), above = s.hero.kind !== "none" && !side;
  const need = ()=>rows.reduce((n, r)=>n + r.nat, 0) + (rows.length - 1) * GAP;
  // не вміщується: спершу прибираємо героя, потім останній блок
  if(above && need() * .8 > avail - 250 - GAP) above = false;
  while(rows.length > 1 && need() * .66 > avail) rows = rows.slice(0, -1);
  const gaps = (rows.length - 1) * GAP, sum = need() - gaps;
  const heroH = above ? Math.max(240, Math.min(500, avail - GAP - gaps - sum)) : 0, room = avail - (above ? heroH + GAP : 0) - gaps, k = Math.min(room / sum, side ? 2.6 : 1.9), used = sum * k + gaps;
  let y = top + (above ? heroH + GAP : (avail - used) / 2);
  const parts = [], team = s.hero.kind === "team" && !long && A.norm(s.title.match(/\*([^*]+)\*$/)?.[1] || "") === A.norm(s.hero.names[0]);
  const head = team ? `<span class="w">${esc(strip(s.title.replace(/\*[^*]+\*$/, "")))} </span><img src="${A.getLogo(s.hero.names[0])}"><span class="p"> ${club(s.hero.names[0])}</span>` : twoTone(s.title);
  if(above) parts.push(await heroOf(s.hero, top, W, heroH, X));
  if(side) parts.push(await heroOf(s.hero, top, hw, avail, s.hero.place === "left" ? X : X + W - hw));
  for(const { r, w, nat } of rows){
    for(const [i, b] of r.entries()) parts.push(await place(b, bx + i * (w + 20), y, w, nat * k));
    y += nat * k + GAP;
  }
  return { SCENE:s.scene === "dark" ? "calm" : "scene", PARTS:parts.join("\n"), TITLE:long ? `<div class="head2 oswald title fitbox" data-h="172" style="font-size:78px">${twoTone(s.title)}</div>` : `<div class="head2 oswald title fit" data-w="960" style="font-size:100px">${head}</div>`, SUBTITLE:s.sub ? `<div class="head2 sub fit" data-w="960" style="top:${long ? 216 : 160}px">${up(s.sub)}</div>` : "" };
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
const FIRST = { about:"Підсумки команди за рік: зіграні мапи, перемоги, поразки, вінрейт, K/D, рейтинг", spec:{ title:"Статистика *FURIA*", sub:"за 2026 рік", scene:"bright", hero:{ kind:"team", names:["FURIA"], place:"top" }, blocks:[{ kind:"tiles", half:false, light:false, head:"", left:"", right:"", items:[["мап зіграно", "246"], ["перемог", "145"], ["поразка", "101"], ["вінрейт", "59%"], ["загальне K/D", "1.06"], ["рейтинг 3.0", "1.07"]].map(([name, value])=>({ name, value, note:"", main:false })) }] } };
const examples = (list)=>[FIRST, ...list.slice(-SHOW)].map(({ about, spec, wishes })=>({ about, card:spec, ...(wishes && { wishes }) }));

module.exports = { clean, invented, build, remember, examples, SpecError, KINDS, HEROES, PLACES, LIMIT };
