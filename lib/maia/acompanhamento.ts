// Maia: o acompanhamento dos negócios NOVOS pela equipe (13/11). O Guto começa com 1-2 negócios e o time olha tudo de perto.
//   1) as primeiras conversas: nas 5 primeiras conversas REAIS de clientes de um negócio (sem simulação e sem demonstração),
//      quando chega a 1ª mensagem do cliente, a equipe recebe um aviso com o link direto pra conversa (acompanhar ao vivo).
//      Quantas: meta.acompanhar_primeiras (ou contexto.acompanhar_primeiras) no negócio; padrão 5; 0 desliga.
//   2) a análise da manhã (7h, pela rotina): se o negócio está em acompanhamento (30 dias desde a 1ª conversa real, ou
//      meta.acompanhar = true) e teve conversa real ontem: os números calculados aqui (conversas, preço antes do valor, demora,
//      passagens pro dono, perguntas que ela não soube, cliente que sumiu), trechos pra olhar e sugestões. A IA (barata) só
//      escreve as conclusões. Fica no evento 'analise_manha' (painel: /maia/operacao/aprendizado.html) e vai um aviso curto.
//   3) quem recebe: avisaTime = o aviso de sempre (avisaEquipe: o tópico do ntfy RECADO_NTFY_TOPICO, quem assinar recebe no
//      celular) + WhatsApp pelo número da Maia pra cada número em MAIA_AVISO_EQUIPE_WHATS (separados por vírgula). Nada no código.
import { maiaDb as db, maiaLocal } from './db'
import { avisaEquipe } from './canal'
import { precoAntesDoValor } from './preco'
import { limitesDoCadastro } from './cadastro'
import { curto, fonesDaCasa, conversaDeTeste, passagemPorRegra, confirmaPagamento, confirmacaoDoDono, sugestoesDosNumeros, pontosDos, limpaSugestoes } from './acompanha-regras'

const H = 3600e3, DIA = 86400e3
const horaBR = (d = new Date()) => (d.getUTCHours() + 21) % 24
const diaSemanaBR = (d = new Date()) => new Date(d.getTime() - 3 * H).getUTCDay()
export const conversaReal = (cv: any) => cv?.canal === 'cliente' && cv.simulada !== true && !/^55000/.test(String(cv.telefone || ''))
const ehDemo = (n: any) => !!n?.contexto?.demo
const base = () => process.env.MAIA_URL_PUBLICA || (maiaLocal() ? `http://localhost:${process.env.PORT || 3000}` : 'https://www.carreiranodigital.com')
export const linkConversa = (cv: any) => `${base()}/maia/operacao/aprendizado.html#conversa/${cv.id}`
export const linkAnalises = (neg: any) => `${base()}/maia/operacao/aprendizado.html#acompanhar/${neg.id}`

// ---------- quem é a equipe ----------
export const fonesDoTime = () => String(process.env.MAIA_AVISO_EQUIPE_WHATS || '').split(',').map(x => x.replace(/\D/g, '')).filter(x => x.length >= 12)

// o aviso pro time: o de sempre (celular, via ntfy) + o WhatsApp de cada um (texto pelo número da Maia; só chega dentro da
// janela de 24 h de quem escreveu pra Maia: fora dela a Meta recusa e fica só o aviso do celular). No modo local só anota.
export async function avisaTime(titulo: string, texto: string, negocio_id: string | null, urgente = false) {
  await avisaEquipe(titulo, texto, negocio_id, urgente)
  const fones = fonesDoTime()
  if (!fones.length || maiaLocal() || process.env.MAIA_SEM_AVISO === '1') return { whats: 0 }
  const { enviaTexto, enviaModelo, conversaDe, janelaAberta } = await import('@/lib/oito/wa')
  // 13/11: texto comum só chega a quem falou com o número da Maia nas últimas 24 h (a Meta aceita o envio e recusa depois, sem
  // erro na hora). Por isso olha a janela da conversa daquele telefone: aberta, vai o texto; fechada, vai o modelo aprovado
  // maia_novidades (o mesmo do dono) com o título do aviso; o texto inteiro fica no painel da equipe (avisaEquipe acima)
  const neg: any = negocio_id ? await db.um('negocios', { id: negocio_id }).catch(() => null) : null
  const curto = (x: string) => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 200)
  let n = 0, modelo = 0
  for (const f of fones) {
    const cv = await conversaDe(f).catch(() => null)
    let r: any
    if (cv && janelaAberta(cv)) r = await enviaTexto(f, `Maia · ${titulo}\n${texto}`).catch(() => null)
    else {
      r = await enviaModelo(f, process.env.MAIA_MODELO_DONO || 'maia_novidades', 'pt_BR', ['time', curto(neg?.nome || 'a Maia'), curto(titulo + ' (detalhes no painel da equipe)')]).catch(() => null)
      if (r?.ok) modelo++
    }
    if (r?.ok) n++
  }
  return { whats: n, modelo }
}

// ---------- 1) as primeiras conversas ----------
export const limitePrimeiras = (neg: any) => {
  const v = neg?.meta?.acompanhar_primeiras ?? neg?.contexto?.acompanhar_primeiras
  const n = Number(v)
  return v === undefined || v === null || v === '' || isNaN(n) ? 5 : Math.max(0, Math.round(n))
}

// chamada quando a mensagem do cliente acabou de ser gravada (gancho em atendente.ts, recebeDoCliente). Nunca derruba nada.
export async function acompanhaPrimeiras(neg: any, cv: any) {
  if (!neg || ehDemo(neg) || neg.status === 'cancelado' || !conversaReal(cv)) return null
  const limite = limitePrimeiras(neg)
  if (!limite) return null
  const doCliente = await db.lista('msgs', { conversa_id: cv.id, autor: 'cliente' }, { limite: 2 })
  if (doCliente.length > 1) return null   // não é a 1ª mensagem dessa conversa
  const ja = await db.lista('eventos', { tipo: 'acompanha_conversa', negocio_id: neg.id })
  if (ja.some(e => e.detalhe?.conversa_id === cv.id) || ja.length >= limite) return null
  const reais = (await db.lista('conversas', { negocio_id: neg.id, canal: 'cliente' }, { ordem: 'criado_em' })).filter(conversaReal)
  const pos = reais.findIndex(c => c.id === cv.id) + 1
  if (pos < 1 || pos > limite) return null
  await db.evento('acompanha_conversa', neg.id, { conversa_id: cv.id, n: pos, limite })
  const quem = String(cv.nome || 'um cliente').split(' ')[0].slice(0, 20)
  const link = linkConversa(cv)
  await avisaTime(`conversa ${pos} de ${limite} · ${String(neg.nome).slice(0, 30)}`, `${quem} mandou a 1ª mensagem. Acompanha ao vivo: ${link}`, neg.id, true)
  return { n: pos, limite, link }
}

// ---------- 2) a análise da manhã ----------
export async function emAcompanhamento(neg: any, agora = new Date()) {
  if (!neg || ehDemo(neg) || neg.status === 'cancelado' || neg.status === 'pausado') return false
  if (neg.meta?.acompanhar === false) return false
  if (neg.meta?.acompanhar === true) return true
  const reais = (await db.lista('conversas', { negocio_id: neg.id, canal: 'cliente' }, { ordem: 'criado_em' })).filter(conversaReal)
  if (!reais.length) return false
  const dias = Math.max(1, Number(neg.meta?.acompanhar_dias) || 30)
  return agora.getTime() - Date.parse(reais[0].criado_em) <= dias * DIA
}

// o dia de ontem no horário de Brasília: [início, fim) em ISO e a data 'AAAA-MM-DD'
export function ontemBR(agora = new Date()) {
  const br = new Date(agora.getTime() - 3 * H)
  const hoje0 = Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), br.getUTCDate(), 3, 0, 0)
  const ini = new Date(hoje0 - DIA), fim = new Date(hoje0)
  return { de: ini.toISOString(), ate: fim.toISOString(), dia: new Date(hoje0 - DIA - 3 * H + 12 * H).toISOString().slice(0, 10) }
}

const DEMORA_MIN = () => Math.max(1, Number(process.env.MAIA_ACOMPANHA_DEMORA_MIN) || 5)
const hhmm = (iso: string) => new Date(Date.parse(iso) - 3 * H).toISOString().slice(11, 16)

// os números do dia (sem IA). intervalo = [de, ate)
// 30/11 (Guto, Lotérica do Zart): conversa de teste (número da casa, ou só números de ID) não conta; passar pro dono por
// regra do cadastro (comprovante, etc.) é passagem certa, não "não soube"; pagamento confirmado pro cliente só é ponto quando
// o dono/equipe NÃO confirmou antes (a conversa do dono, canal 'dono', entra na conta). Regras em acompanha-regras.ts
export async function numerosDoDia(neg: any, de: string, ate: string) {
  const todasCvs = await db.lista('conversas', { negocio_id: neg.id })
  const [todasMsgs, humanos, levs, correcoes] = await Promise.all([
    db.lista('msgs', { negocio_id: neg.id }, { ordem: 'criado_em', desde: ['criado_em', de] }),
    db.lista('eventos', { tipo: 'modo_humano', negocio_id: neg.id }, { desde: ['criado_em', de] }),
    db.lista('lead_eventos', { negocio_id: neg.id }, { desde: ['criado_em', de] }),
    db.lista('eventos', { tipo: 'correcao_time', negocio_id: neg.id }, { desde: ['criado_em', de] }),
  ])
  const noDia = (x: any) => x.criado_em >= de && x.criado_em < ate
  const nomeCv = (c: any) => curto(c.nome || 'cliente ' + String(c.telefone || '').slice(-4), 30)
  type Item = { conversa_id: string; nome: string; tipo: string; texto: string; msg_id?: any }
  const trechos: Item[] = [], info: Item[] = []

  // conversas de teste / configuração: saem de tudo
  const fones = fonesDaCasa(neg, fonesDoTime())
  const cvs: any[] = [], testes: Item[] = []
  for (const c of todasCvs.filter(conversaReal)) {
    const doCli = todasMsgs.filter(m => m.conversa_id === c.id && m.autor === 'cliente')
    const motivo = conversaDeTeste(c, doCli, fones)
    if (!motivo) { cvs.push(c); continue }
    if (doCli.some(noDia)) testes.push({ conversa_id: c.id, nome: nomeCv(c), tipo: 'teste, não contada', texto: motivo })
  }
  info.push(...testes)
  const ids = new Set(cvs.map(c => c.id))
  const msgs = todasMsgs.filter(m => ids.has(m.conversa_id) && noDia(m))
  const porCv = new Map<string, any[]>()
  for (const m of msgs) { if (!porCv.has(m.conversa_id)) porCv.set(m.conversa_id, []); porCv.get(m.conversa_id)!.push(m) }
  const ativas = cvs.filter(c => (porCv.get(c.id) || []).some(m => m.autor === 'cliente'))
  // a conversa do dono/equipe com a Maia no mesmo período (outro canal da mesma loja)
  const idsDono = new Set(todasCvs.filter(c => c.canal === 'dono').map(c => c.id))
  const msgsDono = todasMsgs.filter(m => idsDono.has(m.conversa_id) && m.criado_em < ate)
  const respondidas = levs.filter(e => e.tipo === 'pergunta_respondida')

  let respostasMaia = 0, precoAntes = 0, demoradas = 0, semResposta = 0, somaEspera = 0, esperas = 0, pagSem = 0, pagCom = 0
  const { foraDoTom } = await import('./tom')
  let foraTom = 0
  for (const c of ativas) {
    const l = porCv.get(c.id) || []
    for (let i = 0; i < l.length; i++) {
      const m = l[i]
      if (m.autor === 'maia') {
        respostasMaia++
        if (precoAntesDoValor(String(m.texto || ''))) { precoAntes++; trechos.push({ conversa_id: c.id, nome: nomeCv(c), tipo: 'preço antes do valor', texto: curto(m.texto), msg_id: m.id }) }
        const tom = foraDoTom(neg, String(m.texto || ''))
        if (tom.length) { foraTom++; trechos.push({ conversa_id: c.id, nome: nomeCv(c), tipo: 'fora do tom: ' + tom[0], texto: curto(m.texto), msg_id: m.id }) }
        if (confirmaPagamento(m.texto)) {
          const conf = confirmacaoDoDono(m.criado_em, [...msgsDono, ...l.slice(0, i)])
          const repassou = respondidas.some(e => c.lead_id && e.lead_id === c.lead_id && Math.abs(Date.parse(e.criado_em) - Date.parse(m.criado_em)) < 3 * 60e3)
          if (conf) { pagCom++; info.push({ conversa_id: c.id, nome: nomeCv(c), tipo: 'pagamento conferido pelo dono', texto: `"${curto(conf.texto, 60)}" às ${hhmm(conf.criado_em)}; a Maia só repassou às ${hhmm(m.criado_em)}` }) }
          else if (repassou) { pagCom++; info.push({ conversa_id: c.id, nome: nomeCv(c), tipo: 'pagamento conferido pelo dono', texto: `a Maia repassou a resposta do dono às ${hhmm(m.criado_em)}` }) }
          else { pagSem++; trechos.push({ conversa_id: c.id, nome: nomeCv(c), tipo: 'confirmou pagamento sem o dono conferir', texto: curto(m.texto), msg_id: m.id }) }
        }
      }
      // demora: da 1ª mensagem do cliente (de um bloco) até a próxima resposta de quem atende
      if (m.autor === 'cliente' && (i === 0 || l[i - 1].autor !== 'cliente')) {
        const resp = l.slice(i + 1).find(x => x.autor === 'maia' || x.autor === 'equipe' || x.autor === 'dono')
        const humano = c.modo === 'humano'
        if (!resp) { if (!humano) { semResposta++; trechos.push({ conversa_id: c.id, nome: nomeCv(c), tipo: 'ficou sem resposta', texto: curto(m.texto) }) } continue }
        const min = (Date.parse(resp.criado_em) - Date.parse(m.criado_em)) / 60e3
        somaEspera += min; esperas++
        if (min > DEMORA_MIN()) { demoradas++; trechos.push({ conversa_id: c.id, nome: nomeCv(c), tipo: `demorou ${Math.round(min)} min`, texto: curto(m.texto) }) }
      }
    }
  }
  // passou pro dono/equipe: por regra (cadastro, comprovante, casos de sempre, ou a equipe que assumiu) não é ponto
  let passRegra = 0, passFora = 0
  for (const e of humanos.filter(noDia).filter(e => ids.has(e.detalhe?.conversa_id))) {
    const c = cvs.find(x => x.id === e.detalhe.conversa_id), nome = c ? nomeCv(c) : 'cliente'
    const por = e.detalhe?.por
    const regra = por && !['maia', 'sistema'].includes(por) ? 'a equipe assumiu' : passagemPorRegra(neg, e.detalhe?.motivo, e.detalhe)
    if (regra) { passRegra++; info.push({ conversa_id: e.detalhe.conversa_id, nome, tipo: 'passou pra equipe (regra)', texto: regra }) }
    else { passFora++; trechos.push({ conversa_id: e.detalhe.conversa_id, nome, tipo: 'passou pro dono fora da regra', texto: curto(e.detalhe?.motivo || '') }) }
  }
  // "pergunta pro dono": a do comprovante (e as de regra) é passagem certa; o resto é o que ela não soube
  let naoSoube = 0
  for (const p of levs.filter(e => e.tipo === 'pergunta_cliente' && noDia(e))) {
    const c = cvs.find(x => x.lead_id === p.lead_id)
    if (!c && todasCvs.some(x => x.lead_id === p.lead_id)) continue   // lead de conversa de teste
    const nome = c ? nomeCv(c) : 'cliente', regra = passagemPorRegra(neg, p.detalhe?.pergunta, p.detalhe)
    if (regra) { passRegra++; info.push({ conversa_id: c?.id || '', nome, tipo: 'passou pra equipe (regra)', texto: regra }); continue }
    naoSoube++; trechos.push({ conversa_id: c?.id || '', nome, tipo: 'não soube responder', texto: curto(p.detalhe?.pergunta || '') })
  }
  // cliente que sumiu: escreveu ontem, a última mensagem da conversa (até agora) é de quem atende e faz 2 h+ sem resposta.
  // Quem mandou comprovante pagou: não "sumiu"
  const sumiu: any[] = []
  for (const c of ativas) {
    const ult = todasMsgs.filter(m => m.conversa_id === c.id).slice(-1)[0]
    if (!ult || ult.autor === 'cliente' || Date.now() - Date.parse(ult.criado_em) < 2 * H) continue
    if (c.lead_id && levs.some(e => e.lead_id === c.lead_id && e.tipo === 'comprovante')) continue
    const lead = c.lead_id ? await db.um('leads', { id: c.lead_id }) : null
    if (lead && ['ganho', 'perdido'].includes(lead.etapa)) continue
    const ultCli = todasMsgs.filter(m => m.conversa_id === c.id && m.autor === 'cliente').slice(-1)[0]
    sumiu.push({ conversa_id: c.id, nome: nomeCv(c), etapa: lead?.etapa || '?', ultima_do_cliente: curto(ultCli?.texto, 120), ultima_da_maia: curto(ult.texto, 120) })
  }
  for (const s of sumiu) trechos.push({ conversa_id: s.conversa_id, nome: s.nome, tipo: `sumiu (etapa ${s.etapa})`, texto: `última resposta: "${curto(s.ultima_da_maia, 90)}"` })
  return {
    numeros: {
      conversas: ativas.length, novas: ativas.filter(c => noDia(c)).length, msgs_cliente: msgs.filter(m => m.autor === 'cliente').length, respostas_maia: respostasMaia,
      preco_antes_do_valor: precoAntes, fora_do_tom: foraTom, demoradas, sem_resposta: semResposta, espera_media_min: esperas ? Math.round(somaEspera / esperas * 10) / 10 : null,
      passagens_dono: passRegra + passFora, passagens_regra: passRegra, passagens_fora_regra: passFora, nao_soube: naoSoube, sumiram: sumiu.length,
      pagamento_sem_dono: pagSem, pagamento_com_dono: pagCom, testes: testes.length, correcoes_time: correcoes.filter(noDia).length,
      vendas: 0,
    },
    trechos: trechos.slice(0, 12), info: info.slice(0, 12), sumiu, testes,
    conversa_dono: msgsDono.filter(m => m.criado_em >= de).slice(-40).map(m => `${hhmm(m.criado_em)} ${m.autor === 'maia' ? 'Maia' : m.autor}: ${curto(m.texto, 140)}`),
  }
}

// o pedido pra IA (só sai quando tem ponto pra olhar). Exportado pro teste conferir as regras que vão no texto
export function pedidoDaAnalise(neg: any, dia: string, d: any) {
  const sistema = 'Tu és a analista da equipe da Carreira no Digital olhando como a Maia (IA que atende clientes de pequenos negócios no WhatsApp) foi ontem. Escreves pra EQUIPE (não pro dono), em português simples, curto e direto. Usa SÓ os números, trechos e conversas que vieram; não inventa nenhum número.\n' +
    'REGRAS: (1) passar a conversa pro dono/equipe num caso do "QUANDO PASSAR PRO DONO" do cadastro (ex.: comprovante de pagamento) é o comportamento CERTO: nunca chama isso de "não soube" nem sugere mudar. ' +
    '(2) Antes de dizer que a Maia confirmou pagamento, preço ou prazo "sem verificar", olha a CONVERSA DO DONO: se o dono/equipe confirmou antes, ela só repassou, e isso está certo. ' +
    '(3) Conversas de teste já foram tiradas dos números: não comenta. (4) Só fala dos PONTOS PRA OLHAR; o que está em "JÁ CONFERIDO" está certo.'
  const usuario = `NEGÓCIO: ${neg.nome} (${neg.nicho || ''}). DIA: ${dia}.\nQUANDO PASSAR PRO DONO (cadastro): ${limitesDoCadastro(neg).passar_pro_dono || '(não diz)'}\n` +
    `NÚMEROS (calculados pelo sistema): ${JSON.stringify(d.numeros)}\nPONTOS PRA OLHAR: ${JSON.stringify(d.trechos.map((t: any) => ({ tipo: t.tipo, cliente: t.nome, texto: t.texto })))}\n` +
    `JÁ CONFERIDO (está certo): ${JSON.stringify(d.info.map((t: any) => ({ tipo: t.tipo, cliente: t.nome, texto: t.texto })))}\n` +
    `CONVERSA DO DONO COM A MAIA NO DIA (hora de Brasília):\n${d.conversa_dono.join('\n') || '(nenhuma)'}\n` +
    `Devolve {"conclusoes":"1 ou 2 frases curtas","sugestoes":["no máximo 3, cada uma com até 20 palavras, só sobre os pontos pra olhar"]}`
  return { sistema, usuario }
}

export async function analisaDia(neg: any, opc: { agora?: Date; forcar?: boolean } = {}) {
  const { de, ate, dia } = ontemBR(opc.agora || new Date())
  const antigas = (await db.lista('eventos', { tipo: 'analise_manha', negocio_id: neg.id })).filter(e => e.detalhe?.dia === dia)
  if (antigas.length && !opc.forcar) return { pulou: 'já feita', dia }
  const d = await numerosDoDia(neg, de, ate)
  if (!d.numeros.conversas) return { pulou: d.testes.length ? 'só conversa de teste ontem' : 'sem conversa real ontem', dia }
  const leadsGanhos = (await db.lista('leads', { negocio_id: neg.id, etapa: 'ganho' })).filter(l => l.ganho_em && l.ganho_em >= de && l.ganho_em < ate)
  d.numeros.vendas = leadsGanhos.length
  const n = d.numeros
  const pontos = pontosDos(n)
  let sugestoes = sugestoesDosNumeros(n)
  let conclusoes = '', ia = false
  const fatos = { nao_soube: n.nao_soube, pagamento_sem_dono: n.pagamento_sem_dono, testes: d.testes.map(t => t.nome) }
  // sem ponto nenhum, não precisa de IA: o dia foi normal
  if (pontos && process.env.ANTHROPIC_API_KEY && process.env.MAIA_APRENDE_SEM_IA !== '1') {
    try {
      const { emJson } = await import('./ia')
      const { modeloBarato } = await import('./misto')
      const p = pedidoDaAnalise(neg, dia, d)
      const r = await emJson<{ conclusoes: string; sugestoes?: string[] }>(p.sistema, p.usuario, [], { modelo: modeloBarato(), uso: { tipo: 'analise_manha', negocio_id: neg.id } })
      conclusoes = curto(r?.conclusoes, 400)
      const limpas = limpaSugestoes(Array.isArray(r?.sugestoes) ? r.sugestoes : [], fatos)   // depois da IA: tira o que contradiz o conferido
      if (limpas.length) sugestoes = limpas
      ia = !!conclusoes
    } catch { /* sem IA: fica o texto dos números */ }
  }
  if (!conclusoes) conclusoes = pontos ? `${pontos} ponto(s) pra olhar em ${n.conversas} conversa(s).` : `Dia normal: ${n.conversas} conversa(s), nada fora do lugar.`
  const ev = await db.insere('eventos', { tipo: 'analise_manha', negocio_id: neg.id, detalhe: { versao: 2, dia, de, ate, numeros: n, trechos: d.trechos, info: d.info, sumiu: d.sumiu, conclusoes, sugestoes, ia, pontos } })
  await avisaTime(`análise de ontem · ${String(neg.nome).slice(0, 30)}`, `${n.conversas} conversa(s), ${pontos} ponto(s) pra olhar. ${linkAnalises(neg)}`, neg.id)
  return { feita: true, dia, evento: ev.id, numeros: n, pontos }
}

// ---------- a rotina (gancho em rotina.ts, de hora em hora) ----------
export async function rotinaAprendizado(opc: { relogio?: Date; forcar?: boolean } = {}) {
  const agora = opc.relogio || new Date(), r: any = {}
  const ap = await import('./aprendizado')
  try { r.regras_sincronizadas = await ap.sincronizaRegras() } catch (e: any) { r.sincroniza_erro = e.message }
  if (opc.forcar || horaBR(agora) === 7) {
    r.analises = []
    for (const neg of await db.lista('negocios')) {
      try { if (await emAcompanhamento(neg, agora)) r.analises.push({ negocio: neg.id, ...(await analisaDia(neg, { agora })) }) } catch (e: any) { r.analises.push({ negocio: neg.id, erro: e.message }) }
    }
  }
  // segunda 8h: a Maia propõe as regras novas da semana (a equipe aprova no painel)
  if (opc.forcar || (diaSemanaBR(agora) === 1 && horaBR(agora) === 8)) {
    try {
      const novas = await ap.propoeRegras({ por: 'rotina' })
      r.propostas = novas.length
      if (novas.length) await avisaTime('regras novas pra aprovar', `A Maia juntou as correções da semana e propôs ${novas.length} regra(s). Aprova ou recusa: ${base()}/maia/operacao/aprendizado.html#regras`, null)
    } catch (e: any) { r.propostas_erro = e.message }
  }
  return r
}
