// Українці, на яких бот робить акцент у новинах. Це початковий список: власник править його на сайті в «Налаштуваннях»
const UA = `NAVI, NAVI Junior, B8, Monte, Passion UA, TNL
s1mple, b1t, w0nderful, dem0n, r1nkle, headtr1ck, jambo, fear, jackasmo, cairne, sdy, Woro2k, DemQQ, zeRRoFIX, npl, alex666, esenthial, kensizor, Kvem, cmtry, Dawy, Flierax, onic, cptkurtka023, SENSEi, bondik, smike
B1ad3, ANGE1, Zeus, markeloff, starix, Edward, ceh9, kr1vda`.split(/[,\n]\s*/);

// Прохання власника 02.01.2027: Virtus.pro й усе, що пов'язане з росією, в анонсах розкладу не згадуємо. Матчі на картці лишаються
const MUTED = "Virtus.pro, VP, Team Spirit, Spirit, Spirit Academy, BetBoom, BetBoom Team, PARIVISION, Aurora, Aurora Gaming, 1win, 1WIN Team, forZe, 9 Pandas, Insilio, LUNTIKI".split(", ");
module.exports = Object.assign(UA, { MUTED });
