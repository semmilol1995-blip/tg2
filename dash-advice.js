// Поради: лише висновки, які випливають з ваших чисел і чисел ніші. Мало даних означає, що поради немає.
const { median, summary, kyivHour:hour, kyivDay, STOP, DAY } = require("./dash-sources");
const NAME = { telegram:"Telegram", youtube:"YouTube", tiktok:"TikTok", twitch:"Twitch" };
const num = (n)=>Math.round(n).toLocaleString("uk-UA");
const times = (n)=>n.toFixed(1).replace(".", ",");

// Дописи, яким уже є доба: у свіжих перегляди ще ростуть
const ripe = (p, days = 90)=>(p.posts || []).filter(x=>!x.forwarded && Date.now() - x.date > DAY && Date.now() - x.date < days * DAY);

function topics(videos){
  const base = median(videos.map(v=>v.views)), map = new Map();
  for(const v of videos) for(const w of new Set(v.title.toLowerCase().match(/[\p{L}\d]{3,}/gu) || []))
    if(!STOP.has(w) && !/^\d+$/.test(w)) (map.get(w) || map.set(w, []).get(w)).push(v);
  return !base ? [] : [...map].filter(([, l])=>new Set(l.map(v=>v.channel)).size >= 3)
    .map(([word, l])=>({ word, count:l.length, median:median(l.map(v=>v.views)), ratio:median(l.map(v=>v.views)) / base }))
    .filter(t=>t.ratio >= 1.3).sort((a, b)=>b.ratio - a.ratio).slice(0, 8);
}

const MONTH = ["січні", "лютому", "березні", "квітні", "травні", "червні", "липні", "серпні", "вересні", "жовтні", "листопаді", "грудні"];
const plural = (n, a, b, c)=>n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c;
const posted = (n)=>`${num(n)} ${plural(n, "допис", "дописи", "дописів")}`;

// Порівняння з Telegram-каналами, які додано в «Мої конкуренти»
function telegramAdvice(p, niche){
  const out = [], add = (weight, title, why, url)=>out.push({ platform:"telegram", weight, title, why, url });
  const own = (p.posts || []).filter(x=>!x.forwarded), tg = niche?.tg;
  if(!own.length) return out;
  const quiet = Math.floor((Date.now() - own[0].date) / DAY);
  if(quiet >= 5) add(5, "Поверніться в канал сьогодні", `Останній власний допис був ${num(quiet)} ${plural(quiet, "день", "дні", "днів")} тому.`);

  const months = new Map();
  for(const x of ripe({ posts:own }, 400)){ const m = kyivDay(x.date).slice(0, 7); (months.get(m) || months.set(m, []).get(m)).push(x.views); }
  const peak = [...months].filter(([m])=>m !== kyivDay(Date.now()).slice(0, 7)).sort((a, b)=>b[1].length - a[1].length)[0], last = own.filter(x=>Date.now() - x.date < 30 * DAY);
  if(peak && peak[1].length >= 20 && last.length >= 4 && last.length * 2.5 < peak[1].length){
    const a = median(peak[1]), b = median(last.map(x=>x.views));
    if(a > b) add(4, "Поверніть темп, який уже був", `У ${MONTH[+peak[0].slice(5) - 1]} у вас ${posted(peak[1].length)}, звичайний мав переглядів: ${num(a)}. За останні 30 днів ${posted(last.length)}, звичайний має ${num(b)}. Частина різниці може бути від того, що старі дописи довше збирали перегляди.`);
  }
  if(!tg?.posts) return out;
  const from = `Порівняно ${posted(tg.posts)} конкурентів.`;
  const kind = tg.kinds[0], mine = own.slice(0, 30);
  if(kind?.ratio >= 1.15 && tg.kinds.length > 1 && mine.filter(x=>x.kind === kind.key).length < mine.length / 2)
    add(kind.ratio + 1, `Робіть більше дописів у форматі «${kind.key}»`, `У конкурентів вони набирають у ${times(kind.ratio)} раза більше за звичайний допис. ${from}`, kind.best.url);
  const slot = tg.hours[0];
  if(slot?.ratio >= 1.15) add(slot.ratio, `Спробуйте публікувати о ${slot.key}:00–${slot.key + 3}:00`, `У цей час дописи конкурентів набирають у ${times(slot.ratio)} раза більше за звичайні. Таких дописів ${num(slot.n)}. ${from}`);
  const word = tg.words[0];
  if(word) add(word.ratio + .8, `Візьміть тему «${word.key}»`, `${posted(word.n)} конкурентів з цим словом типово набирають у ${times(word.ratio)} раза більше за звичайні. Найсильніший: «${word.best.title}», ${num(word.best.views)} переглядів.`, word.best.url);
  for(const h of tg.hits.slice(0, 1)) add(h.ratio, "Розберіть сильний допис конкурента й зробіть свою версію", `${h.channel}: «${h.title}». ${num(h.views)} переглядів, у ${times(h.ratio)} раза більше за звичайний допис цього каналу.`, h.url);
  const rivals = (niche.channels || []).filter(c=>c.platform === "telegram" && c.followers && c.median), r = median(rivals.map(c=>c.median / c.followers * 1000)) / 1000;
  // той самий період, що й у конкурентів: старі дописи завжди мають більше переглядів
  const same = ripe({ posts:own }, niche.days || 30), me = p.followers ? median(same.map(x=>x.views)) / p.followers : 0;
  if(same.length >= 4 && me && r){
    const why = `Типовий допис бачать ${num(me * 100)}% ваших підписників, у конкурентів ${num(r * 100)}%.`;
    if(me > r * 1.25) add(2.5, "Залучайте нових людей: наявні вас читають", why + " Ставте посилання на канал в описі TikTok і Twitch та нагадуйте про нього в ефірі.");
    else if(me < r * .75) add(2.5, "Спершу розбудіть наявних підписників", why + " Допоможуть опитування й короткі думки одразу після матчу.");
  }
  return out;
}

function advice(platforms, niche){
  const out = platforms.telegram ? telegramAdvice(platforms.telegram, niche) : [];
  for(const [key, p] of Object.entries(platforms)){
    const posts = ripe(p), name = NAME[key];
    if(posts.length < 8 || key === "twitch") continue;
    const base = median(posts.map(x=>x.views));
    if(!base) continue;

    const slots = new Map();
    for(const x of posts){ const h = Math.floor(hour(x.date) / 3) * 3; (slots.get(h) || slots.set(h, []).get(h)).push(x.views); }
    const best = [...slots].filter(([, v])=>v.length >= 4).map(([h, v])=>({ h, n:v.length, m:median(v) })).sort((a, b)=>b.m - a.m)[0];
    if(best && slots.size > 1 && best.m >= base * 1.2) out.push({ platform:key, weight:best.m / base, title:`Публікуйте о ${best.h}:00–${best.h + 3}:00`,
      why:`У цей час ваші дописи типово мають ${num(best.m)} переглядів проти ${num(base)} загалом. Враховано дописів: ${best.n}.` });

    const top = [...posts].sort((a, b)=>b.views - a.views)[0];
    if(top.views >= base * 2) out.push({ platform:key, weight:Math.min(3, top.views / base), title:"Зробіть продовження найсильнішої теми", url:top.url,
      why:`«${top.title}» має ${num(top.views)} переглядів. Це у ${times(top.views / base)} раза більше за ваш звичайний допис.` });

    const now = posts.filter(x=>Date.now() - x.date < 15 * DAY), prev = posts.filter(x=>{ const a = Date.now() - x.date; return a >= 15 * DAY && a < 29 * DAY; });
    if(now.length >= 4 && prev.length >= 4){
      const a = median(now.map(x=>x.views)), b = median(prev.map(x=>x.views));
      if(a < b * .8) out.push({ platform:key, weight:2, title:"Перегляди просіли, поверніть формат, що працював",
        why:`За останні два тижні звичайний допис мав ${num(a)} переглядів, за попередні два тижні ${num(b)}.` });
    }
    const rivals = (niche?.channels || []).filter(c=>c.platform === key && c.perWeek), from = Date.now() - (niche?.days || 30) * DAY, mine = summary((p.posts || []).filter(x=>!x.forwarded && x.date > from), from);
    if(rivals.length){
      const r = median(rivals.map(c=>c.perWeek));
      if(mine.perWeek < r * .6) out.push({ platform:key, weight:1.5, title:"Публікуйте частіше",
        why:`Дописів на тиждень у вас ${times(mine.perWeek)}, у каналів зі списку ${times(r)}.` });
    }
  }
  const vids = (niche?.youtube || []).filter(v=>v.views);
  if(vids.length >= 12){
    const s = vids.filter(v=>v.sec <= 180), l = vids.filter(v=>v.sec > 180);
    if(s.length >= 5 && l.length >= 5){
      const a = median(s.map(v=>v.views)), b = median(l.map(v=>v.views)), short = a > b;
      if(Math.max(a, b) >= Math.min(a, b) * 1.4) out.push({ platform:"youtube", weight:1.8, title:short ? "Ставте на короткі відео" : "Ставте на довгі відео",
        why:`Серед найпопулярніших відео ніші ролики до 3 хвилин типово мають ${num(a)} переглядів, довші ${num(b)}.` });
    }
    const t = topics(vids)[0];
    if(t) out.push({ platform:"youtube", weight:t.ratio, title:`Візьміть тему «${t.word}»`,
      why:`${t.count} популярних відео різних каналів з цим словом типово мають ${num(t.median)} переглядів, у ${times(t.ratio)} раза більше за нішу.` });
  }
  return out.sort((a, b)=>b.weight - a.weight).slice(0, 12);
}
module.exports = { advice, topics };
