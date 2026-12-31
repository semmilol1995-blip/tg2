// Читає першоджерело: повну статтю або допис, на який посилається новина. Одна сторінка на новину, без обходу захисту сайтів
const axios = require("axios");
const dns = require("dns");
const net = require("net");
const http = require("http");
const https = require("https");
const { UA } = require("./news-sources");

const MAX = 14000, SHORT = 250;
// Ці сторінки без входу чи скриптів тексту не дають
const CLOSED = /(^|\.)(x|twitter|youtube|youtu|instagram|tiktok|twitch|facebook|reddit|discord|steamcommunity)\.(com|be|tv|gg)$/;
// Правила цих сайтів забороняють автоматичний збір сторінок: самі їх не відкриваємо, лише одну статтю, коли власник натисне «Прочитати джерело» або «Створити відео»
const RSS_ONLY = /(^|\.)(hltv\.org|dust2\.us)$/;

// Адреси з чужих дописів не мають вести всередину нашої мережі
const inner = (ip)=>net.isIPv6(ip) ? !/^[23]/i.test(ip) : /^(0|10|127|169\.254|192\.168|192\.0\.0|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|198\.1[89]|22[4-9]|2[3-5]\d)\./.test(ip);
const lookup = (host, opt, cb)=>dns.lookup(host, { ...opt, all:true }, (e, list)=>{
  const bad = !e && list.some(x=>inner(x.address));
  if(e || bad) return cb(e || new Error("внутрішня адреса"));
  if(opt.all) cb(null, list); else cb(null, list[0].address, list[0].family);
});
const agents = { httpAgent:new http.Agent({ lookup }), httpsAgent:new https.Agent({ lookup }) };
const allowed = (u)=>/^https?:$/.test(u.protocol) && !u.port && !u.username && !net.isIP(u.hostname.replace(/^\[|\]$/g, "")) && u.hostname.includes(".");

const decode = (s)=>s.replace(/&#x([\da-f]+);/gi, (m, n)=>String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (m, n)=>String.fromCodePoint(+n))
  .replace(/&nbsp;/g, " ").replace(/&[lr]squo;|&apos;/g, "'").replace(/&[lr]dquo;|&quot;/g, '"').replace(/&[mn]dash;/g, "—").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const clean = (s)=>decode(s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/[ \t\u2060]+/g, " ").trim();

// Текст статті без меню й реклами: абзаци, підзаголовки, цитати й рядки таблиць
function article(html){
  const page = html.replace(/<!--[^]*?-->/g, "").replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)\b[^]*?<\/\1>/gi, "");
  const main = [...page.matchAll(/<article\b[^]*?<\/article>/gi)].map(m=>m[0]).sort((a, b)=>b.length - a.length)[0], pick = (x)=>[...x.matchAll(/<(p|h[1-4]|li|blockquote|tr)\b[^>]*>([^]*?)<\/\1>/gi)]
    .map(([, tag, s])=>[tag.toLowerCase(), clean(tag.toLowerCase() === "tr" ? s.replace(/<\/t[dh]>/gi, " | ") : s).replace(/\s*\n\s*/g, " ")]).filter(([tag, s])=>s && (tag !== "li" || s.length > 40)).map(([, s])=>s);
  const from = main && pick(main).join("\n").length > SHORT ? pick(main) : pick(page);
  return [...new Set(from)].join("\n");
}

const post = (url)=>url.match(/^https?:\/\/t\.me\/(?:s\/)?([A-Za-z]\w{3,31})\/(\d+)/);
const readable = (url)=>{ try{ const u = new URL(url), host = u.hostname.toLowerCase(); return allowed(u) && !CLOSED.test(host) && (!/(^|\.)t\.me$/.test(host) || !!post(url)); }catch(e){ return false; } };
const rssOnly = (url)=>{ try{ return RSS_ONLY.test(new URL(url).hostname.toLowerCase()); }catch(e){ return false; } };

// Повертає текст або порожній рядок, якщо сторінка його не дала
async function read(url, asked){
  if(!readable(url)) return "";
  const t = post(url), { data, headers } = await axios.get(t ? `https://t.me/${t[1]}/${t[2]}?embed=1&mode=tme` : url, { headers:{ ...UA, Accept:"text/html" }, ...agents, proxy:false, timeout:15000, maxRedirects:4, maxContentLength:4e6, responseType:"text",
    beforeRedirect:(o)=>{ const u = new URL(o.href || `${o.protocol}//${o.hostname}${o.path}`); if(!allowed(u) || rssOnly(u.href) && !asked) throw new Error("переадресацію не відкриваємо"); } });
  if(!/html/.test(headers["content-type"] || "")) return "";
  const text = t ? clean((String(data).match(/tgme_widget_message_text js-message_text"[^>]*>([^]*?)<\/div>/) || [])[1] || "") : article(String(data));
  return text.length < (t ? 25 : SHORT) ? "" : text.slice(0, MAX);
}
// Перше посилання новини, яке вдалося прочитати: { url, text } або null. Стаття з RSS це сам item.url
// asked: власник сам натиснув кнопку, тоді відкриваємо й сайти, які без нього не чіпаємо, а про невдачу кажемо
async function source(item, asked){
  if(!asked && !item.telegram && (item.body || "").length > 1500) return null;      // повний текст уже маємо, як у Steam
  const urls = [...(item.telegram ? [] : [item.url]), ...(item.links || []).map(l=>l.url)].filter((u, i, a)=>u && a.indexOf(u) === i && readable(u) && (asked || !rssOnly(u))).sort((a, b)=>asked ? rssOnly(b) - rssOnly(a) : 0).slice(0, asked ? 1 : 2);
  let why = "сторінка не дала тексту";
  for(const url of urls) try{
    const text = await read(url, asked);
    if(text) return { url, text };
    console.log("READ: порожньо", new URL(url).hostname);
  }catch(e){ why = String(e.response?.status || e.message); console.log("READ:", new URL(url).hostname, why); }
  if(asked) throw new Error(`Не вдалося прочитати джерело (${why}). Відкрийте статтю самі й вставте її текст у нову новину`);
  return null;
}
// Чи є в новини сторінка, яку бот відкриє лише за кнопкою
const waits = (item)=>[item.telegram ? "" : item.url, ...(item.links || []).map(l=>l.url)].some(u=>u && readable(u) && rssOnly(u));
module.exports = { source, waits, read, article, readable, rssOnly, inner };
