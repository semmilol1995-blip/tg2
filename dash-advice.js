// Поради: лише висновки, які випливають з ваших чисел і чисел ніші. Мало даних означає, що поради немає.
const { median, summary, DAY } = require("./dash-sources");
const NAME = { telegram:"Telegram", youtube:"YouTube", tiktok:"TikTok", twitch:"Twitch" };
const num = (n)=>Math.round(n).toLocaleString("uk-UA");
const times = (n)=>n.toFixed(1).replace(".", ",");
const hour = (t)=>+new Date(t).toLocaleString("en-GB", { hour:"2-digit", hourCycle:"h23", timeZone:"Europe/Kyiv" });
const STOP = new Set("counter strike counterstrike cs cs2 csgo кс кс2 video відео shorts short україна українською український the and for with this that from vs його який яка які що щоб для про від або але при так все вже коли після ще має буде цей ця the you how what when who why are was not all new best".split(" "));

// Дописи, яким уже є доба: у свіжих перегляди ще ростуть
const ripe = (p)=>(p.posts || []).filter(x=>!x.forwarded && Date.now() - x.date > DAY && Date.now() - x.date < 90 * DAY);

function topics(videos){
  const base = median(videos.map(v=>v.views)), map = new Map();
  for(const v of videos) for(const w of new Set(v.title.toLowerCase().match(/[\p{L}\d]{3,}/gu) || []))
    if(!STOP.has(w) && !/^\d+$/.test(w)) (map.get(w) || map.set(w, []).get(w)).push(v);
  return !base ? [] : [...map].filter(([, l])=>new Set(l.map(v=>v.channel)).size >= 3)
    .map(([word, l])=>({ word, count:l.length, median:median(l.map(v=>v.views)), ratio:median(l.map(v=>v.views)) / base }))
    .filter(t=>t.ratio >= 1.3).sort((a, b)=>b.ratio - a.ratio).slice(0, 8);
}

function advice(platforms, niche){
  const out = [];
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
    const rivals = (niche?.channels || []).filter(c=>c.platform === key && c.perWeek), mine = summary(posts);
    if(rivals.length >= 2){
      const r = median(rivals.map(c=>c.perWeek));
      if(mine.perWeek < r * .6) out.push({ platform:key, weight:1.5, title:"Публікуйте частіше",
        why:`У вас ${times(mine.perWeek)} дописів на тиждень, у каналів зі списку ${times(r)}.` });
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
