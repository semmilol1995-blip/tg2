// Повтори в новині: речення, яке вже сказано на картці, вище в дописі або в цитаті
const SKIP = new Set("або але без був була були буде від він вона вони воно для його йому ним них нею йому їхній щоб який яка яке які яких якого якій якою яким чия чиї над під при про раз так там тут тим той том тому того цей цим цього цьому цей ця ціє ці цих став стала стало стали стане також після перед через серед зокрема лише вже поки ще коли тепер саме свій своя своє свої свого своїй своїм своєму своїх своєю проти між разом один одна одне".split(" "));
// Основи слів замість словника відмінків: «виступів» і «виступи» мають однаковий початок
const words = (s)=>(String(s || "").toLowerCase().replace(/[’'ʼ]/g, "").match(/[\p{L}\p{N}]+/gu) || [])
  .filter(w=>/\d/.test(w) || w.length > 2 && !SKIP.has(w)).map(w=>/^\p{Script=Cyrillic}+$/u.test(w) ? w.slice(0, 5) : w);
const sentences = (s)=>s.split(/(?<=[.!?…])\s+(?=[*[«"]*\p{Lu})/u);

// Нове число чи назва латиницею це вже нова інформація, решту слів порівнюємо за часткою
function said(s, known){
  const all = [...new Set(words(s))];
  if(all.length < 2 || all.some(w=>!known.has(w) && !/^\p{Script=Cyrillic}+$/u.test(w))) return false;
  return all.filter(w=>known.has(w)).length / all.length >= .7;
}

// Новина без повторів і список прибраного
function prune({ title, lead, text, quote }){
  const cut = [], known = new Set(words(title));
  const keep = (s)=>{
    if(said(s, known)){ cut.push(s); return false; }
    words(s).forEach(w=>known.add(w));
    return true;
  };
  const first = sentences(lead.trim()), kept = first.filter(keep);
  words(quote).forEach(w=>known.add(w));
  const rows = text.split("\n").map(row=>!row.trim() ? "" : /^\s*[-•] /.test(row) ? keep(row) ? row : null : sentences(row).filter(keep).join(" ") || null).filter(r=>r !== null);
  let body = rows.join("\n").replace(/\n{3,}/g, "\n\n").trim(), top = kept.join(" ");
  if(!top && lead.trim()){
    // Перший рядок лише переказував заголовок: його місце займає наступний абзац. Перед списком чи цитатою він потрібен як підводка
    const [next, ...rest] = body.split(/\n+/);
    if(next && !/^[-•] /.test(next)){ top = next; body = rest.join("\n\n").trim(); }
    else{ top = lead.trim(); cut.splice(0, first.length); }
  }
  return { lead:top, text:body, cut };
}

module.exports = { prune, said:(s, before)=>said(s, new Set(words(before))) };
