// Вигляд допису: проста розмітка -> HTML для Telegram, преміум-емодзі біля команд, гравців і турнірів
// *жирне*   [слово] посилання на джерело   [слово](https://…) своє посилання   "> " цитата   "- " список
const { esc } = require("./render");

// Акценти, які можна поставити на початок допису
const ACCENTS = {
  "⚡️":"5463286997097397099", "🔥":"5463154755054349837", "🏆":"5224482769580627529", "📰":"5886440807325504167", "🛑":"4972283471075476249", "❗️":"5879813604068298387",
  "💥":"5260756444159963742", "💰":"5897958754267174109", "🗓":"5274055917766202507", "🎉":"5994502837327892086", "😂":"5460932315637095493", "🔫":"5193100938197348730"
};

// Усі id взято з дописів каналу: саме ці емодзі власник ставить поруч із цими назвами
const TEAMS = `NAVI,Natus Vincere,Na'Vi 🇺🇦 5379739132887066569
B8 🇺🇦 5407085812430955888
Passion UA 🇺🇦 5406765433640476769
Monte 🇺🇦 5407035892026072254
Vitality,Team Vitality 🇫🇷 5379561411435327893
3DMAX 🇫🇷 5377458049986355498
Falcons,Team Falcons 🇪🇺 5192895286573294836
FaZe,FaZe Clan,FAZE 🇪🇺 5377565832190650687
MOUZ 🇪🇺 5377745752665643662
G2,G2 Esports 🇪🇺 5379827982875517934
GamerLegion 🇪🇺 5379677598890614330
HEROIC,Heroic 🇪🇺 5377757800048913158
ENCE 🇪🇺 5192791395609371761
Inner Circle 🇪🇺 5460917339086155560
FUT,FUT Esports 🇪🇺 5298913264330115208
Aurora,Aurora Gaming 🏴‍☠️ 5411573834211946276
PARIVISION,Parivision 🏴‍☠️ 5411381831993945309
Spirit,Team Spirit 💩 5377590515367698843
BetBoom,BetBoom Team 💩 5404472303356503165
NiP,NIP,Ninjas in Pyjamas 🇸🇪 5364201985614572035
Astralis 🇩🇰 5407074881739185792
BIG 🇩🇪 5380065855344237040
SINNERS,Sinners 🇨🇿 5411501180545165759
The MongolZ,The Mongolz,MongolZ 🇲🇳 5379598605852108762
The Huns,The Huns Esports 🇲🇳 5415687021312115156
TYLOO,Tyloo 🇨🇳 5350827169692021271
Lynn Vision 🇨🇳 5265093901567422042
Rare Atom 🇨🇳 5409325032285431657
Liquid,Team Liquid 🇺🇸 5380024198456432777
NRG 🇺🇸 5217744528533906204
M80 🇺🇸 5404503471934171522
Wildcard 🇺🇸 5377685575878861902
BC.Game 🇪🇺 5411431932787452236
FURIA,Furia 🇧🇷 5379612250963208511
MIBR 🇧🇷 5379891990773147507
Legacy 🇧🇷 5408870388522315326
paiN,paiN Gaming 🇧🇷 5377489377477813016
Fluxo,FLUXO 🇧🇷 5411086561582279372
Imperial 🇧🇷 5454083964513827982
9z 🌎 5404699593025808809
BESTIA 🇦🇷 5228758439588561062
SemperFi 🇦🇺 5411339526566081173`;
const PLAYERS = `ropz 🇪🇪 5460907009689820692
apEX 🇫🇷 5460806885412215558
ZywOo 🇫🇷 5461167194513643026
mezii 🇬🇧 5460693189037953919
flameZ 🇮🇱 5460956320209347045
makazze 🇽🇰 5460676782262884983
b1t 🇺🇦 5460714487780776721
w0nderful 🇺🇦 5312399865366483280
iM 🇷🇴 5291793926540266671
sdy 🇺🇦 5188170135352943569
r1nkle 🇺🇦 5298737269455227918
NiKo 🇧🇦 5289505172827969911
kyousuke 💩 5461117317058437853
karrigan 🇩🇰 5253790209069318285
frozen 🇸🇰 5253924607185950064
Twistzz 🇨🇦 5460719530072383485
rain 🇳🇴 6323393084755281353
FalleN 🇧🇷 5460700288618891188
molodoy 🇰🇿 5292216869149770712
YEKINDAR 🇱🇻 5460867921192459126
MalbsMd 🇬🇹 5359492936226608958
xKacpersky 🇵🇱 5298871628917153662
woxic 🇹🇷 5289504296654639301
mzinho 🇲🇳 5292009147351469575`;
const EVENTS = `Cologne Major,IEM Cologne Major 🏆 5224482769580627529
IEM Krakow 🌍 5188528911151018941
IEM,ESL ⚡️ 5404396076276934619
ESL Pro League,EPL 🏆 5406941114982751023
BLAST Rivals 🏆 5406676021011309609
BLAST Open,BLAST 🏆 5406748017548094157
PGL 🇷🇴 5226548489936213525
CS Asia Championships 🇨🇳 5212924969637426480
UESF 🇺🇦 5415877292658302615
FACEIT 🏆 5415977708993665338
Valve ⚡️ 5413650966295635422`;

const table = (s, event)=>s.split("\n").flatMap(l=>{
  const [, names, char, id] = l.match(/^(.+) (\S+) (\d+)$/);
  return names.split(",").map(name=>[name, { char, id, event }]);
});
const BASE = new Map([...table(TEAMS), ...table(PLAYERS), ...table(EVENTS, true)]);
const tg = ({ char, id })=>`<tg-emoji emoji-id="${id}">${esc(char)}</tg-emoji>`;
const accent = (e)=>ACCENTS[e] ? tg({ char:e, id:ACCENTS[e] }) : esc(e);

const quoteRe = (s)=>s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Регістр важливий: iM і BIG це назви, а im і big ні. Довші назви йдуть першими
function finder(names){
  const all = [...names.keys()].sort((a, b)=>b.length - a.length).map(quoteRe).join("|");
  return new RegExp(`(?<![\\p{L}\\p{N}_])(${all})(?![\\p{L}\\p{N}_])`, "gu");
}
const EVENT_TAIL = /^(?:(?: (?:Season|Stage) \d+)|(?: [A-Z][\p{L}\d'-]*)|(?: 20\d\d))*/u;   // «PGL Bucharest 2026» виділяємо цілком

// names: додані власником емодзі { назва: { char, id } } поверх стандартних
// own: текст, якого не писав Claude, у ньому [дужки] лишаються дужками
function formatter({ url = "", names = {}, own = false } = {}){
  const known = new Map([...BASE, ...Object.entries(names)]), re = finder(known), used = new Set();
  // Назви в тексті: емодзі при першій згадці, жирний завжди
  const words = (s, bold)=>{
    let out = "", at = 0;
    for(const m of s.matchAll(re)){
      if(m.index < at) continue;
      const k = known.get(m[1]);
      let name = m[1];
      if(k.event){
        const tail = s.slice(m.index + name.length).match(EVENT_TAIL)[0], next = tail.search(re);   // не забираємо сусідню команду
        name += next < 0 ? tail : tail.slice(0, next).trimEnd();
      }
      out += esc(s.slice(at, m.index)) + (used.has(k.id) ? "" : tg(k)) + (bold ? esc(name) : `<b>${esc(name)}</b>`);
      used.add(k.id);
      at = m.index + name.length;
    }
    return out + esc(s.slice(at));
  };
  const bolds = (s, bold)=>s.split(/((?<![\p{L}\p{N}])\*(?=\S)[^*\n]*?[^*\s]\*)/u).map((p, i)=>i % 2 ? bold ? words(p.slice(1, -1), true) : `<b>${words(p.slice(1, -1), true)}</b>` : words(p, bold)).join("");
  const line = (s, bold = false)=>s.split(/(\[[^\s[\]][^[\]\n]{0,59}\](?:\(https?:\/\/[^\s()]+\))?)/).map((p, i)=>{
    if(!(i % 2)) return bolds(p, bold);
    const [, word, link] = p.match(/^\[(.+?)\](?:\((.+)\))?$/), to = link || (own ? "" : url);
    return to ? `<a href="${esc(to)}">${bolds(word, bold)}</a>` : bolds(own ? p : word, bold);
  }).join("");
  const quote = (rows)=>{
    const s = rows.join("\n").trim();
    return `<blockquote${s.length > 350 ? " expandable" : ""}><i>${esc(s.replace(/\*/g, ""))}</i></blockquote>`;   // довгу цитату Telegram згортає
  };
  function text(src){
    const rows = String(src || "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim().split("\n"), out = [];
    for(let i = 0; i < rows.length; i++){
      if(/^>/.test(rows[i])){
        const q = [];
        while(i < rows.length && /^>/.test(rows[i])) q.push(rows[i++].replace(/^> ?/, ""));
        i--;
        out.push(quote(q));
      }else if(/^>/.test(rows[i + 1] || "") && /^[^\s:][^:]{0,40}:\s*$/.test(rows[i].replace(/\*/g, ""))) out.push(`${accent("📰")}<b>${esc(rows[i].replace(/\*/g, "").trim())}</b>`);   // чия цитата
      else out.push(line(rows[i].replace(/^[-•] /, "— ")));
    }
    return out.join("\n");
  }
  return { line, text };
}
const startsKnown = (html)=>/^(<[abi][^>]*>)*<tg-emoji/.test(html);

const plain = (html)=>html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const hasLink = (s)=>/\[[^\s[\]][^[\]\n]{0,59}\](?!\()/.test(s);

// Оформлення, яке власник зробив у самому Telegram -> наша розмітка: *жирне*, [слово](адреса), «> » на початку рядків цитати
function fromMessage(text, entities = []){
  const put = new Map(), add = (i, s, before)=>put.set(i, before ? s + (put.get(i) || "") : (put.get(i) || "") + s);
  for(const e of entities){
    const raw = text.slice(e.offset, e.offset + e.length), from = e.offset + raw.length - raw.trimStart().length, to = e.offset + raw.trimEnd().length;
    if(to <= from) continue;
    if(/blockquote/.test(e.type)){ add(from, "> ", true); for(let i = from; i < to; i++) if(text[i] === "\n") add(i + 1, "> ", true); }
    else if(e.type === "text_link"){ add(from, "["); add(to, `](${e.url})`, true); }
    else if(e.type === "bold"){ let i = from; for(const line of text.slice(from, to).split("\n")){ if(line.trim()){ add(i, "*"); add(i + line.trimEnd().length, "*", true); } i += line.length + 1; } }
  }
  let out = "";
  for(let i = 0; i <= text.length; i++) out += (put.get(i) || "") + (text[i] || "");
  return out;
}

module.exports = { TEAMS:TEAMS.split("\n").map(l=>l.match(/^[^,]+?(?=,| \S+ \d+$)/)[0]), fromMessage, ACCENTS, KNOWN:[...BASE.keys()], IDS:[...new Set([...Object.values(ACCENTS), ...[...BASE.values()].map(x=>x.id)])], accent, tg, formatter, startsKnown, plain, hasLink };
