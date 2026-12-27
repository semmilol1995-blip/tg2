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
    return id && date && { id, date, title:(text.split("\n").find(Boolean) || `Пост: ${kind}`).slice(0, 140), kind,
      views:short((x.match(/message_views">([^<]+)</) || [])[1]), forwarded:/message_forwarded_from/.test(x), url:`https://t.me/${name}/${id}` };
  }).filter(Boolean);
  return { title, subs:short(subs), posts };
}
async function telegramChannel(name, pages = 1){
  const all = new Map();
  let before = "", title = "", subs = 0;
  for(let i = 0; i < pages; i++){
    const p = parseTg(await http(`https://t.me/s/${encodeURIComponent(name)}${before ? "?before=" + before : ""}`), name);
    if(!i){ title = p.title; subs = p.subs; }
    if(!p.posts.length) break;
    p.posts.forEach(x=>all.set(x.id, x));
    before = Math.min(...p.posts.map(x=>+x.id));
    if(before <= 1) break;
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
  const out = { at:Date.now(), youtube:[], twitchLive:[], twitchClips:[], telegram:[], channels:[], errors:[] };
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
  for(const name of settings.telegram) jobs.push(attempt("Telegram " + name, async ()=>{
    const c = await telegramChannel(name, 2);
    out.channels.push({ platform:"telegram", ref:name, name:c.title, url:"https://t.me/" + name, followers:c.subs, ...summary(c.posts) });
    out.telegram.push(...c.posts.filter(p=>!p.forwarded).map(p=>({ ...p, id:name + "/" + p.id, channel:c.title })));
  }));
  await Promise.all(jobs);
  out.telegram = out.telegram.sort((a, b)=>b.views - a.views).slice(0, 40);
  return out;
}
const median = (a)=>{ if(!a.length) return 0; const s = [...a].sort((x, y)=>x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
// Темп рахуємо за проміжком, який реально покривають отримані дописи
function summary(posts){
  if(!posts.length) return { median:0, perWeek:0 };
  const span = Math.max(7, (Date.now() - Math.min(...posts.map(p=>p.date))) / DAY);
  return { median:median(posts.map(p=>p.views)), perWeek:Math.round(posts.length / span * 70) / 10 };
}

module.exports = { http, form, q, telegram, youtube, twitch, tiktok, tiktokApi, niche, median, summary, kyivDay, DAY, _test:{ parseTg, short, seconds } };
