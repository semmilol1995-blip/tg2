/* Публікація від акаунта власника: лише так у каналі лишаються преміум-смайли. Бот після цього додає кнопку під допис.
   Ключі застосунку (TELEGRAM_API_ID, TELEGRAM_API_HASH) живуть у Railway. Ключ входу лежить на диску зашифрованим, а розшифрувати його можна лише з ними й токеном бота.
   Номер, код і пароль ніде не зберігаються й не потрапляють у журнал */
const fs = require("fs"), path = require("path"), crypto = require("crypto"), { fork } = require("child_process");

const env = process.env;
const DIR = env.DATA_DIR || path.join(__dirname, "data"), FILE = path.join(DIR, "account.json");
const WAIT = 10 * 6e4;                             // скільки чекаємо на код
const ready = ()=>/^\d+$/.test((env.TELEGRAM_API_ID || "").trim()) && !!(env.TELEGRAM_API_HASH || "").trim();
const channel = ()=>String(env.CHANNEL_LINK || "t.me/zbr4_cast").replace(/^.*t\.me\//, "").replace(/^@/, "");
const key = ()=>crypto.scryptSync(`${env.TELEGRAM_API_HASH || ""}\n${env.TOKEN || ""}`, "zbr4-account", 32);
function lock(text){
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key(), iv), body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
function unlock(box){
  const b = Buffer.from(box, "base64"), d = crypto.createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}

let saved = null, pending = null;                  // pending: вхід, який ще триває; лише в пам'яті
try{ saved = JSON.parse(fs.readFileSync(FILE, "utf8")); }catch(e){ if(e.code !== "ENOENT") console.log("ACCOUNT LOAD:", e.message); }
function keep(next){
  saved = next;
  if(!saved) return fs.rmSync(FILE, { force:true });
  fs.mkdirSync(DIR, { recursive:true });
  fs.writeFileSync(FILE + ".tmp", JSON.stringify(saved), { mode:0o600 });
  fs.renameSync(FILE + ".tmp", FILE);
}

const SAY = {
  PHONE_NUMBER_INVALID:"Telegram не впізнав номер. Напишіть його з кодом країни: +380…", PHONE_NUMBER_BANNED:"Цей номер заблоковано в Telegram", PHONE_CODE_INVALID:"Код не підійшов", PHONE_CODE_EMPTY:"Введіть код",
  PHONE_CODE_EXPIRED:"Код застарів. Почніть спочатку", PASSWORD_HASH_INVALID:"Пароль не підійшов", API_ID_INVALID:"Telegram не прийняв ключі. Перевірте TELEGRAM_API_ID і TELEGRAM_API_HASH у Railway",
  CHAT_WRITE_FORBIDDEN:"Акаунт не має права публікувати в каналі", CHAT_ADMIN_REQUIRED:"Акаунт не має права публікувати в каналі", MEDIA_CAPTION_TOO_LONG:"Текст завеликий для допису з карткою"
};
const LOST = /^(AUTH_KEY_|SESSION_(REVOKED|EXPIRED)|USER_DEACTIVATED)/, GONE = "Telegram завершив вхід. Увійдіть знову: «Налаштування», «Підключення»";
// refused: Telegram точно нічого не опублікував
const fail = (text, refused = true)=>Object.assign(new Error(text), { refused });

const api = {
  // Одна дія в окремому процесі
  run:(task, ms = 90e3)=>new Promise((done, bad)=>{
    const p = fork(path.join(__dirname, "account-worker.js"), [], { serialization:"advanced", stdio:["ignore", "ignore", "ignore", "ipc"], execArgv:[], env:{ PATH:env.PATH } });
    let sending = false, over = false;
    const end = (fn, v)=>{ if(over) return; over = true; clearTimeout(timer); p.kill("SIGKILL"); fn(v); };
    const timer = setTimeout(()=>end(bad, { sending }), ms);
    p.on("message", m=>{ if(m.sending) sending = true; else if(m.ok) end(done, m.ok); else end(bad, { sending, ...m.error }); });
    p.on("error", ()=>end(bad, { sending })); p.on("exit", ()=>end(bad, { sending }));
    p.send({ ...task, apiId:Number(env.TELEGRAM_API_ID), apiHash:env.TELEGRAM_API_HASH.trim(), channel:channel() });
  })
};
async function act(task){
  if(!ready()) throw fail("Додайте в Railway TELEGRAM_API_ID і TELEGRAM_API_HASH");
  try{ return await api.run(task); }
  catch(e){
    const code = e.code || "";
    console.log("ACCOUNT", task.op, code || (e.say ? "відмова" : "без відповіді"));
    if(LOST.test(code) && saved && ["send", "logout"].includes(task.op)){ keep({ ...saved, box:"", lost:true }); throw fail(GONE); }
    if(e.seconds) throw fail(`Telegram просить зачекати: ${Math.ceil(e.seconds / 60)} хв`);
    throw fail(e.say || SAY[code] || (code ? `Telegram відмовив: ${code}` : "Telegram не відповів. Спробуйте ще раз"), !!(code || e.say) || !e.sending);
  }
}
const step = ()=>{ if(pending && Date.now() - pending.at > WAIT) pending = null; return pending ? pending.step : ""; };
function finish(r){ keep({ box:lock(r.session), name:r.name, premium:r.premium, at:Date.now() }); pending = null; console.log("ACCOUNT on, premium:", r.premium); }

async function code(phone){
  phone = String(phone || "").replace(/[^\d+]/g, "");
  if(!/^\+?\d{9,15}$/.test(phone)) throw fail(SAY.PHONE_NUMBER_INVALID);
  const r = await act({ op:"code", phone });
  pending = { step:"code", phone, hash:r.hash, session:r.session, app:r.app, at:Date.now() };
}
async function sign(value){
  if(step() !== "code") throw fail("Вхід застарів. Почніть спочатку");
  const p = pending, r = await act({ op:"sign", phone:p.phone, hash:p.hash, session:p.session, code:String(value || "").replace(/\D/g, "") });
  if(r.password) pending = { step:"password", session:r.session, at:Date.now() }; else finish(r);
}
async function password(value){
  if(step() !== "password") throw fail("Вхід застарів. Почніть спочатку");
  finish(await act({ op:"password", session:pending.session, password:String(value || "") }));
}
function session(){
  if(!saved?.box) throw fail(GONE);
  try{ return unlock(saved.box); }catch(e){ keep({ ...saved, box:"", lost:true }); throw fail(GONE); }
}
async function logout(){
  pending = null;
  // навіть якщо Telegram не відповів, у нас ключа вже не буде
  let left = true;
  if(saved?.box) await act({ op:"logout", session:session() }).catch(()=>{ left = false; });
  keep(null);
  return left;
}
const send = (png, html)=>act({ op:"send", session:session(), png, html });

// Де в прив'язаній групі лежать копії дописів каналу: під ними Telegram збирає коментарі
const threads = (ids, invite)=>act({ op:"threads", session:session(), ids, invite });

// on: публікуємо від акаунта. Якщо Telegram завершив вхід, on лишається, щоб бот не опублікував мовчки без преміум-смайлів
const status = ()=>({ ready:ready(), on:!!saved, lost:!!saved?.lost, name:saved?.name || "", premium:!!saved?.premium, step:step(), app:!!pending?.app });
module.exports = { status, code, sign, password, logout, send, threads, reset:()=>{ pending = null; }, _test:{ api, lock, unlock } };
