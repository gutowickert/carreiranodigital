// 07/12: teste do gatilho de conferência de bolão (só local, nada é enviado)
import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..')
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { gatilhoHumano } = await jiti.import(path.join(RAIZ, 'lib/maia/atendente.ts'))
const casos = [['Confere meu bolao', true], ['confere meu bolão por favor', true], ['pode conferir minha cota da mega?', true], ['ganhei alguma coisa?', true], ['acertei a quina?', true], ['vê meu jogo de ontem', true], ['quero ver os bolões', false], ['me mostra os bolões da virada', false], ['tem bolão da mega?', false], ['quanto fica a cota?', false], ['Oi! Vi o anúncio do bolão da Mega da Virada e quero saber das cotas.', false]]
let ok = 0
for (const [t, esp] of casos) { const r = gatilhoHumano(t); const passou = !!r === esp; ok += passou; console.log(passou ? 'ok  ' : 'ERRO', JSON.stringify(t), '→', r) }
console.log(ok + '/' + casos.length)
