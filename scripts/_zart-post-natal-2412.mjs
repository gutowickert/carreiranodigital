// 21/12 (Guto: "baixei uma foto do encontro de final de ano da lotérica; post no dia 24 de manhã de feliz Natal"):
// foto real (equipe + famílias), sem texto por cima, agendada pra 24/12 8h no Instagram e Facebook. Arte v2 aprovada pelo Guto em 21/12 ("pode agendar o post sim").
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const sharp = (await import('sharp')).default
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const FOTO = 'C:/Users/carre/Desktop/Clientes/Loterica do Zart/Post Natal 24-12/post-natal-4x5.png'
const API = 'https://www.carreiranodigital.com/api/maia/social'
const H = { 'content-type': 'application/json', 'x-senha': process.env.MAIA_PAINEL_SENHA }
const post = async b => { const r = await fetch(API, { method: 'POST', headers: H, body: JSON.stringify(b) }); const j = await r.json(); if (!r.ok || j.erro) throw new Error(JSON.stringify(j)); return j }
const legenda = `No encontro de fim de ano, a equipe da Lotérica do Zart se reuniu com as famílias pra celebrar um ano inteiro de trabalho juntos.

Em 2026, muita gente passou pelo nosso balcão e muitas cotas saíram pelo WhatsApp. A cada cliente que confiou na gente, o nosso muito obrigado.

Feliz Natal! Que a sua noite seja com as pessoas que você mais gosta, do jeito que foi a nossa.

Lotérica do Zart, Estrela/RS.`
const buf = await sharp(FOTO).flatten({ background: '#ffffff' }).jpeg({ quality: 92 }).toBuffer()
const caminho = `${NEG}/social/natal-arte-v2-2412.jpg`
await db.sobe(caminho, buf, 'image/jpeg')
const r = await post({ acao: 'criar_post', negocio_id: NEG, quando: '2026-12-24T11:00:00.000Z', tipo: 'foto', midias: [{ caminho, tipo: 'foto' }], legenda, tema: 'Feliz Natal da equipe', formato: 'foto', objetivo: 'conexao', redes: ['instagram', 'facebook'] })
const ev = r.dados || r.resultado || r
const pecaId = ev.detalhe?.peca_id
const agora = new Date().toISOString()
await db.atualiza('pecas', { id: pecaId }, { status: 'aprovada', aprovado_equipe_por: 'Guto', aprovado_equipe_em: agora, aprovado_dono_em: agora, nota_equipe: 'Aprovado pelo Guto em 21/12: pode agendar o post sim' })
console.log('post', ev.id, 'peça', pecaId, 'quando', ev.detalhe?.quando, 'status', ev.detalhe?.status)
