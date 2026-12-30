// Тимчасова діагностика: раз на 15 хвилин пише в журнал, що займає пам'ять. Рядок MEM, усі числа в МБ.
// anon: пам'ять програм, file: файли, які система тримає про запас і віддасть сама
const fs = require("fs");
const CG = "/sys/fs/cgroup/";          // друга назва в кожній парі: старіша версія cgroup
const mb = (n)=>Math.round(n / 1048576);
const read = (f)=>{ try{ return fs.readFileSync(f, "utf8"); }catch(e){ return ""; } };
function processes(){
  const all = {};
  for(const id of fs.readdirSync("/proc").filter(x=>/^\d+$/.test(x))){
    const s = read(`/proc/${id}/status`), name = s.match(/^Name:\s*(.+)/m)?.[1], kb = +s.match(/^RssAnon:\s*(\d+)/m)?.[1];
    if(!name || !kb) continue;
    const p = all[name] ||= { n:0, mb:0 };
    p.n++; p.mb += kb / 1024;
  }
  return Object.entries(all).map(([k, p])=>`${k} x${p.n} ${Math.round(p.mb)}`).join(", ");
}
function line(){
  const m = process.memoryUsage(), stat = Object.fromEntries((read(CG + "memory.stat") || read(CG + "memory/memory.stat")).trim().split("\n").map(l=>l.split(" ")));
  const own = [["anon", "total_rss"], ["file", "total_cache"], ["shmem"], ["slab"]].map(([k, old])=>`${k} ${mb(+(stat[k] || stat[old])) || 0}`).join(", ");
  return `MEM бот rss ${mb(m.rss)}, heap ${mb(m.heapUsed)}/${mb(m.heapTotal)}, external ${mb(m.external)} | усього ${mb(+(read(CG + "memory.current") || read(CG + "memory/memory.usage_in_bytes"))) || "?"}: ${own} | процеси: ${processes()}`;
}
const log = ()=>{ try{ console.log(line()); }catch(e){ console.log("MEM:", e.message); } };
if(process.platform === "linux"){ setTimeout(log, 60 * 1000).unref(); setInterval(log, 15 * 60 * 1000).unref(); }
module.exports = { line };
