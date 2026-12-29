/* Одна дія від імені акаунта власника в окремому процесі: увійти, перевірити права, надіслати допис, вийти. Після неї процес завершується, тож у пам'яті бота нічого не лишається.
   Читає лише назву й преміум самого акаунта та його права в каналі. Нічого не пише в журнал */
const { TelegramClient, Api, Logger } = require("telegram");
const { StringSession } = require("telegram/sessions");
const { LogLevel } = require("telegram/extensions/Logger");
const { CustomFile } = require("telegram/client/uploads");
const { HTMLParser } = require("telegram/extensions/html");
const { computeCheck } = require("telegram/Password");

// Наш HTML -> текст і оформлення; id преміум-смайла має бути числом
function parse(html){
  const big = require("big-integer"), [message, entities] = HTMLParser.parse(html);
  for(const e of entities) if(e instanceof Api.MessageEntityCustomEmoji) e.documentId = big(e.documentId);
  return { message, entities:entities.sort((a, b)=>a.offset - b.offset || b.length - a.length) };
}

function signed(message, entities, { char, id }, name){
  const at = message.lastIndexOf(name), n = char.length;
  if(at < 0 || message.slice(0, at).endsWith(char)) return null;
  const moved = (entities || []).map(e=>{ if(e.offset >= at) e.offset += n; else if(e.offset + e.length > at) e.length += n; return e; });
  moved.push(new Api.MessageEntityCustomEmoji({ offset:at, length:n, documentId:require("big-integer")(id) }));
  return { message:message.slice(0, at) + char + message.slice(at), entities:moved.sort((a, b)=>a.offset - b.offset || b.length - a.length) };
}

const OPS = {
  async code(c, { phone, apiId, apiHash }){
    const r = await c.sendCode({ apiId, apiHash }, phone);
    return { hash:r.phoneCodeHash, app:!!r.isCodeViaApp };
  },
  async sign(c, { phone, hash, code, channel }){
    try{
      const r = await c.invoke(new Api.auth.SignIn({ phoneNumber:phone, phoneCodeHash:hash, phoneCode:code }));
      if(r instanceof Api.auth.AuthorizationSignUpRequired) throw refused("Для цього номера немає акаунта Telegram");
    }catch(e){ if(e.errorMessage === "SESSION_PASSWORD_NEEDED") return { password:true }; throw e; }
    return who(c, channel);
  },
  async password(c, { password, channel }){
    await c.invoke(new Api.auth.CheckPassword({ password:await computeCheck(await c.invoke(new Api.account.GetPassword()), password) }));
    return who(c, channel);
  },
  async send(c, { channel, png, html }){
    const peer = await c.getInputEntity(channel), file = await c.uploadFile({ file:new CustomFile("news.png", png.length, "", Buffer.from(png)), workers:1 });
    const request = new Api.messages.SendMedia({ peer, media:new Api.InputMediaUploadedPhoto({ file }), ...parse(html) });
    process.send({ sending:true });                // від цієї миті обрив зв'язку вже не означає, що допису немає
    const m = c._getResponseMessage(request, await c.invoke(request), peer);
    return { id:m?.id || 0, premium:(m?.entities || []).filter(e=>e instanceof Api.MessageEntityCustomEmoji).length };
  },
  // Ставить смайл перед підписом у дописі, що вже вийшов. Решту тексту й оформлення лишає, як є
  async resign(c, { channel, id, emoji, name }){
    const peer = await c.getInputEntity(channel), read = async ()=>(await c.getMessages(peer, { ids:[id] }))[0], m = await read(), next = m && signed(m.message, m.entities, emoji, name);
    if(!next) return { skipped:true };
    await c.invoke(new Api.messages.EditMessage({ peer, id, ...next }));
    const now = await read();
    return { text:now.message, premium:now.entities.filter(e=>e instanceof Api.MessageEntityCustomEmoji).length, button:!!now.replyMarkup };
  },
  async logout(c){ await c.invoke(new Api.auth.LogOut()); return {}; }
};
const refused = (text)=>Object.assign(new Error(text), { say:text });
async function who(c, channel){
  const me = await c.getMe(), to = await c.getEntity(channel).catch(()=>null);
  const may = !!(to && (to.creator || to.adminRights?.postMessages));
  if(!may) await c.invoke(new Api.auth.LogOut()).catch(()=>{});
  if(!may) throw refused("Цей акаунт не може публікувати в каналі. Увійдіть з акаунта, який керує каналом");
  return { name:[me.firstName, me.lastName].filter(Boolean).join(" ") || "Telegram", premium:!!me.premium };
}

async function main({ op, session, ...args }){
  const c = new TelegramClient(new StringSession(session || ""), args.apiId, args.apiHash, { connectionRetries:3, requestRetries:3, floodSleepThreshold:10, baseLogger:new Logger(LogLevel.NONE), deviceModel:"ZBR4 NEWS", appVersion:"1.0" });
  c.onError = async ()=>{};
  await c.connect();
  const out = await OPS[op](c, args);
  return { ...out, session:c.session.save() };
}
if(process.send) process.once("message", (task)=>main(task)
  .then(ok=>({ ok }), e=>({ error:{ code:e.errorMessage || "", say:e.say || "", seconds:e.seconds || 0 } }))
  .then(r=>process.send(r, ()=>process.exit(0))));
module.exports = { parse, signed, OPS };
