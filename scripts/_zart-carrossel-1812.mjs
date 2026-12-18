// 18/12 (Guto: "baixei as fotos da lotérica que a Maia pediu pro carrossel, faz lá"; pauta de 17/12 "A lotérica por dentro,
// canto por canto"): 6 telas 4x5, uma foto real diferente em cada (carrossel desconstruído), na ordem em que o cliente passa
// e depois os bastidores. Só gera arquivos (Rodrigo aprova; ele quer usar também como anúncio).
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
import sharp from 'sharp'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const S = await jiti.import(path.join(RAIZ, 'lib/maia/stories.ts'))
const neg = await db.um('negocios', { id: 'fb0da70b-b512-45bc-9429-7016384f48e6' })
const logo = await S.logoDataUri(neg), T = S.texto
const AZUL = '#0b1f5c', LARANJA = '#ff6a00', W = 1080, H = 1350
const PASTA = 'C:/Users/carre/Desktop/Clientes/Loterica do Zart/Carrossel loterica por dentro 18-12'
const TELAS = [
  { foto: 'WA0017.jpg', pos: 0.05, capa: true, l1: 'A Lotérica do Zart', l2: 'por dentro, canto por canto', l3: 'Estrela/RS' },
  { foto: 'WA0016.jpg', pos: 0.12, l1: 'Os volantes', l2: 'de todos os jogos, com caneta e espaço pra preencher com calma.' },
  { foto: 'WA0022.jpg', pos: 0.0, l1: 'O caixa', l2: 'cada aposta e cada cota sai registrada no sistema da Caixa.' },
  { foto: 'WA0013.jpg', pos: 0.0, l1: 'O Rodrigo', l2: 'o dono, cuida de perto de cada bolão da lotérica.' },
  { foto: 'WA0012.jpg', pos: 0.0, l1: 'A Amanda', l2: 'separa as cotas de quem compra pelo WhatsApp e manda a foto do bilhete.' },
  { foto: 'WA0021.jpg', pos: 0.1, l1: 'Os bastidores', l2: 'tudo guardado e organizado, mês a mês.' },
]
const recorta = async (buf, pos) => { const r = await sharp(buf).rotate().resize({ width: W }).toBuffer(), h = (await sharp(r).metadata()).height; const img = h >= H ? sharp(r).extract({ left: 0, top: Math.max(0, Math.min(h - H, Math.round(h * pos))), width: W, height: H }) : sharp(buf).rotate().resize(W, H, { fit: 'cover' }); return 'data:image/jpeg;base64,' + (await img.jpeg({ quality: 88 }).toBuffer()).toString('base64') }
// quebra o texto em linhas de até n letras
const linhas = (s, n) => { const out = []; let cur = ''; for (const w of s.split(' ')) { if ((cur + ' ' + w).trim().length > n) { out.push(cur.trim()); cur = w } else cur += ' ' + w } if (cur.trim()) out.push(cur.trim()); return out }
fs.mkdirSync(path.join(PASTA, 'telas'), { recursive: true })
for (const [i, t] of TELAS.entries()) {
  let s = `<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${AZUL}" stop-opacity="0"/><stop offset="0.55" stop-color="${AZUL}" stop-opacity="0.75"/><stop offset="1" stop-color="${AZUL}" stop-opacity="0.97"/></linearGradient><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${AZUL}" stop-opacity="0.85"/><stop offset="1" stop-color="${AZUL}" stop-opacity="0"/></linearGradient></defs>`
  s += `<image href="${await recorta(fs.readFileSync(path.join(PASTA, 'fotos', t.foto)), t.pos)}" x="0" y="0" width="${W}" height="${H}"/>`
  if (t.capa) {
    s += `<rect x="0" y="0" width="${W}" height="260" fill="url(#c)"/>`
    if (logo) s += `<image href="${logo.replace(/^escuro:/, '')}" x="${W / 2 - 220}" y="40" width="440" height="134" preserveAspectRatio="xMidYMid meet"/>`
    s += `<rect x="0" y="${H - 560}" width="${W}" height="560" fill="url(#b)"/>`
    s += await T(t.l1, W / 2, H - 290, 86, '#fff', 'extrabold', 'meio', W - 80)
    s += await T(t.l2, W / 2, H - 200, 56, '#ffc21a', 'extrabold', 'meio', W - 80)
    s += `<rect x="${W / 2 - 190}" y="${H - 150}" width="380" height="70" rx="35" fill="${LARANJA}"/>`
    s += await T('arrasta pro lado', W / 2, H - 103, 34, '#fff', 'bold', 'meio')
  } else {
    const ls = linhas(t.l2, 30)
    const alto = 130 + ls.length * 62
    s += `<rect x="0" y="${H - alto - 260}" width="${W}" height="${alto + 260}" fill="url(#b)"/>`
    s += `<rect x="60" y="${H - alto - 20}" width="10" height="${alto - 50}" rx="5" fill="${LARANJA}"/>`
    s += await T(t.l1, 95, H - alto + 50, 70, '#fff', 'extrabold', 'inicio', W - 140)
    for (const [k, l] of ls.entries()) s += await T(l, 95, H - alto + 125 + k * 62, 46, '#fff', 'semibold', 'inicio', W - 140)
    s += await T(`${i + 1}/${TELAS.length}`, W - 60, 80, 34, '#fff', 'bold', 'fim')
  }
  const n = path.join(PASTA, 'telas', `tela-${i + 1}.png`)
  fs.writeFileSync(n, await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${s}</svg>`)).png().toBuffer()); console.log(n)
}
