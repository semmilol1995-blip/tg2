// Джерела новин: Steam, RSS сайтів HLTV і dust2.us, публічні Telegram-канали.
// HLTV і dust2.us читаємо лише через їхній RSS: автоматичний збір сторінок правила HLTV забороняють.
const axios = require("axios");
const S = require("./dash-sources");

const UA = { "User-Agent":"cs2-news-bot/2.1" };

const decode = (s)=>String(s || "")
  .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")
  .replace(/&#x([\da-f]+);/gi, (m, n)=>String.fromCodePoint(parseInt(n, 16)))
  .replace(/&#(\d+);/g, (m, n)=>String.fromCodePoint(+n))
  .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

const plain = (s)=>decode(s).replace(/<[^>]+>/g, " ").replace(/\[\/?[a-z*][^\]]*\]/gi, " ")
  .replace(/\{STEAM_CLAN_IMAGE\}\S*/g, " ").replace(/https?:\/\/\S+/g, " ").replace(/\s+/g, " ").trim();

const web = (u)=>/^https:\/\//.test(u || "") ? u : "";

function parseRss(xml, source){
  return [...String(xml).matchAll(/<item[\s>][\s\S]*?<\/item>/g)].map(([x])=>{
    const tag = (t)=>(x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1] || "";
    const link = decode(tag("link")).trim(), body = tag("description");
    const img = (x.match(/<(?:media:content|media:thumbnail|enclosure)[^>]*\surl="([^"]+)"/) || decode(body).match(/<img[^>]*\ssrc="([^"]+)"/) || [])[1];
    return {
      id:decode(tag("guid")).trim() || link, source, url:link,
      title:plain(tag("title")), body:plain(body).slice(0, 3000), image:web(decode(img)),
      date:Date.parse(decode(tag("pubDate"))) || 0
    };
  }).filter(i=>i.id && i.title && /^https?:\/\//.test(i.url));
}

function parseSteam(data){
  return (data?.appnews?.newsitems || []).map(n=>{
    const pic = String(n.contents).match(/\{STEAM_CLAN_IMAGE\}(\/[\w\/.-]+\.(?:png|jpe?g))/i);
    return {
      id:"steam:" + n.gid, source:"Counter-Strike 2", url:n.url, title:plain(n.title),
      body:plain(n.contents).slice(0, 3000), date:n.date * 1000,
      image:pic ? "https://clan.akamai.steamstatic.com/images" + pic[1] : ""
    };
  });
}

// Посилання, які канал поставив у допис: серед них буває першоджерело. Посилання на самого себе й хештеги пропускаємо
function linksOf(html, name){
  const from = html.match(/<a class="tgme_widget_message_forwarded_from_name"[^>]*href="([^"]+)"/), body = (html.match(/tgme_widget_message_text js-message_text"[^>]*>([\s\S]*?)<\/div>/) || [])[1] || "";
  const found = [...(from ? [["", from[1], "переслано звідси"]] : []), ...body.matchAll(/<a\s[^>]*?href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)], out = new Map();
  for(const [, href, word] of found){
    const url = decode(href).trim(), own = new RegExp(`^https?://t\\.me/(s/)?${name}(?![\\w])`, "i").test(url);
    if(!/^https?:\/\/[^\s()"<>]{4,400}$/.test(url) || own || out.has(url)) continue;
    out.set(url, { url, text:decode(word.replace(/<[^>]+>/g, "")).trim().slice(0, 80) });
  }
  return [...out.values()].slice(0, 12);
}

// Сторінка t.me/s/канал -> дописи з текстом; рядки зберігаємо, бо це абзаци
function parseTelegram(html, name){
  const title = plain((html.match(/tgme_channel_info_header_title[^>]*>([\s\S]*?)<\/div>/) || [])[1]) || name;
  return html.split(/(?=<div class="tgme_widget_message_wrap)/).slice(1).map(x=>{
    const id = (x.match(/data-post="[^"\/]+\/(\d+)"/) || [])[1];
    const date = Date.parse((x.match(/<time[^>]*datetime="([^"]+)"[^>]*class="time"/) || x.match(/datetime="([^"]+)"/) || [])[1]);
    const raw = (x.match(/tgme_widget_message_text js-message_text"[^>]*>([\s\S]*?)<\/div>/) || [])[1] || "";
    const text = decode(raw.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();
    const img = (x.match(/tgme_widget_message_(?:photo_wrap|video_thumb)[^>]*background-image:url\('([^']+)'\)/) || [])[1];
    const seen = (x.match(/tgme_widget_message_views">([\d.]+)([KM]?)</) || []), views = Math.round((+seen[1] || 0) * ({ K:1e3, M:1e6 }[seen[2]] || 1));
    return { id:`tg:${name}/${id}`, views, telegram:true, source:title, url:`https://t.me/${name}/${id}`, date,
      title:(text.split("\n").find(l=>l.trim()) || "").trim().slice(0, 140), body:text.slice(0, 3000), image:web(decode(img)), links:linksOf(x, name), ok:!!(id && date) };
  }).filter(p=>p.ok && p.body.length > 25).map(({ ok, ...p })=>p);
}

const rss = async (url, name)=>parseRss((await axios.get(url, { headers:UA, timeout:20000, responseType:"text" })).data, name);
const SITES = {
  steam:["Steam", async ()=>parseSteam((await axios.get("https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/", {
    params:{ appid:730, count:10, maxlength:0, feeds:"steam_community_announcements" }, headers:UA, timeout:20000
  })).data)],
  hltv:["HLTV", ()=>rss("https://www.hltv.org/rss/news", "HLTV")],
  dust2:["dust2.us", ()=>rss("https://www.dust2.us/rss", "dust2.us")]
};

// { steam, hltv, dust2, telegram:[канали] } -> [назва для стану, функція, чи це Telegram]
const sources = (on)=>[
  ...Object.entries(SITES).filter(([k])=>on[k]).map(([, [name, get]])=>({ name, get })),
  ...(on.telegram || []).map(ch=>({ name:"tg:" + ch, telegram:true, get:async ()=>parseTelegram(await S.http("https://t.me/s/" + encodeURIComponent(ch)), ch) }))
];

// Дописи каналу, починаючи з дня since; на сторінці їх близько двадцяти
async function channel(name, since, pages = 5){
  const all = new Map();
  for(let i = 0, before = ""; i < pages; i++){
    const html = await S.http(`https://t.me/s/${encodeURIComponent(name)}${before ? "?before=" + before : ""}`), ids = [...html.matchAll(/data-post="[^"\/]+\/(\d+)"/g)].map(m=>+m[1]);
    if(!ids.length) break;
    const posts = parseTelegram(html, name), dates = [...html.matchAll(/datetime="([^"]+)"/g)].map(m=>Date.parse(m[1])).filter(Boolean);
    posts.forEach(p=>all.set(p.id, p));
    before = Math.min(...ids);
    if(before <= 1 || Math.min(...dates) < since) break;
  }
  return [...all.values()].sort((a, b)=>a.date - b.date);
}

module.exports = { channel, sources, UA, parseRss, parseSteam, parseTelegram };
