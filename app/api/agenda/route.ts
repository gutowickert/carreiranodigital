import { NextResponse } from 'next/server'
import { soOQueCrio, eventoQueEuCriei, ligacaoQueAgendei, abasDeOlhar } from '@/lib/agenda-so-meus'
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { orgDaRequest } from '@/lib/org'
import { quemEuVejo } from '@/lib/quem-eu-vejo'
import { balaoDe, horizonteISO } from '@/lib/agenda-balao'
import { sincronizarAulas } from '@/lib/aulas-na-agenda'
import { ROTEIROS, situacaoMarco, regiaoDoLocal, type Produto } from '@/lib/entrega'
import { acompanhada, lerObs, esperando } from '@/lib/acompanhamento'
import { chamadaPermitida } from '@/lib/exigir-login'

export const maxDuration = 60

// A AGENDA — quatro fontes num lugar só, com a hierarquia valendo.
//
// POR QUE ISTO É UMA ROTA DE SERVIDOR E NÃO CONSULTA DIRETA DA TELA
// `agenda_eventos` tem regra de linha no banco (16-hierarquia-e-agenda.sql): o subordinado não lê
// o compromisso privado do chefe nem se pedir direto pra API. Mas `tarefas` e `tarefas_lead` são
// antigas e continuam abertas pra empresa inteira. Se a hierarquia fosse aplicada só na tela, seria
// enfeite: a chave pública vai no navegador e qualquer um leria tudo por fora. Então a junção
// acontece aqui, onde dá pra conferir QUEM está pedindo antes de responder.
//
// O RETRATO DA ESCOLA EM 09/09/2026, que define o desenho:
//   • 1196 leads, ZERO com vendedor_id        → tarefa de lead não tem dono
//   • 90 tarefas de turma, todas vencidas     → dono é o SETOR, não a pessoa
//   • 10 eventos de agenda, todos com dono    → só esses são "de alguém"
// Ou seja: quase todo o trabalho real hoje não tem dono. Uma agenda que só mostrasse "o que é meu"
// abriria vazia pra quase todo mundo. Por isso item sem dono é do GRUPO e aparece pra todos — é o
// mural de onde se pega trabalho, e é o coração da tela.
//
// A QUARTA FONTE: os marcos de ENTREGA (projeto_marcos, módulo de Entregas). Entram só pra LEITURA:
// quem conclui, combina e remarca é a ficha da entrega, porque lá vale a regra de ouro — encontro
// não fecha sem marcar o próximo com o cliente. Um botão de concluir aqui pularia essa regra.
//
// E entra só o que é COMPROMISSO: natureza 'encontro' (a sessão, os encontros, o treino), ou
// qualquer marco que alguém tenha combinado data de propósito. Os de natureza 'interno' (trabalho
// da escola: "Primeira semana no grupo", "Tráfego mês 1") e 'marco' (status do projeto: "CRM no
// ar") são acompanhados na ficha da entrega — na agenda viravam ruído, escondendo a reunião de
// verdade no meio de aviso que ninguém marca nem cumpre em hora.

type Item = {
  id: string
  fonte: 'agenda' | 'turma' | 'lead' | 'entrega'
  // 30/11/2026: só pra quem vê "só o que crio" (o Rick): o item vai pra aba "Meus" dele. O resto aparece nas abas de olhar o time.
  meu?: boolean
  titulo: string
  subtitulo?: string | null
  inicio: string
  fim?: string | null
  diaTodo: boolean
  tipo?: string | null
  donoId: string | null
  publico: boolean
  concluido: boolean
  leadId?: string | null
  turmaId?: string | null
  setor?: string | null
  prioridade?: string | null
  ajudaDe?: string | null
  ajudaNota?: string | null
  participantes?: string[]
  // só entrega
  projetoId?: string | null
  estado?: string | null
  situacao?: string | null
  cor?: string | null
  local?: string | null
  regiao?: 'lajeado' | 'poa' | null
  reconfirmada?: boolean
  respostaCliente?: string | null
}

export async function GET(req: Request) {
  if (!(await chamadaPermitida(req))) return NextResponse.json({ ok: false, error: 'faça login' }, { status: 401 })
  const auth = req.headers.get('authorization')
  const org = await orgDaRequest(auth)

  // Sem sessão válida não devolvo nada. Uma agenda que responde a quem não se identificou é um
  // vazamento. A regra de quem enxerga quem mora em lib/quem-eu-vejo.ts — a mesma que a agenda de
  // entregas usa, pra as duas não divergirem.
  const quem = await quemEuVejo(auth, org)
  if (!quem) return NextResponse.json({ erro: 'sem sessao' }, { status: 401 })
  const { eu, souDono, abaixo, visiveis, pessoas } = quem

  // as aulas de ANL e Formação entram sozinhas na agenda de quem vai dar (lib/aulas-na-agenda)
  await sincronizarAulas(org)

  // A FILA DE CORES: a empresa inteira, por ordem de entrada. A cor de cada pessoa sai da posição
  // dela aqui, então é a mesma pra todo mundo que abre a agenda e não muda quando alguém novo
  // entra — o novo só pode entrar no fim da fila.
  const filaDeCores = (pessoas || []).filter(p => p.ativo)
    .sort((a, b) => String(a.criado_em || '').localeCompare(String(b.criado_em || '')) || a.id.localeCompare(b.id))
    .map(p => p.id)

  // Não existe corte pra trás: nada aberto é velho demais pra sumir da vista. O limite pra frente é
  // o mesmo do balão (lib/agenda-balao.ts) — se o balão contasse algo que a tela não mostra, a
  // pessoa não teria como apagar.
  const url = new URL(req.url)
  const ate = url.searchParams.get('ate') || horizonteISO()

  const [evs, tars, tlds, balao, marcos] = await Promise.all([
    // Só o que está EM ABERTO, e sem corte pra trás: um compromisso de junho que ninguém concluiu
    // continua sendo notícia hoje. (A escola tem 10 assim, de junho e julho — some todos se o
    // período começar em -30 dias.)
    // ⚠️ `participantes` vem do 21-participantes-na-agenda.sql. Sem a coluna no banco, esta
    // consulta inteira falha e a agenda perde TODOS os compromissos — não só os com participante.
    sb.from('agenda_eventos')
      .select('id,titulo,descricao,tipo,inicio,fim,dia_todo,publico,concluido,usuario_id,lead_id,ajuda_de,ajuda_nota,participantes,criado_por')
      .eq('org_id', org).eq('concluido', false).lte('inicio', ate).order('inicio').limit(1000),
    // Vencida é notícia mais importante que futura, então tarefa aberta entra inteira, sem recorte
    // de período. São 90 hoje; se um dia virarem milhares, aí sim entra paginação.
    sb.from('tarefas')
      .select('id,titulo,descricao,tipo,setor,data_prazo,prioridade,status,usuario_id,responsavel_id,turma_id,observacoes')
      .eq('org_id', org).eq('status', 'pendente').order('data_prazo').limit(1000),
    sb.from('tarefas_lead')
      .select('id,titulo,tipo,data_vencimento,lead_id,vendedor_id,leads(nome,etapa)')
      .eq('org_id', org).eq('concluida', false).eq('cancelada', false).order('data_vencimento').limit(1000),
    // O que acende o balão pra mim — a mesma regra do número no menu (lib/agenda-balao.ts), pra o
    // ponto vermelho na tela e o número do menu nunca discordarem.
    balaoDe(org, eu.id),
    // Marcos de entrega em aberto. A data combinada sempre acompanha a prevista (a ficha grava as
    // duas juntas), então o corte pra frente pela prevista não perde nada.
    sb.from('projeto_marcos')
      .select('id,projeto_id,titulo,natureza,estado,data_prevista,data_combinada,duracao_min,responsavel_id,local,reconfirmacao_enviada_em,reconfirmacao_resposta')
      .eq('org_id', org).not('estado', 'in', '(concluido,cancelado)').lte('data_prevista', ate.slice(0, 10))
      // só compromisso: encontro com o cliente, ou marco que alguém combinou data de propósito
      .or('natureza.eq.encontro,data_combinada.not.is.null')
      .order('data_prevista').limit(1000),
  ])

  const podeVer = (dono: string | null, publico: boolean, ajudaDe?: string | null, participantes?: string[] | null) =>
    !dono                       // sem dono = do grupo, todo mundo vê
    || publico                  // o chefe abriu de propósito
    || visiveis.has(dono)       // meu, ou de quem responde a mim
    || ajudaDe === eu.id        // me chamaram pra ajudar neste
    || (participantes || []).includes(eu.id)   // me chamaram pra reunião

  // 30/11/2026: quem está em 'agenda.so_o_que_crio' (o Rick) tem no "Meus" só o que criou e as ligações que a Maia marcou pra ele.
  // O resto vem marcado meu: false, pras abas de olhar o time ('agenda.olhar': Guto, Deu Venda, Maia e implantação).
  const soMeus = await soOQueCrio(org, eu.id)

  const itens: Item[] = []

  for (const e of evs.data || []) {
    if (!podeVer(e.usuario_id, !!e.publico, e.ajuda_de, e.participantes)) continue
    itens.push({
      ...(soMeus ? { meu: eventoQueEuCriei(e, eu.id) } : {}),
      id: e.id, fonte: 'agenda', titulo: e.titulo, subtitulo: e.descricao,
      inicio: e.inicio, fim: e.fim, diaTodo: !!e.dia_todo, tipo: e.tipo,
      donoId: e.usuario_id, publico: !!e.publico, concluido: !!e.concluido,
      leadId: e.lead_id, ajudaDe: e.ajuda_de, ajudaNota: e.ajuda_nota,
      participantes: e.participantes || [],
    })
  }

  for (const t of tars.data || []) {
    const dono = t.usuario_id || t.responsavel_id || null
    if (!podeVer(dono, false)) continue
    if (!t.data_prazo) continue
    // entregue e esperando um chefe aprovar: da parte do dono está feita (lib/acompanhamento.ts)
    if (acompanhada(t) && esperando(lerObs(t.observacoes))) continue
    itens.push({
      ...(soMeus ? { meu: false } : {}),
      id: t.id, fonte: 'turma', titulo: t.titulo, subtitulo: t.descricao,
      inicio: t.data_prazo, fim: null, diaTodo: true, tipo: t.tipo,
      donoId: dono, publico: false, concluido: false,
      turmaId: t.turma_id, setor: t.setor, prioridade: t.prioridade,
    })
  }

  for (const t of (tlds.data || []) as any[]) {
    if (!podeVer(t.vendedor_id, false)) continue
    if (!t.data_vencimento) continue
    itens.push({
      ...(soMeus ? { meu: ligacaoQueAgendei(t, eu.id) } : {}),
      id: t.id, fonte: 'lead', titulo: t.titulo || t.tipo,
      subtitulo: t.leads?.nome ? `${t.leads.nome}${t.leads.etapa ? ' · ' + t.leads.etapa : ''}` : null,
      inicio: t.data_vencimento, fim: null, diaTodo: true, tipo: t.tipo,
      donoId: t.vendedor_id, publico: false, concluido: false,
      leadId: t.lead_id,
    })
  }

  // ENTREGAS. O cliente e o roteiro vêm do projeto; projeto encerrado ou cancelado não entra.
  // Dono do marco é o responsável dele, e na falta, o do projeto — sem nenhum dos dois, é do grupo.
  const listaMarcos = (marcos.data || []) as any[]
  if (listaMarcos.length) {
    const ids = [...new Set(listaMarcos.map(m => m.projeto_id))]
    const { data: projetos } = await sb.from('projetos')
      .select('id,cliente,produto,status,responsavel_id,participantes').in('id', ids)
    const porId = new Map((projetos || []).map((p: any) => [p.id, p]))
    for (const m of listaMarcos) {
      const p: any = porId.get(m.projeto_id)
      if (!p || p.status === 'cancelado' || p.status === 'concluido') continue
      const dono = m.responsavel_id || p.responsavel_id || null
      // quem também responde pelo projeto (projetos.participantes) entra como participante de
      // cada marco — pra ele, o marco conta como "meu", igual reunião em que foi chamado
      const juntos = ((p.participantes || []) as string[]).filter(id => id !== dono)
      if (!podeVer(dono, false, null, juntos)) continue
      const quando = m.data_combinada || m.data_prevista
      if (!quando) continue
      const r = ROTEIROS[p.produto as Produto]
      const fimCombinado = m.data_combinada && m.duracao_min
        ? new Date(new Date(m.data_combinada).getTime() + m.duracao_min * 60000).toISOString() : null
      itens.push({
        ...(soMeus ? { meu: false } : {}),
        id: m.id, fonte: 'entrega', titulo: `${p.cliente} — ${m.titulo}`,
        subtitulo: r?.nome || p.produto,
        // Previsto = o roteiro calculou, ninguém combinou: vai como dia inteiro, sem hora — é
        // sombra na agenda, não reunião marcada.
        inicio: quando, fim: fimCombinado, diaTodo: !m.data_combinada, tipo: m.natureza,
        donoId: dono, publico: false, concluido: false,
        projetoId: m.projeto_id, estado: m.estado, situacao: situacaoMarco(m), cor: r?.cor || null,
        // ONDE É O ENCONTRO: é o que responde "esse dia já está comprometido?" sem abrir nada.
        // Dois atendimentos no mesmo dia só cabem na MESMA região — o deslocamento come o resto.
        local: m.local || null, regiao: regiaoDoLocal(m.local),
        // o que a IA já perguntou pro cliente, pra tela não pedir o que já foi feito
        reconfirmada: !!m.reconfirmacao_enviada_em, respostaCliente: m.reconfirmacao_resposta || null,
        participantes: juntos,
      })
    }
  }

  itens.sort((a, b) => a.inicio.localeCompare(b.inicio))

  // AS ABAS POR ÁREA vêm do banco (configuracoes 'agenda.abas', db/agenda-abas.sql): nome, quem está
  // nela e quais fontes SEM DONO entram. Quem está em cada área muda com o time — não é código.
  // Sem a configuração, a tela fica só com "Meus" e "Time".
  let abas: { chave: string; nome: string; membros: string[]; fontes: string[] }[] = []
  try {
    const { data: cfg } = await sb.from('configuracoes').select('valor').eq('org_id', org).eq('chave', 'agenda.abas').maybeSingle()
    const lista = JSON.parse(cfg?.valor || '[]')
    if (Array.isArray(lista)) {
      abas = lista
        .filter((a: any) => a && typeof a.chave === 'string' && typeof a.nome === 'string')
        .map((a: any) => ({
          chave: a.chave, nome: a.nome,
          membros: Array.isArray(a.membros) ? a.membros.filter((x: any) => typeof x === 'string') : [],
          fontes: Array.isArray(a.fontes) ? a.fontes.filter((x: any) => typeof x === 'string') : [],
        }))
    }
  } catch { /* configuração mal escrita = sem abas de área, e a agenda continua abrindo */ }

  return NextResponse.json({
    abas: soMeus ? await abasDeOlhar(org) : abas,
    soMeus,
    eu: { id: eu.id, nome: eu.nome, papel: eu.papel, setor: eu.setor, souDono },
    // Só devolvo o nome de quem eu posso enxergar — a lista de pessoas da tela não pode virar um
    // atalho pra descobrir a estrutura que a agenda esconde. O `ativo` vai junto porque o nome de
    // quem saiu ainda é preciso pra rotular item antigo, mas não pode aparecer pra ser escolhido.
    // `ordem` é a POSIÇÃO NA FILA DE CORES, e ela é calculada AQUI, sobre a empresa inteira, de
    // propósito. Se o cliente calculasse a fila com a lista que recebe, a fila mudaria conforme
    // quem está olhando — quem enxerga menos gente veria as mesmas cores em pessoas diferentes, e
    // dois colegas falando "o verde" estariam falando de gente diferente. A cor é do time, não de
    // quem abriu a tela.
    //
    // Quem saiu não entra na fila: cor é recurso escasso (são 8), e guardar uma pra quem não
    // trabalha mais aqui faria a 9ª pessoa repetir a cor da 1ª.
    pessoas: pessoas.filter(p => visiveis.has(p.id)).map(p => ({
      id: p.id, nome: p.nome, papel: p.papel, setor: p.setor, ativo: p.ativo,
      ordem: filaDeCores.indexOf(p.id) >= 0 ? filaDeCores.indexOf(p.id) : undefined,
    })),
    // QUEM DÁ PRA CHAMAR (27/10/2026). A lista acima é quem EU ENXERGO, pela hierarquia — e o
    // Mateus, que não tem ninguém abaixo dele, abria "Quem participa" vazio: não conseguia chamar
    // ninguém pra reunião nem pra tarefa. Chamar é diferente de enxergar: aqui vai só nome e id de
    // quem está ativo na empresa, sem papel, setor nem quem responde a quem — a estrutura que a
    // agenda esconde continua escondida, e o que cada um VÊ segue a regra de sempre. Quem é chamado
    // passa a ver aquele compromisso (participantes), e só ele.
    convidaveis: pessoas.filter(p => p.ativo !== false).map(p => ({ id: p.id, nome: p.nome })),
    tenhoTime: !soMeus && (abaixo.size > 0 || souDono),
    itens,
    balao: balao.chaves,
    balaoPronto: balao.pronto,
  })
}
