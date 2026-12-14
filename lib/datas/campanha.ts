// Datas que vendem: a CAMPANHA PRONTA (14/12). A pessoa responde 5 perguntas e UMA geração da Maia monta tudo na hora:
// a oferta com a conta, as 3 mensagens de WhatsApp (o dia de mandar vem do calendário da data, calculado aqui, não pela IA),
// 3 legendas de post/story e o texto da arte de cada post.
// Trava contra número inventado: todo "R$" do texto tem que ser um dos preços que a pessoa deu, e todo outro número tem que
// vir das respostas dela ou das datas do calendário. Se a primeira geração escapar, a Maia refaz uma vez com o erro apontado;
// se escapar de novo, não entrega (melhor pedir pra tentar de novo do que mandar preço inventado pro cliente da pessoa).
import Anthropic from '@anthropic-ai/sdk'
import { datConfig as cfg, type DataComercial } from './config'

export type Produto = { nome: string; preco: number }
export type Respostas = { loja: string; ramo: string; cidade: string; produtos: Produto[]; entrega: string; tom: 'proximo' | 'formal' }
export type Campanha = {
  gerada_em: string; data_id: string
  oferta: { titulo: string; texto: string; conta: string }
  mensagens: { id: string; nome: string; dia: string; ate: string | null; pra: string; texto: string }[]
  posts: { dia: string; tema: string; legenda: string; arte: { titulo: string; apoio: string; chamada: string } }[]
}
export type Uso = { input: number; output: number; cache_leitura: number; cache_escrita: number; custo_usd: number; tentativas: number }

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const curta = (d: string) => { const [, m, dd] = d.split('-'); return `${+dd}/${+m}` }
const semana = (d: string) => DIAS[new Date(d + 'T12:00:00Z').getUTCDay()]
export const diaTexto = (d: string) => `${semana(d)}, ${curta(d)}`
export const precoTexto = (v: number) => 'R$ ' + v.toFixed(2).replace('.', ',').replace(/,00$/, '')

// o dia de cada peça: o do calendário, ou hoje se a pessoa entrou depois (e nunca antes da peça anterior)
export function planoDoDia(d: DataComercial, hoje: string) {
  const P = d.pronta!
  let ultimo = hoje
  const mensagens = P.mensagens.map(m => {
    const fim = m.ate || m.de
    let dia = m.de < hoje ? hoje : m.de
    if (dia < ultimo) dia = ultimo
    ultimo = dia
    return { id: m.id, nome: m.nome, dia, ate: m.ate && fim > dia ? fim : null, pra: m.pra, foco: m.foco, passou: fim < hoje }
  })
  ultimo = hoje
  const posts = P.posts.map(p => { let dia = p.de < hoje ? hoje : p.de; if (dia < ultimo) dia = ultimo; ultimo = dia; return { dia, tema: p.tema } })
  return { mensagens, posts }
}

const SCHEMA = (() => {
  const str = { type: 'string' }
  const arte = { type: 'object', properties: { titulo: str, apoio: str, chamada: str }, required: ['titulo', 'apoio', 'chamada'], additionalProperties: false }
  const post = { type: 'object', properties: { legenda: str, arte }, required: ['legenda', 'arte'], additionalProperties: false }
  return {
    type: 'object',
    properties: {
      oferta: { type: 'object', properties: { titulo: str, texto: str, conta: str }, required: ['titulo', 'texto', 'conta'], additionalProperties: false },
      mensagem_1: str, mensagem_2: str, mensagem_3: str,
      post_1: post, post_2: post, post_3: post,
    },
    required: ['oferta', 'mensagem_1', 'mensagem_2', 'mensagem_3', 'post_1', 'post_2', 'post_3'],
    additionalProperties: false,
  }
})()

const SISTEMA = `Tu és a Maia, da Carreira no Digital. Tu escreves, numa vez só, a campanha de uma data do comércio para um negócio local brasileiro, pronta pro dono conferir e mandar pros clientes dele.

O que tu entregas (em JSON, no formato pedido):
- oferta: titulo (até 8 palavras), texto (2 ou 3 frases: o que o cliente ganha, como pede, até quando) e conta (1 ou 2 frases: por que a oferta cabe na margem; em geral "sem desconto: o cliente paga pela solução", usando os preços dados).
- mensagem_1, mensagem_2, mensagem_3: as mensagens de WhatsApp, uma pra cada item do plano, na ordem. Escritas pelo dono pra um cliente que já comprou dele, de pessoa pra pessoa. Começam com "Oi, {nome}" (o {nome} é trocado pelo primeiro nome de cada cliente; use exatamente {nome}). A primeira se apresenta ("aqui é da <loja>") e termina com uma pergunta fácil de responder e com "Se preferir não receber esse tipo de aviso, é só me dizer." As outras duas são curtas (até 3 frases).
- post_1, post_2, post_3: um pra cada post do plano, na ordem. legenda: o texto do post/story (até 4 frases, termina com o próximo passo: "chama no WhatsApp", "passa aqui"). arte: titulo (até 6 palavras, a oferta), apoio (até 12 palavras, o que a pessoa ganha; pode citar um produto com o preço), chamada (até 6 palavras: o prazo ou o próximo passo).

Regras que não se quebram:
- NÚMEROS: só usa os preços exatamente como foram dados (escreve "R$ 89,90" do jeito brasileiro). Nunca inventa preço, desconto, porcentagem, parcela, quantidade, estoque, prazo de entrega ou horário. Prazo e horário só os que estão na resposta de entrega ou nas datas do plano. Se faltar um prazo, escreve sem número ("até a véspera", "enquanto tiver").
- Nada de "sem juros", "garantia", "últimas unidades", "só hoje" ou urgência falsa. Nada de emoji.
- O tom: "proximo" é como o dono fala com cliente conhecido (pode usar "tu" ou "você" conforme a região da cidade; no Sul, "tu"); "formal" é educado, com "você", sem gíria.
- Sem nome de pessoa inventado pra quem assina: usa "aqui é da <loja>".
- Português do Brasil, frases curtas, valor antes do preço (primeiro o que a pessoa ganha, depois o número).`

const numero = (s: string) => parseFloat(s.replace(/\./g, '').replace(',', '.'))
// confere os números do texto gerado; devolve a lista do que escapou
export function confereNumeros(c: Campanha, r: Respostas, d: DataComercial): string[] {
  const precos = r.produtos.map(p => Math.round(p.preco * 100))
  const livres = new Set<string>()
  const junta = (t: string) => (t.match(/\d+/g) || []).forEach(n => livres.add(String(+n)))
  junta(r.entrega); junta(r.loja); r.produtos.forEach(p => junta(p.nome))
  const datas = [...(d.pronta?.mensagens || []).flatMap(m => [m.de, m.ate || '']), ...(d.pronta?.posts || []).map(p => p.de), ...d.calendario.flatMap(e => [e.de, e.ate || '']), ...c.mensagens.map(m => m.dia), ...c.posts.map(p => p.dia)]
  datas.filter(Boolean).forEach(x => { const [a, m, dd] = x.split('-'); livres.add(String(+a)); livres.add(String(+m)); livres.add(String(+dd)) })
  ;['1', '2', '3', '24', '25', '31', '2026', '2027'].forEach(n => livres.add(n))   // "um", "dois", "três"; véspera, Natal, fim de mês
  const textos = [c.oferta.titulo, c.oferta.texto, c.oferta.conta, ...c.mensagens.map(m => m.texto), ...c.posts.flatMap(p => [p.legenda, p.arte.titulo, p.arte.apoio, p.arte.chamada])]
  const ruins: string[] = []
  for (const t of textos) {
    if (/%/.test(t)) ruins.push(`porcentagem em "${t.slice(0, 60)}"`)
    if (/sem juros|garantia/i.test(t)) ruins.push(`expressão proibida em "${t.slice(0, 60)}"`)
    for (const m of t.matchAll(/\b\d+\s*x\b/gi)) if (!new RegExp('\\b' + m[0].replace(/\s+/g, '\\s*') + '\\b', 'i').test(r.entrega)) ruins.push(`parcelamento que a pessoa não deu: ${m[0]}`)
    let resto = t
    for (const m of t.matchAll(/R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/g)) {
      const v = Math.round(numero(m[1]) * 100)
      if (!precos.includes(v)) ruins.push(`preço que a pessoa não deu: ${m[0]}`)
      resto = resto.replace(m[0], ' ')
    }
    for (const m of resto.matchAll(/\d+/g)) if (!livres.has(String(+m[0]))) ruins.push(`número que não veio das respostas: ${m[0]} em "${t.slice(0, 60)}"`)
  }
  return [...new Set(ruins)]
}

export async function geraCampanha(d: DataComercial, r: Respostas, hoje: string): Promise<{ campanha: Campanha; uso: Uso } | { erro: string; uso?: Uso; ruins?: string[] }> {
  if (!d.pronta) return { erro: 'esta data ainda não tem a campanha pronta' }
  if (!process.env.ANTHROPIC_API_KEY) return { erro: 'a Maia está indisponível agora, tenta mais tarde' }
  const plano = planoDoDia(d, hoje)
  const pedido = `A DATA: ${d.nome} (${d.quando}). Hoje é ${diaTexto(hoje)}.
${d.porque}

O NEGÓCIO (respostas do dono):
- Nome: ${r.loja}
- Ramo e cidade: ${r.ramo}, ${r.cidade}
- Produtos e preços (os ÚNICOS preços que podem aparecer):
${r.produtos.map(p => `  - ${p.nome}: ${precoTexto(p.preco)}`).join('\n')}
- Entrega ou retirada, e até quando: ${r.entrega}
- Tom: ${r.tom === 'formal' ? 'formal' : 'proximo'}

O PLANO DAS MENSAGENS (o dia já está decidido; não escreve o dia de mandar dentro da mensagem):
${plano.mensagens.map((m, i) => `mensagem_${i + 1}: ${m.nome}, mandar ${diaTexto(m.dia)}${m.ate ? ' até ' + diaTexto(m.ate) : ''}, pra ${m.pra === 'todos' ? 'toda a lista' : 'quem ainda não comprou'}. Foco: ${m.foco}`).join('\n')}

O PLANO DOS POSTS:
${plano.posts.map((p, i) => `post_${i + 1}: ${diaTexto(p.dia)}. Tema: ${p.tema}`).join('\n')}

Ideias que costumam funcionar nesta data (usa se servir pro ramo, sem copiar):
${d.ideias.map(x => '- ' + x).join('\n')}`

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  const uso: Uso = { input: 0, output: 0, cache_leitura: 0, cache_escrita: 0, custo_usd: 0, tentativas: 0 }
  const mensagens: any[] = [{ role: 'user', content: pedido }]
  let ruins: string[] = []
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    uso.tentativas = tentativa
    const params: any = {
      model: cfg.modelo, max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: [{ type: 'text', text: SISTEMA, cache_control: { type: 'ephemeral' } }],
      messages: mensagens,
    }
    const final: any = await client.beta.messages.stream(params).finalMessage()
    const u = final.usage || {}
    uso.input += u.input_tokens || 0; uso.output += u.output_tokens || 0
    uso.cache_leitura += u.cache_read_input_tokens || 0; uso.cache_escrita += u.cache_creation_input_tokens || 0
    // Opus 5.5: US$ 4 por milhão de entrada, 20 de saída, 0,20 leitura de cache, 5 escrita de cache (5 min)
    uso.custo_usd = Math.round((uso.input * 4 + uso.output * 20 + uso.cache_leitura * 0.2 + uso.cache_escrita * 5) / 1e6 * 10000) / 10000
    if (final.stop_reason === 'refusal') return { erro: 'a Maia não conseguiu montar agora; tenta de novo em instantes', uso }
    const texto = (final.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('')
    let j: any
    try { j = JSON.parse(texto) } catch { if (tentativa === 2) return { erro: 'a Maia se atrapalhou; tenta de novo', uso }; continue }
    const campanha: Campanha = {
      gerada_em: new Date().toISOString(), data_id: d.id,
      oferta: { titulo: String(j.oferta?.titulo || ''), texto: String(j.oferta?.texto || ''), conta: String(j.oferta?.conta || '') },
      mensagens: plano.mensagens.map((m, i) => ({ id: m.id, nome: m.nome, dia: m.dia, ate: m.ate, pra: m.pra, texto: String(j['mensagem_' + (i + 1)] || '').trim() })),
      posts: plano.posts.map((p, i) => ({ dia: p.dia, tema: p.tema, legenda: String(j['post_' + (i + 1)]?.legenda || '').trim(), arte: { titulo: String(j['post_' + (i + 1)]?.arte?.titulo || ''), apoio: String(j['post_' + (i + 1)]?.arte?.apoio || ''), chamada: String(j['post_' + (i + 1)]?.arte?.chamada || '') } })),
    }
    ruins = confereNumeros(campanha, r, d)
    if (!ruins.length) return { campanha, uso }
    mensagens.push({ role: 'assistant', content: final.content.filter((b: any) => b.type === 'text') })
    mensagens.push({ role: 'user', content: `Refaz o JSON inteiro corrigindo só isto (número ou expressão que não pode aparecer):\n${ruins.map(x => '- ' + x).join('\n')}\nUsa só os preços dados e os prazos da resposta de entrega; se faltar número, escreve sem número.` })
  }
  return { erro: 'a Maia escreveu um número que tu não deste; tenta de novo', uso, ruins }
}

// o texto das entregas (pra Maia do chat e pro gerador de arte saberem o que já está pronto)
export function entregasDaCampanha(c: Campanha) {
  return {
    oferta: `Oferta: ${c.oferta.titulo}\n${c.oferta.texto}\nA conta: ${c.oferta.conta}`,
    mensagens: c.mensagens.map(m => `${m.nome} (dia ${curta(m.dia)}${m.ate ? ' a ' + curta(m.ate) : ''}, pra ${m.pra === 'todos' ? 'toda a lista' : 'quem não comprou'})\n"${m.texto}"`).join('\n\n'),
    arte: c.posts.map((p, i) => `Post ${i + 1} (dia ${curta(p.dia)})\nTítulo: ${p.arte.titulo}\nApoio: ${p.arte.apoio}\nChamada: ${p.arte.chamada}\nLegenda: ${p.legenda}`).join('\n\n'),
  }
}
