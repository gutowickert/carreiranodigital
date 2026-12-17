// 17/12 (Guto: "cria uns 3 anúncios em imagem pra eles aprovarem"; sem "faltam X dias", que desatualiza): 3 anúncios com as fotos
// novas da equipe de gorro de Papai Noel, no padrão das imagens de 11/12 (_zart-imagens-virada.mjs). Só gera arquivos.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
import sharp from 'sharp'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const S = await jiti.import(path.join(RAIZ, 'lib/maia/stories.ts'))
const neg = await db.um('negocios', { id: 'fb0da70b-b512-45bc-9429-7016384f48e6' })
const logo = await S.logoDataUri(neg)
const AZUL = '#0b1f5c', LARANJA = '#ff6a00', k = S.corDoJogo('Mega da Virada', neg), T = S.texto
const TAM = { feed: [1080, 1350], stories: [1080, 1920] }
const FOTOS = 'C:/Users/carre/Desktop/Clientes/Loterica do Zart/Boloes Virada/atualizadas-17-12/'
const ANUNCIOS = [
  { nome: '1-equipe', foto: 'WhatsApp Image 2026-12-17 at 11.55.06.jpeg', pos: 0.08, topo: 'MEGA DA VIRADA', l1: 'prêmio estimado', grande: 'R$ 1 bilhão', l2: 'bolão oficial · cota a partir de R$ 40', p1: 'Escolha sua cota pelo WhatsApp', p2: 'a nossa equipe separa pra você' },
  { nome: '2-cota-40', foto: 'WhatsApp Image 2026-12-17 at 11.55.06 (2).jpeg', pos: 0.3, topo: 'BOLÃO DA VIRADA', l1: 'cota a partir de', grande: 'R$ 40', l2: 'prêmio estimado de R$ 1 bilhão', p1: 'Divida o jogo e o prêmio', p2: 'bolão oficial da Caixa, pelo WhatsApp' },
  { nome: '3-torcida', foto: 'WhatsApp Image 2026-12-17 at 11.55.07 (1).jpeg', pos: 0.17, topo: 'A TORCIDA JÁ COMEÇOU', l1: 'Mega da Virada · prêmio estimado', grande: 'R$ 1 bilhão', l2: 'bolões a partir de R$ 40', p1: 'Garanta sua cota pelo WhatsApp', p2: 'sem sair de casa' },
]
// pos = de onde a janela começa, em fração da altura da foto (0 = topo); a janela fica dentro da foto
const recorta = async (buf, w, h, pos) => { const r = await sharp(buf).rotate().resize({ width: w }).toBuffer(), H = (await sharp(r).metadata()).height; const top = Math.max(0, Math.min(H - h, Math.round(H * pos))); const img = H >= h ? sharp(r).extract({ left: 0, top, width: w, height: h }) : sharp(r).resize(w, h, { fit: 'cover' }); return 'data:image/jpeg;base64,' + (await img.jpeg({ quality: 88 }).toBuffer()).toString('base64') }
const png = (s, w, h) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${s}</svg>`)).png().toBuffer()
const selo = async (cx, cy, r = 50) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${AZUL}" stroke="#fff" stroke-width="5"/>` + await T('18+', cx, cy + r * 0.27, r * 0.74, '#fff', 'extrabold', 'meio')
async function bloco(a, x, y, w, e) {
  let s = '', yy = y
  yy += 78 * e; s += await T(a.topo, x + w / 2, yy, 84 * e, k.tinta, 'extrabold', 'meio', w - 60)
  yy += 60 * e; s += await T(a.l1, x + w / 2, yy, 42 * e, k.tinta, 'semibold', 'meio', w - 60)
  yy += 128 * e; s += await T(a.grande, x + w / 2, yy, 128 * e, k.tinta, 'extrabold', 'meio', w - 50)
  yy += 72 * e; s += await T(a.l2, x + w / 2, yy, 42 * e, k.tinta, 'semibold', 'meio', w - 60)
  return { s, altura: yy - y + 30 * e }
}
async function arte(a, f) {
  const [W, H] = TAM[f], buf = fs.readFileSync(FOTOS + a.foto)
  const fotoY = f === 'feed' ? 0 : 0, fotoH = f === 'feed' ? 860 : 1240
  let s = `<defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${AZUL}" stop-opacity="0.9"/><stop offset="1" stop-color="${AZUL}" stop-opacity="0"/></linearGradient><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${AZUL}" stop-opacity="0"/><stop offset="1" stop-color="${AZUL}" stop-opacity="1"/></linearGradient></defs>`
  s += `<rect width="${W}" height="${H}" fill="${AZUL}"/><image href="${await recorta(buf, W, fotoH, a.pos)}" x="0" y="${fotoY}" width="${W}" height="${fotoH}" preserveAspectRatio="xMidYMid slice"/>`
  const topo = f === 'feed' ? 0 : 140
  s += `<rect x="0" y="0" width="${W}" height="${topo + 230}" fill="url(#c)"/>`
  if (logo) s += `<image href="${logo.replace(/^escuro:/, '')}" x="${W / 2 - 210}" y="${topo + 26}" width="420" height="128" preserveAspectRatio="xMidYMid meet"/>`
  s += await selo(W - 90, topo + 90, 46)
  s += `<rect x="0" y="${fotoH - 220}" width="${W}" height="221" fill="url(#b)"/>`
  const e = 0.74, b0 = await bloco(a, 60, 0, W - 120, e)
  const cartaoY = f === 'feed' ? 760 : 1180
  s += `<rect x="60" y="${cartaoY}" width="${W - 120}" height="${b0.altura + 30}" rx="36" fill="${k.fundo}"${k.borda ? ` stroke="${k.borda}" stroke-width="5"` : ' stroke="#fff" stroke-width="4"'}/>`
  s += (await bloco(a, 60, cartaoY + 18, W - 120, e)).s
  const py = cartaoY + b0.altura + 56
  s += `<rect x="70" y="${py}" width="${W - 140}" height="128" rx="40" fill="${LARANJA}"/>`
  s += await T(a.p1, W / 2, py + 58, 46, '#fff', 'extrabold', 'meio', W - 200)
  s += await T(a.p2, W / 2, py + 104, 34, '#fff', 'semibold', 'meio', W - 200)
  s += await T('Lotérica do Zart, Estrela. Proibido para menores de 18 anos.', W / 2, py + 172, 28, '#fff', 'semibold', 'meio', W - 100)
  return png(s, W, H)
}
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true })
for (const a of ANUNCIOS) for (const f of ['feed', 'stories']) { const n = `zart-virada-${a.nome}-${f === 'feed' ? '4x5' : '9x16'}.png`; fs.writeFileSync(path.join(out, n), await arte(a, f)); console.log(n) }
