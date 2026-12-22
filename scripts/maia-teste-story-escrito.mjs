// 22/12: a aprovação escrita do story (sem banco, sem Meta). node scripts/maia-teste-story-escrito.mjs
import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..')
const { respostaEscritaDoStory: f } = await createJiti(import.meta.url, { alias: { '@': RAIZ } }).import(path.join(RAIZ, 'lib/maia/stories.ts'))
const P = 'Ficou o story da Lotofácil de 16 números (R$ 15) esperando o Postar. Posso postar?', B = 'Story do bolão: Lotofácil. Posto no Instagram? [Postar] [Agora não]', O = 'Posso oferecer o bolão de R$ 50 pro Carlinhos?'
const casos = [['Pode', P, true], ['Pode', B, true], ['Já pode postar', '', true], ['pode postar', '', true], ['Sim, pode', B, true], ['posta', '', true], ['Os outros pode postar', '', true], ['Pode sim!', P, true], ['Sim', B, true],
  ['Pode', O, null], ['Sim', O, null], ['Agora não', B, false], ['não posta', B, false], ['Não', B, null], ['pode postar?', B, null], ['Já esgotou, não precisa mais', B, null], ['Oi Bom dia', B, null], ['Já tá resolvido esses', B, null], ['Nilsa quem vai falar com vc', B, null], ['posta a foto do Pedro que comprou ontem no feed da loteria', B, null]]
let ruim = 0; for (const [t, u, e] of casos) { const r = f(t, u); if (r !== e) { ruim++; console.log('ERRO', t, '|', u.slice(0, 25), '->', r, 'esperado', e) } }
console.log(casos.length - ruim, 'de', casos.length); process.exit(ruim ? 1 : 0)
