// Склади команд з офіційного рейтингу Valve: github.com/ValveSoftware/counter-strike_regional_standings
// Новий файл виходить приблизно раз на місяць, назва містить дату. Тренерів, імен і фото там немає
const axios = require("axios");

const URL = "https://raw.githubusercontent.com/ValveSoftware/counter-strike_regional_standings/main/live";
const BACK = 100;                  // скільки днів назад шукати, коли ще нічого не маємо
const file = (day)=>`${URL}/${day.slice(0, 4)}/standings_global_${day.replace(/-/g, "_")}.md`;

// Рядки таблиці за місцем у рейтингу: [{ rank, team, five }]
function parse(text){
  return String(text).split("\n").map(l=>l.split("|").map(x=>x.trim())).filter(c=>/^\d+$/.test(c[1]) && c[3] && c[4])
    .map(c=>({ rank:+c[1], team:c[3].slice(0, 40), five:c[4].split(/,\s+/).map(x=>x.trim().slice(0, 24)).filter(Boolean).slice(0, 7) }));
}

// Найновіший список після дня after. null: нового немає
async function latest(after = "", now = Date.now()){
  const days = [];
  for(let i = 0; i < BACK; i++){ const d = new Date(now - i * 864e5).toISOString().slice(0, 10); if(d <= after) break; days.push(d); }
  // 404 означає, що того дня списку не було; усе інше це збій, і тоді краще спробувати пізніше
  const there = async (d)=>{ const { status } = await axios.head(file(d), { timeout:10000, validateStatus:(s)=>s === 200 || s === 404 }); return status === 200; };
  for(let i = 0; i < days.length; i += 8){
    const part = days.slice(i, i + 8), hit = await Promise.all(part.map(there)), n = hit.indexOf(true);
    if(n < 0) continue;
    const { data } = await axios.get(file(part[n]), { timeout:20000, responseType:"text" }), rows = parse(data);
    if(rows.length < 50) throw new Error("Рейтинг Valve має незнайомий вигляд");
    return { day:part[n], rows };
  }
  return null;
}

module.exports = { latest, parse };
