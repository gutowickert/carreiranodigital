// 21/12: confere os modelos v2 (sem o "do" fixo)
import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..')
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const m = await jiti.import(path.join(RAIZ, 'lib/maia/modelos.ts'))
const zart = { nome: 'Lotérica do Zart', meta: {}, contexto: {} }, boca = { nome: 'Bocadinho Doceria', meta: {} }
console.log(m.nomesDosModelosDoNegocio())
console.log(m.modelosEmOrdem(zart, 'maia_retomada'))
console.log(m.nomeNoModelo(zart, 'maia_retomada_v2'), '|', m.nomeNoModelo(zart, 'maia_retomada'), '|', m.nomeNoModelo(boca, 'maia_resposta_voce_v2'))
