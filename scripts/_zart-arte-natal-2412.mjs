// 21/12 v2 (Guto: "uns detalhes mais Natal, achei meio engessada a foto"): foto em polaroide inclinada com tom quente,
// fio de luzinhas no topo, brilhos dourados, "Feliz Natal" dourado. Tudo desenhado (sem imagem de IA), foto real do encontro.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
import sharp from 'sharp'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const S = await jiti.import(path.join(RAIZ, 'lib/maia/stories.ts'))
const neg = await db.um('negocios', { id: 'fb0da70b-b512-45bc-9429-7016384f48e6' })
const logo = (await S.logoDataUri(neg))?.replace(/^escuro:/, ''), T = S.texto
const PASTA = 'C:/Users/carre/Desktop/Clientes/Loterica do Zart/Post Natal 24-12'
const W = 1080, H = 1350, PW = 900
const tratada = await sharp(path.join(PASTA, 'encontro-fim-de-ano.jpeg')).rotate().median(3)
  .modulate({ brightness: 1.14, saturation: 1.1 }).linear([1.07, 1.0, 0.92], [2, 0, -6]).sharpen({ sigma: 0.8 })
  .resize({ width: PW }).jpeg({ quality: 92 }).toBuffer()
const PH = (await sharp(tratada).metadata()).height
const foto = 'data:image/jpeg;base64,' + tratada.toString('base64')
const pad = 22, base = 92, FW = PW + pad * 2, FH = PH + pad + base, cx = W / 2, cy = 640
let s = `<defs>
<radialGradient id="g" cx="0.5" cy="0.42" r="0.8"><stop offset="0" stop-color="#1e44b0"/><stop offset="0.6" stop-color="#11308a"/><stop offset="1" stop-color="#0a1b52"/></radialGradient>
<radialGradient id="luz" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<filter id="sombra" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000" flood-opacity="0.45"/></filter>
<filter id="brilho" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="7"/></filter>
</defs>`
s += `<rect width="${W}" height="${H}" fill="url(#g)"/>`
// brilhos dourados (estrelinhas de 4 pontas) nas bordas
const estrela = (x, y, r, o) => `<path d="M${x} ${y - r} Q${x + r * 0.18} ${y - r * 0.18} ${x + r} ${y} Q${x + r * 0.18} ${y + r * 0.18} ${x} ${y + r} Q${x - r * 0.18} ${y + r * 0.18} ${x - r} ${y} Q${x - r * 0.18} ${y - r * 0.18} ${x} ${y - r}Z" fill="#ffd166" opacity="${o}"/>`
for (const [x, y, r, o] of [[70, 260, 16, .8], [1010, 300, 12, .7], [45, 760, 10, .55], [1035, 820, 18, .8], [95, 1040, 13, .7], [985, 1060, 11, .6], [60, 1290, 9, .5], [1020, 1250, 14, .7], [1040, 560, 8, .5], [30, 520, 7, .5], [880, 205, 9, .55], [200, 210, 8, .5]]) s += estrela(x, y, r, o)
for (let i = 0; i < 40; i++) { const x = (i * 263) % W, y = 230 + ((i * 397) % 1100); if (x > 70 && x < 1010 && y > 220) continue; s += `<circle cx="${x}" cy="${y}" r="${2 + (i % 3)}" fill="#fff" opacity="${0.25 + (i % 4) * 0.1}"/>` }
// fio de luzinhas no topo
const bez = t => { const x0 = -20, y0 = 30, x1 = W / 2, y1 = 150, x2 = W + 20, y2 = 30; return [(1 - t) ** 2 * x0 + 2 * (1 - t) * t * x1 + t * t * x2, (1 - t) ** 2 * y0 + 2 * (1 - t) * t * y1 + t * t * y2] }
s += `<path d="M-20 30 Q${W / 2} 150 ${W + 20} 30" stroke="#0d3b24" stroke-width="5" fill="none"/>`
const cores = ['#ff3b3b', '#ffd166', '#38d47a', '#ff8a1f', '#ffffff']
for (let i = 1; i < 18; i++) { const [x, y] = bez(i / 18), c = cores[i % cores.length]; s += `<circle cx="${x}" cy="${y + 22}" r="22" fill="${c}" opacity="0.45" filter="url(#brilho)"/><rect x="${x - 5}" y="${y}" width="10" height="9" rx="2" fill="#2b4a3a"/><ellipse cx="${x}" cy="${y + 22}" rx="9" ry="13" fill="${c}"/><ellipse cx="${x - 3}" cy="${y + 17}" rx="3" ry="4" fill="#fff" opacity="0.7"/>` }
if (logo) s += `<image href="${logo}" x="${W / 2 - 170}" y="150" width="340" height="100" preserveAspectRatio="xMidYMid meet"/>`
// polaroide inclinada
s += `<g transform="rotate(-3 ${cx} ${cy})" filter="url(#sombra)"><rect x="${cx - FW / 2}" y="${cy - FH / 2}" width="${FW}" height="${FH}" rx="6" fill="#fffdf7"/>`
s += `<image href="${foto}" x="${cx - PW / 2}" y="${cy - FH / 2 + pad}" width="${PW}" height="${PH}"/>`
s += await T('Encontro de fim de ano · 2026', cx, cy + FH / 2 - 34, 36, '#0b1f5c', 'bold', 'meio')
s += `</g>`
// fita vermelha presa no canto da foto
s += `<g transform="rotate(-38 ${cx - FW / 2 + 40} ${cy - FH / 2 + 10})"><rect x="${cx - FW / 2 - 40}" y="${cy - FH / 2 - 8}" width="170" height="38" fill="#d7263d" opacity="0.92"/></g>`
s += `<g transform="rotate(38 ${cx + FW / 2 - 40} ${cy - FH / 2 + 10})"><rect x="${cx + FW / 2 - 130}" y="${cy - FH / 2 - 8}" width="170" height="38" fill="#d7263d" opacity="0.92"/></g>`
const y0 = cy + FH / 2 + 40
s += await T('Feliz Natal', W / 2, y0 + 110, 124, '#ffd166', 'extrabold', 'meio', W - 120)
s += await T('da família Lotérica do Zart para a sua', W / 2, y0 + 180, 44, '#ffffff', 'extrabold', 'meio', W - 140)
s += await T('Obrigado por estar com a gente em 2026', W / 2, y0 + 240, 34, '#c9d6ff', 'semibold', 'meio', W - 140)
const out = path.join(PASTA, 'post-natal-4x5.png')
fs.writeFileSync(out, await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${s}</svg>`)).png().toBuffer())
console.log(out, 'polaroide', FH, 'fim', y0 + 240)
