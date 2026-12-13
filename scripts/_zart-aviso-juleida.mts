// 13/12 (Guto): avisa a Amanda da Juleida (cartão), pela conversa da operação. Fora das 24 h fica na fila (sai pelo modelo)
import { maiaDb as db } from '../lib/maia/db'
import { conversaDaOperacao, mandaTexto } from '../lib/maia/canal'
const neg = await db.um('negocios', { id: 'fb0da70b-b512-45bc-9429-7016384f48e6' })
const cv = await conversaDaOperacao(neg)
const r = await mandaTexto(cv, 'Amanda, uma venda quase fechada: a Juleida Godoy Tatim (veio do anúncio, sábado 7h) escolheu a cota de R$ 40 da Virada e já mandou nome e CPF, mas só tem cartão, não tem Pix. Tu mandaste um áudio pra ela às 8h12 e ela não respondeu mais. Se der pra receber no cartão (link de pagamento ou no balcão), chama ela de novo por aí que fecha.', 'maia')
console.log(JSON.stringify(r).slice(0, 200))
