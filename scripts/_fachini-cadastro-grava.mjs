// 12/12: grava no negócio da Fachini (desligado, em implantação) o cadastro do atendimento novo (ramo advocacia) e o tom formal.
// Uso: npx tsx scripts/_fachini-cadastro-grava.mjs <cadastro.json> [--grava]   (sem --grava só mostra o que muda)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const ID = 'eb79ba81-e811-49be-b68d-7e4ec3518b56'
const novo = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); delete novo._fonte
const neg = await db.um('negocios', { id: ID })
if (!neg || !/fachini/i.test(neg.nome)) throw new Error('não achei a Fachini')
if (neg.status !== 'implantacao') throw new Error('a Fachini não está em implantação: parei (status ' + neg.status + ')')
const contexto = { ...neg.contexto, ...novo }
const meta = { ...(neg.meta || {}), atendimento: { ...(neg.meta?.atendimento || {}), tom: { pessoa: 'voce', gaucho: false, estilo: 'formal' } } }
for (const k of Object.keys(novo)) console.log((neg.contexto?.[k] === undefined ? 'NOVO  ' : 'TROCA ') + k)
console.log('TROCA meta.atendimento.tom → você, neutro, formal (sem emoji)')
if (process.argv.includes('--grava')) { await db.atualiza('negocios', { id: ID }, { contexto, meta }); console.log('gravado') }
