// Maia: a PAUTA SEMANAL DE GRAVAÇÃO (30/11, Guto pra Lotérica do Zart; vale pra qualquer negócio com página + Instagram ligados).
// A grade do feed (grade-social.ts: 3 posts por semana, terça, quinta e sábado) só usa foto e vídeo REAL do negócio. Sem material,
// não tem post. Agora a Maia diz o que gravar:
//   - (até 01/12: QUINTA 9h; agora QUARTA 8h e com aprovação da equipe, ver abaixo) a pauta da SEMANA SEGUINTE: pra cada post (ter/qui/sáb) o dia, o
//     formato (vídeo curto / foto / 4 fotos pra carrossel), o que gravar, como (duração, celular em pé, luz) e o porquê.
//   - A IA escreve a pauta com o contexto do negócio, as datas do calendário, o HISTÓRICO DO INSTAGRAM (ig-historico.ts: não repete
//     o que saiu nas últimas 3 semanas, começa pelo que mais engajou, testa formato nunca usado) e as pautas anteriores.
//   - Chegou foto ou vídeo do dono/equipe (dono.ts, material.ts): a Maia marca o item da pauta como recebido (anotaNaPauta).
//   - SEGUNDA 10h: lembra UMA vez o que ainda falta.
//   - Cada post é montado na VÉSPERA (segunda pro de terça, quarta pro de quinta, sexta pro de sábado), às 9h, com o material que
//     chegou pra ele (montaGrade com soDia). Sem material da pauta: usa o melhor que tem no banco e avisa a equipe. O post segue o
//     caminho de sempre: revisão da equipe, 👍 do dono, publica.
//   - Com a pauta ligada, a grade de quinta 10h (gradesDaSemana) não monta a semana inteira desse negócio: a véspera monta.
// Liga por negócio: meta.manha.pauta = true (desligado por padrão). Na mão: ação 'pauta_semana' da operação
// ({negocio_id, semana: 'proxima' | 'esta', previa?, forcar?}); 'esta' faz a pauta curta extra só dos dias que ainda vêm.
// 01/12 (Guto: "a orientação que a Amanda recebeu não dá pra entender; tinha que ser uma página pra eles gravarem, e tem que estar
// no painel pra eu aprovar antes de enviar"; "vamos enviar quarta-feira e dar ainda mais tempo pra eles"):
//   - QUARTA 8h a Maia MONTA a pauta da semana seguinte e ela fica "aprovar_equipe" (não vai pra loja). Cada pauta tem uma PÁGINA
//     pública só de leitura (/maia/pauta/<token>, lib/maia/pagina-gravacao.ts): um cartão por gravação com o que gravar, onde,
//     quem aparece, celular em pé, duração, a fala sugerida, luz e som e um exemplo.
//   - A equipe vê no painel (aba Pautas do negócio): pré-visualiza a página, edita os itens, pede pra refazer ou aprova. Só depois
//     de aprovada a Maia manda pra quem cuida da operação (e pra equipe da loja) uma mensagem curta com o link (equipeAprovaPauta).
//   - QUINTA 12h sem aprovação: avisa a equipe UMA vez. Nunca manda sem aprovação (nem a feita na mão pelo painel).
//   - SEGUNDA 10h: o lembrete (só da pauta aprovada e mandada), com o link. A véspera de cada post continua igual.
import crypto from 'node:crypto'
import { maiaDb as db } from './db'
import { emJson } from './ia'
import { horaLocal, fusoDo } from './horario'

export type Formato = 'video' | 'foto' | 'carrossel'
export type ItemPauta = { n: number; dia: string; formato: Formato; titulo: string; o_que_gravar: string; como: string; porque: string; pergunta?: string | null; recebido: boolean; midia_ids: string[]
  // 01/12 (a página da pauta): o roteiro detalhado. Pauta antiga sem estes campos: a página usa o padrão do formato
  onde?: string; quem?: string; duracao?: string; fala?: string | null; luz_som?: string; exemplo?: string }

const DIA = 86400e3
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const FORMATO_TXT: Record<Formato, string> = { video: 'vídeo curto', foto: 'foto', carrossel: '4 fotos pra carrossel' }
const semAc = (s: any) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const somaDias = (dia: string, n: number) => new Date(Date.parse(dia + 'T12:00:00Z') + n * DIA).toISOString().slice(0, 10)
const dowDe = (dia: string) => new Date(dia + 'T12:00:00Z').getUTCDay()
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const nomeDia = (d: string) => { const s = SEMANA[dowDe(d)]; return s.charAt(0).toUpperCase() + s.slice(1) }
const semEmoji = (s: any) => String(s ?? '').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/\s{2,}/g, ' ').trim()

export const pautaLigada = (neg: any) => neg?.meta?.manha?.pauta === true && !!neg?.meta?.page_id && !!neg?.meta?.ig_id && neg?.plano !== 'gestao' && !['cancelado', 'pausado'].includes(neg?.status)
export const DIAS_DO_FEED = [2, 4, 6]   // terça, quinta e sábado (os dias da grade-social.ts)
// 10/12 (Guto, Lotérica Resolve: "segunda, quarta e sexta, o plano do Deu Venda"): o negócio pode ter os SEUS dias do feed em
// meta.feed_dias (3 dias de 1 = segunda a 6 = sábado). Sem a chave (ou inválida), terça, quinta e sábado, como antes.
export function diasDoFeed(neg: any): number[] {
  const d = Array.isArray(neg?.meta?.feed_dias) ? [...new Set<number>(neg.meta.feed_dias.map(Number))].filter(n => Number.isInteger(n) && n >= 1 && n <= 6).sort((a, b) => a - b) : []
  return d.length === 3 ? d : DIAS_DO_FEED
}
export const HORA_PAUTA = 8, HORA_LEMBRETE = 10, HORA_MONTA = 9
export const DIA_PAUTA = 3, DIA_COBRA = 4, HORA_COBRA = 12   // quarta 8h monta; quinta 12h sem aprovação avisa a equipe
export const STATUS_PAUTA: Record<string, string> = { aprovar_equipe: 'esperando a equipe aprovar', aberta: 'mandada pra loja', recebida: 'tudo recebido', substituida: 'substituída', descartada: 'descartada' }
export const novoToken = () => crypto.randomBytes(24).toString('base64url')
export const linkDaPauta = async (token: string) => { const { basePublica } = await import('./painel-dono'); return `${basePublica()}/maia/pauta/${token}` }
// o padrão de cada formato, pra pauta antiga ou campo que a IA deixou vazio
export const PADRAO: Record<Formato, { duracao: string; como: string; luz_som: string }> = {
  video: { duracao: '15 a 30 segundos', como: 'Celular em pé (na vertical), parado, na altura do peito. Se der, apoia num lugar firme.', luz_som: 'De frente pra janela ou com a luz do lugar acesa, nunca contra a luz. Se alguém fala, lugar sem barulho e o celular perto de quem fala.' },
  foto: { duracao: '1 foto', como: 'Celular em pé (na vertical), parado. O assunto no meio da tela, sem cortar.', luz_som: 'Luz do dia, de frente pra janela. Nada de flash nem contra a luz.' },
  carrossel: { duracao: '4 fotos em sequência', como: 'Celular em pé (na vertical), do mesmo jeito nas 4 fotos, pra ficarem parecidas.', luz_som: 'Luz do dia, de frente pra janela. Nada de flash nem contra a luz.' },
}

// hoje no fuso do negócio, a segunda desta semana e os dias do feed de uma semana
export function hojeDo(neg: any, agora = new Date()) { const h = horaLocal(agora, fusoDo(neg)); return { ...h, x: h.hora + h.minuto / 60 } }
export function segundaDe(neg: any, semana: 'esta' | 'proxima', agora = new Date()) {
  const h = hojeDo(neg, agora)
  const seg = somaDias(h.data, -((h.diaSemana + 6) % 7))
  return semana === 'esta' ? seg : somaDias(seg, 7)
}
export function diasDaPauta(neg: any, semana: 'esta' | 'proxima', agora = new Date()) {
  const seg = segundaDe(neg, semana, agora), hoje = hojeDo(neg, agora).data
  return diasDoFeed(neg).map(d => somaDias(seg, d - 1)).filter(d => d > hoje)
}

export async function pautasDe(negocio_id: string) {
  return db.lista('eventos', { negocio_id, tipo: 'pauta_semana' }, { ordem: 'criado_em', desc: true, limite: 20 })
}
const daSemana = async (negocio_id: string, seg: string, extra: boolean) => (await pautasDe(negocio_id)).find((e: any) => e.detalhe?.semana === seg && !!e.detalhe?.extra === extra) || null

// ─────────────── a IA escreve a pauta
const ehJogo = (neg: any) => /loter|aposta|jogo|bingo/.test(semAc(neg?.nicho))
export const SISTEMA = `Tu és a Maia, a social media do negócio. Tu escreves a PAUTA DE GRAVAÇÃO da semana: o que o dono e a equipe gravam com o celular pros posts do feed (Instagram e Facebook). Quem lê é o dono e a equipe, no WhatsApp: fala "tu", frases curtas, sem emoji, sem negrito.
REGRAS DA PAUTA:
- Um item por dia pedido, na ordem. "formato": "video" (vídeo curto, vira reels), "foto" (1 foto) ou "carrossel" (4 fotos em sequência). Pelo menos 1 vídeo na semana; varia os formatos.
- "titulo": nome curto do post (até 8 palavras).
- "o_que_gravar": a cena concreta: quem aparece, o que faz ou fala, onde. Se alguém fala, dá a ideia da fala em 1 ou 2 frases, no jeito do negócio (não é pra decorar). Carrossel: diz o que é cada uma das 4 fotos.
- "como": duração (vídeo de 10 a 40 segundos), celular EM PÉ, luz (de frente pra janela ou com a luz do lugar acesa, nunca contra a luz), lugar sem barulho quando tem fala, enquadramento. Tem que dar pra gravar em 15 minutos com o que já tem no negócio.
- "porque": meia frase. Quando o item se apoia num post do histórico que funcionou, diz qual (ex.: "o vídeo de 11/11 explicando X foi o que mais engajou").
- COMEÇA PELO QUE FUNCIONA: pelo menos 1 dos posts usa o formato e o tipo de conteúdo que MAIS engajou no histórico, num ÂNGULO NOVO (outro assunto dentro do mesmo jeito).
- NÃO REPETE tema nem ângulo das últimas 3 semanas (histórico do Instagram e pautas anteriores). Assunto marcado como "repetido e fraco" fica fora do feed.
- Pessoa explicando ou mostrando (o dono, a equipe) rende mais que oferta pura. Foto de oferta com lista de preço não vai pro feed (isso é story).
- Formato NUNCA usado no histórico (ex.: carrossel): testa 1 na semana, quando couber.
- Quando couber, a legenda termina com uma pergunta simples pro seguidor responder: sugere em "pergunta" (senão null).
- Usa SÓ o que está em O QUE A MAIA SABE, nas DATAS e no histórico. Não inventa preço, promoção, desconto, prazo, prêmio, número, depoimento nem promessa de ganho ou resultado.
- Respeita os CUIDADOS DO RAMO e as REGRAS DO NEGÓCIO.
O ROTEIRO DE CADA ITEM (vira uma página que a equipe da loja abre no celular pra gravar; escreve como quem explica pra alguém que nunca gravou):
- "onde": o lugar exato dentro do negócio (ex.: "no balcão, com a vitrine dos bolões atrás").
- "quem": quem aparece (ex.: "o dono", "alguém da equipe", "só as mãos"); se ninguém aparece, diz "ninguém, só o produto".
- "duracao": quanto tempo (vídeo) ou quantas fotos.
- "fala": a fala sugerida, curta e no jeito do negócio, quando alguém fala; null quando não tem fala.
- "luz_som": a dica de luz e de som pra esse lugar.
- "exemplo": um exemplo concreto de como fica, em 1 ou 2 frases (ex.: "Começa com o dono dizendo X, mostra Y, termina com Z").`
const SISTEMA_JOGO = `\nNEGÓCIO DE JOGO/APOSTA: só maiores de 18 anos aparecem jogando; prêmio é sempre "prêmio estimado"; nunca "o que mais sai", "o que mais premia", "a sorte está aqui" nem chance maior; nunca diz que a equipe avisa quem ganhou (quem confere é o cliente chamando).`
const FORMATO_JSON = (dias: string[]) => `Devolve {"itens":[${dias.map(d => `{"dia":"${d}","formato":"video|foto|carrossel","titulo":"...","o_que_gravar":"...","onde":"...","quem":"...","como":"...","duracao":"...","fala":null,"luz_som":"...","exemplo":"...","porque":"...","pergunta":null}`).join(',')}]}`

// o que não pode sair (a trava antes de mandar): valor em reais que não está no que a Maia sabe, promessa, e as regras de jogo
export function travaPauta(neg: any, itens: Partial<ItemPauta>[]): string[] {
  const sabe = semAc(JSON.stringify(neg?.contexto || {}))
  const out: string[] = []
  for (const it of itens) {
    const t = [it.titulo, it.o_que_gravar, it.como, it.porque, it.pergunta, it.onde, it.quem, it.fala, it.exemplo, it.luz_som].filter(Boolean).join(' ')
    const s = semAc(t)
    for (const m of t.match(/R\$\s?\d(?:[\d.,]*\d)?(\s?(mil|milh[õo]es|bilh[õo]es))?/gi) || []) {
      // o número em si (sem "mil/milhões"), nas formas em que ele pode estar guardado (405,40 · 405.40 · 405.4), como número inteiro
      // no texto (o 999 de "99983-1949" não vale)
      const num = m.replace(/R\$\s?/i, '').replace(/\s?(mil|milh[õo]es|bilh[õo]es)$/i, '').trim()
      const formas = [...new Set([num, num.replace(/\./g, '').replace(',', '.'), num.replace(/\./g, '').replace(',', '.').replace(/\.?0+$/, '')])].filter(Boolean)
      const tem = formas.some(f => new RegExp(`(^|[^\\d.,])${f.replace(/[.]/g, '\\.')}(?![\\d]|[.,]\\d)`).test(sabe))
      if (!tem) out.push(`item ${it.n || '?'}: valor "${m}" que não está no que a Maia sabe`)
    }
    if (/\b(garantid\w*|certeza de (ganhar|resultado)|vai ganhar|resultado garantido)\b/.test(s)) out.push(`item ${it.n || '?'}: promessa ("garantido", "vai ganhar")`)
    if (ehJogo(neg) && /\b(mais sai|mais premia|mais da sorte|sorte esta aqui|chance maior|maior chance|a gente avisa|avisamos quem ganhou)\b/.test(s)) out.push(`item ${it.n || '?'}: regra de jogo (nada de "o que mais sai", chance maior ou "a gente avisa")`)
  }
  return out
}

export async function contextoDaPauta(neg: any, dias: string[], agora = new Date()) {
  const c = neg?.contexto || {}
  const { datasDaVez, fraseDaData } = await import('./sazonalidade')
  const hoje = hojeDo(neg, agora).data
  const datas = datasDaVez(neg, hoje, { quinzena: 15, radar: 30 })
  const { historicoIG, textoDoHistorico } = await import('./ig-historico')
  const hist = await historicoIG(neg, { agora }).catch(() => null)
  const anteriores = (await pautasDe(neg.id)).slice(0, 3).flatMap((e: any) => (e.detalhe?.itens || []).map((i: any) => `- ${ddmm(i.dia)} ${i.formato}: ${i.titulo}`))
  // o que a grade já postou (tema e números) nas últimas semanas
  const { posts } = await import('./social')
  const feitos = (await posts(neg.id)).filter((p: any) => p.detalhe?.status === 'publicado').slice(0, 8)
    .map((p: any) => `- ${ddmm(String(p.detalhe?.publicado_em || p.detalhe?.quando || '').slice(0, 10))} ${p.detalhe?.tipo}: ${p.detalhe?.tema || 'sem tema'}${p.detalhe?.resultado?.ig ? ` (alcance ${p.detalhe.resultado.ig.reach ?? '?'}, curtidas ${p.detalhe.resultado.ig.likes ?? '?'})` : ''}`)
  // 08/12 (lotéricas): as regras de atendimento (regras_aprendidas) enchiam os 1.200 caracteres e as de conteúdo ficavam cortadas.
  // Agora só o que vale pra conteúdo: o que a loja pediu pra evitar + as regras de criação + as fixas de bolão (regras-conteudo.ts)
  const regras = [c.regras, c.nunca_prometer, c.estilo].filter(Boolean)
  const { regrasDeConteudo } = await import('./regras-conteudo')
  const conteudo = regrasDeConteudo(neg, agora).trim()
  return {
    hist,
    texto: `NEGÓCIO: ${neg.nome} (${neg.nicho || 'nicho não informado'}), ${neg.cidade || ''}.
O QUE A MAIA SABE: ${JSON.stringify({ ...c, pecas_aprovadas: undefined, regras_aprendidas: undefined, estilo: undefined }).slice(0, 3500)}
${c.provas ? 'PROVAS: ' + JSON.stringify(c.provas).slice(0, 600) + '\n' : ''}${c.pecas_aprovadas ? 'PEÇAS QUE O DONO JÁ APROVOU (o estilo que ele gosta): ' + JSON.stringify(c.pecas_aprovadas).slice(0, 800) + '\n' : ''}${regras.length ? 'REGRAS DO NEGÓCIO: ' + JSON.stringify(regras).slice(0, 1200) + '\n' : ''}${conteudo ? conteudo + '\n' : ''}CUIDADOS DO RAMO: ${datas.cuidados.join('; ') || 'nenhum especial'}
DATAS DO CALENDÁRIO (perto): ${[...datas.pesam, ...datas.radar].slice(0, 5).map(x => fraseDaData(x, hoje)).join(' | ') || 'nenhuma forte'}
${textoDoHistorico(hist)}
${feitos.length ? 'POSTS QUE A MAIA JÁ PUBLICOU:\n' + feitos.join('\n') + '\n' : ''}${anteriores.length ? 'PAUTAS ANTERIORES (não repetir):\n' + anteriores.join('\n') + '\n' : ''}HOJE: ${SEMANA[dowDe(hoje)]}, ${ddmm(hoje)}.
OS POSTS DA PAUTA: ${dias.map(d => `${SEMANA[dowDe(d)]} ${ddmm(d)} (${d})`).join(', ')}.`,
  }
}

export async function escrevePauta(neg: any, dias: string[], agora = new Date(), pedidoEquipe = '') {
  const ctx = await contextoDaPauta(neg, dias, agora)
  const sis = SISTEMA + (ehJogo(neg) ? SISTEMA_JOGO : '')
  // pedidoEquipe: a equipe pediu pra refazer e disse o que mudar (painel)
  const extra = pedidoEquipe ? `\nA EQUIPE PEDIU PRA REFAZER: ${String(pedidoEquipe).slice(0, 400)}` : ''
  const pede = async (nota = '') => {
    const r = await emJson<{ itens: any[] }>(sis, ctx.texto + extra + (nota ? `\nCORRIGE: ${nota}` : '') + '\n' + FORMATO_JSON(dias), [], { max_tokens: 12000, uso: { tipo: 'pauta_semana', negocio_id: neg.id } })
    return dias.map((dia, i) => {
      const x = (r?.itens || []).find((y: any) => y?.dia === dia) || (r?.itens || [])[i] || {}
      const formato: Formato = ['video', 'foto', 'carrossel'].includes(x.formato) ? x.formato : /v[ií]deo|reels/i.test(String(x.formato)) ? 'video' : 'foto'
      const P = PADRAO[formato]
      return { n: i + 1, dia, formato, titulo: semEmoji(x.titulo).slice(0, 80), o_que_gravar: semEmoji(x.o_que_gravar), como: semEmoji(x.como), porque: semEmoji(x.porque), pergunta: x.pergunta ? semEmoji(x.pergunta).slice(0, 120) : null, recebido: false, midia_ids: [] as string[],
        onde: semEmoji(x.onde).slice(0, 200), quem: semEmoji(x.quem).slice(0, 120), duracao: semEmoji(x.duracao).slice(0, 60) || P.duracao, fala: x.fala ? semEmoji(x.fala).slice(0, 400) : null,
        luz_som: semEmoji(x.luz_som).slice(0, 300) || P.luz_som, exemplo: semEmoji(x.exemplo).slice(0, 400) }
    })
  }
  let itens = await pede()
  let prob = [...travaPauta(neg, itens), ...itens.filter(i => !i.titulo || !i.o_que_gravar || !i.como).map(i => `item ${i.n}: faltou título, o que gravar ou como`)]
  if (prob.length) {
    itens = await pede(prob.join('; '))
    prob = [...travaPauta(neg, itens), ...itens.filter(i => !i.titulo || !i.o_que_gravar || !i.como).map(i => `item ${i.n}: faltou título, o que gravar ou como`)]
  }
  if (prob.length) throw new Error('a pauta não passou na trava: ' + prob.join('; ').slice(0, 300))
  if (!itens.some(i => i.formato === 'video') && itens.length >= 2) itens[Math.min(1, itens.length - 1)].formato = 'video'
  return { itens, hist: ctx.hist }
}

export function textoDaPauta(itens: ItemPauta[], extra = false) {
  const cab = extra
    ? `Pauta extra desta semana (${itens.map(i => SEMANA[dowDe(i.dia)].slice(0, 3) + ' ' + ddmm(i.dia)).join(' e ')})\nSão ${itens.length === 1 ? 'o post' : `os ${itens.length} posts`} do feed que ainda vêm.`
    : `Pauta de gravação da semana (${ddmm(itens[0].dia)} a ${ddmm(itens[itens.length - 1].dia)})\nSão os ${itens.length} posts do feed.`
  const corpo = itens.map(i => `${i.n}) ${nomeDia(i.dia)}, ${ddmm(i.dia)} · ${FORMATO_TXT[i.formato]}\n${i.titulo}\nO que gravar: ${i.o_que_gravar}\nComo: ${i.como}\nPor quê: ${i.porque}`).join('\n\n')
  return `${cab} Grava com o celular e manda aqui mesmo, sem editar, cada um até a véspera do dia dele. Na véspera eu monto o post e mando pra aprovação.\n\n${corpo}`
}

// o WhatsApp aceita até 4.096 letras por mensagem: pauta maior sai em partes, quebrando entre os itens
export function emPartes(texto: string, max = 3800) {
  if (texto.length <= max) return [texto]
  const partes: string[] = []
  let atual = ''
  for (const bloco of texto.split('\n\n')) {
    if (atual && (atual + '\n\n' + bloco).length > max) { partes.push(atual); atual = bloco } else atual = atual ? atual + '\n\n' + bloco : bloco
  }
  if (atual) partes.push(atual)
  return partes.flatMap(p => p.length <= max ? [p] : p.match(new RegExp(`[\\s\\S]{1,${max}}`, 'g')) || [])
}
async function mandaPraTodos(neg: any, textoInteiro: string) {
  const { conversa, conversaDoDono, mandaTexto: mandaUm, foneDono, foneDaOperacao } = await import('./canal')
  const mandaTexto = async (cv: any, t: string) => { let r: any = null; for (const p of emPartes(t)) r = await mandaUm(cv, p); return r }
  const texto = textoInteiro
  // 01/12: com alguém cuidando da operação (meta.operacao), a pauta vai pra essa pessoa e pra equipe, não pro dono
  const dono = foneDaOperacao(neg) ? '' : neg.dono_whatsapp ? foneDono(neg.dono_whatsapp) : ''
  const tels = [...new Set<string>([dono, foneDaOperacao(neg), ...(neg.equipe_whatsapp || []).map((t: any) => foneDono(String(t || '')))].filter(t => t && t.length >= 10))]
  const out: any[] = []
  for (const tel of tels) {
    try {
      const cv = tel === dono ? await conversaDoDono(neg) : await conversa(neg.id, 'dono', tel)
      const r = await mandaTexto(cv, texto)
      out.push({ tel: tel.slice(-4), ok: r.ok, na_fila: !!r.na_fila })
    } catch (e: any) { out.push({ tel: tel.slice(-4), ok: false, erro: String(e?.message || e).slice(0, 120) }) }
  }
  return out
}

// o prazo que vai na mensagem e na página: a véspera do 1º post (nunca antes de hoje)
export function prazoDaPauta(itens: ItemPauta[], hoje: string) {
  const v = itens.length ? somaDias(itens[0].dia, -1) : hoje
  return v < hoje ? hoje : v
}
export const diaPorExtenso = (d: string) => `${SEMANA[dowDe(d)]} (${ddmm(d)})`
export const textoDoLink = (link: string, prazo: string, extra = false) =>
  `A pauta de gravação ${extra ? 'do resto desta semana' : 'da semana que vem'} está aqui: ${link}\nGrava até ${diaPorExtenso(prazo)} e manda aqui mesmo.`

// MONTA a pauta (não manda: fica esperando a equipe aprovar). semana 'proxima' (a rotina de quarta) ou 'esta' (a extra, só os dias
// que vêm). previa: só devolve o texto, não grava
export async function pautaDaSemana(neg: any, opc: { semana?: 'esta' | 'proxima'; agora?: Date; previa?: boolean; forcar?: boolean; por?: string } = {}) {
  const agora = opc.agora || new Date(), semana = opc.semana || 'proxima', extra = semana === 'esta'
  if (!neg?.meta?.page_id || !neg?.meta?.ig_id) return { ok: false, motivo: 'o negócio não tem página + Instagram ligados (meta.page_id e meta.ig_id)' }
  const seg = segundaDe(neg, semana, agora)
  const ja = await daSemana(neg.id, seg, extra)
  if (ja && !opc.forcar && !opc.previa) return { ok: true, ja: true, pauta: ja }
  const dias = diasDaPauta(neg, semana, agora)
  if (!dias.length) return { ok: false, motivo: 'não sobrou dia de post nessa semana' }
  const { itens, hist } = await escrevePauta(neg, dias, agora)
  const texto = textoDaPauta(itens, extra)
  if (opc.previa) return { ok: true, previa: true, texto, itens, historico: hist ? { lidos: hist.lidos, top5: hist.top5.length } : null }
  if (ja) await db.atualiza('eventos', { id: ja.id }, { detalhe: { ...ja.detalhe, status: 'substituida' } })
  const token = novoToken()
  const ev = await db.evento('pauta_semana', neg.id, { semana: seg, extra, dias, itens, texto, token, montada_em: agora.toISOString(), status: 'aprovar_equipe', por: opc.por || 'rotina' })
  // 18/12 (Guto: "ela precisa enviar as pautas pra mim no WhatsApp, eu aprovo por ali ou não, e ela manda pros clientes"):
  // a pauta vai pro WhatsApp do Guto pelo número da Maia; ele responde ali (respostaPautaGuto). O painel continua valendo.
  // 19/12 (resumo-guto.ts): a pauta nova entra no resumo das 8h (com tudo que depende do Guto), em vez de sair sozinha na hora
  return { ok: true, pauta: ev, texto, aprovar: true }
}

// ─────────────── 18/12: a aprovação pelo WhatsApp do Guto
// A mensagem: o resumo de cada gravação (dia, formato, título) e o link da página que a loja vai receber. Ele responde EM CIMA
// dela: "ok" (ou sim, aprovado, pode mandar, manda) → vai pra loja; "não" (ou descarta) → descartada; qualquer outro texto em cima
// da mensagem → a IA refaz com o pedido e a versão nova volta pra ele. Sem responder em cima, "ok"/"não" só valem com UMA pauta
// esperando (com mais de uma, a Maia pergunta qual). Janela de 24 h fechada: sai o modelo com o começo (o link vai junto).
export function textoPautaPraGuto(neg: any, d: any, refeita = false) {
  const itens: ItemPauta[] = d.itens || []
  const linhas = itens.map(i => `${i.n}) ${nomeDia(i.dia)} ${ddmm(i.dia)} · ${FORMATO_TXT[i.formato]}: ${i.titulo}`).join('\n')
  const sem = d.extra ? 'extra desta semana' : `da semana de ${ddmm(itens[0]?.dia || d.semana)}`
  return `${neg.nome}: pauta de gravação ${sem}${refeita ? ' (refeita com o que pediste)' : ''}.\n\n${linhas}\n\nPágina que a loja vai receber: ${d._link}\n\nResponde em cima desta mensagem:\nOK = mando pra loja\nNÃO = descarto\nOu escreve o que mudar, que eu refaço e te mando de novo.`
}
export async function mandaPautaPraGuto(neg: any, ev: any, refeita = false) {
  const d = { ...ev.detalhe, _link: await linkDaPauta(ev.detalhe.token) }
  const { avisaGuto } = await import('@/lib/aviso-guto')
  const r: any = await avisaGuto('pauta pra aprovar', textoPautaPraGuto(neg, d, refeita), { sem_prefixo: true, curto: `${neg.nome}: pauta da semana pra aprovar. Responde OK em cima desta mensagem ou escreve o que mudar. Página: ${d._link}` })
  const wamids = [...(ev.detalhe.wamids_guto || []), r?.wamid].filter(Boolean)
  await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, wamids_guto: wamids, guto_avisado_em: new Date().toISOString(), guto_aviso_ok: !!r?.ok } })
  return r
}
const semAcG = (s: any) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
export const ehOkPauta = (t: string) => { const s = semAcG(t).replace(/[.!,]+$/, ''); return s.length <= 40 && /^(ok|okay|okk+|sim|aprovad[oa]|aprovo|aprova|pode( mandar| enviar)?|manda( pra loja| pra eles)?|envia|beleza|blz|show|perfeito|top|👍)(\s|$|[.!,])/u.test(s + ' ') }
export const ehNaoPauta = (t: string) => { const s = semAcG(t).replace(/[.!,]+$/, ''); return s.length <= 30 && /^(nao|n|descarta|descartar|cancela|nao manda|nao envia)(\s|$)/.test(s + ' ') }
// do webhook do número da Maia (conversa do time). Devolve true se a mensagem era pra cá.
export async function respostaPautaGuto(m: { from?: string; context?: { id?: string } | null }, texto: string, opc: { pula_fone?: boolean } = {}) {
  const t = String(texto || '').trim()
  if (!t) return false
  if (!opc.pula_fone) {
    const { whatsGuto } = await import('./ligacao-rick')
    const g = await whatsGuto().catch(() => null)
    const f8 = (x: any) => String(x || '').replace(/\D/g, '').slice(-8)
    if (!g || f8(g) !== f8(m.from)) return false
  }
  const pend = (await db.lista('eventos', { tipo: 'pauta_semana' }, { ordem: 'criado_em', desc: true, limite: 60 })).filter((e: any) => e.detalhe?.status === 'aprovar_equipe')
  if (!pend.length) return false
  const ctx = m.context?.id || ''
  const doCtx = ctx ? pend.find((e: any) => (e.detalhe?.wamids_guto || []).includes(ctx)) : null
  if (ctx && !doCtx) return false   // respondeu em cima de outra mensagem: não é pra cá
  const ok = ehOkPauta(t), nao = ehNaoPauta(t)
  if (!doCtx && !ok && !nao) return false
  const { avisaGuto } = await import('@/lib/aviso-guto')
  let ev = doCtx
  if (!ev) {
    if (pend.length > 1) {
      const negs = await Promise.all(pend.map((e: any) => db.um('negocios', { id: e.negocio_id })))
      await avisaGuto('pauta pra aprovar', `Tem ${pend.length} pautas esperando (${negs.map((x: any) => x?.nome || '?').join(', ')}). Responde em cima da mensagem da pauta que tu queres.`, { sem_prefixo: true })
      return true
    }
    ev = pend[0]
  }
  const neg = await db.um('negocios', { id: ev.negocio_id })
  if (!neg) return false
  try {
    if (ok) {
      const r: any = await equipeAprovaPauta(ev.id, 'Guto (WhatsApp)')
      const foi = (r.envios || []).filter((x: any) => x.ok || x.na_fila).length
      await avisaGuto('pauta aprovada', `Mandei a pauta pra ${neg.nome}${foi ? '' : ' (mas o envio não confirmou: confere no painel)'}.`, { sem_prefixo: true })
    } else if (nao) {
      await descartaPauta(ev.id, 'Guto (WhatsApp)')
      await avisaGuto('pauta descartada', `Ok, descartei a pauta de ${neg.nome}. Nada foi pra loja.`, { sem_prefixo: true })
    } else {
      await refazPauta(ev.id, 'Guto (WhatsApp)', t.slice(0, 800))
      const novo = await db.um('eventos', { id: ev.id })
      await mandaPautaPraGuto(neg, novo, true)
    }
  } catch (e: any) {
    await avisaGuto('pauta', `${neg.nome}: não consegui (${String(e?.message || e).slice(0, 160)}).`, { sem_prefixo: true })
  }
  return true
}

// ─────────────── 01/12: a equipe no painel (aprovar, editar, refazer, descartar)
async function pautaPorId(id: any) {
  const ev = await db.um('eventos', { id })
  if (!ev || ev.tipo !== 'pauta_semana') throw new Error('pauta não existe')
  return ev
}
export async function pautaDoToken(token: string) {
  const t = String(token || '')
  if (t.length < 20) return null
  return (await db.lista('eventos', { tipo: 'pauta_semana' }, { ordem: 'criado_em', desc: true, limite: 400 })).find((e: any) => e.detalhe?.token === t) || null
}
// aprova e manda pra loja (quem cuida da operação e a equipe do negócio) a mensagem curta com o link da página
export async function equipeAprovaPauta(id: any, por: string, agora = new Date()) {
  const ev = await pautaPorId(id)
  if (ev.detalhe?.status !== 'aprovar_equipe') throw new Error('essa pauta não está esperando aprovação (' + (STATUS_PAUTA[ev.detalhe?.status] || ev.detalhe?.status) + ')')
  const neg = await db.um('negocios', { id: ev.negocio_id })
  const d = ev.detalhe
  const token = d.token || novoToken()
  const hoje = hojeDo(neg, agora).data
  const prazo = prazoDaPauta(d.itens || [], hoje)
  const msg = textoDoLink(await linkDaPauta(token), prazo, !!d.extra)
  const envios = await mandaPraTodos(neg, msg)
  const detalhe = { ...d, token, status: 'aberta', aprovada_por: por, aprovada_em: agora.toISOString(), enviada_em: agora.toISOString(), prazo, mensagem: msg, envios }
  await db.atualiza('eventos', { id: ev.id }, { detalhe })
  await db.evento('pauta_semana_aprovada', ev.negocio_id, { pauta: ev.id, por })
  return { ok: true, pauta: { ...ev, detalhe }, mensagem: msg, envios }
}
const CAMPOS_EDITAVEIS = ['titulo', 'o_que_gravar', 'onde', 'quem', 'como', 'duracao', 'fala', 'luz_som', 'exemplo', 'porque'] as const
export async function equipeEditaPauta(id: any, itensNovos: any[], por: string) {
  const ev = await pautaPorId(id)
  if (ev.detalhe?.status !== 'aprovar_equipe') throw new Error('só dá pra editar antes de aprovar')
  const itens = (ev.detalhe.itens as ItemPauta[]).map(i => {
    const x = (itensNovos || []).find((y: any) => Number(y?.n) === i.n)
    if (!x) return i
    const novo: any = { ...i }
    for (const k of CAMPOS_EDITAVEIS) if (k in x) novo[k] = k === 'fala' && !String(x[k] || '').trim() ? null : String(x[k] ?? '').trim().slice(0, 600)
    if (['video', 'foto', 'carrossel'].includes(x.formato)) novo.formato = x.formato
    return novo
  })
  if (itens.some(i => !i.titulo || !i.o_que_gravar)) throw new Error('cada gravação precisa de título e do que gravar')
  const detalhe = { ...ev.detalhe, itens, texto: textoDaPauta(itens, !!ev.detalhe.extra), editada_por: por, editada_em: new Date().toISOString() }
  await db.atualiza('eventos', { id: ev.id }, { detalhe })
  return { ok: true, pauta: { ...ev, detalhe } }
}
// a IA escreve de novo (com o que a equipe pediu pra mudar); o link continua o mesmo
export async function refazPauta(id: any, por: string, nota = '', agora = new Date()) {
  const ev = await pautaPorId(id)
  if (ev.detalhe?.status !== 'aprovar_equipe') throw new Error('só dá pra refazer antes de aprovar')
  const neg = await db.um('negocios', { id: ev.negocio_id })
  const hoje = hojeDo(neg, agora).data
  const dias = (ev.detalhe.dias as string[]).filter(d => d > hoje)
  if (!dias.length) throw new Error('os dias dessa pauta já passaram')
  const { itens } = await escrevePauta(neg, dias, agora, nota)
  const detalhe = { ...ev.detalhe, dias, itens, texto: textoDaPauta(itens, !!ev.detalhe.extra), refeita_por: por, refeita_em: agora.toISOString(), nota_refazer: nota || null }
  await db.atualiza('eventos', { id: ev.id }, { detalhe })
  return { ok: true, pauta: { ...ev, detalhe } }
}
export async function descartaPauta(id: any, por: string) {
  const ev = await pautaPorId(id)
  if (ev.detalhe?.status !== 'aprovar_equipe') throw new Error('só dá pra descartar antes de aprovar')
  await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, status: 'descartada', descartada_por: por, descartada_em: new Date().toISOString() } })
  return { ok: true }
}
// o painel: as pautas do negócio, a pendente primeiro, com o link da página
export async function pautasDoPainel(neg: any) {
  const out = []
  for (const e of (await pautasDe(neg.id)).slice(0, 8)) {
    const d = e.detalhe || {}
    out.push({ id: e.id, criado_em: e.criado_em, semana: d.semana, extra: !!d.extra, dias: d.dias || [], status: d.status, status_nome: STATUS_PAUTA[d.status] || d.status, itens: d.itens || [],
      link: d.token ? await linkDaPauta(d.token) : null, prazo: d.prazo || null, aprovada_por: d.aprovada_por || null, aprovada_em: d.aprovada_em || null, mensagem: d.mensagem || null,
      lembrete_em: d.lembrete_em || null, avisou_atraso: d.avisou_atraso || null, por: d.por || null, editada_por: d.editada_por || null, refeita_em: d.refeita_em || null })
  }
  return out.sort((a, b) => Number(b.status === 'aprovar_equipe') - Number(a.status === 'aprovar_equipe'))
}

// ─────────────── chegou mídia: marca o item da pauta
// Vídeo → o próximo item de vídeo que falta; foto → o próximo item de foto ou carrossel (o carrossel fica recebido com 4 fotos).
// Só item de hoje em diante, da pauta mais nova de cada semana.
export async function anotaNaPauta(neg: any, midia: any, agora = new Date()) {
  const hoje = hojeDo(neg, agora).data
  const abertas = (await pautasDe(neg.id)).filter((e: any) => e.detalhe?.status === 'aberta' && (e.detalhe?.itens || []).some((i: ItemPauta) => i.dia >= hoje && !i.recebido))
  const cands: { ev: any; it: ItemPauta }[] = []
  for (const ev of abertas) for (const it of ev.detalhe.itens as ItemPauta[]) {
    if (it.recebido || it.dia < hoje || (it.midia_ids || []).includes(midia.id)) continue
    if (midia.tipo === 'video' ? it.formato === 'video' : it.formato !== 'video') cands.push({ ev, it })
  }
  if (!cands.length) return null
  cands.sort((a, b) => a.it.dia.localeCompare(b.it.dia))
  const { ev, it } = cands[0]
  const itens = (ev.detalhe.itens as ItemPauta[]).map(i => {
    if (i.n !== it.n) return i
    const ids = [...(i.midia_ids || []), midia.id]
    return { ...i, midia_ids: ids, recebido: i.formato === 'carrossel' ? ids.length >= 4 : true, recebido_em: agora.toISOString() }
  })
  const fechou = itens.every(i => i.recebido)
  await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, itens, ...(fechou ? { status: 'recebida', recebida_em: agora.toISOString() } : {}) } })
  return { pauta: ev.id, item: it.n, dia: it.dia, fechou }
}

// ─────────────── o lembrete de segunda (uma vez)
export const textoLembrete = (falta: ItemPauta[], link?: string | null) => `Ó, da pauta desta semana ainda falta:\n${falta.map(i => `• ${nomeDia(i.dia)} ${ddmm(i.dia)}, ${FORMATO_TXT[i.formato]}: ${i.titulo}${i.formato === 'carrossel' && i.midia_ids?.length ? ` (chegaram ${i.midia_ids.length} de 4)` : ''}`).join('\n')}\n${link ? `O passo a passo de cada um está aqui: ${link}\n` : ''}Manda aqui quando gravar, até a véspera de cada um.`
export async function lembraPauta(neg: any, agora = new Date()) {
  const seg = segundaDe(neg, 'esta', agora), hoje = hojeDo(neg, agora).data
  const p = await daSemana(neg.id, seg, false)
  // só a pauta APROVADA e mandada pra loja (status 'aberta') ganha lembrete
  if (!p || p.detalhe?.status !== 'aberta' || p.detalhe?.lembrete_em) return null
  const falta = (p.detalhe.itens as ItemPauta[]).filter(i => !i.recebido && i.dia > hoje)
  if (!falta.length) return null
  const envios = await mandaPraTodos(neg, textoLembrete(falta, p.detalhe.token ? await linkDaPauta(p.detalhe.token) : null))
  await db.atualiza('eventos', { id: p.id }, { detalhe: { ...p.detalhe, lembrete_em: agora.toISOString(), envios_lembrete: envios } })
  return { lembrou: falta.length }
}

// ─────────────── a véspera: monta o post de amanhã com o material da pauta
export async function montaVespera(neg: any, agora = new Date()) {
  // 11/12 (Guto, Lotérica do Zart): com meta.feed.ligado = false a pauta continua indo pra loja (o que gravar e captar),
  // mas a Maia não monta post do feed na véspera
  if (neg?.meta?.feed?.ligado === false) return null
  const hoje = hojeDo(neg, agora).data, amanha = somaDias(hoje, 1)
  if (!diasDoFeed(neg).includes(dowDe(amanha))) return null
  const ja = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'pauta_post' }, { ordem: 'criado_em', desc: true, limite: 10 })).find((e: any) => e.detalhe?.dia === amanha)
  if (ja) return null
  const it: ItemPauta | null = (await pautasDe(neg.id)).filter((e: any) => ['aberta', 'recebida'].includes(e.detalhe?.status)).flatMap((e: any) => e.detalhe.itens || []).find((i: ItemPauta) => i.dia === amanha) || null
  const tipo = it ? (it.formato === 'video' ? 'reels' : it.formato) : undefined
  const { montaGrade } = await import('./grade-social')
  const usouPauta = !!it?.midia_ids?.length
  let r: any = await montaGrade(neg.id, { semana: 'esta', soDia: amanha, tipo: usouPauta ? tipo as any : undefined, preferir: it?.midia_ids || [], pauta: it, forcar: true, agora, por: 'maia (pauta da semana)' })
  const criou = (r?.criados || []).length > 0
  const { avisaEquipe } = await import('./canal')
  if (!criou && /cheia|não sobrou/.test(String(r?.motivo || ''))) { await db.evento('pauta_post', neg.id, { dia: amanha, item: it?.n || null, resultado: 'ja_tinha_post', r }); return { dia: amanha, ja_tinha: true } }
  if (!usouPauta || !criou) {
    await avisaEquipe(criou ? 'post sem o material da pauta' : 'post da pauta não montou',
      `${neg.nome}: o post de ${SEMANA[dowDe(amanha)]} ${ddmm(amanha)}${it ? ` ("${it.titulo}")` : ''} ${criou ? 'foi montado com o melhor que tinha no banco: o material da pauta não chegou' : `não foi montado (${r?.motivo || (r?.pulados || []).map((p: any) => p.motivo).join('; ') || '?'})`}. Vale cobrar o dono ou a equipe.`, neg.id).catch(() => null)
  }
  await db.evento('pauta_post', neg.id, { dia: amanha, item: it?.n || null, usou_pauta: usouPauta, criados: r?.criados || [], motivo: r?.motivo || null })
  return { dia: amanha, criou, usou_pauta: usouPauta }
}

// ─────────────── a rotina (de hora em hora)
export async function rotinaPauta(relogio = new Date()) {
  const { ehDemo } = await import('./demo-amostra')
  const { socialLigado } = await import('./social')
  const { avisaEquipe } = await import('./canal')
  const feitos: any[] = []
  for (const neg of (await db.lista('negocios')).filter((n: any) => pautaLigada(n) && !ehDemo(n))) {
    const h = hojeDo(neg, relogio)
    try {
      // 01/12: QUARTA 8h monta a pauta da semana seguinte, pra equipe aprovar (antes era quinta 9h, direto pra loja)
      if (h.diaSemana === DIA_PAUTA && h.x >= HORA_PAUTA && h.x < 19) {
        const seg = segundaDe(neg, 'proxima', relogio)
        const falhou = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'pauta_semana_erro' }, { ordem: 'criado_em', desc: true, limite: 5 })).find((e: any) => e.detalhe?.semana === seg)
        if (!(await daSemana(neg.id, seg, false))) {
          try { const r = await pautaDaSemana(neg, { semana: 'proxima', agora: relogio }); if (!r.ja) feitos.push({ negocio: neg.id, pauta: seg }) }
          catch (e: any) {
            if (!falhou) { await db.evento('pauta_semana_erro', neg.id, { semana: seg, erro: String(e?.message || e).slice(0, 300) }); await avisaEquipe('pauta da semana não saiu', `${neg.nome}: ${String(e?.message || e).slice(0, 200)} (a Maia tenta de novo de hora em hora até as 19h)`, neg.id).catch(() => null) }
            feitos.push({ negocio: neg.id, erro: String(e?.message || e).slice(0, 200) })
          }
        }
      }
      // 07/12 (Guto: "não enviamos semana passada"): a semana começou SEM pauta nenhuma (a de quarta não saiu) → de segunda a
      // quinta, a partir das 10h, monta a pauta extra desta semana (só os dias que ainda vêm). Vai pra aprovação como as outras.
      if (h.diaSemana >= 1 && h.diaSemana <= 4 && h.x >= 10 && h.x < 19) {
        const segEsta = segundaDe(neg, 'esta', relogio)
        if (!(await daSemana(neg.id, segEsta, false)) && !(await daSemana(neg.id, segEsta, true))) {
          try { const r: any = await pautaDaSemana(neg, { semana: 'esta', agora: relogio, por: 'rotina_sem_pauta' }); if (r.ok && !r.ja) feitos.push({ negocio: neg.id, pauta_extra: segEsta }) }
          catch (e: any) { feitos.push({ negocio: neg.id, erro_extra: String(e?.message || e).slice(0, 200) }); await db.evento('pauta_semana_erro', neg.id, { semana: segEsta, extra: true, erro: String(e?.message || e).slice(0, 300) }).catch(() => null) }
        }
      }
      // 01/12: QUINTA 12h a pauta da semana seguinte ainda sem aprovação → avisa a equipe UMA vez (nunca manda sozinha)
      if (h.diaSemana === DIA_COBRA && h.x >= HORA_COBRA && h.x < 20) {
        const p = await daSemana(neg.id, segundaDe(neg, 'proxima', relogio), false)
        if (p && p.detalhe?.status === 'aprovar_equipe' && !p.detalhe?.avisou_atraso) {
          await avisaEquipe('pauta da semana sem aprovação', `${neg.nome}: a pauta de gravação da semana que vem ainda não foi aprovada, e a loja só recebe depois da aprovação. Responde OK em cima da mensagem da pauta (ou aprova no painel): ${p.detalhe.token ? await linkDaPauta(p.detalhe.token) : ''}`, neg.id, true).catch(() => null)
          await db.atualiza('eventos', { id: p.id }, { detalhe: { ...p.detalhe, avisou_atraso: relogio.toISOString() } })
          feitos.push({ negocio: neg.id, cobrou_aprovacao: p.id })
        }
      }
      if (h.diaSemana === 1 && h.x >= HORA_LEMBRETE && h.x < 19) { const r = await lembraPauta(neg, relogio); if (r) feitos.push({ negocio: neg.id, ...r }) }
      if (socialLigado() && h.x >= HORA_MONTA && h.x < 14) { const r = await montaVespera(neg, relogio); if (r) feitos.push({ negocio: neg.id, vespera: r }) }
    } catch (e: any) { feitos.push({ negocio: neg.id, erro: String(e?.message || e).slice(0, 200) }) }
  }
  return feitos
}
