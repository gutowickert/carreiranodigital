// 17/12 (Guto: "exclua todas as fotos que temos no banco da Zart e adicione as que acabei de baixar, são atualizadas"):
// tira do banco as fotos de bilhetes antigos que nada usa (ficam: as dos bolões da Virada/do dia em uso e as de peças),
// guarda cópia (arquivo + linha) em Clientes\Loterica do Zart\Backup banco de fotos 17-12 e sobe as 5 fotos novas da equipe.
// Sem argumento só mostra; "grava" aplica.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const ZART = 'C:/Users/carre/Desktop/Clientes/Loterica do Zart', BK = path.join(ZART, 'Backup banco de fotos 17-12'), NOVAS = path.join(ZART, 'Boloes Virada/atualizadas-17-12')
const ms = await db.lista('midias', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 500 })
const v = (await db.lista('eventos', { negocio_id: NEG, tipo: 'boloes_virada' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0].detalhe.itens
const d = (await db.lista('eventos', { negocio_id: NEG, tipo: 'boloes_do_dia' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0]?.detalhe?.itens || []
const emUso = new Set([...v, ...d].map(b => path.basename(b.foto || '')).filter(Boolean))
const txtPecas = JSON.stringify(await db.lista('pecas', { negocio_id: NEG }, { limite: 500 }))
const fica = ms.filter(m => emUso.has(path.basename(m.path)) || txtPecas.includes(path.basename(m.path)) || txtPecas.includes(m.id))
const sai = ms.filter(m => !fica.includes(m))
const DESC = {
  'WhatsApp Image 2026-12-17 at 11.55.06.jpeg': 'Foto real: a equipe toda da Lotérica do Zart (Rodrigo de camiseta verde da Mega da Virada e três atendentes, duas de gorro de Papai Noel) em pé na frente dos caixas, cada um mostrando um bilhete de bolão da Mega da Virada. Decoração de Natal e bandeirolas "R$ 1 bi" no alto. Boa pra anúncio e post de equipe/confiança.',
  'WhatsApp Image 2026-12-17 at 11.55.06 (1).jpeg': 'Foto real: duas atendentes da Lotérica do Zart de gorro de Papai Noel e camiseta verde, segurando o cartaz oficial "Mega da Virada, o maior Sextou da história, R$ 1 bilhão" e um bilhete de bolão cada, olhando uma pra outra e rindo. Papai Noel pendurado e bandeirolas da Virada ao fundo.',
  'WhatsApp Image 2026-12-17 at 11.55.06 (2).jpeg': 'Foto real: duas atendentes da Lotérica do Zart de gorro de Papai Noel sorrindo pra câmera, com o cartaz oficial da Mega da Virada (R$ 1 bilhão) no meio e um bilhete de bolão na mão de cada uma. Clima de Natal na loja. Boa pra capa de anúncio.',
  'WhatsApp Image 2026-12-17 at 11.55.07.jpeg': 'Foto real: duas atendentes da Lotérica do Zart de óculos e gorro de Papai Noel, sorrindo, mostrando bilhetes de bolão da Mega da Virada na frente do cartaz "R$ 1 bilhão". Bilhetes em destaque, loja decorada de Natal.',
  'WhatsApp Image 2026-12-17 at 11.55.07 (1).jpeg': 'Foto real e divertida: três atendentes da Lotérica do Zart de gorro de Papai Noel olham pra cima e fazem prece pro bilhete de bolão da Mega da Virada preso no Papai Noel pendurado no teto (pedindo sorte). Bandeirolas da Virada ao fundo. Boa pra post leve e story.',
}
console.log('no banco:', ms.length, '| ficam (bolões em uso e peças):', fica.length, '| saem:', sai.length, '| novas:', Object.keys(DESC).length)
if (process.argv[2] !== 'grava') process.exit(0)
fs.mkdirSync(BK, { recursive: true })
for (const m of sai) { try { fs.writeFileSync(path.join(BK, path.basename(m.path)), await db.baixa(m.path)) } catch (e) { console.log('não baixou', m.path, e.message) } }
fs.writeFileSync(path.join(BK, 'linhas-do-banco.json'), JSON.stringify(sai, null, 1))
const baixadas = fs.readdirSync(BK).filter(f => f !== 'linhas-do-banco.json').length
if (baixadas < sai.length) { console.log('PAROU: só', baixadas, 'de', sai.length, 'cópias guardadas; nada foi tirado'); process.exit(1) }
for (const m of sai) await db.apaga('midias', { id: m.id })
const novos = []
for (const [arq, descricao] of Object.entries(DESC)) {
  const buf = fs.readFileSync(path.join(NOVAS, arq)), caminho = `${NEG}/midias/equipe-1712-${crypto.randomBytes(3).toString('hex')}.jpg`
  await db.sobe(caminho, buf, 'image/jpeg')
  novos.push((await db.insere('midias', { negocio_id: NEG, tipo: 'foto', path: caminho, mime: 'image/jpeg', legenda: null, descricao })).id)
}
await db.insere('eventos', { negocio_id: NEG, tipo: 'config_alterada', detalhe: { por: 'equipe', campo: 'midias', valor: { tiradas: sai.length, novas: novos.length }, pedido: 'Guto 17/12: trocar o banco de fotos pelas fotos novas da equipe; cópia em Clientes\\Loterica do Zart\\Backup banco de fotos 17-12' } })
console.log('cópias:', baixadas, '| tiradas:', sai.length, '| novas:', novos.length, '| agora no banco:', (await db.lista('midias', { negocio_id: NEG }, { limite: 500 })).length)
