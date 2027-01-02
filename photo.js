// Покращення фото гравців: збільшення з 400 до 1200 px + чіткість, без обідка по контуру.
let sharp = null;
try{ sharp = require("sharp"); }catch(e){ console.log("Немає sharp: фото гравців без покращення"); }

const W = 1200;

// Плавно розчиняє низ фото, щоб футболка не обривалася рівною лінією
function fadeBottom(px, w, h){
  let last = h - 1;
  row: for(;last>0;last--) for(let x=0;x<w;x+=4) if(px[(last*w+x)*4+3] > 40) break row;
  const size = Math.round(last * .2);
  for(let y=Math.max(0, last-size);y<h;y++){
    const k = Math.max(0, (last - y) / size);
    for(let x=0;x<w;x++) px[(y*w+x)*4+3] *= k;
  }
}

// Готове велике фото: лише розмір і плавний низ
async function finish(buf){
  const { data, info } = await sharp(buf).resize({ width:W }).ensureAlpha().raw().toBuffer({ resolveWithObject:true });
  fadeBottom(data, info.width, info.height);
  return sharp(data, { raw:{ width:info.width, height:info.height, channels:4 } }).webp({ quality:90 }).toBuffer();
}

// fade: низ розчиняється, як у портретів; предметам це не треба
async function enhance(buf, fade = true){
  if(!sharp) return buf;
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject:true });
  const w = info.width, h = info.height;
  if(w >= 900) return fade ? finish(buf) : buf; // уже велике

  const H = Math.round(h * W / w), n = w * h;
  // колір під краєм продовжуємо назовні, щоб на контурі не було темних і світлих крапок
  const col = Buffer.alloc(n * 3);
  let known = new Uint8Array(n);
  for(let i=0;i<n;i++){
    known[i] = data[i*4+3] > 235 ? 1 : 0;
    for(let c=0;c<3;c++) col[i*3+c] = data[i*4+c];
  }
  for(let k=0;k<8;k++){
    const next = Uint8Array.from(known);
    for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++){
      const i = y*w+x;
      if(known[i]) continue;
      let r=0, g=0, b=0, c=0;
      for(const d of [-1,1,-w,w,-w-1,-w+1,w-1,w+1]){
        const j = i+d;
        if(known[j]){ r+=col[j*3]; g+=col[j*3+1]; b+=col[j*3+2]; c++; }
      }
      if(c){ col[i*3]=r/c; col[i*3+1]=g/c; col[i*3+2]=b/c; next[i]=1; }
    }
    known = next;
  }
  const raw = { raw:{ width:w, height:h, channels:3 } }, big = { raw:{ width:W, height:H, channels:3 } };
  const soft = await sharp(col, raw).resize(W, H, { kernel:"cubic" }).removeAlpha().raw().toBuffer();
  const step = await sharp(col, raw).resize(w*2, h*2, { kernel:"lanczos3" }).sharpen({ sigma:1.1, m1:.4, m2:2 }).png().toBuffer();
  const crisp = await sharp(step).resize(W, H, { kernel:"lanczos3" }).sharpen({ sigma:1.7, m1:.3, m2:2.2 }).removeAlpha().raw().toBuffer();

  const one = Buffer.alloc(n);
  for(let i=0;i<n;i++) one[i] = data[i*4+3];
  const A = { raw:{ width:w, height:h, channels:1 } };
  const alpha = await sharp(one, A).resize(W, H, { kernel:"cubic" }).blur(1.2).toColourspace("b-w").raw().toBuffer();
  const inner = await sharp(one, A).resize(W, H, { kernel:"cubic" }).blur(5).toColourspace("b-w").raw().toBuffer();

  const out = Buffer.alloc(W * H * 4);
  for(let i=0;i<W*H;i++){
    // біля краю м'яка версія, всередині чітка
    const m = Math.min(1, Math.max(0, (inner[i] - 215) / 38));
    for(let c=0;c<3;c++) out[i*4+c] = soft[i*3+c] * (1-m) + crisp[i*3+c] * m;
    out[i*4+3] = Math.min(255, Math.max(0, (alpha[i] - 70) * 1.6));
  }
  if(fade) fadeBottom(out, W, H);
  return sharp(out, { raw:{ width:W, height:H, channels:4 } }).webp({ quality:92 }).toBuffer();
}

// Мапи важать по 3 МБ: зменшуємо для швидкого рендеру
const shrink = (file, width)=>sharp ? sharp(file).resize({ width, withoutEnlargement:true }).webp({ quality:88 }).toBuffer() : null;

module.exports = { enhance, finish, shrink };
