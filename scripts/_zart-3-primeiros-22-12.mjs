// 22/12 (Rodrigo, áudio da Amanda; ok do Guto): Virada primeiro R$ 40, 12 números R$ 159,23 e 15 números R$ 405,40; os outros se pedir. Uso: node ... [grava]
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const id = 'fb0da70b-b512-45bc-9429-7016384f48e6', n = await db.um('negocios', { id })
if (process.argv[2] === 'grava') {
  fs.writeFileSync('C:/Users/carre/Desktop/Clientes/Loterica do Zart/Ordem boloes 22-12/backup-antes.json', JSON.stringify({ boloes: n.meta.boloes, etapas: n.contexto.funil.etapas }, null, 1), { flag: 'wx' })
  const etapas = n.contexto.funil.etapas.map(e => e.etapa !== 'chegou' ? e : { ...e, proximo_passo: e.proximo_passo.replace('as fotos dos bolões do dia e da Mega da Virada vão logo depois, do menor pro maior preço, e o sistema pergunta "Queres alguma?".', 'as fotos vão logo depois (da Mega da Virada, primeiro as 3 que a lotérica escolheu: R$ 40, 12 números e 15 números) e o sistema pergunta qual ele quer e se quer ver as outras.') })
  if (JSON.stringify(etapas) === JSON.stringify(n.contexto.funil.etapas)) throw new Error('etapa não mudou')
  await db.atualiza('negocios', { id }, { meta: { ...n.meta, boloes: { ...n.meta.boloes, ordem_virada: [{ numeros: 8, preco: 40 }, { numeros: 12, preco: 159.23 }, { numeros: 15, preco: 405.4 }], virada_primeiros: 3 } }, contexto: { ...n.contexto, funil: { ...n.contexto.funil, etapas } } })
  await db.evento('config_mudou', id, { campo: 'meta.boloes.ordem_virada e virada_primeiros', por: 'claude', motivo: 'Rodrigo 22/12 (áudio da Amanda), ok do Guto' })
}
const n2 = await db.um('negocios', { id }); console.log(JSON.stringify(n2.meta.boloes)); console.log(n2.contexto.funil.etapas[0].proximo_passo)
