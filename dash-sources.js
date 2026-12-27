// Збір статистики: Telegram, YouTube, TikTok, Twitch і ніша конкурентів.
// Кожна функція або повертає перевірені дані, або кидає помилку. Вигаданих чисел тут немає.
const env = process.env;
const UA = { "User-Agent":"zbr4-cast-dashboard/1.0" };
const CS_GAME = "32399";          // Counter-Strike на Twitch
const DAY = 864e5;
const TWITCH_LOGIN = (env.TWITCH_LOGIN || "zbr4_ua").toLowerCase();

async function http(url, opt = {}){
  const r = await fetch(url, { ...opt, headers:{ ...UA, ...opt.headers }, signal:opt.signal || AbortSignal.timeout(opt.timeout || 25000) });
  const text = await r.text();
  let data = text;
  if((r.headers.get("content-type") || "").includes("json")) try{ data = JSON.parse(text); }catch(e){}
  if(!r.ok){
    const m = data?.error?.message || data?.error_description || data?.message || (typeof data?.error === "string" ? data.error : "");
    const e = new Error(`${new URL(url).hostname}: ${r.status}${m ? " " + String(m).replace(/<[^>]+>/g, "").slice(0, 160) : ""}`);
    e.status = r.status;
    throw e;
  }
  return data;
}
const form = (o)=>({ method:"POST", headers:{ "Content-Type":"application/x-www-form-urlencoded" }, body:new URLSearchParams(o) });
const q = (o)=>new URLSearchParams(Object.entries(o).filter(([, v])=>v !== undefined && v !== "")).toString();

/* ---------- TELEGRAM ---------- */
const unhtml = (s)=>String(s || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")
  .replace(/&#(\d+);/g, (m, n)=>String.fromCodePoint(+n)).replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
function short(s){                // "1.65K" -> 1650
  const m = String(s || "").replace(/\s/g, "").match(/^([\d.]+)([KM]?)$/i);
  return m ? Math.round(m[1] * ({ K:1e3, M:1e6 }[m[2].toUpperCase()] || 1)) : 0;
}
function parseTg(html, name){
  const subs = (html.match(/counter_value">([^<]+)<\/span>\s*<span class="counter_type">subscriber/) || [])[1];
  const title = unhtml((html.match(/tgme_channel_info_header_title[^>]*>([\s\S]*?)<\/div>/) || [])[1]);
  const posts = html.split(/(?=<div class="tgme_widget_message_wrap)/).slice(1).map(x=>{
    const id = (x.match(/data-post="[^"\/]+\/(\d+)"/) || [])[1];
    const date = Date.parse((x.match(/<time[^>]*datetime="([^"]+)"[^>]*class="time"/) || x.match(/datetime="([^"]+)"/) || [])[1]);
    const text = unhtml((x.match(/tgme_widget_message_text js-message_text"[^>]*>([\s\S]*?)<\/div>/) || [])[1]);
    const kind = /message_video/.test(x) ? "відео" : /message_photo/.test(x) ? "фото" : /message_poll/.test(x) ? "опитування" : "текст";
    return id && date && { id, date, title:(text.split("\n").find(l=>l && !/^https?:\S+$/.test(l)) || (text && "Посилання: " + text.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]) || `Пост: ${kind}`).slice(0, 140), kind, len:text.length,
      views:short((x.match(/message_views">([^<]+)</) || [])[1]), forwarded:/message_forwarded_from/.test(x), url:`https://t.me/${name}/${id}` };
  }).filter(Boolean);
  return { title, subs:short(subs), posts };
}
async function telegramChannel(name, pages = 1, since = 0){
  const all = new Map();
  let before = "", title = "", subs = 0;
  for(let i = 0; i < pages; i++){
    const p = parseTg(await http(`https://t.me/s/${encodeURIComponent(name)}${before ? "?before=" + before : ""}`), name);
    if(!i){ title = p.title; subs = p.subs; }
    if(!p.posts.length) break;
    p.posts.forEach(x=>all.set(x.id, x));
    before = Math.min(...p.posts.map(x=>+x.id));
    if(before <= 1 || Math.min(...p.posts.map(x=>x.date)) < since) break;
  }
  if(!all.size && !subs) throw new Error(`t.me/${name}: канал не відкривається для перегляду`);
  return { title:title || name, subs, posts:[...all.values()].sort((a, b)=>b.date - a.date) };
}
async function telegram(bot, first){
  const name = String(env.CHANNEL_LINK || "t.me/zbr4_cast").replace(/^.*t\.me\//, "").replace(/^@/, "");
  const c = await telegramChannel(name, first ? 6 : 2);
  const exact = await bot.getChatMemberCount("@" + name).catch(()=>0);
  return { name:c.title, url:`https://t.me/${name}`, followers:exact || c.subs, posts:c.posts };
}

/* ---------- YOUTUBE ---------- */
const YT = "https://www.googleapis.com/youtube/v3/";
const seconds = (iso)=>{ const m = String(iso).match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || []; return (+m[1]||0)*86400 + (+m[2]||0)*3600 + (+m[3]||0)*60 + (+m[4]||0); };
const thumb = (t)=>(t?.medium || t?.default || {}).url || "";
const ytVideo = (v)=>({ id:v.id, title:v.snippet.title, date:Date.parse(v.snippet.publishedAt), url:`https://youtu.be/${v.id}`, img:thumb(v.snippet.thumbnails),
  channel:v.snippet.channelTitle, channelId:v.snippet.channelId, lang:v.snippet.defaultAudioLanguage || "",
  views:+v.statistics?.viewCount || 0, likes:+v.statistics?.likeCount || 0, comments:+v.statistics?.commentCount || 0, sec:seconds(v.contentDetails?.duration) });

const yt = (path, params, token)=>http(YT + path + "?" + q(token ? params : { ...params, key:env.YOUTUBE_API_KEY }), { headers:token ? { Authorization:"Bearer " + token } : {} });
async function ytVideos(ids, token){
  const out = [];
  for(let i = 0; i < ids.length; i += 50) out.push(...((await yt("videos", { part:"snippet,statistics,contentDetails", id:ids.slice(i, i + 50).join(","), maxResults:50 }, token)).items || []).map(ytVideo));
  return out;
}
async function ytChannel(ref, max = 50, token){
  const by = ref === "mine" ? { mine:true } : /^UC[\w-]{22}$/.test(ref) ? { id:ref } : { forHandle:"@" + ref.replace(/^@/, "") };
  const c = (await yt("channels", { part:"snippet,statistics,contentDetails", ...by }, token)).items?.[0];
  if(!c) throw new Error(`YouTube: канал «${ref}» не знайдено`);
  const list = await yt("playlistItems", { part:"contentDetails", playlistId:c.contentDetails.relatedPlaylists.uploads, maxResults:max }, token).catch(e=>{ if(e.status === 404) return { items:[] }; throw e; });
  return { id:c.id, name:c.snippet.title, url:"https://www.youtube.com/channel/" + c.id, followers:+c.statistics.subscriberCount || 0,
    totalViews:+c.statistics.viewCount || 0, posts:await ytVideos((list.items || []).map(i=>i.contentDetails.videoId), token) };
}
const kyivDay = (t)=>new Date(t).toLocaleDateString("sv-SE", { timeZone:"Europe/Kyiv" });
async function youtube(token){
  const c = await ytChannel(token ? "mine" : env.YOUTUBE_CHANNEL, 50, token);
  if(token){                      // час перегляду й утримання видно лише власнику
    try{
      const r = await http("https://youtubeanalytics.googleapis.com/v2/reports?" + q({ ids:"channel==MINE", startDate:kyivDay(Date.now() - 90 * DAY), endDate:kyivDay(Date.now()),
        dimensions:"day", sort:"day", metrics:"views,estimatedMinutesWatched,averageViewPercentage,subscribersGained,subscribersLost" }), { headers:{ Authorization:"Bearer " + token } });
      c.daily = (r.rows || []).map(([day, views, minutes, percent, gained, lost])=>({ day, views, minutes, percent, gained, lost }));
    }catch(e){ c.note = "Аналітика YouTube: " + e.message; }
  }
  return c;
}

/* ---------- TWITCH ---------- */
let tw = { token:"", until:0 };
async function twitchApi(path, params){
  if(Date.now() > tw.until){
    const t = await http("https://id.twitch.tv/oauth2/token", form({ client_id:env.TWITCH_CLIENT_ID, client_secret:env.TWITCH_CLIENT_SECRET, grant_type:"client_credentials" }));
    tw = { token:t.access_token, until:Date.now() + (t.expires_in - 300) * 1000 };
  }
  try{
    return await http("https://api.twitch.tv/helix/" + path + "?" + q(params), { headers:{ Authorization:"Bearer " + tw.token, "Client-Id":env.TWITCH_CLIENT_ID } });
  }catch(e){ if(e.status === 401) tw.until = 0; throw e; }
}
const twDur = (s)=>{ const m = String(s).match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/); return (+m[1]||0)*3600 + (+m[2]||0)*60 + (+m[3]||0); };
const clip = (c)=>({ id:c.id, title:c.title, date:Date.parse(c.created_at), url:c.url, img:c.thumbnail_url, channel:c.broadcaster_name, lang:c.language, views:c.view_count, sec:Math.round(c.duration) });
async function twitch(){
  const u = (await twitchApi("users", { login:TWITCH_LOGIN })).data[0];
  if(!u) throw new Error(`Twitch: канал «${TWITCH_LOGIN}» не знайдено`);
  const [f, s, v, c] = await Promise.all([
    twitchApi("channels/followers", { broadcaster_id:u.id }), twitchApi("streams", { user_id:u.id }),
    twitchApi("videos", { user_id:u.id, first:50 }), twitchApi("clips", { broadcaster_id:u.id, first:20 })
  ]);
  const live = s.data[0];
  return { name:u.display_name, url:"https://www.twitch.tv/" + u.login, followers:f.total,
    live:live ? { id:live.id, title:live.title, viewers:live.viewer_count, game:live.game_name, since:Date.parse(live.started_at) } : null,
    posts:v.data.map(x=>({ id:x.id, title:x.title, date:Date.parse(x.created_at), url:x.url, views:x.view_count, sec:twDur(x.duration), kind:{ archive:"стрім", highlight:"хайлайт", upload:"відео" }[x.type] || x.type })),
    clips:c.data.map(clip) };
}

/* ---------- TIKTOK ---------- */
const TT = "https://open.tiktokapis.com/v2/";
async function tiktokApi(path, token, body){
  const r = await http(TT + path, { method:body ? "POST" : "GET", headers:{ Authorization:"Bearer " + token, ...(body && { "Content-Type":"application/json; charset=UTF-8" }) }, body:body && JSON.stringify(body) });
  if(r.error && r.error.code !== "ok") throw new Error("TikTok: " + (r.error.message || r.error.code));
  return r.data;
}
async function tiktok(token, first){
  const { user } = await tiktokApi("user/info/?fields=open_id,display_name,profile_deep_link,follower_count,likes_count,video_count", token);
  const posts = [];
  let cursor;
  for(let i = 0; i < (first ? 5 : 2); i++){
    const d = await tiktokApi("video/list/?fields=id,title,create_time,share_url,view_count,like_count,comment_count,share_count,duration", token, { max_count:20, ...(cursor && { cursor }) });
    posts.push(...(d.videos || []).map(v=>({ id:v.id, title:v.title || "Без опису", date:v.create_time * 1000, url:v.share_url, views:v.view_count || 0, likes:v.like_count || 0, comments:v.comment_count || 0, shares:v.share_count || 0, sec:v.duration })));
    if(!d.has_more) break;
    cursor = d.cursor;
  }
  return { name:user.display_name, url:user.profile_deep_link || "", followers:user.follower_count || 0, totalLikes:user.likes_count || 0, posts };
}

/* ---------- НІША ---------- */
async function niche(settings){
  const out = { at:Date.now(), days:settings.days, youtube:[], twitchLive:[], twitchClips:[], telegram:[], channels:[], errors:[] };
  const since = new Date(Date.now() - settings.days * DAY).toISOString();
  const attempt = (name, fn)=>fn().catch(e=>out.errors.push(`${name}: ${e.message}`));
  const jobs = [];
  if(env.YOUTUBE_API_KEY) jobs.push(attempt("YouTube", async ()=>{
    const ids = new Set();
    for(const query of settings.queries){
      const r = await yt("search", { part:"id", type:"video", q:query, order:"viewCount", publishedAfter:since, relevanceLanguage:"uk", regionCode:"UA", maxResults:25 });
      (r.items || []).forEach(i=>ids.add(i.id.videoId));
    }
    const vids = await ytVideos([...ids]);
    for(const ref of settings.youtube) await attempt("YouTube " + ref, async ()=>{
      const c = await ytChannel(ref, 25);
      out.channels.push({ platform:"youtube", ref, name:c.name, url:c.url, followers:c.followers, ...summary(c.posts) });
      vids.push(...c.posts.filter(p=>p.date > Date.now() - settings.days * DAY));
    });
    out.youtube = [...new Map(vids.map(v=>[v.id, v])).values()].sort((a, b)=>b.views - a.views).slice(0, 60);
  }));
  if(env.TWITCH_CLIENT_ID && env.TWITCH_CLIENT_SECRET) jobs.push(attempt("Twitch", async ()=>{
    const live = await twitchApi("streams", { game_id:CS_GAME, language:"uk", first:20 });
    out.twitchLive = live.data.map(s=>({ id:s.id, channel:s.user_name, title:s.title, views:s.viewer_count, url:"https://www.twitch.tv/" + s.user_login }));
    const found = [];
    let after;
    for(let i = 0; i < 8; i++){   // мову кліпів Twitch не фільтрує, тому відбираємо самі
      const r = await twitchApi("clips", { game_id:CS_GAME, started_at:new Date(Date.now() - 7 * DAY).toISOString(), ended_at:new Date().toISOString(), first:100, after });
      found.push(...r.data.map(clip));
      after = r.pagination?.cursor;
      if(!after) break;
    }
    out.twitchClips = found.filter(c=>c.lang === "uk").slice(0, 20);
  }));
  const from = Date.now() - settings.days * DAY, tg = [];
  for(const name of settings.telegram) jobs.push(attempt("Telegram " + name, async ()=>{
    const c = await telegramChannel(name, 15, from), posts = c.posts.filter(p=>!p.forwarded && p.date > from), s = summary(posts, from);
    out.channels.push({ platform:"telegram", ref:name, name:c.title, url:"https://t.me/" + name, followers:c.subs, ...s });
    tg.push({ ref:name, name:c.title, followers:c.subs, posts });
    // ratio показує, у скільки разів допис сильніший за звичайний для свого каналу
    out.telegram.push(...posts.map(p=>({ ...p, id:name + "/" + p.id, channel:c.title, ratio:s.median ? p.views / s.median : 0 })));
  }));
  await Promise.all(jobs);
  out.tg = insights(tg);
  out.telegram = out.telegram.sort((a, b)=>b.views - a.views).slice(0, 40);
  return out;
}
/* ---------- ЩО ПРАЦЮЄ В TELEGRAM-КАНАЛАХ НІШІ ---------- */
const kyivHour = (t)=>+new Date(t).toLocaleString("en-GB", { hour:"2-digit", hourCycle:"h23", timeZone:"Europe/Kyiv" });
const STOP = new Set("counter strike counterstrike cs cs2 csgo кс кс2 video відео shorts short фото пост опитування текст україна українською український the and for with this that from vs його який яка які що щоб для про від або але при так все всі вже коли після ще має буде цей ця you how what when who why are was not all new best він вона вони нас вас мене мені тебе собі свій свої своє бути було були може можна якщо через також тому саме дуже просто сьогодні завтра вчора зараз тут там рік року день дня один одна два три друзі всім лише навіть проти перед без над під".split(" "));
const words = (t)=>[...new Set(t.toLowerCase().match(/[\p{L}\d]{3,}/gu) || [])].filter(w=>!STOP.has(w) && !/^\d+$/.test(w));
// Канали різного розміру порівнюємо чесно: кожен допис ділимо на звичайний допис його ж каналу.
// У дописах, молодших за добу, перегляди ще ростуть, тому їх не беремо.
function insights(channels){
  const all = channels.flatMap(c=>{
    const ripe = c.posts.filter(p=>p.views && Date.now() - p.date > DAY), m = median(ripe.map(p=>p.views));
    return m && ripe.length >= 8 ? ripe.map(p=>({ ...p, ref:c.ref, channel:c.name, r:p.views / m })) : [];
  });
  const need = Math.min(2, new Set(all.map(p=>p.ref)).size);
  const group = (keys, min)=>{
    const map = new Map();
    for(const p of all) for(const k of keys(p)) (map.get(k) || map.set(k, []).get(k)).push(p);
    return [...map].filter(([, l])=>l.length >= min && new Set(l.map(p=>p.ref)).size >= need)
      .map(([key, l])=>({ key, n:l.length, channels:new Set(l.map(p=>p.ref)).size, ratio:median(l.map(p=>p.r * 100)) / 100, best:l.reduce((a, b)=>b.r > a.r ? b : a) }))
      .map(g=>({ ...g, best:{ title:g.best.title, url:g.best.url, channel:g.best.channel, views:g.best.views } })).sort((a, b)=>b.ratio - a.ratio);
  };
  return { posts:all.length, channels:new Set(all.map(p=>p.ref)).size,
    kinds:group(p=>[p.kind], 8), hours:group(p=>[Math.floor(kyivHour(p.date) / 3) * 3], 8), words:group(p=>words(p.title), 4).filter(g=>g.ratio >= 1.25).slice(0, 8),
    hits:all.filter(p=>p.r >= 1.5).sort((a, b)=>b.r - a.r).slice(0, 5).map(p=>({ title:p.title, url:p.url, channel:p.channel, views:p.views, kind:p.kind, date:p.date, ratio:p.r })) };
}
const median = (a)=>{ if(!a.length) return 0; const s = [...a].sort((x, y)=>x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
// Темп рахуємо за проміжком, який реально покривають отримані дописи
function summary(posts, from){
  if(!posts.length) return { median:0, perWeek:0 };
  const span = Math.max(7, (Date.now() - Math.min(from || Infinity, ...posts.map(p=>p.date))) / DAY);
  return { median:median(posts.map(p=>p.views)), perWeek:Math.round(posts.length / span * 70) / 10 };
}

module.exports = { http, form, q, telegram, youtube, twitch, tiktok, tiktokApi, niche, insights, median, summary, kyivDay, kyivHour, STOP, DAY, _test:{ parseTg, short, seconds } };
