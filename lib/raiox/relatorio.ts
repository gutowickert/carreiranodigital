// Raio-X do Negócio: o TEXTO. A Maia (especialista de marketing da escola) escreve a partir dos dados já calculados (nota.ts).
// Os números NÃO saem da IA: a trava confere se todo número citado no texto existe nos DADOS; se tiver número inventado,
// pede 1 reescrita; se ainda sobrar, a frase com o número sai do texto (padrão do lib/checkup/diagnostico.ts).
// Modelo claude-opus-5-5 (RAIOX_MODELO troca), pensamento adaptativo, fallbacks "default" do servidor
// (beta server-side-fallback-2026-07-01: se o modelo recusar, a própria API tenta outro), saída em JSON com esquema.
import Anthropic from '@anthropic-ai/sdk'
import type { Negocio, RaioX } from './tipos'
import type { Avaliacao, Coleta, Coletado, Postagem } from './coleta'
import { engajDe, num1, inteiro } from './nota'

const MODELO = process.env.RAIOX_MODELO || 'claude-opus-5-5'
const DIA = 86_400_000

export type UsoIA = { chamadas: number; entrada: number; saida: number; cache_lido: number; cache_gravado: number; custo_usd: number; modelo: string; reescreveu: boolean; numeros_tirados: string[]; promessas_tiradas: string[] }

// ---------------------------------------------------------------- o que vai pra IA
type PostEscolhido = { id: string; link: string; tipo: string; engaj: number; curtidas: number | null; comentarios: number | null; data: string | null; legenda: string }

// os 3 posts que mais e os 3 que menos engajaram (das últimas 18; posts com menos de 2 dias ficam fora, ainda estão juntando curtida)
export function escolherPosts(postagens: Postagem[], agora = Date.now()): { melhores: PostEscolhido[]; piores: PostEscolhido[] } | null {
  const ok = postagens.filter(p => p.link && p.curtidas != null && (!p.data || agora - Date.parse(p.data) >= 2 * DIA))
  if (ok.length < 4) return null
  const lista = ok.map((p, i) => ({ id: 'P' + (i + 1), link: p.link!, tipo: p.tipo, engaj: engajDe(p), curtidas: p.curtidas, comentarios: p.comentarios, data: p.data ? p.data.slice(0, 10) : null, legenda: (p.legenda || '').slice(0, 220) }))
  const ord = [...lista].sort((a, b) => b.engaj - a.engaj)
  const n = Math.min(3, Math.floor(ord.length / 2))
  return { melhores: ord.slice(0, n), piores: ord.slice(-n).reverse() }
}

// avaliações que pedem resposta: nota 3 ou menos (o Google não diz por fora se o dono já respondeu)
export function pedemResposta(av: Avaliacao[]) {
  return av.filter(a => a.nota != null && a.nota <= 3 && a.texto.trim()).slice(0, 5).map((a, i) => ({ id: 'A' + (i + 1), ...a }))
}

// comparações prontas (a IA não faz conta): "o X tem 3,2 vezes as tuas avaliações"
function comparacoes(voce: Negocio, conc: Negocio[]): string[] {
  const out: string[] = []
  const av = voce.google?.avaliacoes
  for (const c of conc) {
    if (av != null && c.google) {
      if (av > 0 && c.google.avaliacoes >= av * 1.5) out.push(`${c.nome} tem ${num1(c.google.avaliacoes / av)} vezes o número de avaliações que tu tem (${inteiro(c.google.avaliacoes)} contra ${inteiro(av)}).`)
      else if (c.google.avaliacoes > 0 && av >= c.google.avaliacoes * 1.5) out.push(`Tu tem ${num1(av / c.google.avaliacoes)} vezes o número de avaliações de ${c.nome} (${inteiro(av)} contra ${inteiro(c.google.avaliacoes)}).`)
    }
    if (voce.instagram && c.instagram) {
      const a = voce.instagram.posts_30d, b = c.instagram.posts_30d
      if (b > a) out.push(`${c.nome} postou ${b} vezes nos últimos 30 dias; tu postou ${a}.`)
      const ea = voce.instagram.engaj_medio, eb = c.instagram.engaj_medio
      if (ea > 0 && eb >= ea * 1.5) out.push(`Cada postagem de ${c.nome} recebe em média ${inteiro(eb)} curtidas e comentários; as tuas, ${inteiro(ea)}.`)
    }
    if (voce.site && c.site && voce.site.velocidade_celular != null && c.site.velocidade_celular != null && c.site.velocidade_celular > voce.site.velocidade_celular)
      out.push(`O site de ${c.nome} tira ${c.site.velocidade_celular} de 100 em velocidade no celular; o teu tira ${voce.site.velocidade_celular}.`)
  }
  return out
}

export function montarDados(coleta: Coleta, voce: Negocio, conc: Negocio[], posicao: number | null, entrada: { negocio: string; ramo: string; cidade: string }, agora = Date.now()) {
  const v = coleta.voce
  const avConc = (c: Coletado) => (c.ficha?.avaliacoes_texto || []).map(a => ({ autor: a.autor, nota: a.nota, quando: a.quando, texto: a.texto }))
  const posts = v.instagram ? escolherPosts(v.instagram.postagens, agora) : null
  return {
    negocio: { nome: voce.nome, ramo: entrada.ramo, cidade: entrada.cidade },
    posicao_entre_4: posicao,
    voce: { ...voce, areas: voce.areas.map(a => ({ area: a.area, nota: a.nota, porque: a.porque.map(p => ({ regra: p.regra, ok: p.ok, valor: p.valor })) })) },
    concorrentes: conc.map(c => ({ ...c, areas: c.areas.map(a => ({ area: a.area, nota: a.nota, porque: a.porque.map(p => ({ regra: p.regra, ok: p.ok, valor: p.valor })) })) })),
    comparacoes_prontas: comparacoes(voce, conc),
    avaliacoes_do_google: {
      aviso: 'O Google mostra no máximo 5 avaliações por negócio (as que ele acha mais relevantes) e não diz se o dono respondeu.',
      tuas: (v.ficha?.avaliacoes_texto || []).map(a => ({ autor: a.autor, nota: a.nota, quando: a.quando, texto: a.texto })),
      dos_concorrentes: coleta.concorrentes.map(c => ({ nome: c.nome, avaliacoes: avConc(c) })),
    },
    avaliacoes_que_pedem_resposta: pedemResposta(v.ficha?.avaliacoes_texto || []),
    instagram_teu: v.instagram ? {
      usuario: v.instagram.usuario, bio: v.instagram.bio, link_na_bio: v.instagram.site, seguidores: v.instagram.seguidores,
      legendas_recentes: v.instagram.postagens.slice(0, 9).map(p => ({ tipo: p.tipo, data: p.data?.slice(0, 10) || null, legenda: (p.legenda || '').slice(0, 160) })),
      melhores_posts: posts?.melhores || [], piores_posts: posts?.piores || [],
    } : null,
    instagram_concorrentes: coleta.concorrentes.filter(c => c.instagram).map(c => ({ nome: c.nome, usuario: c.instagram!.usuario, bio: c.instagram!.bio, legendas_recentes: c.instagram!.postagens.slice(0, 6).map(p => ({ tipo: p.tipo, legenda: (p.legenda || '').slice(0, 140) })) })),
    o_que_nao_deu_pra_ver: coleta.faltou,
  }
}

// ---------------------------------------------------------------- esquema da resposta
const str = { type: 'string' }
const lista = { type: 'array', items: str }
const ESQUEMA = {
  type: 'object', additionalProperties: false,
  required: ['resumo_maia', 'elogios_voce', 'reclamacoes_voce', 'elogios_deles_que_voce_nao_tem', 'respostas', 'posts_analise', 'padrao_instagram', 'bio', 'posts', 'pedir_avaliacao', 'anuncio', 'plano'],
  properties: {
    resumo_maia: { type: 'string', description: '3 a 5 frases da Maia abrindo o relatório: a posição, o ponto mais forte, o que mais pesa contra e por onde começar' },
    elogios_voce: { ...lista, description: 'até 4: o que os clientes elogiam no negócio (das avaliações TUAS)' },
    reclamacoes_voce: { ...lista, description: 'até 4: o que reclamam (das TUAS); vazio se não houver reclamação nas avaliações' },
    elogios_deles_que_voce_nao_tem: { ...lista, description: 'até 4: elogios que aparecem nos concorrentes (diga qual) e não aparecem nas tuas' },
    respostas: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'resposta_pronta'], properties: { id: str, resposta_pronta: { type: 'string', description: 'resposta pública do dono, 2 a 4 frases, educada, sem desculpa genérica, convida a resolver no privado' } } }, description: 'uma pra cada item de avaliacoes_que_pedem_resposta (pelo id)' },
    posts_analise: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'por_que'], properties: { id: str, por_que: { type: 'string', description: '1 frase: o que nesse post explica o resultado (assunto, formato, legenda)' } } }, description: 'um pra cada post de melhores_posts e piores_posts (pelo id); vazio se não houver' },
    padrao_instagram: { type: 'string', description: '2 a 3 frases: o padrão do que funciona e do que não funciona no Instagram dele; vazio se não houver Instagram' },
    bio: { type: 'string', description: 'bio nova do Instagram, até 150 caracteres, com o que faz, a cidade e uma chamada pra ação' },
    posts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['legenda', 'o_que_mostrar'], properties: { legenda: { type: 'string', description: 'legenda pronta pra copiar' }, o_que_mostrar: { type: 'string', description: 'o que mostrar na foto ou no vídeo, concreto, com coisa real do negócio' } } }, description: 'exatamente 3 posts' },
    pedir_avaliacao: { type: 'string', description: 'mensagem de WhatsApp pra mandar a um cliente pedindo avaliação no Google, curta, com [link] onde vai o link' },
    anuncio: { type: 'object', additionalProperties: false, required: ['titulo', 'texto'], properties: { titulo: { type: 'string', description: 'até 40 caracteres' }, texto: { type: 'string', description: 'texto principal do anúncio, 2 a 4 frases, abre com o público e a situação' } } },
    plano: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['semana', 'foco', 'tarefas'], properties: { semana: { type: 'integer' }, foco: str, tarefas: { ...lista, description: '2 a 4 tarefas concretas da semana' } } }, description: 'exatamente 4 semanas, da mais urgente pra menos' },
  },
}

const SISTEMA = `Tu é a Maia, especialista de marketing da escola Carreira no Digital. Tu escreve o "Raio-X do Negócio" de um negócio local no Brasil, comparando com os 3 concorrentes da mesma cidade.

COMO ESCREVER
- Português do Brasil simples, tratando por "tu" com o verbo como se fala no Sul: tu tem, tu faz, tu vende, tu posta (nunca "tu tens", "tu fazes").
- Público de 45 anos ou mais: frases curtas, palavras do dia a dia. Termo técnico só com explicação em 3 palavras.
- Sem emoji, sem travessão (use vírgula ou ponto), sem gíria, sem exclamação em excesso.
- Prático e específico DESTE negócio: cite os concorrentes pelo nome, use os números dos DADOS, fale do ramo dele. Nada de dica genérica que serviria pra qualquer um.
- Tu é especialista e fala com segurança, mas sem exagero.

PROMESSA E PRAZO (proibido)
- Nunca prometa resultado nem dê prazo pra resultado. Proibido, por exemplo: "resolve em poucas semanas", "em 30 dias tu muda isso", "a nota vai subir", "tu vai vender mais", "mais clientes", "vai dobrar", "garantido", "isso vai trazer", "tu vai aparecer mais".
- Nunca afirme perda que os DADOS não provam: nada de "onde tu perde cliente", "tu está perdendo venda", "clientes desistem", "deixa dinheiro na mesa".
- Descreva o que os números mostram hoje e o que fazer. No lugar da promessa, use chamada pra ação, como: "Dá pra começar nesta semana, com os textos que deixei prontos aqui." ou "No dia 30 tu refaz o raio-x e compara com hoje."
- Nas tarefas do plano, descreva a ação, não o efeito esperado.
- Nunca cite preço de produto ou serviço, nem da escola.

NÚMEROS (regra dura)
- Use SOMENTE números que estão nos DADOS, do jeito que estão. Não faça conta, não arredonde, não estime, não invente porcentagem.
- Pra comparar, use as frases de "comparacoes_prontas" (já estão calculadas).
- Escreva os números no jeito brasileiro: decimal com vírgula (9,2) e milhar com ponto (23.530).
- Fora dos DADOS, só pode usar números de 1 a 10 pra contar coisas (ex.: "3 posts", "semana 2") e "30 dias". Nada de horário, data inventada ou meta numérica nova.

O QUE NÃO DEU PRA VER
- Se uma área ficou sem dado (nota null), diga que não deu pra ver, nunca invente. A lista "o_que_nao_deu_pra_ver" diz o porquê.
- O Google mostra no máximo 5 avaliações por negócio e não diz se o dono respondeu. Então nunca afirme que uma avaliação está "sem resposta": chame de "avaliação que pede resposta".
- Se as avaliações tuas não têm reclamação, a lista de reclamações fica vazia (não force).
- Se não veio texto de avaliação nenhum (listas vazias), elogios, reclamações e "elogios deles" ficam vazios: não tire elogio da nota nem do Instagram.

O QUE ESCREVER
- Avaliações: o que os clientes elogiam e reclamam vem só do TEXTO das avaliações. Em "elogios deles que tu não tem", diga de qual concorrente é o elogio.
- Instagram: explique por que cada post dos melhores e dos piores foi assim (assunto, formato, legenda) e o padrão. Tu NÃO vê a foto nem o vídeo, só o tipo, a legenda e os números: nunca afirme o que aparece ou não aparece na imagem. Se não houver Instagram, deixe posts_analise vazio e padrao_instagram vazio.
- Posts prontos: 3 posts diferentes entre si, de conteúdo útil pro cliente do ramo (não só propaganda), legenda pronta com chamada no fim, e "o que mostrar" com coisa real do negócio (o dono, a equipe, o espaço, o produto, um cliente real com autorização). Nada de foto de banco de imagem ou imagem feita por IA.
- Anúncio: abre com o público e a situação dele, mostra o que a pessoa ganha antes de qualquer outra coisa, sem preço e sem promessa de resultado. Chamada pro WhatsApp.
- Mensagem pra pedir avaliação: curta, calorosa, de dono pra cliente, com [link].
- Plano de 30 dias: 4 semanas; a semana 1 ataca o que mais derruba a nota e é mais fácil de resolver. Cada tarefa é uma ação que o dono consegue fazer sozinho, sem contratar nada.
- Resumo da Maia: 3 a 5 frases, abre com a posição (ex.: "Tu está em 3º de 4"), cita o concorrente mais forte, o maior ponto forte e por onde começar, e fecha com uma chamada pra ação sem promessa (ex.: "Dá pra começar nesta semana, com os textos que deixei prontos aqui.").
- Feche o plano (última tarefa da semana 4) com: "No dia 30, refazer o raio-x e comparar com hoje."`

// ---------------------------------------------------------------- trava dos números
const NUM = /\d+(?:[.,]\d+)*/g
function valor(s: string): number {
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ''))          // 1.123 = mil cento e vinte e três
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'))
  return Number(s.replace(',', '.'))
}
function numerosPermitidos(dados: unknown): number[] {
  const set = new Set<number>()
  const junta = (x: any) => {
    if (typeof x === 'number') set.add(x)
    else if (typeof x === 'string') for (const m of x.match(NUM) || []) { set.add(valor(m)); for (const p of m.split(/[.,]/)) set.add(Number(p)) }
    else if (Array.isArray(x)) x.forEach(junta)
    else if (x && typeof x === 'object') Object.values(x).forEach(junta)
  }
  junta(dados)
  for (let i = 0; i <= 10; i++) set.add(i)
  set.add(30)
  return [...set]
}
function numerosForaDos(texto: unknown, permitidos: number[]): string[] {
  const fora = new Set<string>()
  const ok = (v: number) => permitidos.some(p => Math.abs(p - v) < 0.051)
  const olha = (x: any) => {
    if (typeof x === 'string') { for (const m of x.match(NUM) || []) if (!ok(valor(m))) fora.add(m) }
    else if (Array.isArray(x)) x.forEach(olha)
    else if (x && typeof x === 'object') Object.entries(x).forEach(([k, v]) => { if (k !== 'id' && k !== 'semana') olha(v) })
  }
  olha(texto)
  return [...fora]
}
// tira a frase que ainda tem número fora dos dados
function semFrasesComNumero(s: string, permitidos: number[]): string {
  const ok = (v: number) => permitidos.some(p => Math.abs(p - v) < 0.051)
  const frases = s.split(/(?<=[.!?])\s+/)
  return frases.filter(f => (f.match(NUM) || []).every(m => ok(valor(m)))).join(' ').trim()
}

// ---------------------------------------------------------------- trava das promessas
// prazo de resultado, promessa de efeito e perda não provada. A frase que bater aqui pede reescrita; se insistir, sai do texto.
const PROMESSA = new RegExp([
  String.raw`(?:resolv|corrig|muda|melhor|sobe|subi)\w*[^.!?]{0,40}\b(?:em|dentro de|daqui a)\s+(?:poucas?|algumas?|\d+|uma|duas|tr[eê]s|quatro)\s+(?:dias?|semanas?|m[eê]s(?:es)?)`,
  String.raw`\bem\s+(?:poucas?|algumas?)\s+(?:dias|semanas|meses)`,
  String.raw`\b(?:a|tua|sua)\s+nota\s+(?:vai|v[aã]o|deve|tende a|pode)\s+(?:subir|melhorar|crescer|aumentar)`,
  String.raw`\b(?:vai|vais|v[aã]o|tende a|deve)\s+(?:vender|faturar|lucrar|atrair|ganhar|conquistar|trazer|dobrar|triplicar|aparecer|lotar|encher)`,
  String.raw`\bmais\s+(?:clientes|vendas|agendamentos|pedidos|movimento)\b`,
  String.raw`\bgarantid[oa]s?\b|\bcom certeza\b|\bsem d[uú]vida\b`,
  String.raw`\b(?:perde|perdendo|perder|perdeu)\s+(?:cliente|clientes|venda|vendas|dinheiro|oportunidade)`,
  String.raw`\bonde\s+(?:tu|voc[eê])\s+(?:perde|est[aá] perdendo)`,
  String.raw`\bdinheiro na mesa\b|\bclientes? desist`,
].join('|'), 'i')
function frasesComPromessa(x: unknown): string[] {
  const achou: string[] = []
  const olha = (v: any) => {
    if (typeof v === 'string') { for (const f of v.split(/(?<=[.!?])\s+/)) if (PROMESSA.test(f)) achou.push(f.trim()) }
    else if (Array.isArray(v)) v.forEach(olha)
    else if (v && typeof v === 'object') Object.values(v).forEach(olha)
  }
  olha(x)
  return achou
}
const semPromessa = (s: string) => s.split(/(?<=[.!?])\s+/).filter(f => !PROMESSA.test(f)).join(' ').trim()

// ---------------------------------------------------------------- validação da resposta
export type TextoIA = {
  resumo_maia: string; elogios_voce: string[]; reclamacoes_voce: string[]; elogios_deles_que_voce_nao_tem: string[]
  respostas: { id: string; resposta_pronta: string }[]; posts_analise: { id: string; por_que: string }[]; padrao_instagram: string
  bio: string; posts: { legenda: string; o_que_mostrar: string }[]; pedir_avaliacao: string; anuncio: { titulo: string; texto: string }
  plano: { semana: number; foco: string; tarefas: string[] }[]
}
function valida(j: any): string[] {
  const e: string[] = []
  const s = (k: string) => { if (typeof j?.[k] !== 'string') e.push(k) }
  const ls = (k: string) => { if (!Array.isArray(j?.[k]) || j[k].some((x: any) => typeof x !== 'string')) e.push(k) }
  ;['resumo_maia', 'padrao_instagram', 'bio', 'pedir_avaliacao'].forEach(s)
  ;['elogios_voce', 'reclamacoes_voce', 'elogios_deles_que_voce_nao_tem'].forEach(ls)
  if (!Array.isArray(j?.respostas)) e.push('respostas')
  if (!Array.isArray(j?.posts_analise)) e.push('posts_analise')
  if (!Array.isArray(j?.posts) || j.posts.length < 3 || j.posts.some((p: any) => typeof p?.legenda !== 'string' || typeof p?.o_que_mostrar !== 'string')) e.push('posts (3)')
  if (typeof j?.anuncio?.titulo !== 'string' || typeof j?.anuncio?.texto !== 'string') e.push('anuncio')
  if (!Array.isArray(j?.plano) || j.plano.length < 4 || j.plano.some((p: any) => typeof p?.foco !== 'string' || !Array.isArray(p?.tarefas))) e.push('plano (4 semanas)')
  if (typeof j?.resumo_maia === 'string' && j.resumo_maia.trim().length < 40) e.push('resumo_maia curto')
  return e
}

// ---------------------------------------------------------------- a chamada
function textoDa(msg: any): string {
  return (msg.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('')
}

export async function escreverRelatorio(dados: ReturnType<typeof montarDados>, aoProgresso: (e: string) => void): Promise<{ texto: TextoIA; uso: UsoIA }> {
  const key = process.env.ANTHROPIC_API_KEY
  if (!key) throw new Error('ANTHROPIC_API_KEY não configurada')
  const client = new Anthropic({ apiKey: key })
  const uso: UsoIA = { chamadas: 0, entrada: 0, saida: 0, cache_lido: 0, cache_gravado: 0, custo_usd: 0, modelo: MODELO, reescreveu: false, numeros_tirados: [], promessas_tiradas: [] }
  const soma = (m: any) => {
    const u = m.usage || {}
    uso.chamadas++; uso.entrada += u.input_tokens || 0; uso.saida += u.output_tokens || 0; uso.cache_lido += u.cache_read_input_tokens || 0; uso.cache_gravado += u.cache_creation_input_tokens || 0
    if (m.model) uso.modelo = m.model
    // preço do Opus 5.5 por milhão (US$): entrada 4, saída 20, cache lido 0,20, cache gravado 5 (outro modelo, na recusa, entra no mesmo preço como estimativa)
    uso.custo_usd = +((uso.entrada * 4 + uso.saida * 20 + uso.cache_lido * 0.2 + uso.cache_gravado * 5) / 1e6).toFixed(4)
  }
  const usuario = `DADOS (calculados por fórmula; não altere nenhum número):\n${JSON.stringify(dados)}\n\nEscreva o raio-x seguindo o esquema. Lembre: só números dos DADOS, "tu" do Sul, sem emoji, sem travessão, sem preço, sem promessa, sem prazo de resultado e sem afirmar perda que os dados não provam.`
  const chama = async (messages: Anthropic.Beta.BetaMessageParam[]) => {
    const params: any = {
      model: MODELO, max_tokens: 32000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',   // a forma "default" ainda não está nos tipos do SDK instalado (0.107): vai como está
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: ESQUEMA } },
      system: [{ type: 'text', text: SISTEMA, cache_control: { type: 'ephemeral' } }],
      messages,
    }
    const m: any = await client.beta.messages.stream(params).finalMessage()
    soma(m)
    if (m.stop_reason === 'refusal') throw new Error('a IA recusou escrever o relatório (' + (m.stop_details?.category || 'sem categoria') + ')')
    if (m.stop_reason === 'max_tokens') throw new Error('o relatório ficou longo demais e foi cortado')
    return m
  }

  const msgs: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: usuario }]
  let m = await chama(msgs)
  let j: any
  try { j = JSON.parse(textoDa(m)) } catch { j = null }
  let erros = j ? valida(j) : ['JSON inválido']
  const permitidos = numerosPermitidos(dados)
  let fora = j && !erros.length ? numerosForaDos(j, permitidos) : []
  let promessas = j && !erros.length ? frasesComPromessa(j) : []

  if (erros.length || fora.length || promessas.length) {
    aoProgresso('conferindo cada número do texto com os dados...')
    uso.reescreveu = true
    const pedido = erros.length
      ? `A resposta veio incompleta ou fora do esquema (${erros.join(', ')}). Reescreva o JSON inteiro, completo.`
      : [fora.length ? `Estes números NÃO estão nos DADOS e não podem aparecer: ${fora.join(', ')}. Use só números dos DADOS (ou sem número). Não faça contas.` : '',
         promessas.length ? `Estas frases prometem resultado, dão prazo ou afirmam perda não provada, e são proibidas: ${promessas.map(p => '"' + p + '"').join(' | ')}. Troque por chamada pra ação (ex.: "Dá pra começar nesta semana, com os textos que deixei prontos aqui.").` : '',
         'Reescreva o JSON inteiro.'].filter(Boolean).join(' ')
    const m2 = await chama([...msgs, { role: 'assistant', content: m.content }, { role: 'user', content: pedido }])
    let j2: any
    try { j2 = JSON.parse(textoDa(m2)) } catch { j2 = null }
    if (j2 && !valida(j2).length) { j = j2; m = m2; erros = []; fora = numerosForaDos(j, permitidos); promessas = frasesComPromessa(j) }
    if (erros.length) throw new Error('a IA não devolveu o relatório no formato certo: ' + erros.join(', '))
  }

  // limpeza final: sem travessão, sem emoji; frase com número que ainda escapou dos dados sai do texto
  uso.numeros_tirados = fora
  uso.promessas_tiradas = promessas
  const limpa = (s: string) => {
    let t = String(s || '').replace(/\s*[—–]\s*/g, ', ').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/[ \t]{2,}/g, ' ').trim()
    if (promessas.length) t = t.split('\n').map(semPromessa).join('\n')
    if (fora.length) t = t.split('\n').map(l => semFrasesComNumero(l, permitidos)).join('\n')
    return t
  }
  const texto: TextoIA = JSON.parse(JSON.stringify(j, (k, v) => (typeof v === 'string' && k !== 'id' ? limpa(v) : v)))
  const tira = (a: string[]) => a.filter(x => x.trim())
  texto.elogios_voce = tira(texto.elogios_voce).slice(0, 4)
  texto.reclamacoes_voce = tira(texto.reclamacoes_voce).slice(0, 4)
  texto.elogios_deles_que_voce_nao_tem = tira(texto.elogios_deles_que_voce_nao_tem).slice(0, 4)
  texto.posts = texto.posts.slice(0, 3)
  texto.plano = texto.plano.slice(0, 4).map((p, i) => ({ semana: i + 1, foco: p.foco, tarefas: tira(p.tarefas).slice(0, 5) }))
  return { texto, uso }
}

// ---------------------------------------------------------------- junta o texto com os dados no formato do contrato
export function encaixar(texto: TextoIA, dados: ReturnType<typeof montarDados>): Pick<RaioX, 'clientes_dizem' | 'instagram_funciona' | 'pronto' | 'plano' | 'resumo_maia'> {
  const resp = new Map(texto.respostas.map(r => [r.id, r.resposta_pronta]))
  const porque = new Map(texto.posts_analise.map(p => [p.id, p.por_que]))
  const ig = dados.instagram_teu
  const post = (p: PostEscolhido) => ({ link: p.link, tipo: p.tipo, engaj: p.engaj, por_que: porque.get(p.id) || '' })
  return {
    resumo_maia: texto.resumo_maia,
    clientes_dizem: {
      elogios_voce: texto.elogios_voce,
      reclamacoes_voce: texto.reclamacoes_voce,
      elogios_deles_que_voce_nao_tem: texto.elogios_deles_que_voce_nao_tem,
      sem_resposta: dados.avaliacoes_que_pedem_resposta.map(a => ({ autor: a.autor, nota: a.nota as number, texto: a.texto, resposta_pronta: resp.get(a.id) || '' })).filter(a => a.resposta_pronta),
    },
    instagram_funciona: ig && ig.melhores_posts.length ? { melhores: ig.melhores_posts.map(post), piores: ig.piores_posts.map(post), padrao: texto.padrao_instagram } : null,
    pronto: { bio: texto.bio || null, posts: texto.posts, pedir_avaliacao: texto.pedir_avaliacao, anuncio: texto.anuncio },
    plano: texto.plano,
  }
}
