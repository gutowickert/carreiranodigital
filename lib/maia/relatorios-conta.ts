// Maia: as CONTAS e os TEXTOS da análise de 2 em 2 dias e do relatório do mês (13/11). SÓ FUNÇÕES PURAS: nada aqui lê
// banco, Meta ou manda mensagem (quem lê e grava é lib/maia/relatorios.ts). Não importa nada, pra o teste rodar direto no
// node (scripts/maia-teste-relatorios.mjs). Todo número que vai pro dono sai daqui, calculado; a IA (só no relatório do mês)
// escreve as conclusões em cima destes números e nunca inventa outro (relatorios.ts confere).
//
// As regras de mexer em anúncio (o método do Guto, 13/11):
//   - até ~10 vendas vindas de anúncio, julga pela MÉTRICA SECUNDÁRIA (a etapa do funil antes da compra, que vem da implantação
//     em contexto.trafego.metricas_secundarias). Sem ela definida, vale "receberam proposta/orçamento" (marcado como padrão)
//   - PAUSAR só se: sem venda E secundária ruim, ou passou do ciclo de venda (contexto.trafego.ciclo_venda_dias) sem converter
//   - ESTIMULAR o que vende (ou, antes de 10 vendas, o que mais chega na secundária) com conversa barata, sempre dentro do
//     teto de verba por dia (limites.ts, R$ 60). Somando as campanhas no ar, nunca passa do teto
//   - a sugestão nunca é feita sozinha: vai pra equipe e depois pergunta pro dono se ele topa testar
// 13/11 (depois da prova com a Wood, Guto):
//   - anúncio que JÁ VENDEU se julga pelo ROI (métrica primária): quanto gastou x quanto entrou. Custo por venda acima da meta
//     de CPA (contexto.trafego.cpa_meta, da implantação), com gasto de pelo menos 2 CPAs, sugere pausar; dentro da meta, fica
//   - subir verba: 30% por vez. Custo de tráfego até 5% do que o anúncio vendeu: sugere DOBRAR (sempre dentro do teto)
//   - anúncio que a Meta quase não entrega fica ligado; só sugere pausar quando já gastou um CPA sem vender (precisa da meta)
//   - toda semana, com a oferta indo bem, sugere começar a testar um anúncio novo de outro produto (a oferta uma hora para)
// 08/12 (Lotérica do Zart: a análise mandou pausar os anúncios que vendiam, porque lia as "conversas" da Meta, que dão 0 quando
// o anúncio leva pro SITE):
//   - anúncio de site: as conversas são as que a MAIA viu chegar com aquele anúncio (o id do anúncio que veio do site junto
//     com o #Z…, ou o referral da Meta), nunca o "conversas iniciadas" da Meta; vendas e receita = eventos 'ganho' desses contatos
//   - anúncio de site, antes de ~10 vendas: a etapa antes da compra é a conversa que o anúncio trouxe; só pausa se ela FALHA
//     (passou do ciclo, gastou e nenhuma conversa chegou dele). Conversa chegando e venda ainda não: segue
//   - anúncio de site sem o id do anúncio no link (não dá pra saber quem veio de qual): não se julga, nunca pausa
//   - anúncio com venda nos últimos 7 dias NUNCA recebe sugestão de pausar (nem pelo ROI)

export const ETAPAS_ORDEM = ['novo', 'conversando', 'interessado', 'proposta', 'ganho']
export const VENDAS_PRA_JULGAR_POR_VENDA = 10
export const CICLO_PADRAO_DIAS = 7
export const SOBE_VERBA = 1.3            // 13/11: sobe 30% por vez
export const DOBRA_ATE_CUSTO = 0.05      // custo de tráfego até 5% do que vendeu: dobra
export function cpaDo(neg: any): number | null { const n = Number(neg?.contexto?.trafego?.cpa_meta); return n > 0 ? n : null }

const r2 = (n: number) => Math.round(n * 100) / 100
export const R$ = (v: number) => 'R$ ' + r2(v).toLocaleString('pt-BR', { minimumFractionDigits: Math.round(v * 100) % 100 ? 2 : 0, maximumFractionDigits: 2 })
export const pct = (v: number) => Math.round(v * 100) + '%'
export const plural = (n: number, s: string, p = s + 's') => `${n} ${n === 1 ? s : p}`
const semAc = (s: any) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
export const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const nomeDoMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`
const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

// ─────────────────────────── a métrica secundária e o ciclo de venda (da implantação)
export type Secundaria = { nome: string; etapa: string | null; padrao: boolean }

// o nome que a implantação deu ("pediu orçamento", "agendou visita") vira uma etapa do funil da Maia quando dá pra saber
export function etapaDe(s: any): string | null {
  const t = semAc(s).trim()
  if (!t) return null
  if (ETAPAS_ORDEM.includes(t)) return t
  if (/propost|orcament|cotac|valor|preco|pix|pagament|link de pag/.test(t)) return 'proposta'
  if (/interess|escolh|agend|visita|marc|reserv|test/.test(t)) return 'interessado'
  if (/convers|respond/.test(t)) return 'conversando'
  return null
}

// aceita texto, lista de textos ou lista de { nome, etapa }. A primeira que tiver nome vale. Sem nada: o padrão (proposta)
export function secundariaDo(neg: any): Secundaria {
  const v = neg?.contexto?.trafego?.metricas_secundarias
  const lista = Array.isArray(v) ? v : v ? [v] : []
  for (const x of lista) {
    const nome = typeof x === 'string' ? x.trim() : String(x?.nome || x?.metrica || x?.etapa || '').trim()
    const etapa = etapaDe(typeof x === 'object' && x?.etapa ? x.etapa : nome)
    if (nome) return { nome, etapa, padrao: false }
  }
  return { nome: 'receberam proposta ou orçamento', etapa: 'proposta', padrao: true }
}

export function cicloDo(neg: any): { dias: number; padrao: boolean } {
  const n = Number(neg?.contexto?.trafego?.ciclo_venda_dias)
  return n > 0 && n < 400 ? { dias: n, padrao: false } : { dias: CICLO_PADRAO_DIAS, padrao: true }
}

// quando um lead chegou (pela 1ª vez) na etapa da secundária ou depois dela. eventos = lead_eventos do lead (com `para`)
export function chegouEm(lead: any, eventos: any[], etapa: string | null): string | null {
  if (!etapa) return null
  const alvo = ETAPAS_ORDEM.indexOf(etapa)
  if (alvo < 0) return null
  const passou = eventos.filter(e => e.para && ETAPAS_ORDEM.indexOf(e.para) >= alvo).map(e => String(e.criado_em)).sort()
  if (passou.length) return passou[0]
  // sem evento (dado antigo, ou marcado por fora): a etapa de hoje e a última mudança
  if (ETAPAS_ORDEM.indexOf(lead.etapa) >= alvo) return String(lead.ganho_em || lead.atualizado_em || lead.criado_em)
  return null
}

// o dia do relatório do mês: o 1º dia a partir do dia 2 em que o negócio abre (até o dia 8). abre = dias da semana (0=domingo) ou null
export function diaDoRelatorioCom(abre: number[] | null, ano: number, mes: number) {
  for (let dia = 2; dia <= 8; dia++) { const w = new Date(Date.UTC(ano, mes - 1, dia, 12)).getUTCDay(); if (!abre || abre.includes(w)) return dia }
  return 2
}

// ─────────────────────────── os anúncios e a decisão da análise
export type AnuncioNum = {
  id: string; nome: string; campanha_id?: string | null; campanha?: string | null; verba_dia?: number | null; campanha_ativa?: boolean
  inicio?: string | null            // quando começou a rodar (ativação da campanha, 1º gasto ou 1º contato)
  gasto: number | null; conversas: number | null   // da Meta, por anúncio (null quando não dá pra ler por anúncio)
  contatos: number; secundaria: number | null; vendas: number; receita: number
  arquivo?: string | null           // 13/11: o criativo da peça da Maia (imagem ou vídeo no armazenamento), quando o anúncio é dela
  // 08/12: o anúncio leva pro SITE (aí `conversas` são as que a Maia viu chegar dele, nunca as da Meta), sem como saber quem
  // veio dele (link sem o id do anúncio), as vendas dos últimos 7 dias (protegem da pausa) e os custos por conversa e por venda
  site?: boolean; sem_atribuicao?: boolean; vendas_7d?: number
  // 19/12 (Guto: "o zart nem tem 20 anúncios"): false = não gastou nos últimos 2 dias ou a campanha está parada (nunca se sugere pausar)
  no_ar?: boolean
  custo_conversa?: number | null; custo_venda?: number | null
}
export type Sugestao = { tipo: 'pausar' | 'estimular' | 'testar'; anuncio: string; nome: string; texto: string; motivo: string; verba_de?: number | null; verba_para?: number | null; campanha_id?: string | null }
export type Decisao = {
  conclusao: 'segue' | 'segura' | 'mudar'
  julga_por: 'vendas' | 'secundaria'
  sugestoes: Sugestao[]
  em_teste: { anuncio: string; nome: string; faltam_dias: number }[]
  texto: string                      // a frase da conclusão, pronta pro WhatsApp
  medias: { custo_conversa: number | null; taxa_secundaria: number | null }
}

const custoConversa = (a: { gasto: number | null; conversas: number | null }) => a.gasto != null && a.conversas ? a.gasto / a.conversas : null
const idadeDias = (inicio: string | null | undefined, agora: number) => inicio ? Math.max(0, (agora - Date.parse(inicio)) / 86400e3) : null

// 03/12 (Guto: "isso aqui não tá nada profissional"): o dono lia "MAIA · Lotérica do Zart · 2026-12-01 · Bolão de 15 números da Virada"
// duas vezes. O nome que aparece é só o assunto do anúncio; dois com o mesmo assunto viram "(1)" e "(2)". Muda o nome no próprio
// objeto (decide, card e legenda usam os mesmos anúncios; tudo que liga uma coisa na outra é pelo id)
export function nomesLimpos(anuncios: AnuncioNum[], negocio?: string | null) {
  const limpa = (n: string) => {
    const partes = String(n || '').split(' · ').map(p => p.trim()).filter(Boolean)
    const fora = (p: string) => /^maia$/i.test(p) || /^\d{4}-\d{2}-\d{2}$/.test(p) || (!!negocio && p.toLowerCase() === String(negocio).toLowerCase())
    const sobra = partes.filter(p => !fora(p))
    return (sobra.length ? sobra : partes).join(' · ') || 'Anúncio'
  }
  const base = anuncios.map(a => limpa(a.nome)), conta: Record<string, number> = {}, vez: Record<string, number> = {}
  base.forEach(b => { conta[b] = (conta[b] || 0) + 1 })
  anuncios.forEach((a, i) => { const b = base[i]; a.nome = conta[b] > 1 ? `${b} (${(vez[b] = (vez[b] || 0) + 1)})` : b })
  return anuncios
}
// 03/12: com o ciclo de venda curto (lotérica: 1 dia), anúncio de 1 dia já era mandado pausar. Pra julgar, no mínimo 3 dias rodando
export const DIAS_MIN_PRA_JULGAR = 3
// 08/12: anúncio que vendeu nesses últimos dias nunca é mandado pausar
export const DIAS_VENDA_PROTEGE = 7

export function decide(o: { anuncios: AnuncioNum[]; vendas_historico: number; ciclo: number; teto: number; agora: number; secundaria: Secundaria; cpa_meta?: number | null; teste_semana?: boolean; produto?: string | null; negocio?: string | null }): Decisao {
  const cpa = o.cpa_meta && o.cpa_meta > 0 ? o.cpa_meta : null
  const { anuncios, teto, agora } = o
  nomesLimpos(anuncios, o.negocio)
  const ciclo = Math.max(o.ciclo, DIAS_MIN_PRA_JULGAR)
  const conta = o.secundaria.etapa != null && anuncios.every(a => a.secundaria != null)
  const julga_por: Decisao['julga_por'] = o.vendas_historico >= VENDAS_PRA_JULGAR_POR_VENDA || !conta ? 'vendas' : 'secundaria'
  // médias da conta: custo por conversa (só onde a Meta deu o gasto por anúncio) e a taxa da secundária (por contato)
  const comCusto = anuncios.filter(a => a.gasto != null && a.conversas)
  const gSoma = comCusto.reduce((s, a) => s + (a.gasto || 0), 0), cSoma = comCusto.reduce((s, a) => s + (a.conversas || 0), 0)
  const mediaCusto = cSoma ? gSoma / cSoma : null
  const contSoma = anuncios.reduce((s, a) => s + a.contatos, 0), secSoma = anuncios.reduce((s, a) => s + (a.secundaria || 0), 0)
  const mediaSec = conta && contSoma ? secSoma / contSoma : null

  const sugestoes: Sugestao[] = [], em_teste: Decisao['em_teste'] = []
  for (const a of anuncios) {
    // 19/12: anúncio que já não roda (pausado, campanha parada ou sem gasto nos últimos 2 dias) não entra na conta de pausar
    if (a.no_ar === false || a.campanha_ativa === false) continue
    // 08/12: vendeu nos últimos 7 dias: nada de pausar (nem pelo ROI)
    const vendeuAgora = (a.vendas_7d || 0) > 0
    if (a.vendas > 0) {
      // já vendeu: julga pelo ROI. Só pausa com a meta de CPA da implantação e gasto de pelo menos 2 CPAs (dado suficiente)
      const cv = a.gasto != null ? a.gasto / a.vendas : null
      if (!vendeuAgora && cpa && cv != null && cv > cpa && (a.gasto || 0) >= 2 * cpa) {
        const motivo = `${plural(a.vendas, 'venda')}, mas cada uma custou ${R$(cv)} em anúncio (gastou ${R$(a.gasto || 0)} pra vender ${R$(a.receita)}); a meta é até ${R$(cpa)} por venda`
        sugestoes.push({ tipo: 'pausar', anuncio: a.id, nome: a.nome, motivo, texto: `pausar "${a.nome}" (${motivo})`, campanha_id: a.campanha_id || null })
      }
      continue
    }
    if (vendeuAgora) continue
    const idade = idadeDias(a.inicio, agora)
    // 08/12: anúncio de site sem o id do anúncio no link: não dá pra saber quem veio dele, então não se julga (nunca pausa)
    if (a.site && a.sem_atribuicao) {
      if (idade == null || idade <= ciclo) em_teste.push({ anuncio: a.id, nome: a.nome, faltam_dias: idade == null ? ciclo : Math.max(1, Math.ceil(ciclo - idade)) })
      continue
    }
    // 08/12: anúncio de site antes de ~10 vendas: a etapa antes da compra é a CONVERSA que ele trouxe (contada pela Maia).
    // Só pausa se ela falha: passou do ciclo, gastou um CPA (sem a meta: 3 dias da verba) e nenhuma conversa chegou dele
    const siteAntes = !!a.site && o.vendas_historico < VENDAS_PRA_JULGAR_POR_VENDA
    const taxa = conta && a.contatos ? (a.secundaria || 0) / a.contatos : null
    // secundária ruim: com gente suficiente pra julgar (5+ contatos), ninguém chegou ou chegou menos da metade da média
    // (com 10+ vendas o julgamento é pela venda: aí só o ciclo de venda pausa)
    const secRuim = !siteAntes && julga_por === 'secundaria' && taxa != null && a.contatos >= 5 && (taxa === 0 || (mediaSec != null && mediaSec > 0 && taxa < mediaSec * 0.5))
    // anúncio que a Meta quase não entrega (pouco contato) fica ligado; só sai quando já gastou um CPA inteiro sem vender
    // 03/12: as conversas da Meta também contam (o contato nem sempre fica marcado com o anúncio no funil)
    // 08/12: no anúncio de site, `conversas` já vem contada pela Maia (relatorios.ts), nunca a da Meta
    const vol = Math.max(a.contatos, a.conversas || 0)
    const limiteSite = cpa ?? (a.verba_dia ? 3 * Number(a.verba_dia) : null)
    const passouCiclo = siteAntes
      ? idade != null && idade > ciclo && vol === 0 && limiteSite != null && (a.gasto || 0) >= limiteSite
      : idade != null && idade > ciclo && (vol >= 3 || (cpa != null && (a.gasto || 0) >= cpa))
    if (secRuim || passouCiclo) {
      const motivo = secRuim
        ? `${plural(a.contatos, 'contato')}, ${a.secundaria ? `só ${a.secundaria} chegou` : 'nenhum chegou'} na etapa "${o.secundaria.nome}"${mediaSec ? ` (a média dos anúncios é ${pct(mediaSec)})` : ''} e nenhuma venda`
        : siteAntes
          ? `${plural(Math.floor(idade!), 'dia')} no ar${a.gasto ? `, ${R$(a.gasto)} investidos` : ''} e nenhuma conversa chegou pelo anúncio`
          : `${plural(Math.floor(idade!), 'dia')} no ar${a.gasto ? `, ${R$(a.gasto)} investidos` : ''}, ${vol ? plural(vol, 'conversa') : 'nenhuma conversa'} e nenhuma venda`
      sugestoes.push({ tipo: 'pausar', anuncio: a.id, nome: a.nome, motivo, texto: `pausar "${a.nome}" (${motivo})`, campanha_id: a.campanha_id || null })
    } else if (idade == null || idade <= ciclo) {
      em_teste.push({ anuncio: a.id, nome: a.nome, faltam_dias: idade == null ? ciclo : Math.max(1, Math.ceil(ciclo - idade)) })
    }
  }

  // estimular: o que vende (ou, antes de 10 vendas, o que mais leva gente pra secundária) com conversa barata
  const bom = (a: AnuncioNum) => {
    const c = custoConversa(a)
    const barato = c == null || mediaCusto == null || c <= mediaCusto * 1.1
    if (!barato) return false
    if (julga_por === 'vendas') return a.vendas > 0
    const taxa = a.contatos ? (a.secundaria || 0) / a.contatos : 0
    return a.vendas > 0 || ((a.secundaria || 0) >= 2 && mediaSec != null && taxa >= mediaSec)
  }
  const pausados = new Set(sugestoes.map(s => s.anuncio))
  const candidatos = anuncios.filter(a => !pausados.has(a.id) && a.no_ar !== false && a.campanha_ativa !== false && bom(a))
    .sort((x, y) => (y.vendas - x.vendas) || ((y.secundaria || 0) - (x.secundaria || 0)) || ((custoConversa(x) ?? 1e9) - (custoConversa(y) ?? 1e9)))
  const melhor = candidatos[0]
  if (melhor) {
    // verba: a soma das campanhas no ar nunca passa do teto (o que sobra no teto é o máximo que dá pra subir)
    const ativas = new Map<string, number>()
    for (const a of anuncios) if (a.campanha_id && a.campanha_ativa !== false && a.verba_dia) ativas.set(a.campanha_id, Number(a.verba_dia))
    const total = [...ativas.values()].reduce((s, v) => s + v, 0)
    const liberado = sugestoes.filter(s => s.tipo === 'pausar' && s.campanha_id && s.campanha_id !== melhor.campanha_id && anuncios.filter(a => a.campanha_id === s.campanha_id).every(a => pausados.has(a.id)))
      .reduce((s, x) => s + (ativas.get(x.campanha_id!) || 0), 0)
    const folga = Math.max(0, teto - total + liberado)
    const de = melhor.verba_dia ? Number(melhor.verba_dia) : null
    const c = custoConversa(melhor)
    const porque = melhor.vendas > 0
      ? `${plural(melhor.vendas, 'venda')}${c != null ? `, conversa a ${R$(c)}` : ''}`
      : `${melhor.secundaria} de ${plural(melhor.contatos, 'contato')} chegaram na etapa "${o.secundaria.nome}"${c != null ? `, conversa a ${R$(c)}` : ''}`
    // 30% por vez; se o anúncio custa até 5% do que vendeu em tráfego, dobra (sempre dentro do teto)
    const dobra = melhor.vendas > 0 && melhor.receita > 0 && melhor.gasto != null && melhor.gasto / melhor.receita <= DOBRA_ATE_CUSTO
    if (de != null && folga >= 1) {
      const para = Math.min(de + folga, Math.max(de + 1, Math.round(de * (dobra ? 2 : SOBE_VERBA))), teto)
      const roi = dobra ? `; o anúncio custou só ${pct(melhor.gasto! / melhor.receita)} do que vendeu` : ''
      sugestoes.push({ tipo: 'estimular', anuncio: melhor.id, nome: melhor.nome, motivo: porque + roi, verba_de: de, verba_para: para, campanha_id: melhor.campanha_id || null,
        texto: `${dobra && para >= de * 2 ? 'dobrar' : 'subir'} a verba de "${melhor.nome}" de ${R$(de)} pra ${R$(para)} por dia (${porque}${roi})` })
    } else if (de == null) {
      sugestoes.push({ tipo: 'estimular', anuncio: melhor.id, nome: melhor.nome, motivo: porque, campanha_id: melhor.campanha_id || null,
        texto: `dar mais verba pra "${melhor.nome}", dentro do teto de ${R$(teto)} por dia (${porque})` })
    } else if (liberado === 0 && sugestoes.length) {
      // no teto: não sobe, mas o anúncio bom fica dito (o dinheiro do que pausar vai pra ele)
      sugestoes.push({ tipo: 'estimular', anuncio: melhor.id, nome: melhor.nome, motivo: porque, verba_de: de, verba_para: de, campanha_id: melhor.campanha_id || null,
        texto: `manter "${melhor.nome}" como o principal (${porque}); a verba já está no teto de ${R$(teto)} por dia` })
    }
  }

  // 13/11: uma vez por semana, com a oferta indo bem (um anúncio vendendo dentro do ROI), já começa a testar outro produto
  const vaiBem = anuncios.some(a => a.vendas > 0 && !sugestoes.some(s => s.tipo === 'pausar' && s.anuncio === a.id))
  if (o.teste_semana && vaiBem) {
    const quem = anuncios.filter(a => a.vendas > 0).sort((x, y) => y.vendas - x.vendas)[0]
    sugestoes.push({ tipo: 'testar', anuncio: quem.id, nome: quem.nome, motivo: `"${quem.nome}" está vendendo`,
      texto: `começar a testar um anúncio novo com outro produto${o.produto ? ` (o que vende hoje: ${o.produto})` : ''}, pra ter a próxima oferta pronta quando essa cansar` })
  }

  // (o "manter no teto" só entra junto com uma pausa: aí é mudança)
  const mexe = sugestoes
  let conclusao: Decisao['conclusao'], texto: string
  if (mexe.length) {
    conclusao = 'mudar'
    texto = `Sugiro mudar: ${mexe.map(s => s.texto).join('; e ')}. Topa testar assim? Me responde aqui que eu passo pra equipe ajustar.`
  } else if (em_teste.length) {
    conclusao = 'segura'
    const t = em_teste.sort((a, b) => b.faltam_dias - a.faltam_dias)[0]
    texto = `Segura mais uns dias de teste: ${em_teste.length === 1 ? `o anúncio "${t.nome}" ainda está` : `${em_teste.length} anúncios (como o "${t.nome}") ainda estão`} no período de teste (${plural(ciclo, 'dia')}; falta${t.faltam_dias === 1 ? '' : 'm'} ${plural(t.faltam_dias, 'dia')}). Mexer agora atrapalha o aprendizado do anúncio.`
  } else {
    conclusao = 'segue'
    texto = anuncios.length ? 'Segue como está: os anúncios estão dentro do esperado e não tem nada pra mexer agora.' : 'Segue como está: ainda não tem anúncio com contato suficiente pra mexer.'
  }
  return { conclusao, julga_por, sugestoes: mexe, em_teste, texto, medias: { custo_conversa: mediaCusto != null ? r2(mediaCusto) : null, taxa_secundaria: mediaSec != null ? r2(mediaSec) : null } }
}

// ─────────────────────────── o texto da análise (WhatsApp, curto, sem IA)
export const TITULO_ANALISE = 'Análise dos anúncios'
export type DadosAnalise = {
  negocio: string; dono?: string | null; de: string; ate: string
  gasto: number; conversas: number; contatos: number; secundaria: number | null; sec: Secundaria
  vendas: number; receita: number; decisao: Decisao; ciclo: { dias: number; padrao: boolean }
}
export function custoPorConversa(gasto: number, conversas: number) { return gasto > 0 && conversas > 0 ? r2(gasto / conversas) : null }

export function textoAnalise(d: DadosAnalise, comConclusao = true) {
  const l: string[] = []
  l.push(`${TITULO_ANALISE} · ${d.negocio} (${ddmm(d.de)} a ${ddmm(d.ate)})${d.dono ? `, ${d.dono}` : ''}:`)
  const cpc = custoPorConversa(d.gasto, d.conversas)
  if (d.gasto > 0) l.push(`- Investido: ${R$(d.gasto)} · ${plural(d.conversas, 'conversa')}${cpc != null ? ` · ${R$(cpc)} por conversa` : ''}`)
  else l.push('- Sem gasto de anúncio nesses dias')
  if (d.sec.etapa && d.secundaria != null) l.push(`- Na etapa "${d.sec.nome}": ${d.secundaria}${d.contatos ? ` de ${plural(d.contatos, 'contato novo', 'contatos novos')}` : ''}${d.sec.padrao ? ' (a etapa padrão, até a implantação definir a tua)' : ''}`)
  else l.push(`- A etapa antes da compra ("${d.sec.nome}") ainda não dá pra medir no funil: por enquanto eu olho conversas e vendas`)
  l.push(`- Vendas: ${d.vendas}${d.vendas ? `, somando ${R$(d.receita)}` : ''}`)
  if (comConclusao) l.push(`Conclusão: ${d.decisao.texto}`)
  return l.join('\n')
}

// ─────────────────────────── 13/11: a IMAGEM da análise (card 1080x1350 que a oficina monta: maia-oficina/analise.js)
const maiusc = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
export const TITULO_CONCLUSAO = { segue: 'Segue como está', segura: 'Segura mais uns dias', mudar: 'Sugiro mudar' } as const
// o anúncio do card: o que a sugestão manda estimular, senão o que manda pausar, senão o que está em teste, senão o melhor
export function anuncioDaVez(anuncios: AnuncioNum[], dec: Decisao): (AnuncioNum & { linha: string }) | null {
  const est = dec.sugestoes.find(s => s.tipo === 'estimular'), pau = dec.sugestoes.find(s => s.tipo === 'pausar')
  const id = est?.anuncio || pau?.anuncio || dec.em_teste[0]?.anuncio || anuncios[0]?.id
  const a = anuncios.find(x => x.id === id)
  if (!a) return null
  const cc = a.gasto != null && a.conversas ? a.gasto / a.conversas : null
  const linha = est?.anuncio === a.id ? 'o que mais vende: vale dar mais verba' : pau?.anuncio === a.id ? 'não está trazendo gente pra compra' : dec.em_teste.some(t => t.anuncio === a.id) ? 'em teste, dentro do tempo de venda' : 'o melhor do período'
  const nums = [a.contatos ? plural(a.contatos, 'contato') : a.conversas ? plural(a.conversas, 'conversa') : '', a.vendas ? plural(a.vendas, 'venda') : '', cc != null ? `${R$(cc)} por conversa` : ''].filter(Boolean).join(', ')
  return { ...a, linha: `${maiusc(linha)}.${nums ? ` ${maiusc(nums)} nos últimos 30 dias.` : ''}` }
}
export type CardAnalise = ReturnType<typeof cardAnalise>
export function cardAnalise(d: DadosAnalise, anuncios: AnuncioNum[]) {
  const cpc = custoPorConversa(d.gasto, d.conversas), dec = d.decisao, ad = anuncioDaVez(anuncios, dec)
  const itens = dec.conclusao === 'mudar' ? dec.sugestoes.map(s => s.tipo === 'pausar' ? `Pausar "${s.nome}": ${s.motivo}.` : maiusc(s.texto) + '.')
    : [dec.texto.replace(/^(Segue como está|Segura mais uns dias de teste)[:.]\s*/, '')]
  return {
    negocio: d.negocio, titulo: TITULO_ANALISE, periodo: `${ddmm(d.de)} a ${ddmm(d.ate)}`,
    numeros: [
      { valor: d.gasto > 0 ? R$(d.gasto) : 'R$ 0', rotulo: 'investido' },
      { valor: String(d.conversas), rotulo: d.conversas === 1 ? 'conversa' : 'conversas' },
      { valor: cpc != null ? R$(cpc) : '–', rotulo: 'por conversa' },
      d.sec.etapa && d.secundaria != null ? { valor: d.contatos ? `${d.secundaria} de ${d.contatos}` : String(d.secundaria), rotulo: `na etapa "${d.sec.nome}"` } : { valor: '–', rotulo: 'etapa antes da compra: ainda sem medida' },
      { valor: String(d.vendas), rotulo: d.vendas ? `${d.vendas === 1 ? 'venda' : 'vendas'}, somando ${R$(d.receita)}` : 'vendas' },
    ],
    anuncio: ad ? { nome: ad.nome, linha: ad.linha } : null,
    anuncio_arquivo: ad?.arquivo && /\.(jpe?g|png|webp)$/i.test(ad.arquivo) ? ad.arquivo : null,
    conclusao: { tipo: dec.conclusao, titulo: TITULO_CONCLUSAO[dec.conclusao], itens },
    pergunta: dec.conclusao === 'mudar' ? 'Topa testar?' : null,
  }
}
// a legenda curta que vai com a imagem no WhatsApp (o texto completo fica na peça e no painel)
export function legendaAnalise(d: DadosAnalise) {
  const cpc = custoPorConversa(d.gasto, d.conversas)
  const nums = [d.gasto > 0 ? `${R$(d.gasto)} investidos` : 'sem gasto de anúncio', plural(d.conversas, 'conversa') + (cpc != null ? ` (${R$(cpc)} cada)` : ''), plural(d.vendas, 'venda')].join(', ')
  const muda = (s: Sugestao) => s.tipo === 'testar' ? 'testar um anúncio de outro produto' : s.tipo === 'pausar' ? `pausar "${s.nome}"` : s.verba_para && s.verba_de && s.verba_para !== s.verba_de ? `subir "${s.nome}" pra ${R$(s.verba_para)}/dia` : `manter "${s.nome}"`
  const fim = d.decisao.conclusao === 'mudar' ? `${TITULO_CONCLUSAO.mudar}: ${d.decisao.sugestoes.map(muda).join(' e ')}. Topa testar? Me responde aqui.` : `${TITULO_CONCLUSAO[d.decisao.conclusao]}.`
  return `${TITULO_ANALISE} · ${d.negocio} (${ddmm(d.de)} a ${ddmm(d.ate)}): ${nums}. ${fim}`
}

// ─────────────────────────── o relatório do mês
export type Organico = { posts: { dia: string; tipo: string; tema: string | null; legenda: string; alcance: number; interacoes: number; views: number; salvos: number; midia?: any }[]; estimular: string | null; tirar: string | null }
export type DadosMes = {
  negocio: string; dono: string | null; mes: string; de: string; ate: string; teto: number
  sec: Secundaria; ciclo: { dias: number; padrao: boolean }
  whatsapp: {
    conversas: number; contatos_novos: number; ganhos: number; receita: number; perdas: number; motivos: [string, number][]
    passadas: number; passadas_motivos: [string, number][]; reclamacoes: number
    time: { passadas: number; respondidas: number; tempo_medio_min: number | null; sem_resposta: number; paradas: number; vendas_depois: number }
    primeira_resposta_min: number | null; conversas_atendidas: number
  }
  trafego: {
    gasto: number; conversas: number; custo_conversa: number | null; contatos_anuncio: number; secundaria: number | null; vendas: number; receita: number
    dias_com_gasto: number; verba_media_dia: number | null; retorno: number | null
    anuncios: (AnuncioNum & { qualificado: boolean; custo_conversa: number | null })[]
    mexidas: { dia: string; texto: string }[]
  }
  organico: Organico & { total: number; alcance: number; contatos: number; social_ligado: boolean }
  criacao: { criadas: number; aprovadas: number; no_ar: number; por_tipo: Record<string, number> }
  anterior: { vendas: number; receita: number; gasto: number; conversas: number } | null
  // 13/11 (mais visual): a marca do negócio, as semanas do mês (gráficos) e os campeões (anúncio e post)
  marca?: { primaria: string | null; secundaria: string | null; logo: string | null }
  semanas?: { rotulo: string; conversas: number; vendas: number; investido: number }[]
  campeao_anuncio?: { id: string; nome: string; motivo: string; arquivo: string | null; thumb: string | null } | null
  campeao_post?: { dia: string; tipo: string; tema: string | null; legenda: string; alcance: number; views: number; interacoes: number; midia: { caminho?: string | null; url?: string | null; tipo?: string | null } | null } | null
}

// as semanas do mês (1–7, 8–14, 15–21, 22–28, 29–fim), pra os gráficos de barras
export function semanasDoMes(mes: string) {
  const [a, m] = mes.split('-').map(Number), fim = new Date(Date.UTC(a, m, 0)).getUTCDate()
  const s: { rotulo: string; de: number; ate: number }[] = []
  for (let d = 1; d <= fim; d += 7) s.push({ rotulo: `${String(d).padStart(2, '0')}–${String(Math.min(d + 6, fim)).padStart(2, '0')}`, de: d, ate: Math.min(d + 6, fim) })
  if (s.length > 4 && s[s.length - 1].ate - s[s.length - 1].de < 2) { const u = s.pop()!; s[s.length - 1].ate = u.ate; s[s.length - 1].rotulo = s[s.length - 1].rotulo.slice(0, 3) + String(u.ate).padStart(2, '0') }
  return s
}
// o dia (1–31) no Brasil de um ISO
export const diaBRdoMes = (iso: string) => Number(new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(8, 10))

// a cor da marca que dá pra usar em cima do branco (clara demais vira um grafite); sem marca, o roxo da Maia
export function corDaMarca(c: string | null | undefined, reserva = '#6d28d9') {
  const ok = typeof c === 'string' && /^#?[0-9a-f]{6}$/i.test(c.trim())
  if (!ok) return reserva
  const h = '#' + c!.trim().replace('#', '').toLowerCase()
  const n = parseInt(h.slice(1), 16), f = (x: number) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4) }
  const L = 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255)
  return (1.05 / (L + 0.05)) >= 3 ? h : '#3a3835'
}

// o tom do mês: boas notícias quando vendeu e (sem anúncio, ou o anúncio se pagou, ou vendeu mais que o mês anterior)
export function tomDoMes(d: DadosMes): 'boas' | 'olhar' {
  const v = d.whatsapp.ganhos, r = d.whatsapp.receita, g = d.trafego.gasto
  if (v === 0) return 'olhar'
  if (g === 0 || r >= g) return 'boas'
  if (d.anterior && v > d.anterior.vendas) return 'boas'
  return 'olhar'
}

export function textoAviso(d: { negocio: string; dono: string | null; mes: string }, tom: 'boas' | 'olhar') {
  const nome = d.dono ? `${d.dono}, ` : ''
  return tom === 'boas'
    ? `${nome}amanhã separa uma horinha que eu te mando o relatório completo de ${nomeDoMes(d.mes)} do ${d.negocio}. Spoiler: tem boas notícias.`
    : `${nome}amanhã separa uma horinha que eu te mando o relatório completo de ${nomeDoMes(d.mes)} do ${d.negocio}. Tem umas coisas que a gente precisa olhar juntos.`
}

// a projeção: conta simples a partir do mês (sem prometer). Cada cenário diz a conta que fez
export type Cenario = { titulo: string; conta: string; conversas: number; vendas: number | null; receita: number | null }
export function projecao(d: DadosMes): { cenarios: Cenario[]; aviso: string } {
  const t = d.trafego
  const aviso = 'Conta simples com os números deste mês: não é promessa. Quando a verba sobe, a conversa costuma ficar um pouco mais cara, e eu já contei isso.'
  if (!t.verba_media_dia || !t.custo_conversa) return { cenarios: [], aviso: 'Ainda não dá pra projetar: falta um mês com anúncio rodando e conversa chegando.' }
  const taxa = t.contatos_anuncio ? t.vendas / t.contatos_anuncio : null
  const ticket = t.vendas ? t.receita / t.vendas : (d.whatsapp.ganhos ? d.whatsapp.receita / d.whatsapp.ganhos : null)
  const cena = (titulo: string, verba: number, custo: number, extra: string): Cenario => {
    const conversas = Math.round(verba * 30 / custo)
    const vendas = taxa != null && t.vendas > 0 ? Math.round(conversas * taxa * 10) / 10 : null
    const receita = vendas != null && ticket ? Math.round(vendas * ticket) : null
    return { titulo, conversas, vendas, receita,
      conta: `${R$(verba)} por dia x 30 dias ÷ ${R$(custo)} por conversa${extra} = ${conversas} conversas${vendas != null ? `; ${pct(taxa!)} viram venda = ~${String(vendas).replace('.', ',')} vendas` : ''}${receita != null ? `; x ticket de ${R$(ticket!)} = ~${R$(receita)}` : ''}` }
  }
  const cenarios = [cena(`Se mantivermos ${R$(t.verba_media_dia)} por dia`, t.verba_media_dia, t.custo_conversa, '')]
  const sobe = Math.min(d.teto, Math.round(t.verba_media_dia * 1.3))
  if (sobe > t.verba_media_dia + 1) cenarios.push(cena(`Se subirmos pra ${R$(sobe)} por dia (dentro do teto)`, sobe, r2(t.custo_conversa * 1.15), ' (15% mais cara)'))
  // atendimento: se as conversas que pararam com o time tivessem resposta, na mesma taxa de venda do mês
  const w = d.whatsapp
  if (w.time.paradas > 0 && w.conversas > 0 && w.ganhos > 0) {
    const taxaW = w.ganhos / w.conversas, vendas = Math.round(w.time.paradas * taxaW * 10) / 10
    cenarios.push({ titulo: 'Se as conversas que pararam com o time tivessem resposta', conversas: w.time.paradas, vendas, receita: ticket ? Math.round(vendas * ticket) : null,
      conta: `${plural(w.time.paradas, 'conversa')} x ${pct(taxaW)} (a taxa de venda das conversas do mês) = ~${String(vendas).replace('.', ',')} vendas a mais${ticket ? ` (~${R$(Math.round(vendas * ticket))})` : ''}` })
  }
  return { cenarios, aviso }
}

// as conclusões SEM IA (o padrão; a IA, quando roda, reescreve em cima destes mesmos números)
export type Conclusoes = { resumo: string; atendimento: string; time: string; trafego: string; organico: string; proximo_mes: string[]; por_ia: boolean }
export function conclusoesSemIA(d: DadosMes): Conclusoes {
  const w = d.whatsapp, t = d.trafego, o = d.organico
  const resumo = `Em ${nomeDoMes(d.mes)} foram ${plural(w.conversas, 'conversa')} no WhatsApp e ${plural(w.ganhos, 'venda')}${w.ganhos ? ` (${R$(w.receita)})` : ''}` +
    (t.gasto > 0 ? `, com ${R$(t.gasto)} em anúncio${t.retorno != null ? `: cada R$ 1 investido voltou ${R$(t.retorno)} em vendas` : ''}.` : '.') +
    (d.anterior ? ` No mês anterior: ${plural(d.anterior.vendas, 'venda')}${d.anterior.receita ? ` (${R$(d.anterior.receita)})` : ''}.` : '')
  const atendimento = w.passadas
    ? `A Maia passou ${plural(w.passadas, 'conversa')} pro time${w.reclamacoes ? `, ${w.reclamacoes} por reclamação` : ''}. ${w.passadas_motivos.length ? `Motivos: ${w.passadas_motivos.slice(0, 3).map(([m, n]) => `${m} (${n})`).join(', ')}.` : ''}`.trim()
    : 'A Maia atendeu todas as conversas sem precisar passar pro time.'
  const time = w.time.passadas
    ? `${w.time.respondidas} de ${w.time.passadas} conversas passadas tiveram resposta do time${w.time.tempo_medio_min != null ? `, em ${tempoTxt(w.time.tempo_medio_min)} em média` : ''}.${w.time.paradas ? ` ${plural(w.time.paradas, 'conversa parou', 'conversas pararam')} com o time sem resposta: é ali que dá pra ganhar venda.` : ''}`
    : 'Nenhuma conversa ficou esperando o time este mês.'
  const qual = t.anuncios.filter(a => a.qualificado), nao = t.anuncios.filter(a => !a.qualificado && a.contatos >= 3)
  const trafego = t.gasto > 0
    ? `${t.custo_conversa != null ? `A conversa saiu a ${R$(t.custo_conversa)}. ` : ''}${qual.length ? `Trouxeram gente qualificada: ${qual.slice(0, 3).map(a => `"${a.nome}"`).join(', ')}.` : 'Nenhum anúncio levou gente até a venda ainda.'}${nao.length ? ` Não trouxeram: ${nao.slice(0, 3).map(a => `"${a.nome}"`).join(', ')}.` : ''}`
    : 'Sem anúncio rodando no mês.'
  const organico = !o.social_ligado && !o.total ? 'O Instagram ainda não está com a Maia: quando ligar, os posts entram aqui.'
    : o.total ? `${plural(o.total, 'post')} no mês, ${o.alcance.toLocaleString('pt-BR')} pessoas alcançadas.${o.estimular ? ` Vale repetir: ${o.estimular}.` : ''}${o.tirar ? ` Tirar do padrão: ${o.tirar}.` : ''}` : 'Nenhum post publicado no mês.'
  const proximo: string[] = []
  if (w.time.paradas) proximo.push(`Responder em até 1 hora as conversas que a Maia passa pro time (este mês ${plural(w.time.paradas, 'parou', 'pararam')} sem resposta).`)
  if (qual[0]) proximo.push(`Fazer mais anúncios no estilo de "${qual[0].nome}", com fotos novas.`)
  if (nao[0]) proximo.push(`Trocar "${nao[0].nome}" por um anúncio novo.`)
  if (o.estimular) proximo.push(`No Instagram, repetir ${o.estimular}.`)
  if (!proximo.length) proximo.push('Me mandar 3 fotos novas do que mais sai: é o que mais renova os anúncios.')
  return { resumo, atendimento, time, trafego, organico, proximo_mes: proximo.slice(0, 4), por_ia: false }
}
export const tempoTxt = (min: number) => min < 60 ? Math.round(min) + ' min' : min < 48 * 60 ? String(Math.round(min / 6) / 10).replace('.', ',') + ' h' : Math.round(min / 1440) + ' dias'

// a trava da IA: todo número que ela escreveu tem que existir nos números calculados (senão vale o texto sem IA)
export function numerosDoTexto(s: string) { return (String(s).match(/\d+(?:[.,]\d+)*/g) || []).map(x => x.replace(/\./g, '').replace(',', '.')).filter(x => Number(x) >= 10) }
export function iaSoComNumerosDados(texto: string, dados: any) {
  const base = new Set<string>()
  const anda = (v: any) => { if (typeof v === 'number') { base.add(String(r2(v))); base.add(String(Math.round(v))); base.add(String(Math.round(v * 100))) } else if (typeof v === 'string') numerosDoTexto(v).forEach(n => base.add(n)); else if (v && typeof v === 'object') Object.values(v).forEach(anda) }
  anda(dados)
  return numerosDoTexto(texto).every(n => base.has(n) || base.has(String(Math.round(Number(n)))))
}

export const TITULO_MES = 'Relatório do mês'
// o resumo curto do WhatsApp (o link vai no fim, posto na hora do envio)
export function textoRelatorioWhats(d: DadosMes, c: Conclusoes) {
  const w = d.whatsapp, t = d.trafego
  const l = [`${TITULO_MES}: ${nomeDoMes(d.mes)} do ${d.negocio}${d.dono ? `, ${d.dono}` : ''}.`, c.resumo]
  l.push(`- WhatsApp: ${plural(w.conversas, 'conversa')}, ${plural(w.ganhos, 'venda')}, ${plural(w.perdas, 'perda')}`)
  if (t.gasto > 0) l.push(`- Anúncios: ${R$(t.gasto)}, ${plural(t.conversas, 'conversa')}${t.custo_conversa != null ? ` (${R$(t.custo_conversa)} cada)` : ''}`)
  if (d.organico.total) l.push(`- Instagram: ${plural(d.organico.total, 'post')}, ${d.organico.alcance.toLocaleString('pt-BR')} pessoas alcançadas`)
  if (c.proximo_mes[0]) l.push(`Pro mês que vem: ${c.proximo_mes[0]}`)
  l.push('O relatório completo, com tudo em cards, está no link.')
  return l.join('\n')
}

// ─────────────────────────── a página do relatório (03/12: redesenho no acabamento do teunegócio OS — resumo de 1 tela com
// números grandes, próximos passos logo em cima, gráficos em SVG, funil do anúncio, anúncios em lista e as leituras da Maia
// em cartões). Só apresentação: os dados (DadosMes/Conclusoes) são os mesmos e nada foi tirado
export type ImagemRel = { src: string; video?: boolean } | null
export function htmlRelatorio(d: DadosMes, c: Conclusoes, op: { gerado_em?: string; painel?: string | null; imagens?: { logo?: string | null; anuncio?: ImagemRel; post?: ImagemRel } } = {}) {
  const marca = corDaMarca(d.marca?.primaria), marca2 = corDaMarca(d.marca?.secundaria, marca)
  // a segunda cor nas barras (barra não é texto: a cor clara da marca serve, ex. o laranja da lotérica)
  const barra2 = /^#?[0-9a-f]{6}$/i.test(String(d.marca?.secundaria || '').trim()) ? '#' + String(d.marca!.secundaria).trim().replace('#', '') : marca2
  const im = op.imagens || {}
  const w = d.whatsapp, t = d.trafego, o = d.organico, p = projecao(d), tom = tomDoMes(d), ant = d.anterior
  const ca = d.campeao_anuncio, cp = d.campeao_post
  const n = (v: number) => v.toLocaleString('pt-BR')
  const brDia = (iso: string) => ddmm(new Date(Date.parse(iso) - 3 * 3600e3).toISOString())
  const mesNome = nomeDoMes(d.mes).replace(/^./, x => x.toUpperCase())
  // ícones (traço, no jeito dos do teunegócio OS)
  const ICO: Record<string, string> = {
    dinheiro: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
    sobe: '<path d="M22 7l-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    conversa: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>',
    sacola: '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
    alvo: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    etiqueta: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><path d="M7 7h.01"/>',
    pessoas: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    mao: '<path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-5.9-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15"/>',
    megafone: '<path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    camera: '<rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>',
    pincel: '<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.6 7.6"/><circle cx="11" cy="11" r="2"/>',
    seta: '<path d="M5 12h14M12 5l7 7-7 7"/>',
    relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    grafico: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  }
  const ico = (k: string, s = 18) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[k] || ''}</svg>`
  const midia = (x: ImagemRel, alt: string) => !x ? '' : x.video ? `<video src="${esc(x.src)}" controls playsinline muted preload="metadata"></video>` : `<img src="${esc(x.src)}" alt="${esc(alt)}" loading="lazy">`
  // a variação contra o mês anterior (quando tem): verde quando sobe o que é bom; o investido fica neutro
  const delta = (agora: number, antes: number | undefined, neutro = false) => {
    if (!ant || antes == null) return ''
    if (!antes) return agora ? `<span class="delta neutro">novo</span>` : ''
    const x = (agora - antes) / antes, cls = neutro || Math.abs(x) < 0.005 ? 'neutro' : x > 0 ? 'bom' : 'ruim'
    return `<span class="delta ${cls}">${x > 0 ? '+' : x < 0 ? '−' : ''}${pct(Math.abs(x))} <i>vs mês anterior</i></span>`
  }
  const kpi = (icone: string, rot: string, valor: string, pe = '', destaque = false) =>
    `<div class="kpi${destaque ? ' forte' : ''}"><div class="kpi-topo"><span class="kpi-ico">${ico(icone, 16)}</span><span>${esc(rot)}</span></div><b class="num${valor === '–' ? ' vazio' : ''}">${esc(valor)}</b>${pe ? `<div class="kpi-pe">${pe}</div>` : ''}</div>`
  const sub = (s: string) => `<small>${esc(s)}</small>`
  const custoVenda = t.gasto > 0 && t.vendas > 0 ? t.gasto / t.vendas : null
  const leitura = (s: string) => s ? `<div class="leitura"><img src="/maia/img/maia-avatar.webp" alt="" width="28" height="28"><p>${esc(s)}</p></div>` : ''
  const card = (titulo: string, corpo: string, op2: { cls?: string; icone?: string; olho?: string } = {}) =>
    `<section class="card ${op2.cls || ''}"><header class="card-cab">${op2.icone ? `<span class="card-ico">${ico(op2.icone)}</span>` : ''}<div>${op2.olho ? `<small>${esc(op2.olho)}</small>` : ''}<h2>${esc(titulo)}</h2></div></header>${corpo}</section>`
  const nota = (s: string) => `<p class="nota">${esc(s)}</p>`
  const mini = (xs: [string, string][]) => `<div class="mini" style="--n:${xs.length}">${xs.map(([v, r]) => `<div><b class="num${v === '–' ? ' vazio' : ''}">${esc(v)}</b><span>${esc(r)}</span></div>`).join('')}</div>`
  // lista com contagem (motivos): barra proporcional atrás de cada linha
  const contagem = (xs: [string, number][], larga = false) => {
    const mx = Math.max(1, ...xs.map(x => x[1]))
    return `<ul class="contagem${larga ? ' larga' : ''}">${xs.map(([m, q]) => `<li><span class="barra-fundo" style="width:${Math.max(6, Math.round(q / mx * 100))}%"></span><span class="tx">${esc(m)}</span><b>${q}</b></li>`).join('')}</ul>`
  }
  // gráfico de barras em SVG (semana a semana)
  const grafico = (titulo: string, campo: 'conversas' | 'vendas' | 'investido', fmt: (v: number) => string, cor: string) => {
    const ss = d.semanas || [], mx = Math.max(1, ...ss.map(x => x[campo])), total = ss.reduce((s, x) => s + x[campo], 0)
    const W = 320, H = 176, topo = 26, base = 140, esq = 6, slot = (W - esq * 2) / Math.max(1, ss.length), bw = Math.min(44, slot * 0.58)
    const linhas = [0, 0.5, 1].map(f => { const y = base - (base - topo) * f; return `<line x1="${esq}" x2="${W - esq}" y1="${y}" y2="${y}" class="${f ? 'guia' : 'eixo'}"/>` }).join('')
    const barras = ss.map((x, i) => {
      const v = x[campo], h = v ? Math.max(4, v / mx * (base - topo)) : 0, cx = esq + slot * i + slot / 2
      return `${v ? `<rect x="${(cx - bw / 2).toFixed(1)}" y="${(base - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${cor}"/>` : `<rect x="${(cx - bw / 2).toFixed(1)}" y="${base - 2}" width="${bw.toFixed(1)}" height="2" rx="1" class="zero"/>`}`
        + `<text x="${cx.toFixed(1)}" y="${(base - h - 7).toFixed(1)}" text-anchor="middle" class="val${v ? '' : ' nada'}">${esc(fmt(v))}</text><text x="${cx.toFixed(1)}" y="${base + 20}" text-anchor="middle" class="rot">${esc(x.rotulo)}</text>`
    }).join('')
    return `<figure class="graf"><figcaption><span>${esc(titulo)}</span><b class="num">${esc(fmt(total))}</b></figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titulo)}: ${esc(ss.map(x => x.rotulo + ' ' + fmt(x[campo])).join(', '))}">${linhas}${barras}</svg></figure>`
  }
  const temSemana = (d.semanas || []).some(x => x.conversas || x.vendas || x.investido)
  // o funil do anúncio: conversas → etapa antes da compra → vendas
  const funil = (() => {
    if (!(t.gasto > 0 || t.conversas > 0)) return ''
    const et: [string, number][] = [['Conversas pelo anúncio', t.conversas]]
    if (t.secundaria != null) et.push([`Chegaram em "${d.sec.nome}"`, t.secundaria])
    et.push(['Compraram', t.vendas])
    const mx = Math.max(1, et[0][1], ...et.map(x => x[1]))
    return `<div class="funil">${et.map(([r, v], i) => `${i ? `<div class="funil-taxa">${et[i - 1][1] ? `${pct(v / et[i - 1][1])} passaram` : 'sem base pra taxa'}</div>` : ''}<div class="funil-linha"><div class="funil-tx"><span>${esc(r)}</span><b class="num">${v}</b></div><div class="funil-fundo"><div class="funil-barra" style="width:${v ? Math.max(3, Math.round(v / mx * 100)) : 0}%;opacity:${1 - i * 0.18}"></div></div></div>`).join('')}</div>`
  })()
  // os anúncios: nome limpo (sem MAIA/negócio/data), o melhor em cima, com a parte da verba de cada um
  const limpaNome = (s: string | null | undefined) => {
    const partes = String(s || '').split(' · ').map(x => x.trim()).filter(Boolean)
    const sobra = partes.filter(x => !/^maia$/i.test(x) && !/^\d{4}-\d{2}-\d{2}$/.test(x) && x.toLowerCase() !== d.negocio.toLowerCase())
    if (sobra.length) return sobra.join(' · ')
    const dia = partes.find(x => /^\d{4}-\d{2}-\d{2}$/.test(x))
    return dia ? `campanha de ${ddmm(dia)}` : partes.join(' · ')
  }
  const ads = nomesLimpos(t.anuncios.map(a => ({ ...a })), d.negocio) as DadosMes['trafego']['anuncios']
  const ordem = [...ads].sort((a, b) => (b.vendas - a.vendas) || ((b.secundaria ?? 0) - (a.secundaria ?? 0)) || (b.contatos - a.contatos) || ((a.custo_conversa ?? 1e9) - (b.custo_conversa ?? 1e9)) || ((b.gasto ?? 0) - (a.gasto ?? 0)))
  const gMax = Math.max(0, ...ads.map(a => a.gasto ?? 0))
  const thumbCampeao = ca && im.anuncio && !im.anuncio.video ? im.anuncio.src : null
  const linhaAd = (a: (typeof ads)[number], i: number) => {
    const selo = a.qualificado ? '<span class="selo bom">qualificado</span>' : a.contatos >= 3 ? '<span class="selo ruim">não qualificou</span>' : '<span class="selo">pouco dado</span>'
    const thumb = ca && a.id === ca.id && thumbCampeao ? `<img class="ad-thumb" src="${esc(thumbCampeao)}" alt="">` : `<span class="ad-pos">${i + 1}</span>`
    const camp = a.campanha ? limpaNome(a.campanha) : ''
    return `<div class="ad"><div class="ad-nome">${thumb}<div><b>${esc(a.nome)}</b>${camp ? `<small>${esc(camp)}</small>` : ''}${gMax > 0 && a.gasto ? `<div class="ad-verba" title="parte da verba"><i style="width:${Math.max(3, Math.round((a.gasto / gMax) * 100))}%"></i></div>` : ''}</div></div>`
      + `<div class="ad-c"><span>Gasto</span><b class="num">${a.gasto != null ? esc(R$(a.gasto)) : '–'}</b></div><div class="ad-c"><span>Contatos</span><b class="num">${a.contatos}</b></div><div class="ad-c"><span>Por conversa</span><b class="num">${a.custo_conversa != null ? esc(R$(a.custo_conversa)) : '–'}</b></div><div class="ad-c"><span>${esc(d.sec.nome)}</span><b class="num">${a.secundaria ?? '–'}</b></div><div class="ad-c"><span>Vendas</span><b class="num">${a.vendas}${a.receita ? `<small>${esc(R$(a.receita))}</small>` : ''}</b></div><div class="ad-selo">${selo}</div></div>`
  }
  const melhorPost = [...o.posts].sort((a, b) => (b.alcance + b.interacoes * 5) - (a.alcance + a.interacoes * 5))[0]
  const funcoes: [string, string, string][] = [
    ['conversa', 'Atendimento', `${plural(w.conversas_atendidas, 'conversa atendida', 'conversas atendidas')}${w.primeira_resposta_min != null ? `, 1ª resposta em ${tempoTxt(w.primeira_resposta_min)}` : ''}; ${plural(w.ganhos, 'venda fechada', 'vendas fechadas')}`],
    ['pincel', 'Criação', `${plural(d.criacao.criadas, 'peça criada', 'peças criadas')}, ${d.criacao.aprovadas} aprovadas por ti, ${d.criacao.no_ar} no ar`],
    ['megafone', 'Tráfego', t.gasto > 0 ? `${R$(t.gasto)} investidos, ${plural(t.conversas, 'conversa')}, ${plural(t.vendas, 'venda')} de anúncio${t.retorno != null ? `, retorno de ${R$(t.retorno)} pra cada R$ 1` : ''}` : 'sem anúncio no mês'],
    ['camera', 'Orgânico', o.total ? `${plural(o.total, 'post')}, ${n(o.alcance)} alcançados${o.contatos ? `, ${plural(o.contatos, 'contato')} vindos do Instagram/Facebook` : ''}` : o.social_ligado ? 'nenhum post no mês' : 'ainda não ligado'],
  ]
  // o retorno do anúncio: investido x vendido, em duas barras
  const retorno = t.gasto > 0 ? (() => {
    const mx = Math.max(t.gasto, t.receita, 1)
    return `<div class="retorno"><div class="ret-tx"><span>Cada R$ 1 em anúncio voltou</span><b class="num">${t.retorno != null ? esc(R$(t.retorno)) : '–'}</b></div><div class="ret-barras"><div><span>Investido</span><div class="ret-fundo"><i class="inv" style="width:${Math.max(2, Math.round(t.gasto / mx * 100))}%"></i></div><b class="num">${esc(R$(t.gasto))}</b></div><div><span>Vendido pelo anúncio</span><div class="ret-fundo"><i class="ven" style="width:${t.receita ? Math.max(2, Math.round(t.receita / mx * 100)) : 0}%"></i></div><b class="num">${esc(R$(t.receita))}</b></div></div></div>`
  })() : ''
  const proximos = c.proximo_mes.length ? `<ol class="passos">${c.proximo_mes.map((x, i) => `<li><span class="passo-n">${i + 1}</span><span>${esc(x)}</span></li>`).join('')}</ol>` : '<p>Nada novo pra ajustar: segue o que está funcionando.</p>'
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">
<title>Relatório do mês · Maia</title>
<style>
@font-face{font-family:'Manrope';font-weight:400 800;font-display:swap;src:url(/maia/fontes/manrope-latin.woff2) format('woff2')}
@font-face{font-family:'Bricolage Grotesque';font-weight:300 800;font-display:swap;src:url(/maia/fontes/bricolage-latin.woff2) format('woff2')}
:root{--marca:${marca};--marca2:${marca2};--barra2:${barra2};--bg:color-mix(in srgb,var(--marca) 3%,#f7f6f3);--surface:#fff;--surface-2:color-mix(in srgb,var(--marca) 5%,#f8f7f5);--tinta:color-mix(in srgb,var(--marca) 9%,#fff);--border:color-mix(in srgb,var(--marca) 10%,#e9e6e0);--border-2:color-mix(in srgb,var(--marca) 18%,#ddd8d0);--text:#17151f;--text-2:#3f3b47;--muted:#6c6875;--faint:#9a96a2;--green:#15803d;--green-bg:#dcf5e3;--amber:#a85a07;--amber-bg:#fdefcf;--red:#c02626;--red-bg:#fde7e7;--sombra:0 1px 2px rgba(23,18,42,.05),0 2px 8px rgba(23,18,42,.05);--raio:18px;color-scheme:light}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 'Manrope',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.wrap{max-width:1040px;margin:0 auto;padding:0 16px}
h1,h2,h3,.num{font-family:'Bricolage Grotesque','Manrope',sans-serif}
.num{font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.ico{flex:none;display:block}
/* topo */
.hero{position:relative;overflow:hidden;background:var(--marca);color:#fff;padding:22px 0 78px}
.hero::before{content:"";position:absolute;inset:0;background:radial-gradient(120% 90% at 100% 0%,rgba(255,255,255,.16),transparent 55%),radial-gradient(80% 80% at 0% 100%,rgba(0,0,0,.18),transparent 60%)}
.hero .wrap{position:relative}
.hero-linha{display:flex;align-items:center;gap:14px}
.hero .logo{flex:none;width:56px;height:56px;border-radius:16px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;box-shadow:0 4px 14px rgba(0,0,0,.18)}.hero .logo img{max-width:46px;max-height:46px;object-fit:contain}
.hero small{display:block;opacity:.8;font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:11.5px}
.hero .neg{font-weight:700;font-size:15px;opacity:.95}
.hero h1{font-size:clamp(34px,8.5vw,52px);line-height:1.02;margin:18px 0 6px;font-weight:800;letter-spacing:-.02em}
.hero .periodo{opacity:.82;font-size:14px;font-weight:600}
.tom{display:inline-flex;align-items:center;gap:7px;margin-top:14px;padding:6px 13px 6px 10px;border-radius:999px;font-weight:800;font-size:13px;background:#fff}
.tom::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
.tom.boas{color:var(--green)}.tom.olhar{color:var(--amber)}
/* resumo de 1 tela */
.resumo{position:relative;margin-top:-58px;background:var(--surface);border:1px solid var(--border);border-radius:22px;box-shadow:0 10px 30px rgba(23,18,42,.08);padding:16px}
.fala{display:flex;gap:12px;align-items:flex-start;padding:2px 2px 14px;border-bottom:1px solid var(--border)}
.fala img{flex:none;width:44px;height:44px;border-radius:50%;object-fit:cover;background:var(--tinta)}
.fala b{display:block;font-size:13px;color:var(--muted)}.fala p{margin:2px 0 0;font-size:15.5px;line-height:1.5;color:var(--text-2)}
.kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:14px}
.kpi{background:var(--surface-2);border:1px solid var(--border);border-radius:16px;padding:12px 13px 11px;min-width:0;display:flex;flex-direction:column}
.kpi-topo{display:flex;align-items:center;gap:7px;color:var(--muted);font-size:12.5px;font-weight:700;line-height:1.2}
.kpi-ico{flex:none;width:26px;height:26px;border-radius:8px;display:flex;align-items:center;justify-content:center;background:var(--tinta);color:var(--marca)}
.kpi b{display:block;font-size:27px;line-height:1.1;font-weight:700;margin-top:10px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kpi.forte{background:var(--marca);border-color:var(--marca);color:#fff}.kpi.forte .kpi-topo{color:rgba(255,255,255,.82)}.kpi.forte .kpi-ico{background:rgba(255,255,255,.16);color:#fff}.kpi.forte b{color:#fff}.kpi.forte small{color:rgba(255,255,255,.8)}
.kpi .vazio{color:var(--faint)}
.kpi-pe{margin-top:6px;min-height:18px}.kpi-pe small{display:block;font-size:12px;color:var(--muted);font-weight:600}
.delta{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:800;padding:2px 8px;border-radius:999px}.delta i{font-style:normal;font-weight:600;opacity:.8}
.delta.bom{background:var(--green-bg);color:var(--green)}.delta.ruim{background:var(--red-bg);color:var(--red)}.delta.neutro{background:#efedf2;color:var(--muted)}
.kpi.forte .delta{background:rgba(255,255,255,.18);color:#fff}
.retorno{margin-top:12px;border:1px solid var(--border);border-radius:16px;padding:12px 14px;display:grid;gap:10px}
.ret-tx{display:flex;align-items:baseline;justify-content:space-between;gap:12px}.ret-tx span{font-weight:700;color:var(--text-2);font-size:14px}.ret-tx b{font-size:24px;color:var(--marca)}
.ret-barras{display:grid;gap:7px}.ret-barras>div{display:grid;grid-template-columns:1fr auto;align-items:center;gap:4px 10px;font-size:12.5px;color:var(--muted);font-weight:600}.ret-barras .ret-fundo{grid-column:1/-1;grid-row:2}
.ret-barras b{font-size:13.5px;color:var(--text);text-align:right}
.ret-fundo{height:10px;border-radius:99px;background:#efedf2;overflow:hidden}.ret-fundo i{display:block;height:100%;border-radius:99px}.ret-fundo .inv{background:var(--faint)}.ret-fundo .ven{background:var(--green)}
/* seções */
main{display:grid;gap:14px;margin-top:14px}
.duas,.tres,.uma{display:grid;gap:14px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--raio);padding:16px;box-shadow:var(--sombra);min-width:0}
.card-cab{display:flex;align-items:center;gap:10px;margin:0 0 12px}
.card-ico{flex:none;width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:var(--tinta);color:var(--marca)}
.card-cab small{display:block;font-size:11.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.card h2{font-size:19px;line-height:1.2;margin:0;font-weight:700;letter-spacing:-.01em}
.card p{margin:0 0 10px}.card>:last-child{margin-bottom:0}
.destaque{background:linear-gradient(180deg,var(--tinta),var(--surface) 70%);border-color:var(--border-2)}
.passos{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.passos+.nota{margin-top:10px}.passos li{display:flex;gap:12px;align-items:flex-start;background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:12px 13px;font-weight:600;color:var(--text-2);line-height:1.45}
.passo-n{flex:none;width:26px;height:26px;border-radius:50%;background:var(--marca);color:#fff;display:flex;align-items:center;justify-content:center;font:800 13px 'Bricolage Grotesque',sans-serif}
.leitura{display:flex;gap:10px;align-items:flex-start;background:var(--surface-2);border-radius:14px;padding:11px 12px;margin:0 0 12px}
.leitura img{flex:none;width:28px;height:28px;border-radius:50%;object-fit:cover;background:var(--tinta)}.leitura p{margin:0;font-size:14px;color:var(--text-2);line-height:1.5}
.mini{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:0 0 12px}
.mini div{border:1px solid var(--border);border-radius:12px;padding:9px 11px;min-width:0}
.mini b{display:block;font-size:20px;line-height:1.15;font-weight:700;overflow-wrap:anywhere}.mini .vazio{color:var(--faint)}
.mini div:last-child:nth-child(odd){grid-column:1/-1}.mini span{display:block;font-size:12px;color:var(--muted);font-weight:600;line-height:1.3;margin-top:2px}
.rotulo{font-size:12px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);margin:14px 0 8px}
.contagem{list-style:none;margin:0 0 12px;padding:0;display:grid;gap:6px}
.contagem li{position:relative;display:flex;gap:10px;align-items:flex-start;justify-content:space-between;border:1px solid var(--border);border-radius:11px;padding:8px 11px;overflow:hidden;font-size:13.5px;line-height:1.4;color:var(--text-2)}
.contagem .barra-fundo{position:absolute;left:0;top:0;bottom:0;background:var(--tinta);z-index:0}
.contagem .tx,.contagem b{position:relative;z-index:1}.contagem .tx{min-width:0;overflow-wrap:anywhere}.contagem b{flex:none;font:700 15px 'Bricolage Grotesque',sans-serif;color:var(--marca)}
.vazio-tx{color:var(--muted);font-size:14px;background:var(--surface-2);border-radius:12px;padding:12px 14px}
/* gráficos */
.graficos{display:grid;gap:12px}
.graf{margin:0;border:1px solid var(--border);border-radius:14px;padding:12px 12px 6px}
.graf figcaption{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:13px;font-weight:700;color:var(--text-2)}.graf figcaption b{font-size:18px;color:var(--text)}
.graf svg{display:block;width:100%;height:auto;margin-top:4px;overflow:visible}
.graf .guia{stroke:var(--border);stroke-dasharray:3 4}.graf .eixo{stroke:var(--border-2)}.graf .zero{fill:var(--border-2)}
.graf .val{font:700 12.5px 'Manrope',sans-serif;fill:var(--text)}.graf .val.nada{fill:var(--faint);font-weight:600}.graf .rot{font:600 11.5px 'Manrope',sans-serif;fill:var(--muted)}
/* funil */
.funil{display:grid;gap:4px}
.funil-tx{display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-size:13.5px;font-weight:700;color:var(--text-2);margin-bottom:5px}.funil-tx b{font-size:20px;color:var(--text)}
.funil-fundo{height:14px;border-radius:99px;background:#efedf2;overflow:hidden}.funil-barra{height:100%;border-radius:99px;background:var(--marca)}
.funil-taxa{font-size:12px;font-weight:700;color:var(--muted);padding:6px 0 6px 12px;border-left:2px dashed var(--border-2);margin-left:6px}
/* campeões */
.campeoes{display:grid;gap:12px}
.campeao{border:1px solid var(--border);border-radius:16px;overflow:hidden;display:grid;grid-template-columns:112px 1fr}
.campeao img,.campeao video{display:block;width:100%;height:100%;min-height:140px;object-fit:cover;background:var(--tinta)}
.campeao .sem-midia{display:flex;align-items:center;justify-content:center;background:var(--tinta);color:var(--marca);min-height:140px}
.campeao .tx{padding:12px 14px;min-width:0}.campeao small{display:block;color:var(--marca);font-weight:800;font-size:11.5px;text-transform:uppercase;letter-spacing:.06em}
.campeao b{display:block;font-size:16px;line-height:1.3;margin:3px 0 5px}.campeao p{margin:0;color:var(--text-2);font-size:13.5px;line-height:1.45}
/* anúncios */
.ads{display:grid;gap:8px;margin:0 0 12px}
.ads-cab{display:none}
.ad{border:1px solid var(--border);border-radius:14px;padding:12px;display:flex;flex-wrap:wrap;gap:5px;align-items:center}
.ad-nome{flex:1 1 100%;margin-bottom:4px;display:flex;gap:10px;align-items:flex-start;min-width:0}.ad-nome>div{min-width:0;flex:1}
.ad-nome b{display:block;font-size:14.5px;line-height:1.35}.ad-nome small{display:block;color:var(--muted);font-size:12px;margin-top:1px}
.ad-pos{flex:none;width:26px;height:26px;border-radius:8px;background:var(--surface-2);color:var(--muted);font:800 13px 'Bricolage Grotesque',sans-serif;display:flex;align-items:center;justify-content:center}
.ad-thumb{flex:none;width:40px;height:50px;border-radius:8px;object-fit:cover}
.ad-verba{height:5px;border-radius:99px;background:#efedf2;margin-top:7px;overflow:hidden}.ad-verba i{display:block;height:100%;background:var(--barra2);border-radius:99px}
.ad-c{display:inline-flex;flex-direction:row-reverse;align-items:baseline;gap:4px;background:var(--surface-2);border-radius:8px;padding:3px 7px;min-width:0}.ad-c span{font-size:11.5px;font-weight:600;color:var(--muted);white-space:nowrap;text-transform:lowercase}.ad-c b{font-size:13.5px;font-weight:700;white-space:nowrap}.ad-c small{display:inline;margin-left:4px;font:600 11.5px 'Manrope',sans-serif;color:var(--green)}
.ad-selo{display:flex;margin-left:auto}
.selo{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;background:#efedf2;color:var(--muted);white-space:nowrap}.selo.bom{background:var(--green-bg);color:var(--green)}.selo.ruim{background:var(--red-bg);color:var(--red)}
.linha-tempo{list-style:none;margin:0 0 12px;padding:0;display:grid;gap:0}
.linha-tempo li{display:grid;grid-template-columns:52px 1fr;gap:10px;padding:8px 0;border-top:1px solid var(--border);font-size:13.5px;line-height:1.45;color:var(--text-2)}.linha-tempo li:first-child{border-top:0}
.linha-tempo time{font:700 12px 'Manrope',sans-serif;color:var(--marca);background:var(--tinta);border-radius:8px;text-align:center;padding:3px 0;align-self:start}
.nota{color:var(--muted);font-size:12.5px;line-height:1.45}
.posts{list-style:none;margin:0 0 12px;padding:0;display:grid;gap:6px}.posts li{display:flex;justify-content:space-between;gap:12px;border:1px solid var(--border);border-radius:11px;padding:8px 11px;font-size:13.5px}.posts li span{color:var(--text-2);min-width:0}.posts li b{flex:none;font-weight:700;color:var(--text)}
.fun{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}
.fun div{border:1px solid var(--border);border-radius:14px;padding:12px 13px;font-size:14px;color:var(--text-2);line-height:1.45}
.fun b{display:flex;align-items:center;gap:7px;color:var(--marca);font-size:12px;text-transform:uppercase;letter-spacing:.05em;margin-bottom:5px}
.cenas{display:grid;gap:10px;margin:0 0 10px}
.cena{border:1px solid var(--border);border-radius:14px;padding:12px 14px}.cena small{display:block;font-size:12px;font-weight:800;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.cena b{display:block;font-size:22px;line-height:1.2;margin:4px 0}.cena b em{font-style:normal;font-size:15px;color:var(--text-2);font-weight:700}.cena span{display:block;color:var(--muted);font-size:13px;line-height:1.45}
footer{margin:20px 0 40px;display:flex;gap:12px;align-items:center;color:var(--muted);font-size:12.5px;line-height:1.5}
footer img{flex:none;width:40px;height:40px;border-radius:50%;object-fit:cover}
footer b{color:var(--text)}
.voltar{display:inline-flex;align-items:center;gap:6px;margin-top:4px;color:var(--marca);font-weight:800;text-decoration:none}
@media (min-width:720px){
  .hero{padding:30px 0 92px}.hero .logo{width:68px;height:68px}.hero .logo img{max-width:56px;max-height:56px}
  .resumo{padding:20px 22px}.fala p{font-size:16.5px}
  .kpis{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.kpi{padding:14px 16px}.kpi b{font-size:32px}
  .duas{grid-template-columns:repeat(2,minmax(0,1fr))}.tres{grid-template-columns:repeat(3,minmax(0,1fr))}.contagem.larga{grid-template-columns:repeat(2,minmax(0,1fr))}
  .graficos{grid-template-columns:repeat(3,minmax(0,1fr))}
  .card{padding:20px}
  .mini{grid-template-columns:repeat(var(--n),minmax(0,1fr))}.mini div:last-child:nth-child(odd){grid-column:auto}
  .cenas{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ad{display:grid;gap:10px}.ad-nome{margin:0}.ad-c{display:block;background:none;padding:0}.ad-c span{text-transform:none}.ad-c b{font-size:15px}.ad-c small{display:block;margin:0}.ad-selo{margin:0}
  .ads-cab,.ad{grid-template-columns:minmax(0,3.2fr) repeat(5,minmax(0,1fr)) 118px;align-items:center}
  .ads-cab{display:grid;gap:10px;padding:0 12px;font-size:11px;font-weight:800;color:var(--muted);text-transform:uppercase;letter-spacing:.03em}
  .ad-nome{grid-column:auto}.ad-c span{display:none}.ad-selo{align-items:center;justify-content:flex-end}
}
@media print{
  @page{margin:12mm}
  body{background:#fff;font-size:12.5px}.wrap{max-width:none;padding:0}
  .hero{-webkit-print-color-adjust:exact;print-color-adjust:exact;padding:18px 16px 70px;border-radius:14px}
  .kpi.forte,.passo-n,.funil-barra,.ret-fundo i,.graf rect,.tom,.contagem .barra-fundo,.ad-verba i{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .card,.resumo{box-shadow:none;break-inside:avoid}.ad,.cena,.graf,.campeao{break-inside:avoid}
  .voltar,video{display:none}
}
</style></head><body>
<div class="hero"><div class="wrap">
<div class="hero-linha">${im.logo ? `<div class="logo"><img src="${esc(im.logo)}" alt="Logo do ${esc(d.negocio)}"></div>` : ''}<div><small>Relatório do mês</small><div class="neg">${esc(d.negocio)}</div></div></div>
<h1>${esc(mesNome)}</h1><div class="periodo">De ${esc(brDia(d.de))} a ${esc(brDia(d.ate))}${d.dono ? ` · pra ${esc(d.dono)}` : ''}</div>
<span class="tom ${tom}">${tom === 'boas' ? 'Boas notícias' : 'Precisamos olhar juntos'}</span>
</div></div>
<div class="wrap">
<section class="resumo" aria-label="Resumo do mês">
<div class="fala"><img src="/maia/img/maia-avatar.webp" alt="Maia"><div><b>Maia, o teu time de marketing</b><p>${esc(c.resumo)}</p></div></div>
<div class="kpis">
${kpi('dinheiro', 'Investido em anúncio', t.gasto > 0 ? R$(t.gasto) : '–', delta(t.gasto, ant?.gasto, true) || (t.dias_com_gasto ? sub(`${plural(t.dias_com_gasto, 'dia', 'dias')} com anúncio`) : ''))}
${kpi('sobe', 'Faturamento', w.receita ? R$(w.receita) : 'R$ 0', delta(w.receita, ant?.receita) || sub('vendas pelo WhatsApp'), true)}
${kpi('conversa', 'Conversas no WhatsApp', n(w.conversas), delta(w.conversas, ant?.conversas) || sub(`${n(w.contatos_novos)} ${w.contatos_novos === 1 ? 'contato novo' : 'contatos novos'}`))}
${kpi('sacola', 'Vendas', n(w.ganhos), delta(w.ganhos, ant?.vendas) || (w.perdas ? sub(plural(w.perdas, 'perda')) : ''))}
${kpi('etiqueta', 'Custo por conversa', t.custo_conversa != null ? R$(t.custo_conversa) : '–', sub(t.conversas ? `${plural(t.conversas, 'conversa')} pelo anúncio` : 'sem conversa de anúncio'))}
${kpi('alvo', 'Custo por venda', custoVenda != null ? R$(custoVenda) : '–', sub(t.vendas ? `${plural(t.vendas, 'venda')} de anúncio` : 'nenhuma venda de anúncio'))}
</div>
${retorno}
</section>
<main>
${card('Próximos passos', proximos + (c.por_ia ? nota('Conclusões escritas pela Maia em cima dos números do sistema, conferidas pela equipe.') : nota('Os números são do sistema; a equipe conferiu antes de chegar pra ti.')), { cls: 'destaque', icone: 'seta', olho: 'Pro mês que vem' })}
${(d.semanas || []).length ? card('Semana a semana', temSemana ? `<div class="graficos">${grafico('Conversas', 'conversas', v => n(v), marca)}${grafico('Vendas', 'vendas', v => n(v), 'var(--green)')}${grafico('Investido', 'investido', v => v ? R$(v) : '0', barra2)}</div>` : '<p class="vazio-tx">Sem conversa, venda ou anúncio nas semanas deste mês.</p>', { icone: 'grafico', olho: 'Como o mês andou' }) : ''}
${funil || ca || cp ? `<div class="${funil && (ca || cp) ? 'duas' : 'uma'}">${funil ? card('Do anúncio até a venda', funil + nota(`"${d.sec.nome}" é a etapa antes da compra${d.sec.padrao ? ' (a padrão, até a implantação definir a do teu negócio)' : ''}.`), { icone: 'alvo', olho: 'Funil do anúncio' }) : ''}
${ca || cp ? card('Os campeões do mês', `<div class="campeoes">${ca ? `<div class="campeao">${midia(im.anuncio || null, 'O anúncio campeão') || `<div class="sem-midia">${ico('megafone', 28)}</div>`}<div class="tx"><small>Anúncio campeão</small><b>${esc(ca.nome)}</b><p>${esc(ca.motivo)}</p></div></div>` : ''}${cp ? `<div class="campeao">${midia(im.post || null, 'A postagem campeã') || `<div class="sem-midia">${ico('camera', 28)}</div>`}<div class="tx"><small>Postagem campeã</small><b>${esc(ddmm(cp.dia))} · ${esc(cp.tipo)}${cp.tema ? ' sobre ' + esc(cp.tema) : ''}</b><p>${n(cp.alcance)} pessoas alcançadas${cp.views ? `, ${n(cp.views)} visualizações` : ''}, ${cp.interacoes} interações. "${esc(cp.legenda.slice(0, 80))}${cp.legenda.length > 80 ? '…' : ''}"</p></div></div>` : ''}</div>`, { icone: 'sobe', olho: 'O que mais deu certo' }) : ''}</div>` : ''}
${card('Campanhas e anúncios', `${leitura(c.trafego)}${mini([[t.gasto > 0 ? R$(t.gasto) : '–', 'gasto'], [n(t.conversas), 'conversas'], [t.custo_conversa != null ? R$(t.custo_conversa) : '–', 'por conversa'], [t.secundaria != null ? n(t.secundaria) : '–', d.sec.nome], [n(t.vendas), 'vendas de anúncio']])}
${ordem.length ? `<div class="rotulo">Anúncios, do melhor pro pior</div><div class="ads"><div class="ads-cab"><span>Anúncio</span><span>Gasto</span><span>Contatos</span><span>Por conversa</span><span>${esc(d.sec.nome)}</span><span>Vendas</span><span></span></div>${ordem.map(linhaAd).join('')}</div>` : ''}
${t.mexidas.length ? `<div class="rotulo">O que mudou no mês</div><ul class="linha-tempo">${t.mexidas.map(m => `<li><time>${esc(ddmm(m.dia))}</time><span>${esc(m.texto)}</span></li>`).join('')}</ul>` : ''}
${d.sec.padrao ? nota(`"Qualificado" = chegou em "${d.sec.nome}" ou comprou. Essa é a etapa padrão até a implantação definir a do teu negócio.`) : nota(`"Qualificado" = chegou em "${d.sec.nome}" ou comprou.`)}${t.anuncios.some(a => a.gasto == null) ? nota('Gasto e custo por anúncio aparecem quando a Meta manda os números por anúncio; o total do mês é sempre o da conta.') : ''}`, { icone: 'megafone', olho: 'Tráfego' })}
<div class="duas">
${card('Conversas do WhatsApp', `${mini([[n(w.conversas), 'conversas'], [n(w.ganhos), 'ganhos'], [n(w.perdas), 'perdas'], [n(w.contatos_novos), 'contatos novos']])}
${w.motivos.length ? `<div class="rotulo">Por que perdemos</div>${contagem(w.motivos)}` : '<p class="vazio-tx">Nenhuma perda marcada no mês.</p>'}`, { icone: 'conversa', olho: 'Atendimento' })}
${card('Onde o time pode melhorar', `${leitura(c.time)}${mini([[w.time.tempo_medio_min != null ? tempoTxt(w.time.tempo_medio_min) : '–', 'pra responder'], [n(w.time.paradas), 'pararam com o time'], [n(w.time.vendas_depois), 'vendas depois']])}`, { icone: 'relogio', olho: 'Time' })}
</div>
${card('Onde a IA precisou de ajuda', `${leitura(c.atendimento)}${mini([[n(w.passadas), 'passadas pro time'], [n(w.reclamacoes), 'reclamações']])}
${w.passadas_motivos.length ? `<div class="rotulo">Por que passou pro time</div>${contagem(w.passadas_motivos, true)}` : ''}`, { icone: 'mao', olho: 'Maia + time' })}
${card('Orgânico (Instagram e Facebook)', o.total ? `${leitura(c.organico)}${mini([[n(o.total), 'posts'], [n(o.alcance), 'alcance'], [n(o.contatos), 'contatos vindos dele']])}
${melhorPost ? `<p><b>Melhor conteúdo:</b> ${esc(ddmm(melhorPost.dia))}, ${esc(melhorPost.tipo)}${melhorPost.tema ? ` sobre ${esc(melhorPost.tema)}` : ''}: ${n(melhorPost.alcance)} alcançados, ${melhorPost.interacoes} interações. <span class="nota">"${esc(melhorPost.legenda.slice(0, 90))}${melhorPost.legenda.length > 90 ? '…' : ''}"</span></p>` : ''}
<ul class="posts">${o.posts.map(x => `<li><span>${esc(ddmm(x.dia))} · ${esc(x.tipo)}${x.tema ? ' · ' + esc(x.tema) : ''}</span><b>${n(x.alcance)} alcance · ${x.interacoes} interações</b></li>`).join('')}</ul>` : leitura(c.organico), { icone: 'camera', olho: 'Instagram' })}
${card('Cada função da Maia', `<div class="fun">${funcoes.map(([i, f, x]) => `<div><b>${ico(i, 15)}${esc(f)}</b>${esc(x)}</div>`).join('')}</div>`, { icone: 'pessoas', olho: 'O que a Maia fez' })}
${card('Projeção', p.cenarios.length ? `<div class="cenas">${p.cenarios.map(x => `<div class="cena"><small>${esc(x.titulo)}</small><b class="num">~${x.conversas} <em>conversas</em>${x.vendas != null ? ` · ~${String(x.vendas).replace('.', ',')} <em>vendas</em>` : ''}</b>${x.receita != null ? `<b class="num" style="font-size:16px">~${esc(R$(x.receita))}</b>` : ''}<span>${esc(x.conta)}</span></div>`).join('')}</div>` + nota(p.aviso) : `<p>${esc(p.aviso)}</p>`, { icone: 'grafico', olho: 'Se seguir assim' })}
</main>
<footer><img src="/maia/img/maia-avatar.webp" alt=""><div><b>Dúvida? Me chama no WhatsApp.</b><br>Período: ${esc(brDia(d.de))} a ${esc(brDia(d.ate))}. Gerado em ${esc((op.gerado_em || '').slice(0, 10).split('-').reverse().join('/'))}.${op.painel ? `<br><a class="voltar" href="${esc(op.painel)}">Abrir o painel ${ico('seta', 14)}</a>` : ''}</div></footer>
</div></body></html>`
}
