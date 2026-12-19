// 19/12 (Guto: "a Maia tá o tempo inteiro me mandando coisas, problemas, mas não entrega completo" → "pode alterar a Maia sim"):
// UMA mensagem por dia, às 8h, com tudo que depende do Guto escrito por inteiro e numerado (pautas, estratégias, análises, peças,
// posts, recados, pedidos de material e de verba, avisos pro dono, lembretes com data). Ele responde ali mesmo:
//   "1 ok, 2 não, 3 sobe pra 39"   ·   "tudo ok"   ·   "ok" (quando só tem 1 item)   ·   ou qualquer texto em cima de um item refeito
// ok = aprova e manda · não = descarta · outro texto = a Maia refaz com o pedido e manda a versão nova pra ele (numa mensagem curta).
// Os avisos que não são urgentes param de sair na hora (canal.ts avisaEquipe → vaiProResumo) e aparecem no fim do resumo, em
// "Pra tu saber". Urgente continua na hora: o dono chamou, cliente esperando, algo falhou ou não postou.
import { maiaDb as db } from './db'
import { horaLocal } from './horario'
import { ehOkPauta, ehNaoPauta } from './pauta-semana'

export type TipoItem = 'pauta' | 'material' | 'estrategia' | 'peca' | 'post' | 'recado' | 'verba' | 'aviso_dono' | 'lembrete'
export type Item = { n: number; tipo: TipoItem; id: string; negocio_id: string | null; negocio: string; titulo: string; corpo: string }
const POR = 'Guto (WhatsApp)'
const HORA_RESUMO = 8
const LIMITE_MSG = 3500
const ddmm = (d: any) => { const s = String(d || ''); return s.length >= 10 ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : s }
const corta = (s: any, n: number) => { const t = String(s ?? '').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t }

// ─────────────── os avisos que vão pro resumo (em vez de sair na hora)
// pra aprovar e informativos. Urgente (urgente=true, falhou, não postou, não saiu, cliente esperando, dono chamou...) sai na hora.
const PRO_RESUMO = /pra aprovar|sem aprovação|esperando a estratégia|^campanha no ar|^anúncio novo na campanha|^verba da campanha mudada|^campanha (pausada|ligada)|histórico do WhatsApp completo|^análise sem imagem|^amostra na fila|^WhatsApp conectado|^Instagram conectado|% das conversas do mês|^post segurado|^dono pediu ajuste|^dono aprovou a estratégia|^dono aprovou o recado|^pedido de verba$|^resumo da semana|^relatório pra aprovar/i
const URGENTE = /falhou|falha|não postou|não saiu|não subiu|não montou|travou|sem resposta|esperando resposta|não respondeu|chamou|recusou|recusado|parado|erro|problema técnico|passou do limite|apagado/i
export const vaiProResumo = (titulo: string, urgente = false) => !urgente && !URGENTE.test(titulo) && PRO_RESUMO.test(titulo)

// ─────────────── o que depende do Guto agora (sempre lido do banco: o resumo nunca promete o que já foi resolvido)
async function talvez<T>(p: Promise<T>, vazio: T): Promise<T> { try { return await p } catch { return vazio } }

async function corpoPeca(p: any): Promise<string> {
  const partes: string[] = []
  if (p.tipo === 'relatorio' || p.tipo === 'texto') partes.push(String(p.texto || '').trim())
  else {
    for (const x of [p.gancho, p.texto, p.cta]) { const t = String(x ?? '').trim(); if (t && t !== 'null' && t !== 'undefined') partes.push(t) }
    if (p.arquivo_path) { const l = await talvez(db.link(p.arquivo_path, 60 * 60 * 24 * 3), null as any); if (l) partes.push(`Ver a peça: ${l}`) }
  }
  if (p.nota_equipe) partes.push(`Atenção: ${p.nota_equipe}`)
  return partes.filter(Boolean).join('\n\n')
}

export async function itensDoGuto(): Promise<Item[]> {
  const negs = new Map((await db.lista('negocios')).filter((n: any) => n.status !== 'cancelado' && !n.contexto?.demo).map((n: any) => [n.id, n]))
  const nome = (id: any) => negs.get(id)?.nome || ''
  const vale = (id: any) => !id || negs.has(id)
  const out: Omit<Item, 'n'>[] = []

  // pautas de gravação
  const P = await import('./pauta-semana')
  for (const e of await talvez(db.lista('eventos', { tipo: 'pauta_semana' }, { ordem: 'criado_em', desc: true, limite: 60 }), [] as any[])) {
    if (e.detalhe?.status !== 'aprovar_equipe' || !vale(e.negocio_id)) continue
    const neg = negs.get(e.negocio_id)
    const link = e.detalhe.token ? await P.linkDaPauta(e.detalhe.token) : null
    const txt = P.textoPautaPraGuto(neg, { ...e.detalhe, _link: link }).split('\n\nResponde em cima')[0]
    out.push({ tipo: 'pauta', id: String(e.id), negocio_id: e.negocio_id, negocio: nome(e.negocio_id), titulo: 'pauta de gravação', corpo: txt.replace(/^[^:]+: /, '') })
  }
  // pedidos de material (o segurado espera a estratégia: não é com o Guto)
  const M = await import('./material')
  for (const e of await talvez(db.lista('eventos', { tipo: 'pauta_captacao' }, { ordem: 'criado_em', desc: true, limite: 60 }), [] as any[])) {
    if (e.detalhe?.status !== 'aprovar_equipe' || !vale(e.negocio_id)) continue
    const itens = (e.detalhe.itens || []).map((i: any, k: number) => `${i.n || k + 1}) ${i.tipo === 'video' ? 'vídeo' : 'foto'}: ${i.titulo}${i.o_que_mostrar ? ' · ' + corta(i.o_que_mostrar, 120) : ''}`)
    const link = e.detalhe.token ? await M.linkDoPedido(e.detalhe.token) : null
    out.push({ tipo: 'material', id: String(e.id), negocio_id: e.negocio_id, negocio: nome(e.negocio_id), titulo: 'pedido de fotos e vídeos pra loja', corpo: [itens.join('\n'), link ? `Página que a loja vai receber: ${link}` : ''].filter(Boolean).join('\n\n') })
  }
  // estratégias da quinzena
  for (const e of await talvez(db.lista('estrategias', { status: 'aprovar_equipe' }, { ordem: 'criado_em' }), [] as any[])) {
    if (!vale(e.negocio_id)) continue
    out.push({ tipo: 'estrategia', id: String(e.id), negocio_id: e.negocio_id, negocio: nome(e.negocio_id), titulo: `estratégia de ${ddmm(e.ciclo_de)} a ${ddmm(e.ciclo_ate)} (vai pro dono)`, corpo: String(e.texto || '').trim() })
  }
  // peças esperando a equipe: posts (pela agenda), anúncios, análises e relatórios
  const posts = await talvez(db.lista('eventos', { tipo: 'social_post' }, { ordem: 'criado_em', desc: true, limite: 300 }), [] as any[])
  const postDaPeca = new Map(posts.map((e: any) => [String(e.detalhe?.peca_id), e]))
  const pecas = (await talvez(db.lista('pecas', { status: 'revisao_equipe' }, { ordem: 'criado_em' }), [] as any[])).filter((p: any) => negs.has(p.negocio_id))
  // análise e resumo: só o mais novo de cada tipo por cliente (os antigos já passaram; saem quando o Guto responder o novo)
  const maisNovo = new Map<string, any>()
  for (const p of pecas) if (p.tipo === 'relatorio') maisNovo.set(`${p.negocio_id}|${tipoRelatorio(p)}`, p)
  for (const p of pecas) {
    if (p.tipo === 'relatorio' && maisNovo.get(`${p.negocio_id}|${tipoRelatorio(p)}`)?.id !== p.id) continue
    const post = postDaPeca.get(String(p.id))
    if (post) {
      const d = post.detalhe || {}
      const corpo = [`${d.tipo} pra ${ddmm(d.quando)} ${String(d.quando || '').slice(11, 16)}${d.tema ? ' · ' + d.tema : ''}`, await corpoPeca(p)].join('\n\n')
      out.push({ tipo: 'post', id: String(post.id), negocio_id: p.negocio_id, negocio: nome(p.negocio_id), titulo: 'post do feed', corpo })
    } else {
      const antigos = p.tipo === 'relatorio' ? pecas.filter((x: any) => x.tipo === 'relatorio' && x.id !== p.id && x.negocio_id === p.negocio_id && tipoRelatorio(x) === tipoRelatorio(p)).length : 0
      const titulo = p.tipo === 'relatorio' ? `${String(p.titulo || 'relatório').split(' · ')[0].replace(/(\d{4})-(\d{2})-(\d{2})/g, (_m, _a, mm, dd) => `${dd}/${mm}`)} (vai pro dono${antigos ? (antigos === 1 ? '; a anterior sai da fila' : `; as ${antigos} anteriores saem da fila`) : ''})` : `${/video/.test(p.tipo) ? 'anúncio em vídeo' : 'anúncio'}: ${corta(p.titulo || p.gancho, 80)}`
      out.push({ tipo: 'peca', id: String(p.id), negocio_id: p.negocio_id, negocio: nome(p.negocio_id), titulo, corpo: await corpoPeca(p) })
    }
  }
  // recados pra base
  for (const r of await talvez(db.lista('recados', { status: 'aprovar_equipe' }, { ordem: 'criado_em' }), [] as any[])) {
    if (!vale(r.negocio_id)) continue
    out.push({ tipo: 'recado', id: String(r.id), negocio_id: r.negocio_id, negocio: nome(r.negocio_id), titulo: `recado pra base: ${corta(r.titulo, 60)}`, corpo: String(r.texto || '').trim() })
  }
  // pedidos de verba e avisos técnicos que esperam a equipe antes de ir pro dono
  const Pd = await import('./pendencias')
  for (const e of await talvez(Pd.pedidosDeVerba(), [] as any[])) {
    if (!vale(e.negocio_id)) continue
    out.push({ tipo: 'verba', id: String(e.id), negocio_id: e.negocio_id, negocio: nome(e.negocio_id), titulo: 'pedido de verba do dono', corpo: `O dono pediu R$ ${e.detalhe?.valor}/dia (hoje ${e.detalhe?.atual != null ? 'R$ ' + e.detalhe.atual : 'sem verba'}). OK aprova, NÃO recusa.` })
  }
  for (const e of await talvez(Pd.avisosDonoPendentes(), [] as any[])) {
    if (!vale(e.negocio_id)) continue
    out.push({ tipo: 'aviso_dono', id: String(e.id), negocio_id: e.negocio_id, negocio: nome(e.negocio_id), titulo: `aviso pro dono (${e.detalhe?.tipo || 'técnico'})`, corpo: `O que aconteceu: ${e.detalhe?.equipe || '?'}\n\nO que vai pro dono: ${e.detalhe?.texto || '?'}\n\nOK manda assim · NÃO descarta · ou escreve o texto que deve ir.` })
  }
  // lembretes com data (criaLembrete): entram do dia em diante
  const hoje = horaLocal(new Date()).data
  for (const e of await talvez(db.lista('eventos', { tipo: 'lembrete_guto' }, { ordem: 'criado_em', limite: 200 }), [] as any[])) {
    if (e.detalhe?.status !== 'aberto' || String(e.detalhe?.dia || '') > hoje) continue
    out.push({ tipo: 'lembrete', id: String(e.id), negocio_id: e.negocio_id || null, negocio: nome(e.negocio_id) || 'Lembrete', titulo: `lembrete de ${ddmm(e.detalhe.dia)}`, corpo: `${e.detalhe.texto}\n\nResponde com o que decidir (ou OK pra tirar o lembrete).` })
  }
  // agrupa por cliente (a ordem dentro dele fica a de cima) e numera
  const ordem = [...new Set(out.map(i => i.negocio))]
  return ordem.flatMap(nm => out.filter(i => i.negocio === nm)).map((i, k) => ({ ...i, n: k + 1 }))
}

// "Análise dos anúncios 2026-12-17 a 2026-12-19" → "Análise dos anúncios"
export const tipoRelatorio = (p: any) => String(p?.titulo || '').split(' · ')[0].replace(/\s*\d{4}-\d{2}-\d{2}.*$/, '').trim()

export async function criaLembrete(dia: string, texto: string, negocio_id: string | null = null) {
  return db.evento('lembrete_guto', negocio_id, { dia, texto, status: 'aberto' })
}

// ─────────────── o texto (em pedaços que cabem no WhatsApp)
const ACOES: Record<TipoItem, string> = {
  pauta: 'OK manda pra loja · NÃO descarta · ou escreve o que mudar',
  material: 'OK manda pra loja · NÃO descarta · ou escreve o que mudar',
  estrategia: 'OK manda pro dono · NÃO cancela · ou escreve o que mudar',
  peca: 'OK manda · NÃO descarta · ou escreve o que mudar',
  post: 'OK aprova · NÃO descarta · ou escreve o que mudar',
  recado: 'OK aprova · NÃO cancela · ou escreve o que mudar',
  verba: '', aviso_dono: '', lembrete: '',
}
export function blocoDoItem(i: Item) {
  const acao = ACOES[i.tipo]
  return `*${i.n}) ${i.negocio} · ${i.titulo}*\n${i.corpo}${acao ? `\n→ ${acao}` : ''}`
}
export function pedacos(cabeca: string, blocos: string[], rodape: string) {
  const out: string[] = []
  let atual = cabeca
  for (const b of [...blocos, rodape].filter(Boolean)) {
    const bb = b.length > LIMITE_MSG ? b.slice(0, LIMITE_MSG - 20) + '\n(continua no painel)' : b
    if ((atual + '\n\n' + bb).length > LIMITE_MSG && atual) { out.push(atual); atual = bb } else atual = atual ? atual + '\n\n' + bb : bb
  }
  if (atual) out.push(atual)
  return out
}

// o que saiu como aviso desde o último resumo e não pede resposta (os "pra aprovar" já estão nos itens)
async function praTuSaber(desde: string) {
  const evs = await talvez(db.lista('eventos', { tipo: 'aviso_equipe' }, { ordem: 'criado_em', desc: true, desde: ['criado_em', desde], limite: 300 }), [] as any[])
  const negs = new Map((await db.lista('negocios')).map((n: any) => [n.id, n.nome]))
  const grupos = new Map<string, { n: number; texto: string }>()
  for (const e of evs) {
    const t = String(e.detalhe?.titulo || '')
    if (!e.detalhe?.resumo || /pra aprovar|sem aprovação|esperando/i.test(t)) continue
    const k = `${negs.get(e.negocio_id) || ''}·${t}`
    const g = grupos.get(k)
    if (g) g.n++; else grupos.set(k, { n: 1, texto: corta(String(e.detalhe?.texto || t).replace(/\s+/g, ' '), 160) })
  }
  return [...grupos.entries()].slice(0, 12).map(([k, g]) => `- ${k.split('·')[1]}${g.n > 1 ? ` (${g.n}x)` : ''}: ${g.texto}`)
}

// ─────────────── o envio das 8h (uma vez por dia)
export async function mandaResumo(opc: { agora?: Date; forcar?: boolean; seco?: boolean; itens?: Item[]; titulo?: string } = {}) {
  const agora = opc.agora || new Date()
  const h = horaLocal(agora)
  const avulso = !!opc.itens
  if (!avulso && !opc.forcar) {
    if (h.hora < HORA_RESUMO) return { ok: true, cedo: true }
    const ja = await talvez(db.lista('eventos', { tipo: 'resumo_guto' }, { ordem: 'criado_em', desc: true, limite: 5 }), [] as any[])
    if (ja.some((e: any) => e.detalhe?.dia === h.data && !e.detalhe?.avulso)) return { ok: true, ja: true }
  }
  const itens = opc.itens || await itensDoGuto()
  const anterior = (await talvez(db.lista('eventos', { tipo: 'resumo_guto' }, { ordem: 'criado_em', desc: true, limite: 10 }), [] as any[])).find((e: any) => !e.detalhe?.avulso)
  const saber = avulso ? [] : await praTuSaber(anterior?.criado_em || new Date(agora.getTime() - 24 * 3600e3).toISOString())
  if (!itens.length && !saber.length) return { ok: true, vazio: true }
  const cabeca = opc.titulo || (itens.length
    ? `Bom dia! Resumo das 8h: ${itens.length === 1 ? '1 coisa depende' : `${itens.length} coisas dependem`} de ti.\nResponde aqui mesmo, por número. Exemplo: "1 ok, 2 não, 3 sobe a verba pra 39". "Tudo ok" aprova tudo.`
    : 'Bom dia! Hoje nada depende de ti.')
  const rodape = saber.length ? `*Pra tu saber (não precisa responder)*\n${saber.join('\n')}` : ''
  const msgs = pedacos(cabeca, itens.map(blocoDoItem), rodape)
  const curto = itens.length ? `Resumo das 8h: ${itens.length} ${itens.length === 1 ? 'coisa espera' : 'coisas esperam'} tua resposta (${[...new Set(itens.map(i => i.negocio))].join(', ')}). Responde aqui que eu mando completo.` : 'Resumo das 8h pronto. Responde aqui que eu mando.'
  if (opc.seco) return { ok: true, seco: true, msgs, itens }
  const ev = await db.evento('resumo_guto', null, { dia: h.data, avulso, itens: itens.map(({ n, tipo, id, negocio_id, negocio, titulo }) => ({ n, tipo, id, negocio_id, negocio, titulo })), msgs, wamids: [] as string[], enviado: false })
  if (!ev) return { ok: false, erro: "não gravou o resumo" }
  const r = await enviaPedacos(ev, msgs, curto)
  return { ok: r.ok, janela: r.janela, itens: itens.length, msgs: msgs.length, evento: ev.id }
}

async function enviaPedacos(ev: any, msgs: string[], curto: string) {
  const { avisaGuto } = await import('@/lib/aviso-guto')
  const wamids: string[] = [...(ev.detalhe?.wamids || [])]
  let ok = true, janela: boolean | null = null
  for (let k = 0; k < msgs.length; k++) {
    const r: any = await avisaGuto('resumo', msgs[k], { sem_prefixo: true, curto }).catch((e: any) => ({ ok: false, erro: String(e?.message || e) }))
    janela = r?.janela ?? janela
    if (r?.wamid) wamids.push(r.wamid)
    if (!r?.ok) { ok = false; break }
    // janela fechada: saiu o modelo com o resumo curto; o texto inteiro vai quando ele responder (respostaResumo)
    if (r?.janela === false) break
  }
  const enviado = ok && janela !== false
  await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, wamids, enviado, janela, tentado_em: new Date().toISOString() } })
  return { ok, janela, enviado }
}

// ─────────────── a resposta do Guto
const semAc = (s: any) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
export type Decisao = { n: number; acao: 'ok' | 'nao' | 'texto'; texto: string }
// "1 ok, 2 não, 3 sobe pra 39" · "1- ok\n2- descarta" · "tudo ok" · "ok" (com 1 item). Um número só abre item novo no começo,
// depois de quebra de linha, vírgula, ponto e vírgula ou ponto, e se for um item que existe (o "39" de "sobe pra 39" fica no texto)
export function leResposta(texto: string, max: number): Decisao[] | null {
  const t = String(texto || '').trim()
  if (!t || !max) return null
  const s = semAc(t).replace(/[.!]+$/, '')
  if (/^(tudo|todos|todas|todos os itens)\s*(ok|aprovad[oa]s?|certo|pode mandar|manda)$/.test(s) || /^(ok|aprova|aprovo) (tudo|todos)$/.test(s)) return Array.from({ length: max }, (_, k) => ({ n: k + 1, acao: 'ok' as const, texto: 'ok' }))
  if (max === 1 && (ehOkPauta(t) || ehNaoPauta(t))) return [{ n: 1, acao: ehOkPauta(t) ? 'ok' : 'nao', texto: t }]
  // também "1 ok 2 não" (sem vírgula): depois de espaço, o número só abre item se vier uma palavra de decisão
  const res = [/(^|[\n,;.]\s*)(\d{1,2})\s*[-–:).]?\s+/g, /(\s)(\d{1,2})\s*[-–:).]?\s+(?=(ok|okay|sim|nao|não|n|descarta|descartar|cancela|aprova|aprovado|aprovada|manda|pode)\b)/gi]
  const marcas: { n: number; ini: number; fim: number }[] = []
  for (const re of res) {
    let m: RegExpExecArray | null
    while ((m = re.exec(t))) {
      const n = Number(m[2])
      if (n < 1 || n > max || marcas.some(x => x.n === n || (m!.index < x.fim && m!.index + m![0].length > x.ini))) continue
      marcas.push({ n, ini: m.index, fim: m.index + m[0].length })
    }
  }
  marcas.sort((a, b) => a.ini - b.ini)
  if (!marcas.length || marcas[0].ini > 0 && t.slice(0, marcas[0].ini).trim()) return null
  return marcas.map((x, k) => {
    const pedaco = t.slice(x.fim, k + 1 < marcas.length ? marcas[k + 1].ini : t.length).trim().replace(/[,;.]+$/, '').trim()
    const acao: Decisao['acao'] = ehOkPauta(pedaco) ? 'ok' : ehNaoPauta(pedaco) ? 'nao' : 'texto'
    return { n: x.n, acao, texto: pedaco }
  }).filter(d => d.texto)
}

async function aplica(i: Item, d: Decisao): Promise<{ linha: string; refeito?: Item }> {
  const t = d.texto.slice(0, 800)
  const neg = i.negocio_id ? await db.um('negocios', { id: i.negocio_id }) : null
  const nome = `${i.n}) ${i.negocio} · ${i.titulo.split(' (')[0]}`
  const refeito = async (): Promise<Item | undefined> => (await itensDoGuto()).find(x => x.tipo === i.tipo && x.id === i.id)
  switch (i.tipo) {
    case 'pauta': {
      const P = await import('./pauta-semana')
      if (d.acao === 'ok') { const r: any = await P.equipeAprovaPauta(i.id, POR); const foi = (r.envios || []).some((x: any) => x.ok || x.na_fila); return { linha: `${nome}: aprovada e mandada pra loja${foi ? '' : ' (o envio não confirmou, confere no painel)'}.` } }
      if (d.acao === 'nao') { await P.descartaPauta(i.id, POR); return { linha: `${nome}: descartada.` } }
      await P.refazPauta(i.id, POR, t); return { linha: `${nome}: refiz com o teu pedido (vai logo abaixo).`, refeito: await refeito() }
    }
    case 'material': {
      const M = await import('./material')
      if (d.acao === 'ok') { await M.equipeAprovaPedido(i.id, POR); return { linha: `${nome}: aprovado e mandado pra loja.` } }
      if (d.acao === 'nao') { await M.descartaPedido(i.id, POR); return { linha: `${nome}: descartado.` } }
      await M.refazPedido(i.id, POR, t); return { linha: `${nome}: refiz com o teu pedido (vai logo abaixo).`, refeito: await refeito() }
    }
    case 'estrategia': {
      const E = await import('./estrategia')
      if (d.acao === 'ok') { await E.equipeAprovaEstrategia(i.id, POR); return { linha: `${nome}: aprovada e mandada pro dono.` } }
      if (d.acao === 'nao') { await E.cancelaEstrategia(i.id, POR, `Guto pelo WhatsApp: ${t}`); return { linha: `${nome}: cancelada (segue a estratégia de agora).` } }
      const e = await db.um('estrategias', { id: i.id })
      const novo = await reescreveComPedido(neg, String(e?.texto || ''), t)
      await E.equipeEditaEstrategia(i.id, novo, POR)
      return { linha: `${nome}: reescrevi com o teu pedido (vai logo abaixo).`, refeito: await refeito() }
    }
    case 'peca': {
      const A = await import('./aprovacao')
      // análise/resumo novo decidido: os antigos do mesmo tipo (ainda esperando) saem da fila
      if (d.acao !== 'texto') {
        const p = await db.um('pecas', { id: i.id })
        if (p?.tipo === 'relatorio') for (const x of await db.lista('pecas', { negocio_id: p.negocio_id, tipo: 'relatorio', status: 'revisao_equipe' })) if (x.id !== p.id && tipoRelatorio(x) === tipoRelatorio(p) && x.criado_em < p.criado_em) await A.descarta(x.id, POR + ': substituída pela mais nova')
      }
      if (d.acao === 'ok') { const r: any = await A.equipeAprova(i.id, POR); return { linha: `${nome}: ${r?.status === 'aprovada' ? 'aprovada' : 'mandada pro dono'}${r?.ok === false ? ' (o envio não confirmou, confere no painel)' : ''}.` } }
      if (d.acao === 'nao') { await A.descarta(i.id, POR); return { linha: `${nome}: descartada.` } }
      await A.equipeAjuste(i.id, t, POR); return { linha: `${nome}: refiz com o teu pedido (vai logo abaixo).`, refeito: await refeito() }
    }
    case 'post': {
      const S = await import('./social')
      if (d.acao === 'ok') { await S.aprovaEquipe(i.id, POR); return { linha: `${nome}: aprovado.` } }
      if (d.acao === 'nao') { await S.descartaPost(i.id, POR); return { linha: `${nome}: descartado.` } }
      const post = await S.umPost(i.id); const peca = post ? await db.um('pecas', { id: post.detalhe?.peca_id }) : null
      if (!peca) throw new Error('não achei a peça do post')
      await S.refazPost(peca, t, 'equipe'); return { linha: `${nome}: refiz com o teu pedido (vai logo abaixo).`, refeito: await refeito() }
    }
    case 'recado': {
      const R = await import('./recado')
      if (d.acao === 'ok') { await R.equipeAprovaRecado(i.id, POR); return { linha: `${nome}: aprovado.` } }
      if (d.acao === 'nao') { await R.cancelaRecado(i.id, POR); return { linha: `${nome}: cancelado.` } }
      await R.equipeAjustaRecado(i.id, t, POR); return { linha: `${nome}: refiz com o teu pedido (vai logo abaixo).`, refeito: await refeito() }
    }
    case 'verba': {
      if (d.acao === 'texto') return { linha: `${nome}: pra verba responde só OK ou NÃO.` }
      const Pd = await import('./pendencias'); await Pd.decideVerba(i.id, d.acao === 'ok', POR); return { linha: `${nome}: ${d.acao === 'ok' ? 'aprovado' : 'recusado'}.` }
    }
    case 'aviso_dono': {
      const Pd = await import('./pendencias')
      if (d.acao === 'nao') { await Pd.decideAvisoDono(i.id, false, POR); return { linha: `${nome}: descartado, nada foi pro dono.` } }
      await Pd.decideAvisoDono(i.id, true, POR, d.acao === 'texto' ? t : null); return { linha: `${nome}: mandado pro dono${d.acao === 'texto' ? ' com o teu texto' : ''}.` }
    }
    case 'lembrete': {
      const e = await db.um('eventos', { id: i.id })
      if (e) await db.atualiza('eventos', { id: e.id }, { detalhe: { ...e.detalhe, status: 'feito', resposta: d.texto, feito_em: new Date().toISOString() } })
      return { linha: `${nome}: ${d.acao === 'texto' ? `anotei: "${corta(d.texto, 120)}"` : 'tirei o lembrete'}.` }
    }
  }
}

async function reescreveComPedido(neg: any, texto: string, pedido: string) {
  const { emJson } = await import('./ia')
  const sistema = 'Tu reescreves uma mensagem de estratégia que vai pro dono de um negócio no WhatsApp, aplicando o pedido da equipe. Mantém o jeito, o "tu" e os números que não foram mudados; aplica exatamente o que foi pedido; não inventa número nem promete resultado. Devolve só JSON.'
  const r = await emJson<{ texto: string }>(sistema, `NEGÓCIO: ${neg?.nome || '?'}\nMENSAGEM ATUAL:\n${texto}\n\nPEDIDO DA EQUIPE: ${pedido}\n\nDevolve {"texto":"a mensagem inteira, já com o pedido aplicado"}`, [], { modelo: process.env.MAIA_MODELO_RELATORIO || 'claude-opus-5-5', uso: { tipo: 'estrategia_guto', negocio_id: neg?.id || null } })
  const novo = String(r?.texto || '').trim()
  if (novo.length < 40) throw new Error('a IA devolveu um texto curto demais')
  return novo
}

// do webhook do número da Maia (conversa do time). Devolve true se a mensagem era pra cá.
export async function respostaResumo(m: { from?: string; context?: { id?: string } | null }, texto: string, opc: { pula_fone?: boolean } = {}) {
  const t = String(texto || '').trim()
  if (!opc.pula_fone) {
    const { whatsGuto } = await import('./ligacao-rick')
    const g = await whatsGuto().catch(() => null)
    const f8 = (x: any) => String(x || '').replace(/\D/g, '').slice(-8)
    if (!g || f8(g) !== f8(m.from)) return false
  }
  const evs = (await talvez(db.lista('eventos', { tipo: 'resumo_guto' }, { ordem: 'criado_em', desc: true, limite: 15 }), [] as any[]))
    .filter((e: any) => Date.now() - Date.parse(e.criado_em) < 3 * 24 * 3600e3)
  if (!evs.length) return false
  // o resumo que saiu como modelo (janela fechada): a resposta dele abriu a janela, agora vai o texto inteiro
  const preso = evs.find((e: any) => !e.detalhe?.enviado && e.detalhe?.msgs?.length && Date.now() - Date.parse(e.criado_em) < 20 * 3600e3)
  if (preso) {
    const r = await enviaPedacos({ ...preso, detalhe: { ...preso.detalhe, wamids: [] } }, preso.detalhe.msgs, 'Resumo das 8h')
    if (r.enviado) return true
  }
  const ctx = m.context?.id || ''
  const doCtx = ctx ? evs.find((e: any) => (e.detalhe?.wamids || []).includes(ctx)) : null
  if (ctx && !doCtx) return false   // respondeu em cima de outra mensagem (pauta antiga, prêmio da vez...): não é pra cá
  // sem responder em cima: número ("1 ok, 2 não") vale pro resumo do dia; "ok"/"não" solto vale pra última mensagem (que pode ser um item refeito)
  const doDia = evs.find((e: any) => e.detalhe?.enviado && !e.detalhe?.avulso)
  const ultimo = evs.find((e: any) => e.detalhe?.enviado)
  const soltoUltimo = !doCtx && ultimo?.detalhe?.avulso && (ehOkPauta(t) || ehNaoPauta(t))
  const ev = doCtx || (soltoUltimo ? ultimo : doDia || ultimo)
  if (!ev) return false
  const itens: Item[] = ev.detalhe.itens || []
  let decs = leResposta(t, itens.length)
  // em cima de um item refeito (resumo de 1 item), qualquer texto é o pedido de mudança
  if (!decs && doCtx && itens.length === 1 && t) decs = [{ n: 1, acao: 'texto', texto: t }]
  if (!decs?.length) return false
  const linhas: string[] = [], refeitos: Item[] = []
  for (const d of decs) {
    const i = itens.find(x => x.n === d.n)
    if (!i) continue
    try {
      const r = await aplica(i, d)
      linhas.push(r.linha)
      if (r.refeito) refeitos.push(r.refeito)
    } catch (e: any) { linhas.push(`${i.n}) ${i.negocio}: não consegui (${corta(e?.message || e, 140)}). Confere no painel.`) }
  }
  await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, respostas: [...(ev.detalhe.respostas || []), { em: new Date().toISOString(), texto: t.slice(0, 1000), linhas }] } })
  const { avisaGuto } = await import('@/lib/aviso-guto')
  await avisaGuto('feito', linhas.join('\n') || 'Não achei esses números no resumo.', { sem_prefixo: true }).catch(() => null)
  // cada item refeito volta como uma mensagem própria (responde OK em cima dela, ou escreve de novo o que mudar)
  for (const r of refeitos) await mandaResumo({ itens: [{ ...r, n: 1 }], titulo: 'Versão nova. Responde OK em cima desta mensagem, NÃO, ou escreve o que mudar.' }).catch(() => null)
  return true
}
