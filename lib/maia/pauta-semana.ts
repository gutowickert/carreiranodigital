// Maia: a PAUTA SEMANAL DE GRAVAÇÃO (30/11, Guto pra Lotérica do Zart; vale pra qualquer negócio com página + Instagram ligados).
// A grade do feed (grade-social.ts: 3 posts por semana, terça, quinta e sábado) só usa foto e vídeo REAL do negócio. Sem material,
// não tem post. Agora a Maia diz o que gravar:
//   - QUINTA 9h (fuso do negócio): manda pro dono e pra equipe a pauta da SEMANA SEGUINTE: pra cada post (ter/qui/sáb) o dia, o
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
import { maiaDb as db } from './db'
import { emJson } from './ia'
import { horaLocal, fusoDo } from './horario'

export type Formato = 'video' | 'foto' | 'carrossel'
export type ItemPauta = { n: number; dia: string; formato: Formato; titulo: string; o_que_gravar: string; como: string; porque: string; pergunta?: string | null; recebido: boolean; midia_ids: string[] }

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
export const HORA_PAUTA = 9, HORA_LEMBRETE = 10, HORA_MONTA = 9

// hoje no fuso do negócio, a segunda desta semana e os dias do feed de uma semana
export function hojeDo(neg: any, agora = new Date()) { const h = horaLocal(agora, fusoDo(neg)); return { ...h, x: h.hora + h.minuto / 60 } }
export function segundaDe(neg: any, semana: 'esta' | 'proxima', agora = new Date()) {
  const h = hojeDo(neg, agora)
  const seg = somaDias(h.data, -((h.diaSemana + 6) % 7))
  return semana === 'esta' ? seg : somaDias(seg, 7)
}
export function diasDaPauta(neg: any, semana: 'esta' | 'proxima', agora = new Date()) {
  const seg = segundaDe(neg, semana, agora), hoje = hojeDo(neg, agora).data
  return DIAS_DO_FEED.map(d => somaDias(seg, d - 1)).filter(d => d > hoje)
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
- Respeita os CUIDADOS DO RAMO e as REGRAS DO NEGÓCIO.`
const SISTEMA_JOGO = `\nNEGÓCIO DE JOGO/APOSTA: só maiores de 18 anos aparecem jogando; prêmio é sempre "prêmio estimado"; nunca "o que mais sai", "o que mais premia", "a sorte está aqui" nem chance maior; nunca diz que a equipe avisa quem ganhou (quem confere é o cliente chamando).`
const FORMATO_JSON = (dias: string[]) => `Devolve {"itens":[${dias.map(d => `{"dia":"${d}","formato":"video|foto|carrossel","titulo":"...","o_que_gravar":"...","como":"...","porque":"...","pergunta":null}`).join(',')}]}`

// o que não pode sair (a trava antes de mandar): valor em reais que não está no que a Maia sabe, promessa, e as regras de jogo
export function travaPauta(neg: any, itens: Partial<ItemPauta>[]): string[] {
  const sabe = semAc(JSON.stringify(neg?.contexto || {}))
  const out: string[] = []
  for (const it of itens) {
    const t = [it.titulo, it.o_que_gravar, it.como, it.porque, it.pergunta].filter(Boolean).join(' ')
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
  const regras = [c.regras, c.regras_aprendidas, c.nunca_prometer, c.estilo].filter(Boolean)
  return {
    hist,
    texto: `NEGÓCIO: ${neg.nome} (${neg.nicho || 'nicho não informado'}), ${neg.cidade || ''}.
O QUE A MAIA SABE: ${JSON.stringify({ ...c, pecas_aprovadas: undefined, regras_aprendidas: undefined, estilo: undefined }).slice(0, 3500)}
${c.provas ? 'PROVAS: ' + JSON.stringify(c.provas).slice(0, 600) + '\n' : ''}${c.pecas_aprovadas ? 'PEÇAS QUE O DONO JÁ APROVOU (o estilo que ele gosta): ' + JSON.stringify(c.pecas_aprovadas).slice(0, 800) + '\n' : ''}${regras.length ? 'REGRAS DO NEGÓCIO: ' + JSON.stringify(regras).slice(0, 1200) + '\n' : ''}CUIDADOS DO RAMO: ${datas.cuidados.join('; ') || 'nenhum especial'}
DATAS DO CALENDÁRIO (perto): ${[...datas.pesam, ...datas.radar].slice(0, 5).map(x => fraseDaData(x, hoje)).join(' | ') || 'nenhuma forte'}
${textoDoHistorico(hist)}
${feitos.length ? 'POSTS QUE A MAIA JÁ PUBLICOU:\n' + feitos.join('\n') + '\n' : ''}${anteriores.length ? 'PAUTAS ANTERIORES (não repetir):\n' + anteriores.join('\n') + '\n' : ''}HOJE: ${SEMANA[dowDe(hoje)]}, ${ddmm(hoje)}.
OS POSTS DA PAUTA: ${dias.map(d => `${SEMANA[dowDe(d)]} ${ddmm(d)} (${d})`).join(', ')}.`,
  }
}

export async function escrevePauta(neg: any, dias: string[], agora = new Date()) {
  const ctx = await contextoDaPauta(neg, dias, agora)
  const sis = SISTEMA + (ehJogo(neg) ? SISTEMA_JOGO : '')
  const pede = async (nota = '') => {
    const r = await emJson<{ itens: any[] }>(sis, ctx.texto + (nota ? `\nCORRIGE: ${nota}` : '') + '\n' + FORMATO_JSON(dias), [], { uso: { tipo: 'pauta_semana', negocio_id: neg.id } })
    return dias.map((dia, i) => {
      const x = (r?.itens || []).find((y: any) => y?.dia === dia) || (r?.itens || [])[i] || {}
      const formato: Formato = ['video', 'foto', 'carrossel'].includes(x.formato) ? x.formato : /v[ií]deo|reels/i.test(String(x.formato)) ? 'video' : 'foto'
      return { n: i + 1, dia, formato, titulo: semEmoji(x.titulo).slice(0, 80), o_que_gravar: semEmoji(x.o_que_gravar), como: semEmoji(x.como), porque: semEmoji(x.porque), pergunta: x.pergunta ? semEmoji(x.pergunta).slice(0, 120) : null, recebido: false, midia_ids: [] as string[] }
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

// gera e manda a pauta. semana 'proxima' (a rotina de quinta) ou 'esta' (a extra, só os dias que vêm). previa: só devolve o texto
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
  const envios = await mandaPraTodos(neg, texto)
  if (ja) await db.atualiza('eventos', { id: ja.id }, { detalhe: { ...ja.detalhe, status: 'substituida' } })
  const ev = await db.evento('pauta_semana', neg.id, { semana: seg, extra, dias, itens, texto, enviada_em: agora.toISOString(), envios, status: 'aberta', por: opc.por || 'rotina' })
  return { ok: true, pauta: ev, texto, envios }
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
export const textoLembrete = (falta: ItemPauta[]) => `Ó, da pauta desta semana ainda falta:\n${falta.map(i => `• ${nomeDia(i.dia)} ${ddmm(i.dia)}, ${FORMATO_TXT[i.formato]}: ${i.titulo}${i.formato === 'carrossel' && i.midia_ids?.length ? ` (chegaram ${i.midia_ids.length} de 4)` : ''}`).join('\n')}\nManda aqui quando gravar, até a véspera de cada um.`
export async function lembraPauta(neg: any, agora = new Date()) {
  const seg = segundaDe(neg, 'esta', agora), hoje = hojeDo(neg, agora).data
  const p = await daSemana(neg.id, seg, false)
  if (!p || p.detalhe?.status !== 'aberta' || p.detalhe?.lembrete_em) return null
  const falta = (p.detalhe.itens as ItemPauta[]).filter(i => !i.recebido && i.dia > hoje)
  if (!falta.length) return null
  const envios = await mandaPraTodos(neg, textoLembrete(falta))
  await db.atualiza('eventos', { id: p.id }, { detalhe: { ...p.detalhe, lembrete_em: agora.toISOString(), envios_lembrete: envios } })
  return { lembrou: falta.length }
}

// ─────────────── a véspera: monta o post de amanhã com o material da pauta
export async function montaVespera(neg: any, agora = new Date()) {
  const hoje = hojeDo(neg, agora).data, amanha = somaDias(hoje, 1)
  if (!DIAS_DO_FEED.includes(dowDe(amanha))) return null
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
      if (h.diaSemana === 4 && h.x >= HORA_PAUTA && h.x < 19) {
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
      if (h.diaSemana === 1 && h.x >= HORA_LEMBRETE && h.x < 19) { const r = await lembraPauta(neg, relogio); if (r) feitos.push({ negocio: neg.id, ...r }) }
      if (socialLigado() && h.x >= HORA_MONTA && h.x < 14) { const r = await montaVespera(neg, relogio); if (r) feitos.push({ negocio: neg.id, vespera: r }) }
    } catch (e: any) { feitos.push({ negocio: neg.id, erro: String(e?.message || e).slice(0, 200) }) }
  }
  return feitos
}
