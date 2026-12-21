// 21/12: arte do post de Natal do Zart (4x5): fundo azul da marca, logo, foto real do encontro tratada (mais luz, menos ruído), "Feliz Natal"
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
const W = 1080, H = 1350, FW = 1000, FX = 40, FY = 215
const tratada = await sharp(path.join(PASTA, 'encontro-fim-de-ano.jpeg')).rotate().median(3).modulate({ brightness: 1.12, saturation: 1.08 }).linear(1.06, -6).sharpen({ sigma: 0.8 }).resize({ width: FW }).jpeg({ quality: 92 }).toBuffer()
const FH = (await sharp(tratada).metadata()).height
const foto = 'data:image/jpeg;base64,' + tratada.toString('base64')
let s = `<defs><radialGradient id="g" cx="0.5" cy="0.45" r="0.75"><stop offset="0" stop-color="#1d3fa8"/><stop offset="1" stop-color="#0b1f5c"/></radialGradient><clipPath id="cf"><rect x="${FX}" y="${FY}" width="${FW}" height="${FH}" rx="28"/></clipPath></defs>`
s += `<rect width="${W}" height="${H}" fill="url(#g)"/>`
if (logo) s += `<image href="${logo}" x="${W / 2 - 230}" y="45" width="460" height="140" preserveAspectRatio="xMidYMid meet"/>`
s += `<rect x="${FX - 8}" y="${FY - 8}" width="${FW + 16}" height="${FH + 16}" rx="34" fill="#ffffff"/>`
s += `<image href="${foto}" x="${FX}" y="${FY}" width="${FW}" height="${FH}" clip-path="url(#cf)"/>`
const y0 = FY + FH + 8
s += await T('Feliz Natal', W / 2, y0 + 140, 116, '#ffffff', 'extrabold', 'meio', W - 120)
s += await T('da família Lotérica do Zart para a sua', W / 2, y0 + 215, 46, '#ffc21a', 'extrabold', 'meio', W - 120)
s += `<rect x="${W / 2 - 60}" y="${y0 + 250}" width="120" height="8" rx="4" fill="#ff6a00"/>`
s += await T('Obrigado por estar com a gente em 2026', W / 2, y0 + 310, 38, '#ffffff', 'semibold', 'meio', W - 120)
const out = path.join(PASTA, 'post-natal-4x5.png')
fs.writeFileSync(out, await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${s}</svg>`)).png().toBuffer())
console.log(out, 'foto alt', FH, 'fim texto', y0 + 310)
