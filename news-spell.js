// Перевірка правопису: Claude повертає виправлений текст, а цей файл бере з нього лише справжні виправлення помилок.
// Слово, замінене іншим, назва, число, смайл, посилання чи розмітка лишаються такими, як їх написав власник
const TWIN = Object.fromEntries([..."aceiopxy"].map((c, i)=>[c, "асеіорху"[i]]));   // латинські двійники українських літер
const letters = (s)=>s.toLowerCase().replace(/[aceiopxy]/g, (c)=>TWIN[c]).replace(/[^\p{Script=Cyrillic}a-z]/gu, "");
// Усе, крім українських літер і звичайних розділових знаків. Латинська літера всередині українського слова («нoвина») теж помилка
const frame = (s)=>(s.match(/\]\([^)]*\)/g) || []).join("") + "|" + s.replace(/\]\([^)]*\)/g, "]").replace(/\p{L}+/gu, (w)=>/\p{Script=Cyrillic}/u.test(w) || w.length === 1 && /[aiocexpy]/i.test(w) && !/[A-Z]/.test(w) ? "" : w)
  .replace(/,\s*(?!\d)/g, "").replace(/(?<![A-Za-z\d])[\s'’ʼ"«»“”„.,:;!?…—–-]+|[\s'’ʼ"«»“”„.,:;!?…—–-]+(?![A-Za-z\d])/g, "");
function far(a, b){
  let row = Array.from({ length:b.length + 1 }, (_, i)=>i);
  for(let i = 1; i <= a.length; i++){
    const next = [i];
    for(let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
const nots = (words)=>words.filter(w=>letters(w) === "не").length;
// Чи це те саме слово, лише написане правильно. «Не» можна злити зі словом або відділити, але не додати чи прибрати
function typo(was, now){
  const a = was.join(" "), b = now.join(" "), x = letters(a), y = letters(b);
  if(frame(a) !== frame(b)) return false;
  if(x === y) return true;
  if(!x || !y || nots(was) !== nots(now) && x.split("не").length !== y.split("не").length) return false;
  return far(x, y) <= Math.max(1, Math.floor(Math.max(x.length, y.length) * .4));
}

// Спільні слова двох рядків -> проміжки, де вони різняться: [[було], [стало]] або слово, яке збіглося
function diff(a, b){
  const n = Array.from({ length:a.length + 1 }, ()=>new Uint16Array(b.length + 1));
  for(let i = a.length - 1; i >= 0; i--) for(let j = b.length - 1; j >= 0; j--) n[i][j] = a[i] === b[j] ? n[i + 1][j + 1] + 1 : Math.max(n[i + 1][j], n[i][j + 1]);
  const out = [];
  let i = 0, j = 0, gap = null;
  while(i < a.length || j < b.length){
    if(i < a.length && j < b.length && a[i] === b[j]){ gap = null; out.push(a[i]); i++; j++; continue; }
    if(!gap) out.push(gap = [[], []]);
    if(j >= b.length || i < a.length && n[i + 1][j] >= n[i][j + 1]) gap[0].push(a[i++]); else gap[1].push(b[j++]);
  }
  return out;
}

const HEAD = /^(?:>\s?)?(?:[-–—•]\s)?/;
function line(was, now, fixes){
  const head = was.match(HEAD)[0], split = (s)=>s.replace(HEAD, "").split(/\s+/).filter(Boolean), out = [];
  const take = (a, b)=>{
    const twice = !b.length && a.length === 1 && out.length && letters(a[0]) && letters(a[0]) === letters(out.at(-1)) && frame(a[0]) === frame("");
    if(!twice && !typo(a, b)) return out.push(...a);
    fixes.push({ was:twice ? `${out.at(-1)} ${a[0]}` : a.join(" "), now:twice ? out.at(-1) : b.join(" ") }); out.push(...b);
  };
  for(const x of diff(split(was), split(now))){
    if(typeof x === "string") out.push(x);
    else if(x[0].length === x[1].length) x[0].forEach((w, i)=>take([w], [x[1][i]]));
    else take(...x);
  }
  return head + out.join(" ");
}
// Повертає { text, fixes:[{ was, now }] }. Порожні рядки Claude може згубити, а от рядків із текстом має бути стільки ж
function merge(was, now){
  const rows = String(was || "").split("\n"), fresh = String(now || "").split("\n").filter(r=>r.trim()), fixes = [];
  if(rows.filter(r=>r.trim()).length !== fresh.length) return null;
  return { text:rows.map(r=>r.trim() ? line(r, fresh.shift(), fixes) : r).join("\n"), fixes };
}
module.exports = { merge };
