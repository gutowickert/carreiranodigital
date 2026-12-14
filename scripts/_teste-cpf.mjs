// 13/12: o CPF do cliente não volta escrito na resposta da Maia
import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..')
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
process.env.MAIA_TESTE_LOCAL = '1'
const A = await jiti.import(path.join(RAIZ, 'lib/maia/atendente.ts'))
const cpfs = A.cpfsDasMsgs([{ autor: 'cliente', texto: 'CPF 03033256057' }, { autor: 'cliente', texto: '020.332.560-57' }, { autor: 'maia', texto: '11122233344' }])
const casos = [
  ['Perfeito, Laís, obrigada pela correção. Fica o CPF 02033256057 na tua cota.', 'Perfeito, Laís, obrigada pela correção. Fica o teu CPF na tua cota.'],
  ['Anotei: CPF: 020.332.560-57.', 'Anotei: o teu CPF.'],
  ['16678018000187', '16678018000187'],
  ['É o CNPJ da Lotérica do Zart. O valor é R$ 81.', 'É o CNPJ da Lotérica do Zart. O valor é R$ 81.'],
  ['Usei o 02033256057 que tu mandaste.', 'Usei o teu CPF que tu mandaste.'],
  ['Me chama no 51995054548 se precisar.', 'Me chama no 51995054548 se precisar.'],
  ['Teu CPF 02033256057 ficou certo.', 'Teu CPF ficou certo.'], ['O CPF 020.332.560-57 tá anotado.', 'O teu CPF tá anotado.'],
]
let ok = 0
for (const [e, s] of casos) { const r = A.semCpfNaResposta(e, cpfs, true); const b = r === s; ok += b; console.log(b ? 'OK  ' : 'ERRO', JSON.stringify(r)) }
console.log(`${ok}/${casos.length}`, 'cpfs achados:', cpfs)
