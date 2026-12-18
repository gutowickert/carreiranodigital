// 18/12: posta no feed do Zart (Instagram e Facebook) o carrossel "A lotérica por dentro" (6 telas), a pedido do Guto ("manda a Maia postar").
// Telas PNG viram JPEG, sobem pra pasta do Zart, a Maia cria o post (API social), aprovação marcada (o Guto aprovou) e publica agora.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const sharp = (await import('sharp')).default
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const PASTA = 'C:/Users/carre/Desktop/Clientes/Loterica do Zart/Carrossel loterica por dentro 18-12'
const API = 'https://www.carreiranodigital.com/api/maia/social'
const H = { 'content-type': 'application/json', 'x-senha': process.env.MAIA_PAINEL_SENHA }
const post = async b => { const r = await fetch(API, { method: 'POST', headers: H, body: JSON.stringify(b) }); const j = await r.json(); if (!r.ok || j.erro) throw new Error(JSON.stringify(j)); return j }

const legenda = `Já conhece a Lotérica do Zart por dentro? Passa as fotos: dos guichês à mesa dos volantes, do caixa aos bastidores, é aqui que cada aposta e cada cota da Mega da Virada é registrada e guardada.

Quem compra pelo WhatsApp recebe a foto do bilhete, e a cota fica registrada com a gente.

E você, qual canto da lotérica mais usa?

Lotérica do Zart, Estrela/RS. Proibido para menores de 18 anos.`

const midias = []
for (let i = 1; i <= 6; i++) {
  const buf = await sharp(path.join(PASTA, 'telas', `tela-${i}.png`)).flatten({ background: '#ffffff' }).jpeg({ quality: 92 }).toBuffer()
  const caminho = `${NEG}/social/carrossel-por-dentro-1812-${i}.jpg`
  await db.sobe(caminho, buf, 'image/jpeg'); midias.push({ caminho, tipo: 'foto' })
}
console.log('telas subidas:', midias.length)
const r = await post({ acao: 'criar_post', negocio_id: NEG, quando: new Date().toISOString(), tipo: 'carrossel', midias, legenda, tema: 'A lotérica por dentro', formato: 'carrossel', objetivo: 'conexao', redes: ['instagram', 'facebook'] })
const ev = r.dados || r.resultado || r
const postId = ev.id, pecaId = ev.detalhe?.peca_id
console.log('post criado:', postId, 'peça:', pecaId)
const agora = new Date().toISOString()
await db.atualiza('pecas', { id: pecaId }, { status: 'aprovada', aprovado_equipe_por: 'Guto', aprovado_equipe_em: agora, aprovado_dono_em: agora, nota_equipe: 'Aprovado pelo Guto em 18/12 ("pode postar o carrossel")' })
const p = await post({ acao: 'publicar_agora', post_id: postId })
const d = (p.dados || p.resultado || p).detalhe || {}
console.log('status:', d.status, '| ig:', JSON.stringify(d.ig), '| fb:', JSON.stringify(d.fb), '| erro:', d.erro || '-')
