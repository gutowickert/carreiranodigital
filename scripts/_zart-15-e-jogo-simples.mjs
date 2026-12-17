// 17/12 (Guto): (1) o bolão de 15 números da Virada de R$ 405,40 que vale é o do bilhete 02 03 07 12... (foto 7991995f.jpg,
// cota 2/100, a mesma arte que o Guto baixou hoje): volta à venda; o antigo (virada-0212-08.jpg) segue esgotado.
// (2) regra do Zart no atendimento: jogo simples só na loja física. Sem argumento só mostra; "grava" aplica.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const ult = (await db.lista('eventos', { negocio_id: NEG, tipo: 'boloes_virada' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0]
const itens = ult.detalhe.itens.map(b => (b.foto || '').endsWith('7991995f.jpg') ? { ...b, esgotado: false } : b)
console.log('15 números agora:', itens.filter(b => Number(b.numeros_por_jogo) === 15).map(b => `${b.foto.split('/').pop()} ${b.esgotado ? 'ESG' : 'VENDA'}`).join(' | '))
const TEXTO = 'Jogo simples (o cliente escolhe os números ou quer um jogo avulso, fora de bolão) a lotérica NÃO faz pelo WhatsApp: é só na loja física. Diz isso com gentileza e oferece os bolões. Não passa pra atendente nem promete que alguém vai fazer o jogo. (Guto, 17/12; em 15/12 a Maia prometeu e a Amanda teve que desfazer)'
const regras = (await db.lista('eventos', { tipo: 'regra' })).filter(e => e.detalhe?.negocio_id === NEG && /Jogo simples/.test(e.detalhe?.texto || ''))
console.log('regra já existe?', regras.length)
if (process.argv[2] === 'grava') {
  await db.insere('eventos', { negocio_id: NEG, tipo: 'boloes_virada', detalhe: { itens, fonte: 'Guto 17/12: o de 15 números que vale é o bilhete 02 03 07 12 (cota 2/100); volta à venda', por: 'equipe' } })
  if (!regras.length) await db.insere('eventos', { negocio_id: NEG, tipo: 'regra', detalhe: { id: crypto.randomUUID(), texto: TEXTO, area: 'atendimento', escopo: 'negocio', negocio_id: NEG, ativa: true, aprovada_em: new Date().toISOString(), por: 'Guto' } })
  const { sincronizaRegras } = await jiti.import(path.join(RAIZ, 'lib/maia/aprendizado.ts'))
  console.log('negócios atualizados:', await sincronizaRegras())
  const n = await db.um('negocios', { id: NEG }); console.log('regras do Zart:', (n.contexto?.regras_aprendidas || []).filter(r => /Jogo simples/.test(r.texto)).length)
}
