// Вигляд допису: проста розмітка -> HTML для Telegram, преміум-емодзі біля команд, гравців і турнірів
// "> " із {смайлом} чи *жирним* це блок фактів: пункти 1, 2, 3. Рядок «{❤️:123} — …» це заклик до реакції, він іде курсивом. __підкреслене__
// {🇺🇦:123} преміум-емодзі з цим id   *жирне*   [слово] посилання на джерело   [слово](https://…) своє посилання   "> " цитата   "- " список
const { esc } = require("./render");

// Правило власника: смайли в новинах по змозі білі. Кольорові лишилися там, де білого в наборах немає (🔥, 😂, прапори, портрети гравців, кілька логотипів)
// Акценти, які можна поставити на початок допису
const ACCENTS = {
  "⚡️":"5323761960829862762", "🔥":"5463154755054349837", "🏆":"5398033026393347567", "📰":"5886440807325504167", "🛑":"5275969776668134187", "❗️":"5879813604068298387",
  "💥":"5260756444159963742", "💰":"5897958754267174109", "🗓":"5258105663359294787", "🎉":"5994502837327892086", "😂":"5460932315637095493", "🔫":"5258278668936945760"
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
SemperFi 🇦🇺 5411339526566081173
Virtus.pro 🐻 5406841948482856172
fnatic,Fnatic 🇪🇺 5406812545136746166
Cloud9 🇺🇸 5404672186839491885
100 Thieves 🇺🇸 5199557210346133140
Complexity 🇺🇸 5188375606588370357
FlyQuest 🇦🇺 5404792922665147973
RED Canids 🇧🇷 5415629619074204148
9INE 🇪🇺 5409234872331958767
Metizport 🇸🇪 5195021037686777248
Nemiga 🇧🇾 5192942874810932126
ECSTATIC 🇪🇺 5411617110302423200
Gentle Mates 🇩🇪 5431850138593170852
Sashi,SASHI 🇩🇰 5375150157899777363
TNL 🇺🇦 5406909577037897761
Zero Tenacity 🇧🇦 5409039030413191498`;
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
mzinho 🇲🇳 5292009147351469575
Aleksib 🇫🇮 5460863600455357820
hallzerk 🇳🇴 5195248215686928518
JT 🇿🇦 5195306133320917496
nicx 🇺🇸 5195452059129764193
gla1ve 🇩🇰 5194986596344027068`;
const EVENTS = `Cologne Major,IEM Cologne Major 🇩🇪 5226620757055936948
IEM Krakow 🏆 5404454096990137567
IEM,ESL ⚡️ 5404396076276934619
ESL Pro League,EPL 🏆 5406941114982751023
BLAST Rivals 🏆 5406676021011309609
BLAST Open 🏆 5406748017548094157
PGL Bucharest,PGL Astana 🇷🇴 5323693808288835608
PGL ⚡️ 5404543191791725538
CS Asia Championships 🇨🇳 5212924969637426480
UESF 🇺🇦 5415877292658302615
FACEIT 🏆 5415977708993665338
Valve ⚡️ 5413650966295635422
BLAST Bounty 🏆 5406960575479570662
BLAST,BLAST Premier ⚡️ 5404736121722660955
StarLadder Budapest Major,Budapest Major 🇭🇺 5267499972311413528
ESL Challenger League,ECL ⚡️ 5404396076276934619
CCT ⚡️ 5404614101701780580
FISSURE ⚡️ 5406686444896935723
Esports World Cup,EWC 🏆 5404867805419956089
ESIC ⚡️ 5357395501832496856
Thunderpick 🏆 5442987332389086084
Roobet Cup 🇷🇸 5422737128524126813
TPick World Championship,Thunderpick World Championship 🏆 5442987332389086084
PGL Masters Bucharest 🇷🇴 5323693808288835608
PGL Cluj-Napoca,PGL Cluj Napoca 🇷🇴 5325942369697179633
PGL Major Singapore,PGL Singapore Major 🇸🇬 5325934046050559302`;

const table = (s, event)=>s.split("\n").flatMap(l=>{
  const [, names, char, id] = l.match(/^(.+) (\S+) (\d+)$/);
  return names.split(",").map(name=>[name, { char, id, event }]);
});
const BASE = new Map([...table(TEAMS), ...table(PLAYERS), ...table(EVENTS, true)]);
const allNames = (names)=>new Map([...BASE, ...Object.entries(names)]);
const tg = ({ char, id })=>`<tg-emoji emoji-id="${id}">${esc(char)}</tg-emoji>`;
const accent = (e)=>ACCENTS[e] ? tg({ char:e, id:ACCENTS[e] }) : esc(e);

// Емодзі, поставлене в тексті вручну або раніше ботом
const TOKEN = /\{([^\s{}:]{1,16}):(\d{10,25})\}/u, TOKENS = new RegExp(TOKEN, "gu");
const strip = (s)=>String(s || "").replace(TOKENS, "");
function park(s){
  const kept = [];
  return { text:String(s || "").replace(TOKENS, (t)=>`{${kept.push(t)}}`), back:(x)=>x.replace(/\{(\d{1,2})\}/g, (_, n)=>kept[n - 1] || "") };
}
const tokens = (s)=>esc(s).replace(TOKENS, (_, char, id)=>tg({ char, id }));

const quoteRe = (s)=>s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Регістр важливий: iM і BIG це назви, а im і big ні. Довші назви йдуть першими
function finder(names){
  const all = [...names.keys()].sort((a, b)=>b.length - a.length).map(quoteRe).join("|");
  return new RegExp(`(?<![\\p{L}\\p{N}_])(${all})(?![\\p{L}\\p{N}_])`, "gu");
}
// Колишні кольорові смайли -> білі: так оновлюємо тексти, написані раніше
const WHITE = {
  "5456140674028019486":"5323761960829862762", "5409008750893734809":"5398033026393347567", "5260293700088511294":"5275969776668134187",
  "5274055917766202507":"5258105663359294787", "5193100938197348730":"5258278668936945760", "5222069393097245766":"5395318607062276017",
  "5395873662865810099":"5398030741470747960", "5224482769580627529":"5226620757055936948", "5188528911151018941":"5404454096990137567",
  "5226548489936213525":"5323693808288835608", "5375317232127614328":"5323693808288835608", "5422680830092814586":"5325934046050559302",
  "5226634105814262507":"5411617110302423200", "5422383618355923256":"5404396076276934619", "5422686632593627068":"5442987332389086084"
};
const whiten = (text)=>String(text || "").replace(TOKENS, (t, char, id)=>WHITE[id] ? `{${char}:${WHITE[id]}}` : t);
// Цифри для пунктів і серце для останнього рядка, як у великих кіберспортивних каналах
const DIGITS = ["5397812857779823372", "5397706548749309971", "5397987315056416809", "5397705590971604191", "5397998563575762896", "5395726908128270352", "5395398755446985869", "5398030741470747960", "5395655349678153816"], HEART = "{❤️:5395318607062276017}";
const CALL = /^\{[^\s{}:]{1,16}:\d{10,25}\} — /u, isDigit = (char)=>/\u20e3/.test(char);
// Список фактів -> блок із пронумерованими пунктами. Довгі пункти розділяє порожній рядок, а короткі рядки на зразок «мапа: число» йдуть без цифр
function points(text){
  return text.replace(/(?:^[-•] .+(?:\n+(?=[-•] )|$)){2,}/gm, (list)=>{
    const rows = list.trim().split(/\n+/).map(r=>r.replace(/^[-•] /, "").trim()), num = rows.length <= DIGITS.length && rows.some(r=>r.length > 60 || r.includes("*"));
    return "\n" + rows.map((r, i)=>`> ${num ? `{${i + 1}️⃣:${DIGITS[i]}}` : "—"} ${r}`).join(rows.some(r=>r.length > 60) ? "\n> \n" : "\n") + "\n";
  }).replace(/\n{3,}/g, "\n\n").trim();
}
// Жирне, всередині якого є посилання чи підкреслене, ділимо на частини: інакше зірочки лишилися б без пари
const tidy = (s)=>s.replace(/(?<![\p{L}\p{N}])\*(?=\S)([^*\n]*[^*\s])\*/gu, (all, x)=>!/\[[^\]]+\]|__[^_]+__/.test(x) ? all
  : x.split(/(\[[^\]]+\](?:\([^\s()]+\))?|__[^_\n]+__)/).map((p, i)=>i % 2 ? p[0] === "[" ? p.replace(/^\[([^\]]+)\]/, "[*$1*]") : p : p.replace(/^(\s*)([^]*?)(\s*)$/, (_, a, w, b)=>a + (/[\p{L}\p{N}]/u.test(w) ? `*${w}*` : w) + b)).join(""));
const EVENT_TAIL = /^(?:(?: (?:Season|Stage) \d+)|(?: [A-Z][\p{L}\d'-]*)|(?: 20\d\d))*/u;   // «PGL Bucharest 2026» виділяємо цілком

// names: додані власником емодзі { назва: { char, id } } поверх стандартних
// own: текст, якого не писав Claude, у ньому [дужки] лишаються дужками
// placed: смайли й жирне вже розставлені, виводимо текст точно таким, яким його бачить власник
function formatter({ url = "", names = {}, own = false, placed = false } = {}){
  const known = allNames(names), re = finder(known), used = new Set();
  let loud = true;                                  // у блоці фактів жирним стоїть головна думка, а не кожна назва
  // Назви в тексті: емодзі при першій згадці, жирний завжди
  const words = (s, bold)=>s.split(new RegExp(`(${TOKEN.source})`, "u")).length > 1 || placed ? marked(s, bold) : named(s, bold);
  const named = (s, bold, bare)=>{
    let out = "", at = 0;
    for(const m of s.matchAll(re)){
      if(m.index < at) continue;
      const k = known.get(m[1]);
      let name = m[1];
      if(k.event){
        const tail = s.slice(m.index + name.length).match(EVENT_TAIL)[0], next = tail.search(re);   // не забираємо сусідню команду
        name += next < 0 ? tail : tail.slice(0, next).trimEnd();
      }
      out += esc(s.slice(at, m.index)) + (used.has(k.id) || k.mute || bare && !s.slice(0, m.index).trim() ? "" : tg(k)) + (bold || !loud ? esc(name) : `<b>${esc(name)}</b>`);
      used.add(k.id);
      at = m.index + name.length;
    }
    return out + esc(s.slice(at));
  };
  // Поруч зі смайлом власника свій уже не додаємо
  const marked = (s, bold)=>{
    let out = "", at = 0, by = false;                // by: щойно стояв смайл, а не цифра пункту
    const plain = (x, bare)=>placed ? esc(x) : named(x, bold, bare);
    for(const m of s.matchAll(TOKENS)){ out += plain(s.slice(at, m.index), by) + tg({ char:m[1], id:m[2] }); used.add(m[2]); by = !isDigit(m[1]); at = m.index + m[0].length; }
    return out + plain(s.slice(at), by);
  };
  const bolds = (s, bold)=>s.split(/(?<![\p{L}\p{N}_])__(?=\S)([^_\n]*[^_\s])__(?![\p{L}\p{N}_])/u).map((p, i)=>i % 2 ? `<u>${bold ? words(p.replace(/\*/g, ""), true) : `<b>${words(p.replace(/\*/g, ""), true)}</b>`}</u>` : strong(p, bold)).join("");
  const strong = (s, bold)=>s.split(/((?<![\p{L}\p{N}])\*(?=\S)[^*\n]*?[^*\s]\*)/u).map((p, i)=>i % 2 ? bold ? words(p.slice(1, -1), true) : `<b>${words(p.slice(1, -1), true)}</b>` : words(p, bold)).join("");
  const line = (s, bold = false)=>tidy(s).split(/(\[[^\s[\]][^[\]\n]{0,159}\](?:\(https?:\/\/[^\s()]+\))?)/).map((p, i)=>{
    if(!(i % 2)) return bolds(p, bold);
    const [, word, link] = p.match(/^\[(.+?)\](?:\((.+)\))?$/), to = link || (own ? "" : url);
    return to ? `<a href="${esc(to)}">${bolds(word, bold)}</a>` : bolds(own ? p : word, bold);
  }).join("");
  const quote = (rows)=>{
    const s = rows.join("\n").trim();
    if(!/^«/.test(s) && /^(\{|— )|\*|__/m.test(s)){
      loud = false;
      const out = s.split("\n").map(r=>{ used.clear(); return line(r); }).join("\n");
      loud = true; used.clear();
      return `<blockquote>${out}</blockquote>`;
    }
    return `<blockquote${s.length > 350 ? " expandable" : ""}><i>${tokens(s.replace(/\*/g, ""))}</i></blockquote>`;   // довгу цитату Telegram згортає
  };
  function text(src){
    const rows = String(src || "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim().split("\n"), out = [];
    for(let i = 0; i < rows.length; i++){
      if(/^>/.test(rows[i])){
        const q = [];
        while(i < rows.length && /^>/.test(rows[i])) q.push(rows[i++].replace(/^> ?/, ""));
        i--;
        out.push(quote(q));
      }else if(CALL.test(rows[i])) out.push(`<i>${line(rows[i])}</i>`);
      else if(!placed && !TOKEN.test(rows[i]) && /^>/.test(rows[i + 1] || "") && /^[^\s:][^:]{0,40}:\s*$/.test(rows[i].replace(/\*/g, ""))) out.push(`${accent("📰")}<b>${esc(rows[i].replace(/\*/g, "").trim())}</b>`);   // чия цитата
      else out.push(line(rows[i].replace(/^[-•] /, "— ")));
    }
    return out.join("\n");
  }
  return { line, text };
}
// Готовий допис -> розмітка, де кожен смайл і кожне жирне слово стоять явно. Саме її власник бачить і править у редакторі
const unesc = (s)=>s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
function toMarkup(html, url){
  return html.replace(/<blockquote[^>]*>([^]*?)<\/blockquote>/g, (_, q)=>q.split("\n").map(l=>"> " + l).join("\n"))
    .replace(/<tg-emoji emoji-id="(\d+)">([^<]*)<\/tg-emoji>/g, "{$2:$1}").replace(/<\/?i>/g, "").replace(/<u>(?:<b>)?([^]*?)(?:<\/b>)?<\/u>/g, "__$1__").replace(/<\/?b>/g, "*")
    .replace(/<a href="([^"]*)">([^]*?)<\/a>/g, (_, to, w)=>`[${w}]${unesc(to) === url ? "" : `(${to})`}`)
    .replace(/^— /gm, "- ").split("\n").map(unesc).join("\n");
}
// Смайл турніру за початком його назви: «PGL Bucharest 2026» -> логотип PGL Bucharest. Порожньо, якщо турнір невідомий
function eventSmile(name, names = {}){
  const hit = [...allNames(names)].filter(([n, x])=>x.event && name.startsWith(n) && !/^[\p{L}\p{N}]/u.test(name.slice(n.length))).sort((a, b)=>b[0].length - a[0].length)[0]?.[1];
  return hit ? `{${hit.char}:${hit.id}}` : undefined;
}
// Усі назви зі своїм смайлом для пошуку в редакторі: [id, символ, назва, інші написання]
function named(names = {}){
  const list = new Map();
  for(const [n, x] of new Map([...BASE, ...Object.entries(names)])) list.has(x.id) ? list.get(x.id).push(n) : list.set(x.id, [x.id, x.char, n]);
  return [...list.values()];
}
const startsKnown = (html)=>/^(<[abi][^>]*>)*<tg-emoji/.test(html);

// Ставить посилання на слово готового допису, яке ще нікуди не веде. Шукаємо після попереднього посилання: спершу дієслово, потім найдовше слово. null, якщо слів немає
const DULL = new Set("після через також вчора сьогодні завтра цього якого яких тепер разом перед проти близько більше менше лише поки коли щоб якщо тому його їхній свого своїй буде були була було було один одного може можуть українець українці українка".split(" "));
function linkWord(html, url){
  const open = { a:0, "tg-emoji":0, blockquote:0 }, words = [];
  let after = false;
  for(const m of html.matchAll(/<(\/?)([\w-]+)[^>]*>|&[#\w]+;|[\p{L}\p{N}](?:[\p{L}\p{N}'’ʼ-]*[\p{L}\p{N}])?/gu)){
    if(m[2]){ if(m[2] in open) open[m[2]] += m[1] ? -1 : 1; if(m[1] && m[2] === "a"){ after = true; words.forEach(w=>{ w.after = false; }); } continue; }
    if(m[0][0] === "&" || open.a || open["tg-emoji"] || !/\p{L}{3}/u.test(m[0])) continue;
    if(html[m.index - 1] === "#") continue;         // хештег
    const w = m[0], ua = /^[а-яіїєґ'’ʼ-]{5,}$/.test(w) && !DULL.has(w);
    words.push({ w, at:m.index, after, rank:open.blockquote ? 0 : !ua ? 1 : /([аиіоуюяе]в|[аиіоуюяе]л[аои]|вся|л[аои]ся|[ую]ть|[ую]ться|[иї]ть|[иї]ться)$/.test(w) ? 3 : /(ий|ій|ого|ому|их|іх|ої|ше|че)$/.test(w) ? 1.5 : 2 });
  }
  const best = words.sort((a, b)=>b.rank - a.rank || b.after - a.after || (a.rank === 2 ? b.w.length - a.w.length : 0) || a.at - b.at)[0];
  return best ? `${html.slice(0, best.at)}<a href="${esc(url)}">${best.w}</a>${html.slice(best.at + best.w.length)}` : null;
}

const plain = (html)=>html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const hasLink = (s)=>/\[[^\s[\]][^[\]\n]{0,159}\](?!\()/.test(s);

// Оформлення, яке власник зробив у самому Telegram -> наша розмітка: *жирне*, [слово](адреса), «> » на початку рядків цитати
function fromMessage(text, entities = []){
  const put = new Map(), add = (i, s, before)=>put.set(i, before ? s + (put.get(i) || "") : (put.get(i) || "") + s);
  // емодзі останні, щоб їхні дужки стояли впритул до самого смайла
  for(const e of [...entities].sort((a, b)=>(a.type === "custom_emoji") - (b.type === "custom_emoji"))){
    if(e.type === "custom_emoji"){ add(e.offset, "{"); add(e.offset + e.length, `:${e.custom_emoji_id}}`, true); continue; }
    const raw = text.slice(e.offset, e.offset + e.length), from = e.offset + raw.length - raw.trimStart().length, to = e.offset + raw.trimEnd().length;
    if(to <= from) continue;
    if(/blockquote/.test(e.type)){ add(from, "> ", true); for(let i = from; i < to; i++) if(text[i] === "\n") add(i + 1, "> ", true); }
    else if(e.type === "text_link"){ add(from, "["); add(to, `](${e.url})`, true); }
    else if(e.type === "underline"){ add(from, "__"); add(to, "__", true); }
    else if(e.type === "bold"){ let i = from; for(const line of text.slice(from, to).split("\n")){ if(line.trim()){ add(i, "*"); add(i + line.trimEnd().length, "*", true); } i += line.length + 1; } }
  }
  let out = "";
  for(let i = 0; i <= text.length; i++) out += (put.get(i) || "") + (text[i] || "");
  return out.replace(/(?:\*__|__\*)([^*_\n]+)(?:\*__|__\*)/g, "__$1__");
}

module.exports = { TEAMS:TEAMS.split("\n").map(l=>l.match(/^[^,]+?(?=,| \S+ \d+$)/)[0]), points, HEART, WHITE, whiten, isDigit, fromMessage, table:allNames, linkWord, eventSmile, named, toMarkup, strip, park, hasToken:(s)=>TOKEN.test(s), ACCENTS, KNOWN:[...BASE.keys()], IDS:[...new Set([...Object.values(ACCENTS), ...[...BASE.values()].map(x=>x.id)])], accent, tg, formatter, startsKnown, plain, hasLink };
