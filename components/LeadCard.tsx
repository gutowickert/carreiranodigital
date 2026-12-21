'use client'

// Card COMPLETO do lead — FONTE ÚNICA. Este arquivo é o card usado em TODAS as telas:
//  - CRM (app/dashboard/crm/page.tsx) importa { ModalLead } daqui;
//  - Atender e Fila de Ligações usam o LeadCardModal (default) daqui, que abre o card por cima da tela.
// ModalLead/ResumoIA/ChatLead/ModalGanhoVincular vivem SÓ aqui. Mexeu no card = muda em todas as telas.
import { useEffect, useMemo, useState, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { fetchAuth } from '@/lib/api'
import { iniciarGravacaoOpus, type GravadorOpus } from '@/lib/audio'
import { aCada } from '@/lib/a-cada'
import { lerMensagens } from '@/lib/mensagens-leves'
import BotaoChamada from '@/components/BotaoChamada'
import MarcarComTime from '@/components/MarcarComTime'
import ItemLigacao from '@/components/ItemLigacao'
import { X, Phone, MessageCircle, Circle, CircleDot, Paperclip, Sparkles, FileText, RotateCcw, ArrowRight, Check, Link2, Mic } from 'lucide-react'
import { hojeBR } from '@/lib/periodos'

type Lead = {
  id: string
  nome: string
  whatsapp: string
  email: string
  origem: string
  codigo_turma: string
  turma_id: string
  vendedor_id: string
  etapa: string
  motivo_perda_id: string
  motivo_ganho: string
  mensagem_inicial: string
  valor_venda: number
  observacoes: string
  criado_em: string
  prazo_prometido: string
  fbclid: string
  negocio: string
  tamanho_equipe: string
  investimento_marketing: string
  gera_leads_digital: string
  maior_problema: string
  utm_source: string
  utm_medium: string
  utm_campaign: string
  utm_content: string
  turmas?: { id: string; codigo: string; produtos: { nome: string }; cidades: { nome: string } }
  temTarefaAtrasada?: boolean
  nao_lida?: boolean
}

type Turma = { id: string; codigo: string; data_inicio: string; preco_venda: number; produtos: { nome: string }; cidades: { nome: string } }
type Vendedor = { id: string; nome: string }
type MotivoPerda = { id: string; nome: string }
type MatriculaDisponivel = { id: string; aluno_id: string; valor_pago: number; data_compra: string; aluno_nome?: string; aluno_cpf?: string }

const ETAPAS = [
  { id: 'aguardando_atendimento', label: 'Ligação', cor: 'var(--text-muted)', bg: 'var(--surface-2)' },
  { id: 'atendimento_inicial', label: 'Atendimento inicial', cor: 'var(--blue)', bg: 'var(--blue-bg)' },
  { id: 'lote_preco_ok', label: 'Lote e preço ok', cor: 'var(--green)', bg: 'var(--green-bg)' },
  { id: 'oferecer_bolsa', label: 'Oferecer bolsa', cor: 'var(--accent-soft)', bg: 'var(--accent-bg)' },
  { id: 'aguardando_pagamento', label: 'Aguardando pagamento', cor: 'var(--blue)', bg: 'var(--blue-bg)' },
  { id: 'ligacao_boa', label: 'Ligação Boa', cor: 'var(--amber)', bg: 'var(--amber-bg)' },
  { id: 'agendado', label: 'Agendado', cor: 'var(--blue)', bg: 'var(--blue-bg)' },
  { id: 'proxima_turma', label: 'Próxima turma', cor: 'var(--accent-soft)', bg: 'var(--accent-bg)' },
  { id: 'ganho', label: 'Ganho', cor: 'var(--green-strong)', bg: 'var(--green-bg)' },
  { id: 'perda', label: 'Perda', cor: 'var(--red)', bg: 'var(--red-bg)' },
]

const PRAZO_CICLO = 6
const inp = { backgroundColor: 'var(--glass-field)', border: '1px solid var(--border-strong)', borderRadius: 'var(--r)', padding: '9px 12px', fontSize: '14px', color: 'var(--text)', outline: 'none', width: '100%' } as React.CSSProperties
const btnPrimary = { background: 'var(--grad)', color: 'var(--on-accent)', border: 'none', borderRadius: 'var(--r)', padding: '9px 16px', fontSize: '13.5px', fontWeight: 700, cursor: 'pointer' } as React.CSSProperties
const btnSecondary = { backgroundColor: 'var(--glass-field)', color: 'var(--text-2)', border: '1px solid var(--border-strong)', borderRadius: 'var(--r)', padding: '9px 16px', fontSize: '13.5px', fontWeight: 600, cursor: 'pointer' } as React.CSSProperties

function diaDoCiclo(criadoEm: string): number {
  const inicio = new Date(criadoEm)
  const agora = new Date()
  const diffMs = agora.getTime() - inicio.getTime()
  return Math.floor(diffMs / (1000 * 60 * 60 * 24))
}

// ————————————————————————————————————————————————————————————————
// WRAPPER: carrega os próprios dados (lead, turmas, vendedores, motivos, etapas, perfil),
// implementa as mesmas mutações do CRM e abre o ModalLead por cima da tela atual.
// ————————————————————————————————————————————————————————————————
export default function LeadCardModal({ leadId, onClose }: { leadId: string; onClose: () => void }) {
  const [lead, setLead] = useState<Lead | null>(null)
  const [turmas, setTurmas] = useState<Turma[]>([])
  const [vendedores, setVendedores] = useState<Vendedor[]>([])
  const [motivosPerda, setMotivosPerda] = useState<MotivoPerda[]>([])
  const [etapasOrg, setEtapasOrg] = useState<any[]>(ETAPAS)
  const [meuPerfil, setMeuPerfil] = useState<any>(null)
  const [carregando, setCarregando] = useState(true)

  async function carregarLead() {
    const { data } = await supabase.from('leads')
      .select('*, turmas(id, codigo, produtos(nome), cidades(nome))')
      .eq('id', leadId).maybeSingle()
    if (data) setLead(data as any)
    setCarregando(false)
  }

  useEffect(() => {
    (async () => { await supabase.auth.getSession(); carregarLead() })()
    supabase.from('turmas').select('id, codigo, data_inicio, preco_venda, produtos(nome), cidades(nome)')
      .then(({ data }) => { if (data) setTurmas(data as any) })
    supabase.from('usuarios_perfil').select('id, nome').eq('setor', 'comercial').eq('ativo', true).order('nome')
      .then(({ data }) => { if (data) setVendedores(data as any) })
    supabase.from('motivos_perda').select('id, nome').eq('ativo', true).order('nome')
      .then(({ data }) => { if (data) setMotivosPerda(data as any) })
    fetchAuth('/api/etapas').then(r => r.json()).then(j => {
      if (j?.ok && j.etapas?.length) setEtapasOrg(j.etapas.filter((e: any) => e.ativo !== false).map((e: any) => ({ id: e.chave, label: e.label, cor: e.cor || 'var(--text-muted)', bg: e.cor ? e.cor + '22' : 'var(--surface-2)', papel: e.papel })))
    }).catch(() => { })
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return
      const { data: p } = await supabase.from('usuarios_perfil').select('id, papel, nome, leads_escopo').eq('id', session.user.id).single()
      if (p) setMeuPerfil(p)
    })
  }, [leadId])

  // ——— mutações (cópia fiel do CRM; carregarLeads → carregarLead) ———
  async function aplicarRateio(turmaId: string): Promise<string | null> {
    const { data: config } = await supabase.from('vendedor_config_turma')
      .select('vendedor_id, leads_por_ciclo, ordem')
      .eq('turma_id', turmaId).eq('ativo', true).order('ordem')
    if (!config || config.length === 0) return null
    const { data: estado } = await supabase.from('rateio_estado').select('*').eq('turma_id', turmaId).single()
    let proximoVendedor: string
    let novoContador: number
    if (!estado) {
      proximoVendedor = config[0].vendedor_id
      novoContador = 1
    } else {
      const idxAtual = config.findIndex(c => c.vendedor_id === estado.ultimo_vendedor_id)
      const configAtual = idxAtual >= 0 ? config[idxAtual] : config[0]
      if (estado.leads_atribuidos_ciclo >= configAtual.leads_por_ciclo) {
        const proxIdx = (idxAtual + 1) % config.length
        proximoVendedor = config[proxIdx].vendedor_id
        novoContador = 1
      } else {
        proximoVendedor = estado.ultimo_vendedor_id
        novoContador = estado.leads_atribuidos_ciclo + 1
      }
    }
    if (estado) {
      await supabase.from('rateio_estado').update({ ultimo_vendedor_id: proximoVendedor, leads_atribuidos_ciclo: novoContador, atualizado_em: new Date().toISOString() }).eq('turma_id', turmaId)
    } else {
      await supabase.from('rateio_estado').insert({ turma_id: turmaId, ultimo_vendedor_id: proximoVendedor, leads_atribuidos_ciclo: novoContador })
    }
    return proximoVendedor
  }

  async function cancelarTarefasPendentes(lid: string) {
    // preserva ligar_agendado (ligação marcada pelo vendedor = compromisso; não some ao mudar de etapa)
    await supabase.from('tarefas_lead').update({ cancelada: true, cancelada_em: new Date().toISOString(), atualizado_em: new Date().toISOString() })
      .eq('lead_id', lid).eq('concluida', false).eq('cancelada', false).neq('tipo', 'ligar_agendado')
  }

  async function criarPrimeiraTarefaDaEtapa(lid: string, vendedorId: string | null, etapa: string, dataReferencia: Date, leadNome: string) {
    const primeira = await fetch('/api/tarefas/spec', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ etapa }) }).then(r => r.json()).then(j => j.tarefa).catch(() => null)
    if (!primeira) return
    const vencimento = new Date(dataReferencia)
    vencimento.setDate(vencimento.getDate() + primeira.diasAposEntrada)
    await supabase.from('tarefas_lead').insert({ lead_id: lid, vendedor_id: vendedorId || null, tipo: primeira.chave, titulo: `${primeira.titulo} — ${leadNome}`, descricao: primeira.descricao, data_vencimento: vencimento.toISOString() })
    await supabase.from('lead_andamentos').insert({ lead_id: lid, vendedor_id: vendedorId || null, tipo: 'tarefa_criada', observacao: `Sistema criou tarefa: ${primeira.titulo} (vence ${vencimento.toLocaleString('pt-BR')})` })
  }

  async function criarTarefaComData(lid: string, vendedorId: string | null, tipo: string, titulo: string, descricao: string, dataIso: string) {
    await supabase.from('tarefas_lead').insert({ lead_id: lid, vendedor_id: vendedorId || null, tipo, titulo, descricao, data_vencimento: dataIso })
    await supabase.from('lead_andamentos').insert({ lead_id: lid, vendedor_id: vendedorId || null, tipo: 'tarefa_criada', observacao: `Sistema criou tarefa: ${titulo} (vence ${new Date(dataIso).toLocaleString('pt-BR')})` })
  }

  async function agendarLigacao(l: Lead, dataIso: string) {
    // Reagendar = SUBSTITUIR: cancela a ligação agendada pendente que já existir (não duplica na fila).
    await supabase.from('tarefas_lead').update({ cancelada: true, cancelada_em: new Date().toISOString(), atualizado_em: new Date().toISOString() })
      .eq('lead_id', l.id).eq('tipo', 'ligar_agendado').eq('concluida', false).eq('cancelada', false)
    await criarTarefaComData(l.id, l.vendedor_id, 'ligar_agendado', `Ligar (agendado) — ${l.nome}`, 'Ligação agendada pelo vendedor. Ligar no horário combinado.', dataIso)
    carregarLead()
  }

  async function moverEtapa(l: Lead, novaEtapa: string, extras?: { motivoPerdaId?: string; prazoPrometido?: string; dataAgendada?: string }) {
    const agora = new Date()
    const payload: any = { etapa: novaEtapa, atualizado_em: agora.toISOString() }
    if (novaEtapa === 'perda') { payload.data_perda = agora.toISOString(); payload.motivo_perda_id = extras?.motivoPerdaId }
    if (l.etapa === 'perda' && novaEtapa !== 'perda') { payload.data_perda = null; payload.motivo_perda_id = null }
    if (novaEtapa === 'aguardando_atendimento' && extras?.prazoPrometido) { payload.prazo_prometido = extras.prazoPrometido }
    await supabase.from('leads').update(payload).eq('id', l.id)
    await supabase.from('lead_andamentos').insert({ lead_id: l.id, vendedor_id: l.vendedor_id, tipo: 'mudanca_etapa', etapa_anterior: l.etapa, etapa_nova: novaEtapa, observacao: `Movido para ${etapasOrg.find(e => e.id === novaEtapa)?.label || novaEtapa}` })
    await cancelarTarefasPendentes(l.id)
    if (novaEtapa === 'aguardando_atendimento' && extras?.prazoPrometido) {
      await criarTarefaComData(l.id, l.vendedor_id, 'ligar_agendado', `Ligar (agendado) — ${l.nome}`, 'Cliente pediu ligação nesta data/hora. Ligar no horário combinado.', extras.prazoPrometido)
    } else if (novaEtapa === 'aguardando_pagamento' && extras?.dataAgendada) {
      await criarTarefaComData(l.id, l.vendedor_id, 'verificar_pagamento', `Verificar pagamento — ${l.nome}`, 'Cliente disse que vai pagar. Confirmar se pagamento foi efetuado.', extras.dataAgendada)
    } else if (novaEtapa === 'ligacao_boa' && extras?.dataAgendada) {
      await criarTarefaComData(l.id, l.vendedor_id, 'ligacao_boa', `Ligação Boa — ${l.nome}`, 'Cliente com alto potencial de fechamento (avaliado na ligação). Atenção especial no horário marcado — a IA não atende este.', extras.dataAgendada)
    } else if ((novaEtapa === 'agendado' || novaEtapa === 'proxima_turma') && extras?.dataAgendada) {
      await criarTarefaComData(l.id, l.vendedor_id, novaEtapa, `${novaEtapa === 'agendado' ? 'Contato agendado' : 'Próxima turma'} — ${l.nome}`, novaEtapa === 'agendado' ? 'Retomar contato com o lead (agendado).' : 'Lead para a próxima turma. Retomar contato.', extras.dataAgendada)
    } else {
      await criarPrimeiraTarefaDaEtapa(l.id, l.vendedor_id, novaEtapa, agora, l.nome)
    }
    carregarLead()
  }

  if (carregando && !lead) {
    return (
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(8,4,20,0.55)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="esqueleto" style={{ width: 'min(600px, 94vw)', height: 420, borderRadius: 'var(--r-lg)' }} />
      </div>
    )
  }
  if (!lead) return null

  return (
    <ModalLead
      aberto={true}
      lead={lead}
      novoLead={false}
      turmas={turmas}
      vendedores={vendedores}
      motivosPerda={motivosPerda}
      aplicarRateio={aplicarRateio}
      moverEtapa={moverEtapa}
      agendarLigacao={agendarLigacao}
      etapas={etapasOrg}
      podeExcluir={meuPerfil?.papel === 'admin'}
      meuPerfil={meuPerfil}
      onFechar={onClose}
    />
  )
}

// ===== componentes copiados fielmente do CRM (app/dashboard/crm/page.tsx L659-1821) =====
interface ModalLeadProps {
  aberto: boolean; lead: Lead | null; novoLead: boolean
  turmas: Turma[]; vendedores: Vendedor[]; motivosPerda: MotivoPerda[]
  aplicarRateio: (turmaId: string) => Promise<string | null>
  moverEtapa: (lead: Lead, novaEtapa: string, extras?: { motivoPerdaId?: string; prazoPrometido?: string; dataAgendada?: string }) => Promise<void>
  agendarLigacao: (lead: Lead, dataIso: string) => Promise<void>
  etapas?: any[]
  podeExcluir?: boolean
  meuPerfil?: any
  onFechar: () => void
}

export function ModalLead({ aberto, lead, novoLead, turmas, vendedores, motivosPerda, aplicarRateio, moverEtapa, agendarLigacao, etapas, podeExcluir, meuPerfil, onFechar }: ModalLeadProps) {
  const [form, setForm] = useState<any>({ nome: '', whatsapp: '', email: '', turma_id: '', vendedor_id: '', etapa: 'aguardando_atendimento', origem: 'manual', observacoes: '' })
  const [andamentos, setAndamentos] = useState<any[]>([])
  const [ligando, setLigando] = useState(false)
  const [msgLigacao, setMsgLigacao] = useState('')
  const [ligacoes, setLigacoes] = useState<any[]>([])
  const [chatAberto, setChatAberto] = useState(false)
  const [novoAndamento, setNovoAndamento] = useState('')
  const [mostrarLig, setMostrarLig] = useState(false)
  const [lig, setLig] = useState<any>({ entendeu: false, explicou: false, passouPreco: false, preco: '', loteprazo: '', situacao: '', proximo: '' })
  // nome de quem registrou o andamento (resolve pelo id do usuário)
  const nomeUsuario = (id: string) => (vendedores.find((v: any) => v.id === id) as any)?.nome || (id === meuPerfil?.id ? meuPerfil?.nome : '')
  const [motivoSelecionado, setMotivoSelecionado] = useState('')
  const [prazoData, setPrazoData] = useState('')
  const [prazoHora, setPrazoHora] = useState('14:00')
  const [pagData, setPagData] = useState('')
  const [pagHora, setPagHora] = useState('14:00')
  const [mostrarPerda, setMostrarPerda] = useState(false)
  const [mostrarGanho, setMostrarGanho] = useState(false)
  const [mostrarPrazo, setMostrarPrazo] = useState(false)
  const [mostrarPag, setMostrarPag] = useState(false)
  const [criandoUpsell, setCriandoUpsell] = useState(false)
  const [erroUpsell, setErroUpsell] = useState('')

  // UPSELL: vender de novo pro mesmo cliente, sem encostar na venda que já aconteceu.
  // Nasce em "Atendimento inicial", com o contato copiado e SEM turma — a turma é a nova escolha.
  // Os dois lados ficam registrados: o ganho anterior aponta pra frente, o novo aponta pra trás.
  async function novaNegociacao() {
    if (!lead) return
    setCriandoUpsell(true); setErroUpsell('')
    const l = lead as any
    const quando = l.data_ganho ? new Date(l.data_ganho).toLocaleDateString('pt-BR') : 'antes'
    const quanto = l.valor_venda != null ? `R$ ${Number(l.valor_venda).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : 'sem valor registrado'

    const { data: novo, error } = await supabase.from('leads').insert({
      nome: l.nome, whatsapp: l.whatsapp, email: l.email,
      etapa: 'atendimento_inicial',
      // `manual`, não `upsell`: o banco tem uma trava (`leads_origem_check`) que só aceita
      // whatsapp, manual, herospark, disparo, formulario e outro — `upsell` era recusado e o botão
      // falhava na mão do vendedor (pego em teste antes de publicar). E `manual` é o verdadeiro: foi
      // alguém do time que abriu. Que é upsell fica registrado nas observações e no histórico.
      origem: 'manual',
      vendedor_id: l.vendedor_id || meuPerfil?.id || null,
      observacoes: `Upsell. Já comprou em ${quando} (${quanto}).${l.observacoes ? '\n\n' + l.observacoes : ''}`,
      negocio: l.negocio, qualificacao: l.qualificacao, maior_problema: l.maior_problema,
    }).select('id').single()

    if (error || !novo) { setErroUpsell('Não deu pra criar: ' + (error?.message || 'erro')); setCriandoUpsell(false); return }

    // Os dois registros com EXATAMENTE os mesmos campos: gravação em lote exige isso, e com um
    // campo a menos num deles o lote inteiro era recusado — o upsell parecia ter dado certo e o
    // histórico sumia calado. Por isso o `etapa_nova: null` aqui, que não muda nada no registro.
    await supabase.from('lead_andamentos').insert([
      { lead_id: l.id, vendedor_id: l.vendedor_id, tipo: 'upsell', etapa_nova: null,
        observacao: `🔼 Nova negociação aberta com este cliente (upsell). Esta venda de ${quanto} continua valendo.` },
      { lead_id: novo.id, vendedor_id: l.vendedor_id || meuPerfil?.id || null, tipo: 'criado', etapa_nova: 'atendimento_inicial',
        observacao: `🔼 Upsell — cliente já comprou em ${quando} (${quanto}).` },
    ])

    setCriandoUpsell(false)
    onFechar()
  }

  const [mostrarAgendado, setMostrarAgendado] = useState(false)
  const [agendadoData, setAgendadoData] = useState('')
  const [agendadoHora, setAgendadoHora] = useState('09:00')
  const [mostrarProxTurma, setMostrarProxTurma] = useState(false)
  const [proxTurmaData, setProxTurmaData] = useState('')
  const [mostrarLigBoa, setMostrarLigBoa] = useState(false)
  const [ligBoaData, setLigBoaData] = useState('')
  const [ligBoaHora, setLigBoaHora] = useState('09:00')
  const [proxTurmaHora, setProxTurmaHora] = useState('09:00')
  const [naoLida, setNaoLida] = useState(false)

  // A PROPOSTA DESTE LEAD, dentro do card. O chip no funil diz que existe; aqui o vendedor vê o
  // estado inteiro sem sair da tela: enviada quando, aberta quantas vezes, e se o cliente aceitou.
  const [proposta, setProposta] = useState<any>(null)
  useEffect(() => {
    if (!lead?.id) { setProposta(null); return }
    fetchAuth(`/api/orcamentos/por-lead?lead_id=${lead.id}`).then(r => r.json())
      .then(j => setProposta(j?.ok ? (j.porLead?.[lead.id] || null) : null))
      .catch(() => setProposta(null))
  }, [lead?.id])

  // CORRIGIR O ACEITE. O do Vinicius foi marcado sem querer, e não havia como voltar atrás: aceite
  // é do cliente, mas quem responde por ele é a casa. Desfazer não apaga a história — fica no
  // histórico do lead quem desfez e o que estava registrado antes.
  const [mexendoAceite, setMexendoAceite] = useState(false)
  async function mexerNoAceite(acao: 'desfazer' | 'registrar') {
    if (!proposta?.id || !lead) return
    const pergunta = acao === 'desfazer'
      ? `Desfazer o aceite${proposta.aceito_nome ? ` de "${proposta.aceito_nome}"` : ''}? Fica registrado no histórico que tu desfez.`
      : `Marcar esta proposta como ACEITA por ${lead.nome}? Use quando o cliente aceitou fora do link (telefone, WhatsApp, pessoalmente).`
    if (!confirm(pergunta)) return
    setMexendoAceite(true)
    const j = await fetchAuth('/api/orcamentos/aceite', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: proposta.id, acao, nome: lead.nome }),
    }).then(r => r.json()).catch(() => null)
    setMexendoAceite(false)
    if (!j?.ok) { alert(j?.error || 'não consegui mexer no aceite'); return }
    setProposta((p: any) => ({ ...p, aceito_em: j.aceito_em || null, aceito_nome: j.aceito_nome || null }))
    carregarAndamentos(lead.id)
  }

  async function toggleNaoLida() {
    if (!lead) return
    const novo = !naoLida
    setNaoLida(novo)
    await supabase.from('leads').update({ nao_lida: novo }).eq('id', lead.id)
  }

  const [excluindo, setExcluindo] = useState(false)
  async function excluir() {
    if (!lead) return
    if (!confirm(`Excluir o lead "${lead.nome}"? Essa ação não pode ser desfeita.`)) return
    if (!confirm('Tem certeza? O lead e o histórico (andamentos, tarefas, ligações) serão apagados. A conversa do WhatsApp é mantida, só desvinculada.')) return
    setExcluindo(true)
    try {
      const res = await fetchAuth('/api/lead/excluir', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId: lead.id }),
      })
      const json = await res.json()
      if (json.ok) onFechar()
      else alert(json.error || 'Não foi possível excluir.')
    } catch { alert('Erro de rede ao excluir.') }
    finally { setExcluindo(false) }
  }

  useEffect(() => {
    if (lead) {
      setForm({
        nome: lead.nome, whatsapp: lead.whatsapp || '', email: lead.email || '',
        turma_id: lead.turma_id || '', vendedor_id: lead.vendedor_id || '',
        etapa: lead.etapa, origem: lead.origem || 'manual',
        observacoes: lead.observacoes || '',
      })
      setNaoLida(!!lead.nao_lida)
      carregarAndamentos(lead.id)
      carregarLigacoes(lead.id)
    } else {
      setForm({ nome: '', whatsapp: '', email: '', turma_id: '', vendedor_id: '', etapa: 'aguardando_atendimento', origem: 'manual', observacoes: '' })
      setNaoLida(false)
      setAndamentos([])
      setLigacoes([])
    }
    setMostrarPerda(false); setMostrarGanho(false); setMostrarPrazo(false); setMostrarPag(false)
    setMostrarAgendado(false); setMostrarProxTurma(false); setAgendadoData(''); setProxTurmaData(''); setAgendadoHora('09:00'); setProxTurmaHora('09:00')
    setMostrarLigBoa(false); setLigBoaData(''); setLigBoaHora('09:00')
    setMotivoSelecionado(''); setPrazoData(''); setPagData('')
  }, [lead, aberto])

  async function carregarAndamentos(leadId: string) {
    const { data } = await supabase.from('lead_andamentos')
      .select('*').eq('lead_id', leadId).order('criado_em', { ascending: false })
    if (data) setAndamentos(data)
  }

  async function carregarLigacoes(leadId: string) {
    const { data } = await supabase.from('ligacoes')
      .select('*').eq('lead_id', leadId).order('criado_em', { ascending: false })
    if (data) setLigacoes(data)
  }

  async function ligar() {
    if (!lead) return
    setLigando(true); setMsgLigacao('')
    try {
      const res = await fetchAuth('/api/ligacao', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId: lead.id }),
      })
      const json = await res.json()
      if (json.ok) {
        setMsgLigacao('Discando... atende no teu Webphone')
        await supabase.from('lead_andamentos').insert({
          lead_id: lead.id, vendedor_id: meuPerfil?.id || lead.vendedor_id, tipo: 'ligacao',
          observacao: 'Ligacao iniciada via API4COM',
        })
        carregarAndamentos(lead.id)
      } else {
        setMsgLigacao('Erro: ' + (json.error || 'nao foi possivel ligar'))
      }
    } catch (e: any) {
      setMsgLigacao('Falha: ' + ((e && e.message) || 'erro de rede'))
    } finally {
      setLigando(false)
    }
  }

  async function salvar() {
    let vendedorIdFinal = form.vendedor_id
    if (novoLead && form.turma_id && !form.vendedor_id) {
      const ratrado = await aplicarRateio(form.turma_id)
      if (ratrado) vendedorIdFinal = ratrado
    }
    const codigoTurma = turmas.find(t => t.id === form.turma_id)?.codigo || null

    if (lead) {
      await supabase.from('leads').update({
        nome: form.nome, whatsapp: form.whatsapp || null, email: form.email || null,
        turma_id: form.turma_id || null, codigo_turma: codigoTurma,
        vendedor_id: vendedorIdFinal || null, observacoes: form.observacoes || null,
        atualizado_em: new Date().toISOString(),
      }).eq('id', lead.id)
    } else {
      await supabase.from('leads').insert({
        nome: form.nome, whatsapp: form.whatsapp || null, email: form.email || null,
        turma_id: form.turma_id || null, codigo_turma: codigoTurma,
        vendedor_id: vendedorIdFinal || null, etapa: 'aguardando_atendimento',
        origem: form.origem, observacoes: form.observacoes || null,
      })
    }
    onFechar()
  }

  async function adicionarAndamento() {
    if (!lead || !novoAndamento.trim()) return
    await supabase.from('lead_andamentos').insert({
      lead_id: lead.id, vendedor_id: meuPerfil?.id || lead.vendedor_id,
      tipo: 'observacao',
      observacao: novoAndamento,
    })
    setNovoAndamento('')
    carregarAndamentos(lead.id)
  }

  // Registro ESTRUTURADO de ligação/atendimento — vira um andamento padronizado que a IA lê.
  async function registrarLigacao() {
    if (!lead) return
    const p: string[] = []
    if (lig.entendeu) p.push('entendi o negócio dela')
    if (lig.explicou) p.push('expliquei o curso')
    if (lig.passouPreco) p.push('passei o preço' + (lig.preco ? ` (R$${lig.preco})` : ''))
    if (lig.loteprazo.trim()) p.push('lote acaba em ' + lig.loteprazo.trim())
    if (lig.situacao.trim()) p.push('situação: ' + lig.situacao.trim())
    if (lig.proximo.trim()) p.push('próximo passo: ' + lig.proximo.trim())
    if (!p.length) return
    await supabase.from('lead_andamentos').insert({
      lead_id: lead.id, vendedor_id: meuPerfil?.id || lead.vendedor_id,
      tipo: 'ligacao', observacao: '' + p.join(' · '),
    })
    setLig({ entendeu: false, explicou: false, passouPreco: false, preco: '', loteprazo: '', situacao: '', proximo: '' })
    setMostrarLig(false)
    carregarAndamentos(lead.id)
  }

  async function confirmarPerda() {
    if (!lead || !motivoSelecionado) return
    await moverEtapa(lead, 'perda', { motivoPerdaId: motivoSelecionado })
    onFechar()
  }

  async function confirmarPrazo() {
    if (!lead || !prazoData) return
    const prazoIso = new Date(`${prazoData}T${prazoHora || '09:00'}:00-03:00`).toISOString()
    await agendarLigacao(lead, prazoIso) // cria a tarefa de ligação na data, mantém a etapa do lead
    onFechar()
  }

  async function confirmarAguardandoPag() {
    if (!lead || !pagData) return
    const dataIso = new Date(`${pagData}T${pagHora || '09:00'}:00-03:00`).toISOString()
    await moverEtapa(lead, 'aguardando_pagamento', { dataAgendada: dataIso })
    onFechar()
  }

  // Move o lead pra etapa "Próxima turma" (vira coluna no kanban) e cria a tarefa de chamar no dia
  async function confirmarProxTurma() {
    if (!lead || !proxTurmaData) return
    const dataIso = new Date(`${proxTurmaData}T${proxTurmaHora || '09:00'}:00-03:00`).toISOString()
    await moverEtapa(lead, 'proxima_turma', { dataAgendada: dataIso })
    onFechar()
  }

  // FECHAR SEM SALVAR — 3 caminhos equivalentes: o "x", o "Cancelar" e agora clicar fora / ESC.
  // ESC: fecha o card. Igual ao Cancelar (descarta as edições do formulário).
  useEffect(() => {
    if (!aberto) return
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aberto, onFechar])

  // Clicar fora: só fecha se o mouse FOI PRESSIONADO no fundo escuro. Sem essa checagem, quem
  // seleciona texto dentro do card (ex.: Observações) e solta o mouse fora fecharia o card sem
  // querer, perdendo o que digitou — o clique-fantasma da seleção de texto.
  const pressionouNoFundo = useRef(false)

  if (!aberto) return null

  const labelStyle = { fontSize: 12.5, fontWeight: 600, color: 'var(--text-2)', marginBottom: 5, display: 'block' as const }
  const turmaSelecionada = turmas.find(t => t.id === form.turma_id)
  const dia = lead ? diaDoCiclo(lead.criado_em) : 0
  const cicloEstourou = dia > PRAZO_CICLO

  // --- Seção de qualificação (somente leitura) ---
  const qualLinhas: [string, string][] = lead ? ([
    ['Negócio', lead.negocio],
    ['Tamanho da equipe', lead.tamanho_equipe],
    ['Investimento em marketing', lead.investimento_marketing],
    ['Já gera leads pelo digital', lead.gera_leads_digital],
    ['Maior problema', lead.maior_problema],
  ].filter(([, v]) => v && String(v).trim()) as [string, string][]) : []
  const temTracking = !!(lead && (lead.utm_source || lead.utm_medium || lead.utm_campaign || lead.utm_content || lead.fbclid))
  const tagStyle = { fontSize: 11, color: 'var(--accent-soft)', background: 'var(--accent-bg)', border: '1px solid var(--accent-soft)', borderRadius: 4, padding: '2px 8px' } as React.CSSProperties

  return (
    <div
      onMouseDown={e => { pressionouNoFundo.current = e.target === e.currentTarget }}
      onClick={e => { if (e.target === e.currentTarget && pressionouNoFundo.current) onFechar() }}
      // fundo escurecido e desfocado: o modal é o único vidro do CRM (fica parado por cima de tudo)
      style={{ position: 'fixed', inset: 0, background: 'rgba(8,4,20,0.55)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className="vidro" style={{ background: 'var(--surface)', padding: 'clamp(16px, 3vw, 24px)', width: 'min(600px, 94vw)', maxHeight: '90vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <h2 className="display" style={{ fontSize: 22, fontWeight: 700, color: 'var(--text)', margin: 0, lineHeight: 1.15 }}>{novoLead ? 'Novo lead' : form.nome}</h2>
            {!novoLead && lead && (
              <div className="tnum" style={{ fontSize: 12, color: cicloEstourou ? 'var(--red)' : 'var(--text-muted)', marginTop: 4, fontWeight: 600 }}>
                Dia {dia} do ciclo{cicloEstourou && ' · ciclo terminou'}
              </div>
            )}
          </div>
          <button onClick={onFechar} aria-label="Fechar" style={{ background: 'var(--glass-field)', border: '1px solid var(--glass-border)', borderRadius: '50%', width: 30, height: 30, color: 'var(--text-muted)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><X size={15} /></button>
        </div>

        {!novoLead && lead && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button onClick={ligar} disabled={ligando || !form.whatsapp}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 'var(--r)', border: '1px solid var(--green-strong)', background: 'var(--green-bg)', color: 'var(--green-strong)', fontSize: 13, fontWeight: 700, cursor: (ligando || !form.whatsapp) ? 'default' : 'pointer', opacity: (ligando || !form.whatsapp) ? 0.6 : 1 }}>
              <Phone size={14} /> {ligando ? 'Discando...' : 'Ligar'}
            </button>
            <button onClick={() => setChatAberto(v => !v)} disabled={!form.whatsapp}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 'var(--r)', border: '1px solid #25D36640', background: chatAberto ? '#25D366' : 'rgba(37,211,102,.12)', color: chatAberto ? '#063' : '#25D366', fontSize: 13, fontWeight: 700, cursor: form.whatsapp ? 'pointer' : 'default', opacity: form.whatsapp ? 1 : 0.5 }}>
              <MessageCircle size={14} /> WhatsApp
            </button>
            <BotaoChamada leadId={lead.id} nome={form.nome} telefone={form.whatsapp} />
            <MarcarComTime leadId={lead.id} nome={form.nome} />
            <button onClick={toggleNaoLida} title="Marca pra outro atendente pegar"
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 'var(--r)', border: '1px solid ' + (naoLida ? 'var(--green)' : 'var(--border-strong)'), background: naoLida ? 'var(--green-bg)' : 'var(--glass-field)', color: naoLida ? 'var(--green)' : 'var(--text-muted)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              {naoLida ? <CircleDot size={14} /> : <Circle size={14} />} {naoLida ? 'Não lida' : 'Marcar não lida'}
            </button>
            {msgLigacao && <span style={{ fontSize: 12, color: (msgLigacao.includes('Erro') || msgLigacao.includes('Falha')) ? 'var(--red)' : 'var(--text-muted)' }}>{msgLigacao}</span>}
          </div>
        )}

        {!novoLead && lead && <ResumoIA leadId={lead.id} />}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label style={labelStyle}>Nome *</label>
            <input style={inp} value={form.nome} onChange={e => setForm((f: any) => ({ ...f, nome: e.target.value }))} />
          </div>
          <div>
            <label style={labelStyle}>WhatsApp</label>
            <input style={inp} value={form.whatsapp} onChange={e => setForm((f: any) => ({ ...f, whatsapp: e.target.value }))} />
          </div>
        </div>

        <div>
          <label style={labelStyle}>Email</label>
          <input style={inp} value={form.email} onChange={e => setForm((f: any) => ({ ...f, email: e.target.value }))} />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label style={labelStyle}>Turma</label>
            <select style={{ ...inp, cursor: 'pointer' }} value={form.turma_id} onChange={e => setForm((f: any) => ({ ...f, turma_id: e.target.value }))}>
              <option value="">—</option>
              {turmas.map(t => (
                <option key={t.id} value={t.id}>
                  {t.produtos?.nome} — {t.cidades?.nome} {t.codigo ? '(' + t.codigo + ')' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={labelStyle}>Vendedor {novoLead && form.turma_id && '(auto se vazio)'}</label>
            <select style={{ ...inp, cursor: 'pointer' }} value={form.vendedor_id} onChange={e => setForm((f: any) => ({ ...f, vendedor_id: e.target.value }))}>
              <option value="">—</option>
              {vendedores.map(v => <option key={v.id} value={v.id}>{v.nome}</option>)}
            </select>
          </div>
        </div>

        {novoLead && (
          <div>
            <label style={labelStyle}>Origem</label>
            <select style={{ ...inp, cursor: 'pointer' }} value={form.origem} onChange={e => setForm((f: any) => ({ ...f, origem: e.target.value }))}>
              <option value="manual">Manual</option>
              <option value="formulario">Formulário</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="herospark">HeroSpark</option>
              <option value="outro">Outro</option>
            </select>
          </div>
        )}

        <div>
          <label style={labelStyle}>Observações</label>
          <textarea style={{ ...inp, resize: 'none', minHeight: 60 } as React.CSSProperties} rows={2}
            value={form.observacoes} onChange={e => setForm((f: any) => ({ ...f, observacoes: e.target.value }))} />
        </div>

        {!novoLead && lead && (
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 8 }}>
              Qualificação (formulário)
            </div>
            {qualLinhas.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {qualLinhas.map(([rotulo, valor]) => (
                  <div key={rotulo} style={{ display: 'grid', gridTemplateColumns: '190px 1fr', gap: 8, alignItems: 'start' }}>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{rotulo}</div>
                    <div style={{ fontSize: 13, color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{valor}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: 12, color: 'var(--text-faint)', margin: 0 }}>
                Sem dados de qualificação (lead não veio do formulário ou campos em branco).
              </p>
            )}
            {temTracking && (
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed var(--border)', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {lead.utm_source && <span style={tagStyle}>utm_source: {lead.utm_source}</span>}
                {lead.utm_medium && <span style={tagStyle}>utm_medium: {lead.utm_medium}</span>}
                {lead.utm_campaign && <span style={tagStyle}>utm_campaign: {lead.utm_campaign}</span>}
                {lead.utm_content && <span style={tagStyle}>utm_content: {lead.utm_content}</span>}
                {lead.fbclid && <span style={tagStyle}>fbclid ✓</span>}
              </div>
            )}
          </div>
        )}

        {!novoLead && lead && chatAberto && <ChatLead lead={lead} />}

        {/* PROPOSTA — o vendedor precisa ver o aceite aqui, não só o chip no funil */}
        {!novoLead && lead && proposta && (
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 8 }}>Proposta</div>
            <div style={{
              padding: 12, borderRadius: 'var(--r-sm)',
              background: proposta.aceito_em ? 'var(--green-bg)' : 'var(--bg)',
              border: `1px solid ${proposta.aceito_em ? 'var(--green)' : 'var(--border)'}`,
              display: 'flex', flexDirection: 'column', gap: 6,
            }}>
              {proposta.aceito_em ? (
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--green-strong)' }}>
                  ✓ Aceita por {proposta.aceito_nome || 'o cliente'} em {new Date(proposta.aceito_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}
                </div>
              ) : (
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                  {proposta.aberturas > 0 ? `Aberta ${proposta.aberturas}x — ainda sem aceite` : 'Enviada — o cliente ainda não abriu'}
                </div>
              )}
              <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>
                Enviada em {new Date(proposta.publicado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}
                {proposta.ultima_abertura ? ` · última abertura ${new Date(proposta.ultima_abertura).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}` : ''}
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                {proposta.slug && (
                  <>
                    <a href={`/proposta/${proposta.slug}?eu=1`} target="_blank" rel="noopener"
                      style={{ fontSize: 12, color: 'var(--accent)', textDecoration: 'none' }}>abrir a proposta ↗</a>
                    <button type="button" onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/proposta/${proposta.slug}`) }}
                      style={{ background: 'none', border: 'none', color: 'var(--text-2)', fontSize: 12, cursor: 'pointer', padding: 0 }}>
                      copiar o link
                    </button>
                  </>
                )}
                {/* corrigir o aceite: desfazer o que foi marcado sem querer, ou registrar o que o
                    cliente disse por fora do link */}
                <button type="button" disabled={mexendoAceite}
                  onClick={() => mexerNoAceite(proposta.aceito_em ? 'desfazer' : 'registrar')}
                  style={{ marginLeft: 'auto', background: 'none', border: '1px solid var(--border-strong)', borderRadius: 6, color: 'var(--text-2)', fontSize: 11.5, cursor: mexendoAceite ? 'default' : 'pointer', padding: '3px 9px', opacity: mexendoAceite ? .6 : 1 }}>
                  {mexendoAceite ? 'um instante…' : proposta.aceito_em ? 'desfazer o aceite' : 'marcar como aceita'}
                </button>
              </div>
            </div>
          </div>
        )}

        {!novoLead && lead && (
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em' }}>Ligações</div>
              <button onClick={() => carregarLigacoes(lead.id)} style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: 11, cursor: 'pointer' }}>↻ atualizar</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
              {ligacoes.map(l => <ItemLigacao key={l.id} l={l} onMudou={() => carregarLigacoes(lead.id)} />)}
              {ligacoes.length === 0 && <p style={{ fontSize: 12, color: 'var(--text-faint)' }}>Nenhuma ligação ainda.</p>}
            </div>
          </div>
        )}

        {/* VENDA FECHADA — o card do lead ganho ficava MUDO.
            O bloco "Mover etapa" logo abaixo só aparece pra quem não está em ganho nem perda, e
            perda tinha o seu "Reabrir". Ganho não tinha nada: abria o card e não havia ação
            nenhuma, o que parecia tela quebrada. Pior, o Resumo IA velho continuava dizendo
            "ligar pra confirmar o pagamento" — e ligaram três vezes numa cliente que já tinha pago.

            Reabrir só é oferecido quando NÃO existe matrícula lançada. Com matrícula, desfazer
            aqui deixaria a matrícula e a receita de pé com o lead de volta no funil — venda
            fantasma nos relatórios. Nesse caso o caminho é cancelar a matrícula em Turmas. */}
        {!novoLead && lead && lead.etapa === 'ganho' && (
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--green)', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 8 }}>Venda fechada</div>
            <div style={{ background: 'var(--green-bg)', border: '1px solid var(--green)', borderRadius: 'var(--r)', padding: '10px 12px', fontSize: 13, color: 'var(--text)' }}>
              {(lead as any).valor_venda != null && (
                <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--green)' }}>
                  R$ {Number((lead as any).valor_venda).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </div>
              )}
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {(lead as any).data_ganho && new Date((lead as any).data_ganho).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                {(lead as any).motivo_ganho && ` · ${(lead as any).motivo_ganho}`}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 8 }}>
                Não há mais nada a fazer aqui — o cliente já comprou. Se alguém mandou ligar, o aviso está velho.
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              {/* UPSELL — vender de novo pro mesmo cliente.
                  NÃO mexe neste lead: cria um NOVO. Motivo concreto: o relatório de Resultados CRM
                  conta venda por `etapa = ganho`. Se a gente tirasse este lead de ganho pra
                  "reabrir", a venda de R$ X sumiria da taxa de conversão — o time faria upsell e
                  veria o próprio resultado encolher. (A receita não corre esse risco: ela vem de
                  `matriculas`.)
                  E não é invenção: já existem clientes com dois leads no mesmo telefone, os dois
                  em ganho. O upsell já era feito na mão assim; aqui vira um botão. */}
              <button onClick={novaNegociacao} disabled={criandoUpsell}
                style={{ padding: '8px 14px', borderRadius: 'var(--r)', border: '1px solid var(--green)', background: 'var(--green-bg)', color: 'var(--green)', fontSize: 13, fontWeight: 600, cursor: criandoUpsell ? 'default' : 'pointer' }}>
                {criandoUpsell ? 'Criando...' : 'Nova negociação (upsell)'}
              </button>

              {/* Desfazer só existe quando NÃO há matrícula: com matrícula lançada, mexer aqui
                  deixaria matrícula e receita de pé com o lead de volta no funil. */}
              {!(lead as any).matricula_id && (
                <button onClick={() => moverEtapa(lead, 'atendimento_inicial').then(onFechar)}
                  style={{ padding: '8px 14px', borderRadius: 'var(--r)', border: '1px solid var(--border-strong)', background: 'transparent', color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer' }}>
                  Marquei por engano — desfazer
                </button>
              )}
            </div>

            <p style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 6 }}>
              O upsell abre uma negociação nova e <b>mantém esta venda intacta</b> — no relatório, na comissão e na matrícula.
              {(lead as any).matricula_id && ' Para desfazer esta venda, cancele a matrícula em Turmas.'}
            </p>
            {erroUpsell && <p style={{ fontSize: 12, color: 'var(--red)', marginTop: 6 }}>{erroUpsell}</p>}
          </div>
        )}

        {!novoLead && lead && lead.etapa === 'perda' && (
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 8 }}>Lead perdido</div>
            <button onClick={() => moverEtapa(lead, 'atendimento_inicial').then(onFechar)}
              style={{ padding: '8px 14px', borderRadius: 'var(--r)', border: '1px solid var(--accent-soft)', background: 'var(--accent-bg)', color: 'var(--accent-soft)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              <RotateCcw size={14} /> Reabrir negociação
            </button>
            <p style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 6 }}>Volta o lead pra "Atendimento inicial" e limpa a marcação de perda.</p>
          </div>
        )}

        {!novoLead && lead && lead.etapa !== 'ganho' && lead.etapa !== 'perda' && (
          <>
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 8 }}>Mover etapa</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(etapas || ETAPAS).filter((e: any) => e.id !== lead.etapa && (e.papel ? e.papel === 'ativa' : (e.id !== 'ganho' && e.id !== 'perda' && e.id !== 'pediu_prazo' && e.id !== 'aguardando_pagamento' && e.id !== 'agendado' && e.id !== 'proxima_turma'))).map((e: any) => (
                  <button key={e.id} onClick={() => moverEtapa(lead, e.id).then(onFechar)}
                    style={{ padding: '6px 12px', borderRadius: 'var(--r-sm)', border: `1px solid ${e.cor}40`, background: e.bg, color: e.cor, fontSize: 11, cursor: 'pointer' }}>
                    → {e.label}
                  </button>
                ))}
                <button onClick={() => { setMostrarPrazo(!mostrarPrazo); setMostrarGanho(false); setMostrarPerda(false); setMostrarPag(false); setMostrarAgendado(false); setMostrarProxTurma(false) }}
                  style={{ padding: '6px 12px', borderRadius: 'var(--r-sm)', border: '1px solid var(--amber)', background: 'var(--amber-bg)', color: 'var(--amber)', fontSize: 11, cursor: 'pointer' }}>
                  <Phone size={14} /> Agendar ligação
                </button>
                <button onClick={() => { setMostrarPag(!mostrarPag); setMostrarGanho(false); setMostrarPerda(false); setMostrarPrazo(false); setMostrarAgendado(false); setMostrarProxTurma(false) }}
                  style={{ padding: '6px 12px', borderRadius: 'var(--r-sm)', border: '1px solid var(--blue)', background: 'var(--blue-bg)', color: 'var(--blue)', fontSize: 11, cursor: 'pointer' }}>
                  → Aguardando pagamento
                </button>
                {/* 28/10 (funil novo, Rick): saíram "Agendar contato" (movia pra Agendado, etapa escondida — o lead sumia
                    do quadro; use Agendar ligação) e "Ligação Boa" (ligacao_boa agora é "Proposta enviada", botão acima) */}
                <button onClick={() => { setMostrarProxTurma(!mostrarProxTurma); setMostrarAgendado(false); setMostrarLigBoa(false); setMostrarPrazo(false); setMostrarPag(false); setMostrarGanho(false); setMostrarPerda(false) }}
                  style={{ padding: '6px 12px', borderRadius: 'var(--r-sm)', border: '1px solid var(--accent-soft)', background: 'var(--accent-bg)', color: 'var(--accent-soft)', fontSize: 11, cursor: 'pointer' }}>
                  <ArrowRight size={14} /> Próxima turma
                </button>
                <button onClick={() => { setMostrarGanho(!mostrarGanho); setMostrarPrazo(false); setMostrarPerda(false); setMostrarPag(false); setMostrarAgendado(false); setMostrarProxTurma(false) }}
                  style={{ padding: '6px 12px', borderRadius: 'var(--r-sm)', border: '1px solid var(--green-strong)', background: 'var(--green-bg)', color: 'var(--green-strong)', fontSize: 11, cursor: 'pointer', fontWeight: 600 }}>
                  <Check size={14} /> Ganho
                </button>
                <button onClick={() => { setMostrarPerda(!mostrarPerda); setMostrarPrazo(false); setMostrarGanho(false); setMostrarPag(false); setMostrarAgendado(false); setMostrarProxTurma(false) }}
                  style={{ padding: '6px 12px', borderRadius: 'var(--r-sm)', border: '1px solid var(--red)', background: 'var(--red-bg)', color: 'var(--red)', fontSize: 11, cursor: 'pointer', fontWeight: 600 }}>
                  <X size={14} /> Perda
                </button>
              </div>

              {mostrarPrazo && (
                <div style={{ marginTop: 12, padding: 12, background: 'var(--amber-bg)', borderRadius: 'var(--r)', border: '1px solid var(--amber)' }}>
                  <label style={labelStyle}>Quando ligar de volta? *</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input type="date" style={inp} value={prazoData} onChange={e => setPrazoData(e.target.value)} />
                    <input type="time" style={inp} value={prazoHora} onChange={e => setPrazoHora(e.target.value)} />
                  </div>
                  <button onClick={confirmarPrazo} disabled={!prazoData}
                    style={{ ...btnPrimary, background: 'var(--amber)', marginTop: 8, width: '100%', opacity: prazoData ? 1 : 0.5 }}>
                    Agendar ligação e criar tarefa
                  </button>
                </div>
              )}

              {mostrarPag && (
                <div style={{ marginTop: 12, padding: 12, background: 'var(--blue-bg)', borderRadius: 'var(--r)', border: '1px solid var(--blue)' }}>
                  <label style={labelStyle}>Quando cliente disse que paga? *</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input type="date" style={inp} value={pagData} onChange={e => setPagData(e.target.value)} />
                    <input type="time" style={inp} value={pagHora} onChange={e => setPagHora(e.target.value)} />
                  </div>
                  <button onClick={confirmarAguardandoPag} disabled={!pagData}
                    style={{ ...btnPrimary, background: 'var(--blue)', marginTop: 8, width: '100%', opacity: pagData ? 1 : 0.5 }}>
                    Mover e criar tarefa de acompanhamento
                  </button>
                </div>
              )}

              {mostrarProxTurma && (
                <div style={{ marginTop: 12, padding: 12, background: 'var(--accent-bg)', borderRadius: 'var(--r)', border: '1px solid var(--accent-soft)' }}>
                  <label style={labelStyle}>Próxima turma — chamar em: *</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input type="date" style={{ ...inp, flex: 1 }} value={proxTurmaData} onChange={e => setProxTurmaData(e.target.value)} />
                    <input type="time" style={{ ...inp, width: 110 }} value={proxTurmaHora} onChange={e => setProxTurmaHora(e.target.value)} />
                  </div>
                  <button onClick={confirmarProxTurma} disabled={!proxTurmaData}
                    style={{ ...btnPrimary, background: 'var(--accent)', marginTop: 8, width: '100%', opacity: proxTurmaData ? 1 : 0.5 }}>
                    Marcar próxima turma
                  </button>
                </div>
              )}

              {mostrarGanho && (
                <ModalGanhoVincular lead={lead} turma={turmaSelecionada} onFechar={() => { setMostrarGanho(false); onFechar() }} />
              )}

              {mostrarPerda && (
                <div style={{ marginTop: 12, padding: 12, background: 'var(--red-bg)', borderRadius: 'var(--r)', border: '1px solid var(--red)' }}>
                  <label style={labelStyle}>Motivo da perda *</label>
                  <select style={{ ...inp, cursor: 'pointer' }} value={motivoSelecionado} onChange={e => setMotivoSelecionado(e.target.value)}>
                    <option value="">Selecione</option>
                    {motivosPerda.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
                  </select>
                  <button onClick={confirmarPerda} disabled={!motivoSelecionado}
                    style={{ ...btnPrimary, background: 'var(--red)', marginTop: 8, width: '100%', opacity: motivoSelecionado ? 1 : 0.5 }}>
                    Confirmar perda
                  </button>
                </div>
              )}
            </div>

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 8 }}>Andamentos</div>

              {/* Registro ESTRUTURADO de ligação — pra IA saber o que já foi feito */}
              {!mostrarLig
                ? <button onClick={() => setMostrarLig(true)} style={{ ...btnPrimary, background: 'var(--accent-bg)', color: 'var(--accent-soft)', marginBottom: 10 }}>Registrar ligação/atendimento</button>
                : (
                  <div style={{ background: 'var(--bg)', border: '1px solid var(--accent-soft)', borderRadius: 'var(--r)', padding: 12, marginBottom: 12 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)', marginBottom: 10 }}>O que rolou na ligação?</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, color: 'var(--text-2)' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}><input type="checkbox" checked={lig.entendeu} onChange={e => setLig({ ...lig, entendeu: e.target.checked })} /> Entendi o negócio dela</label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}><input type="checkbox" checked={lig.explicou} onChange={e => setLig({ ...lig, explicou: e.target.checked })} /> Expliquei o curso</label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                        <input type="checkbox" checked={lig.passouPreco} onChange={e => setLig({ ...lig, passouPreco: e.target.checked })} /> Passei o preço
                        {lig.passouPreco && <input style={{ ...inp, width: 100, marginLeft: 4 }} placeholder="R$ valor" value={lig.preco} onChange={e => setLig({ ...lig, preco: e.target.value })} />}
                      </label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input style={{ ...inp, flex: 1 }} placeholder="Prazo do lote (ex: 3 dias)" value={lig.loteprazo} onChange={e => setLig({ ...lig, loteprazo: e.target.value })} />
                      </div>
                      <input style={inp} placeholder="Situação / objeção (ex: vai pensar, achou caro)" value={lig.situacao} onChange={e => setLig({ ...lig, situacao: e.target.value })} />
                      <input style={inp} placeholder="Próximo passo (ex: retornar quinta 14h)" value={lig.proximo} onChange={e => setLig({ ...lig, proximo: e.target.value })} />
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                      <button onClick={registrarLigacao} style={btnPrimary}>Registrar</button>
                      <button onClick={() => setMostrarLig(false)} style={{ background: 'none', border: 'none', color: 'var(--text-faint)', fontSize: 12, cursor: 'pointer' }}>cancelar</button>
                    </div>
                  </div>
                )}

              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <input style={inp} placeholder="Adicionar anotação..." value={novoAndamento} onChange={e => setNovoAndamento(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') adicionarAndamento() }} />
                <button onClick={adicionarAndamento} style={btnPrimary}>+</button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                {andamentos.map(a => (
                  <div key={a.id} style={{ padding: 10, background: 'var(--bg)', borderRadius: 'var(--r-sm)', fontSize: 12 }}>
                    <div style={{ color: 'var(--text-2)' }}>{a.observacao}</div>
                    <div style={{ color: 'var(--text-faint)', fontSize: 10, marginTop: 4 }}>
                      {a.tipo && a.tipo !== 'observacao' && <span style={{ color: 'var(--accent-soft)', marginRight: 6 }}>[{a.tipo}]</span>}
                      {a.vendedor_id && nomeUsuario(a.vendedor_id) && <span style={{ color: 'var(--text-muted)', marginRight: 6 }}>{nomeUsuario(a.vendedor_id)}</span>}
                      {new Date(a.criado_em).toLocaleString('pt-BR')}
                    </div>
                  </div>
                ))}
                {andamentos.length === 0 && <p style={{ fontSize: 12, color: 'var(--text-faint)' }}>Nenhum andamento registrado.</p>}
              </div>
            </div>
          </>
        )}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
          <div>
            {!novoLead && lead && podeExcluir && (
              <button onClick={excluir} disabled={excluindo}
                style={{ background: 'var(--red-bg)', color: 'var(--red)', border: '1px solid var(--red)', borderRadius: 'var(--r)', padding: '8px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer', opacity: excluindo ? 0.6 : 1 }}>
                {excluindo ? 'Excluindo...' : 'Excluir lead'}
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={onFechar} style={btnSecondary}>Cancelar</button>
            <button onClick={salvar} disabled={!form.nome} style={{ ...btnPrimary, opacity: form.nome ? 1 : 0.5 }}>
              {novoLead ? 'Criar lead' : 'Salvar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function ResumoIA({ leadId }: { leadId: string }) {
  const [dados, setDados] = useState<any>(null)
  const [em, setEm] = useState<string | null>(null)
  const [stale, setStale] = useState(false)
  const [temMsg, setTemMsg] = useState(true)
  const [gerando, setGerando] = useState(false)
  const [erro, setErro] = useState('')
  const [aberto, setAberto] = useState(true)

  useEffect(() => {
    let vivo = true
    fetchAuth('/api/lead/resumo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ leadId, forcar: false }) })
      .then(r => r.json()).then(j => { if (vivo && j.ok) { setDados(j.resumo); setEm(j.em); setStale(j.stale); setTemMsg(j.temMensagens !== false) } }).catch(() => {})
    return () => { vivo = false }
  }, [leadId])

  async function gerar() {
    setGerando(true); setErro('')
    try {
      const j = await fetchAuth('/api/lead/resumo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ leadId, forcar: true }) }).then(r => r.json())
      if (j.ok) { setDados(j.resumo); setEm(j.em); setStale(false) } else setErro(j.error || 'falha ao gerar')
    } catch { setErro('falha ao gerar') } finally { setGerando(false) }
  }

  const Chip = ({ txt, cor }: { txt: string; cor: string }) => (
    <span style={{ fontSize: 11, fontWeight: 600, color: cor, background: 'var(--surface-2)', border: `1px solid ${cor}`, borderRadius: 20, padding: '2px 9px' }}>{txt}</span>
  )
  const corTemp = (t: string) => t === 'quente' ? '#ef4444' : t === 'morno' ? 'var(--amber)' : '#60a5fa'
  const corCurso = (c: string) => c === 'sim' ? 'var(--green)' : c === 'parcial' ? 'var(--amber)' : 'var(--red)'
  const lblCurso = (c: string) => c === 'sim' ? 'Curso explicado' : c === 'parcial' ? 'Curso explicado em parte' : 'Curso não explicado'
  const emFmt = em ? new Date(em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''

  return (
    <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px', marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button onClick={() => setAberto(a => !a)} style={{ background: 'none', border: 'none', color: 'var(--text-2)', fontSize: 13, fontWeight: 700, cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ color: 'var(--text-faint)' }}>{aberto ? '▾' : '▸'}</span> <Sparkles size={13} /> Resumo IA
        </button>
        {stale && dados && <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--amber)', background: 'var(--amber-bg)', border: '1px solid var(--amber)', borderRadius: 20, padding: '1px 8px' }}>desatualizado</span>}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          {em && <span style={{ fontSize: 10, color: 'var(--text-faint)' }}>{emFmt}</span>}
          <button onClick={gerar} disabled={gerando} title="Atualizar resumo"
            style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 'var(--r-sm)', color: stale ? 'var(--amber)' : 'var(--text-muted)', fontSize: 11, padding: '3px 8px', cursor: gerando ? 'default' : 'pointer' }}>
            {gerando ? '...' : dados ? 'Atualizar' : 'Gerar'}
          </button>
        </div>
      </div>

      {aberto && (
        <div style={{ marginTop: 10 }}>
          {erro && <div style={{ fontSize: 11, color: 'var(--red)', marginBottom: 6 }}>{erro}</div>}
          {gerando && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>Lendo a conversa e os andamentos...</div>}
          {!gerando && !dados && (
            <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
              {temMsg ? 'Ainda não há resumo. ' : 'Sem conversa registrada ainda. '}
              {temMsg && <button onClick={gerar} style={{ background: 'var(--accent)', border: 'none', borderRadius: 'var(--r-sm)', color: 'var(--on-accent)', fontSize: 11, padding: '4px 10px', cursor: 'pointer' }}>Gerar resumo</button>}
            </div>
          )}
          {!gerando && dados && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {dados.temperatura && <Chip txt={`${dados.temperatura}`} cor={corTemp(dados.temperatura)} />}
                {dados.jaExplicouCurso && <Chip txt={lblCurso(dados.jaExplicouCurso)} cor={corCurso(dados.jaExplicouCurso)} />}
              </div>
              {dados.ondeParou && <div style={{ fontSize: 12, color: 'var(--text)' }}><b style={{ color: 'var(--text-muted)' }}>Onde parou:</b> {dados.ondeParou}</div>}
              {Array.isArray(dados.resumo) && dados.resumo.length > 0 && (
                <ul style={{ margin: 0, paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {dados.resumo.map((b: string, i: number) => <li key={i} style={{ fontSize: 12, color: 'var(--text-2)' }}>{b}</li>)}
                </ul>
              )}
              {dados.objecoes && !/^nenhuma$/i.test(dados.objecoes) && <div style={{ fontSize: 12, color: 'var(--text-2)' }}><b style={{ color: 'var(--amber)' }}>Objeções:</b> {dados.objecoes}</div>}
              {/* O "Próximo passo" de um resumo VELHO é uma ordem errada com cara de ordem certa.
                  Foi assim que ligaram três vezes pra uma cliente que já tinha pago: o resumo era
                  de antes do pagamento e mandava "ligar pra confirmar". Verde e afirmativo, igual
                  ao de um resumo fresco. Quando está velho, vira aviso e diz de quando é. */}
              {dados.proximoPasso && (
                <div style={{ fontSize: 12, color: 'var(--text)', background: 'var(--surface-2)', borderLeft: `3px solid ${stale ? 'var(--amber)' : 'var(--green)'}`, borderRadius: 'var(--r-sm)', padding: '6px 10px' }}>
                  <b style={{ color: stale ? 'var(--amber)' : 'var(--green)' }}>
                    {stale ? `Próximo passo (de ${emFmt} — desatualizado):` : 'Próximo passo:'}
                  </b> {dados.proximoPasso}
                  {stale && (
                    <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 5 }}>
                      O lead teve atividade depois disto. Atualize o resumo antes de agir.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const TAG_MAIA: React.CSSProperties = { fontSize: 10.5, fontWeight: 700, color: '#a78bfa', background: 'rgba(167,139,250,.12)', border: '1px solid rgba(167,139,250,.35)', borderRadius: 999, padding: '1px 8px' }
// o que aconteceu com a chamada, numa palavra (status em lib/chamadas.ts)
function situacaoChamada(c: any) {
  if (c.status === 'em_andamento') return 'acontecendo agora'
  if (c.duracao_seg > 0) return `durou ${Math.max(1, Math.round(c.duracao_seg / 60))} min${c.status === 'transcrita' ? ' · transcrita' : ''}`
  if (c.status === 'erro') return 'deu erro'
  if (c.status === 'aguardando') return Date.now() - new Date(c.criado_em).getTime() > 30 * 6e4 ? 'ninguém entrou' : 'esperando a pessoa entrar'
  return 'encerrada sem conversa'
}
// se a mensagem que a gente mandou chegou (escola: enviada/entregue/lida/falha · Maia: enviado/entregue/lido/falhou)
function statusMsg(s?: string | null): { rotulo: string; falhou?: boolean } | null {
  if (!s) return null
  if (/^fal/.test(s)) return { rotulo: '⚠ não entregue', falhou: true }
  if (/^lid/.test(s)) return { rotulo: '✓✓ lida' }
  if (/^entreg/.test(s)) return { rotulo: '✓✓' }
  if (/^envi/.test(s)) return { rotulo: '✓' }
  return null
}

function ChatLead({ lead }: { lead: Lead }) {
  const [mensagens, setMensagens] = useState<any[]>([])
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [gravando, setGravando] = useState(false)
  const [conversaId, setConversaId] = useState<string | null>(null)
  const [mostrarVincular, setMostrarVincular] = useState(false)
  const [buscaConv, setBuscaConv] = useState('')
  const [convResultados, setConvResultados] = useState<any[]>([])
  const gravadorRef = useRef<GravadorOpus | null>(null)
  const fimRef = useRef<HTMLDivElement | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const txtRef = useRef<HTMLTextAreaElement | null>(null)
  // copiloto (sugestão de IA)
  const [sugerindo, setSugerindo] = useState(false)
  const [sugestao, setSugestao] = useState<{ objecao: string; dica: string } | null>(null)
  // templates aprovados (reabrir conversa fora das 24h)
  const [templates, setTemplates] = useState<any[]>([])
  const [mostrarTpl, setMostrarTpl] = useState(false)
  const [tplEnviando, setTplEnviando] = useState('')
  useEffect(() => {
    fetchAuth('/api/followup-templates').then(r => r.json()).then(j => {
      if (j?.ok) setTemplates((j.templates || []).filter((t: any) => t.status === 'aprovado'))
    }).catch(() => { })
  }, [])

  // modelos do NÚMERO DA MAIA (21/12/2026): com a conversa lá e passadas as 24 h, o card só deixava texto (e a Meta recusava).
  // Lista os aprovados da Maia (/api/maia-caixa?modelos=1) e manda pelo número dela; os modelos da escola não servem lá.
  const [modelosMaia, setModelosMaia] = useState<any[] | null>(null)
  async function abrirModelosMaia() {
    setMostrarTpl(true); setErro('')
    if (modelosMaia) return
    const j = await fetchAuth('/api/maia-caixa?modelos=1').then(r => r.json()).catch(() => null)
    setModelosMaia(j?.ok ? j.modelos || [] : [])
  }
  async function enviarModeloMaia(nome: string) {
    if (!maia?.conversas?.[0]) return
    setTplEnviando(nome); setErro('')
    try {
      const j = await fetchAuth('/api/maia-caixa', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: maia.conversas[0].id, acao: 'modelo', modelo: nome, leadId: lead.id }),
      }).then(r => r.json())
      if (j.ok) { setMostrarTpl(false); await carregarExtras() } else setErro(j.erro || 'falha ao enviar o modelo pelo número da Maia')
    } catch { setErro('erro de rede ao enviar o modelo') }
    finally { setTplEnviando('') }
  }

  async function enviarTemplateSel(templateId: string) {
    setTplEnviando(templateId); setErro('')
    try {
      const r = await fetchAuth('/api/wa/enviar-template', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId: lead.id, templateId }),
      })
      const j = await r.json()
      if (j.ok) { setMostrarTpl(false); carregar() }
      else setErro(j.error || 'falha ao enviar template')
    } catch { setErro('erro de rede ao enviar template') }
    finally { setTplEnviando('') }
  }
  // caixa de mensagem cresce conforme o texto (volta ao tamanho ao limpar)
  useEffect(() => { const t = txtRef.current; if (t) { t.style.height = 'auto'; t.style.height = Math.min(Math.max(t.scrollHeight, 76), 160) + 'px' } }, [texto])

  async function sugerirResposta() {
    setSugerindo(true); setSugestao(null); setErro('')
    try {
      const r = await fetchAuth('/api/copiloto/sugerir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ leadId: lead.id }) })
      const j = await r.json()
      if (!j.ok) { setErro(j.error || 'Não consegui sugerir agora.'); return }
      setTexto(j.rascunho || '')
      setSugestao({ objecao: j.objecao || 'nenhuma', dica: j.dica || '' })
      setTimeout(() => txtRef.current?.focus(), 50)
    } catch { setErro('Falha ao falar com o copiloto.') }
    finally { setSugerindo(false) }
  }

  async function buscarConversas(termo: string) {
    const t = termo.trim()
    if (!t) { setConvResultados([]); return }
    const tel = t.replace(/\D/g, '')
    let q = supabase.from('wa_conversas').select('id, nome, telefone, lead_id')
      .order('ultima_msg_em', { ascending: false, nullsFirst: false }).limit(12)
    q = tel.length >= 3 ? q.ilike('telefone', `%${tel}%`) : q.ilike('nome', `%${t}%`)
    const { data } = await q
    setConvResultados(data || [])
  }

  async function vincularConversa(convId: string) {
    await supabase.from('wa_conversas').update({ lead_id: lead.id }).eq('id', convId)
    setMostrarVincular(false); setBuscaConv(''); setConvResultados([])
    carregar()
  }

  // O NÚMERO DA MAIA E AS CHAMADAS NO CARD (30/11/2026, pedido do Nando: lead do funil da Maia abria "Nenhuma mensagem" e
  // a chamada que o Rick tentou não deixava rastro). A conversa do número da Maia vem de /api/maia-caixa?lead= (só admin ou
  // quem tem a caixa do WhatsApp; sem acesso, fica só a da escola) e as chamadas de /api/chamadas?lead=. Tudo numa linha só.
  const [maia, setMaia] = useState<{ conversas: any[]; mensagens: any[] } | null>(null)
  const [chamadas, setChamadas] = useState<any[]>([])
  const voltasRef = useRef(0)
  async function carregarExtras() {
    const [m, c] = await Promise.all([
      fetchAuth(`/api/maia-caixa?lead=${lead.id}`).then(r => r.ok ? r.json() : null).catch(() => null),
      fetchAuth(`/api/chamadas?lead=${lead.id}`).then(r => r.json()).catch(() => null),
    ])
    if (m) setMaia(m.ok && m.conversas?.length ? { conversas: m.conversas, mensagens: m.mensagens || [] } : null)
    if (c?.ok) setChamadas(c.chamadas || [])
  }

  // o que já está na tela: o intervalo guarda a função do momento em que foi criado, então lê daqui
  const mensagensRef = useRef<any[]>([])
  async function carregar() {
    const sufixo = (lead.whatsapp || '').replace(/\D/g, '').slice(-8)
    const { data: conv } = await supabase.from('wa_conversas')
      .select('id')
      .or(`lead_id.eq.${lead.id}${sufixo ? `,telefone.ilike.%${sufixo}%` : ''}`)
    const ids = (conv || []).map((c: any) => c.id)
    if (ids.length === 0) { mensagensRef.current = []; setMensagens([]) }
    else {
      const lista = await lerMensagens(ids, mensagensRef.current)
      if (lista) { mensagensRef.current = lista; setMensagens(lista) }
    }
    // número da Maia e chamadas: a cada 15 s (uma volta em três); depois de enviar, na hora
    if (voltasRef.current++ % 3 === 0) await carregarExtras()
  }

  useEffect(() => {
    voltasRef.current = 0; setMaia(null); setChamadas([])
    carregar()
    return aCada(carregar, 5000)
  }, [lead.id])

  // a linha do tempo: escola + Maia + chamadas, por hora
  const linha = useMemo(() => {
    const l: any[] = mensagens.map(m => ({ ...m, canal: 'escola', enviada: m.direcao === 'enviada' }))
    // 'interno' / 'acao' = anotação da IA ("[salvar_dados] …"), nunca foi pro cliente
    for (const m of (maia?.mensagens || []).filter((x: any) => x.status !== 'interno' && x.tipo !== 'acao')) l.push({
      id: 'maia-' + m.id, canal: 'maia', enviada: m.autor !== 'cliente', autor: m.autor, tipo: 'texto',
      texto: m.texto || `[${m.tipo}]`, criado_em: m.criado_em, status: m.status, erro: m.erro,
    })
    for (const c of chamadas) l.push({ id: 'ch-' + c.id, evento: true, criado_em: c.criado_em, chamada: c })
    return l.sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)))
  }, [mensagens, maia, chamadas])
  const ultEscola = mensagens.length ? String(mensagens[mensagens.length - 1].criado_em) : ''
  const ultMaia = maia?.mensagens.length ? String(maia.mensagens[maia.mensagens.length - 1].criado_em) : ''
  // responde pelo número em que a conversa está viva: o da Maia, se a última mensagem foi lá
  const pelaMaia = !!maia && ultMaia >= ultEscola
  const doisNumeros = mensagens.length > 0 && !!maia?.mensagens.length

  useEffect(() => { fimRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [linha.length])

  async function enviarTexto() {
    if (!texto.trim()) return
    setEnviando(true); setErro('')
    try {
      if (pelaMaia && maia) {
        // mesmo caminho da caixa da Maia: manda pelo número dela, grava como do time e a IA para nessa conversa
        const j = await fetchAuth('/api/maia-caixa', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: maia.conversas[0].id, acao: 'responder', texto }),
        }).then(r => r.json())
        if (j.ok) { setTexto(''); await carregarExtras() } else { setErro(j.erro || 'falha ao enviar pelo número da Maia'); if (j.foraJanela) abrirModelosMaia() }
        return
      }
      const res = await fetchAuth('/api/wa/enviar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId: lead.id, telefone: lead.whatsapp, texto }),
      })
      const json = await res.json()
      if (json.ok) { setTexto(''); carregar() }
      else if (json.foraJanela) { setErro('Fora das 24h — o cliente não respondeu recentemente, o WhatsApp bloqueia texto livre. Reabra com um template abaixo'); setMostrarTpl(true) }
      else setErro(json.error || 'falha ao enviar')
    } catch (e: any) { setErro((e && e.message) || 'erro de rede') }
    finally { setEnviando(false) }
  }

  async function iniciarGravacao() {
    setErro('')
    try {
      gravadorRef.current = await iniciarGravacaoOpus()
      setGravando(true)
    } catch {
      setErro('Sem acesso ao microfone')
    }
  }

  async function pararGravacao() {
    const g = gravadorRef.current
    gravadorRef.current = null
    setGravando(false)
    if (!g) return
    setEnviando(true)
    try {
      // OGG/Opus nativo: WhatsApp não reconverte e a reprodução em 1.5x/2x funciona
      const audioBase64 = await g.parar()
      const res = await fetchAuth('/api/wa/enviar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId: lead.id, telefone: lead.whatsapp, audioBase64 }),
      })
      const json = await res.json()
      if (json.ok) carregar(); else setErro(json.error || 'falha ao enviar audio')
    } catch (e: any) { setErro((e && e.message) || 'erro ao processar áudio') }
    finally { setEnviando(false) }
  }

  async function enviarAnexo(file: File) {
    setEnviando(true); setErro('')
    try {
      const ehImagem = file.type.startsWith('image/')
      const ext = (file.name.split('.').pop() || (ehImagem ? 'jpg' : 'pdf')).toLowerCase()
      const reader = new FileReader()
      reader.onloadend = async () => {
        try {
          const res = await fetchAuth('/api/wa/enviar', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              leadId: lead.id, telefone: lead.whatsapp,
              anexoBase64: reader.result, anexoNome: file.name,
              anexoTipo: ehImagem ? 'imagem' : 'documento', anexoExt: ext,
            }),
          })
          const json = await res.json()
          if (json.ok) carregar()
          else setErro(json.error || 'falha ao enviar anexo')
        } catch (e: any) { setErro((e && e.message) || 'erro de rede') }
        finally { setEnviando(false) }
      }
      reader.readAsDataURL(file)
    } catch { setErro('falha ao ler arquivo'); setEnviando(false) }
  }

  function renderMidia(m: any) {
    if (m.tipo === 'imagem' && m.midia_url) return <img src={m.midia_url} style={{ maxWidth: '100%', borderRadius: 'var(--r)', marginTop: 4 }} />
    if (m.tipo === 'audio' && m.midia_url) return <audio controls src={m.midia_url} style={{ width: '100%', marginTop: 4, height: 34 }} />
    if (m.tipo === 'video' && m.midia_url) return <video controls src={m.midia_url} style={{ maxWidth: '100%', borderRadius: 'var(--r)', marginTop: 4 }} />
    if (m.tipo === 'documento' && m.midia_url) return <a href={m.midia_url} target="_blank" rel="noreferrer" style={{ color: 'var(--blue)', fontSize: 12 }}>{m.texto || 'documento'}</a>
    if (m.tipo === 'audio' && !m.midia_url) return <span style={{ fontSize: 12, opacity: 0.8 }}>Áudio</span>
    return null
  }

  return (
    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em', display: 'flex', alignItems: 'center', gap: 8 }}>
          WhatsApp
          {maia && <span style={{ ...TAG_MAIA, textTransform: 'none', letterSpacing: 0 }}>{doisNumeros ? 'Escola + número da Maia' : 'Número da Maia'}</span>}
        </div>
        <button onClick={() => { setMostrarVincular(v => !v); setBuscaConv(''); setConvResultados([]) }}
          style={{ background: 'none', border: '1px solid var(--border)', borderRadius: 'var(--r-sm)', color: 'var(--text-muted)', fontSize: 11, padding: '4px 8px', cursor: 'pointer' }}>
          <Link2 size={14} /> Vincular conversa
        </button>
      </div>
      {mostrarVincular && (
        <div style={{ marginBottom: 8, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--r)', padding: 10 }}>
          <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 6 }}>Busca por nome ou telefone e vincula a este lead — útil quando o cliente fala de um número diferente do cadastrado.</div>
          <input style={inp} placeholder="Nome ou telefone..." value={buscaConv}
            onChange={e => { setBuscaConv(e.target.value); buscarConversas(e.target.value) }} />
          <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 160, overflowY: 'auto' }}>
            {convResultados.map(c => (
              <button key={c.id} onClick={() => vincularConversa(c.id)}
                style={{ textAlign: 'left', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--r-sm)', padding: '6px 8px', color: 'var(--text)', fontSize: 12, cursor: 'pointer' }}>
                {c.nome || c.telefone} <span style={{ color: 'var(--text-faint)' }}>· {c.telefone}</span>
                {c.lead_id && <span style={{ color: 'var(--amber)' }}> (já vinculada)</span>}
              </button>
            ))}
            {buscaConv && convResultados.length === 0 && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>Nenhuma conversa encontrada.</div>}
          </div>
        </div>
      )}
      <div style={{ background: 'var(--bg)', borderRadius: 'var(--r)', padding: 12, maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {linha.length === 0 && <p style={{ fontSize: 12, color: 'var(--text-faint)', textAlign: 'center', margin: '12px 0' }}>Nenhuma mensagem ainda. Manda a primeira!</p>}
        {linha.map(m => {
          if (m.evento) {
            const c = m.chamada
            return (
              <div key={m.id} style={{ alignSelf: 'center', fontSize: 11.5, color: 'var(--text-muted)', background: 'var(--surface)', border: '1px dashed var(--border)', borderRadius: 'var(--r-pill)', padding: '4px 12px', textAlign: 'center', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Phone size={12} /> Chamada{c.com_video ? ' de vídeo' : ''} criada por {(c.criado_por_nome || 'alguém').split(' ')[0]} · {new Date(c.criado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · <b style={{ color: 'var(--text-2)' }}>{situacaoChamada(c)}</b>
              </div>
            )
          }
          const eu = m.enviada
          const st = statusMsg(m.status)
          return (
            <div key={m.id} style={{ alignSelf: eu ? 'flex-end' : 'flex-start', maxWidth: '78%' }}>
              <div style={{ background: eu ? '#075E54' : 'var(--surface)', border: eu ? 'none' : '1px solid var(--border)', borderRadius: 10, padding: '8px 10px' }}>
                {(m.canal === 'maia' && eu) || doisNumeros ? (
                  <div style={{ fontSize: 9.5, fontWeight: 700, color: eu ? '#a7f3d0' : 'var(--text-faint)', marginBottom: 3 }}>
                    {m.canal === 'maia' ? `Número da Maia${eu ? ' · ' + (m.autor === 'ia' ? 'Maia (IA)' : m.autor === 'dono' ? 'time' : 'automático') : ''}` : 'Número da escola'}
                  </div>
                ) : null}
                {m.texto && m.tipo === 'texto' && <div style={{ fontSize: 13, color: eu ? 'var(--on-accent)' : 'var(--text)', whiteSpace: 'pre-wrap' }}>{m.texto}</div>}
                {m.tipo !== 'texto' && (
                  <>
                    {renderMidia(m)}
                    {m.texto && m.tipo !== 'documento' && <div style={{ fontSize: 12, color: eu ? '#e6f4ea' : 'var(--text-2)', whiteSpace: 'pre-wrap', marginTop: 4 }}>{m.texto}</div>}
                  </>
                )}
                <div style={{ fontSize: 9, color: eu ? '#a7f3d0' : 'var(--text-faint)', marginTop: 4, textAlign: 'right' }}>
                  {new Date(m.criado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  {eu && st && <span style={{ marginLeft: 6, color: st.falhou ? '#fecaca' : undefined, fontWeight: st.falhou ? 700 : 400 }} title={m.erro || ''}>{st.rotulo}</span>}
                </div>
              </div>
            </div>
          )
        })}
        <div ref={fimRef} />
      </div>

      {sugestao && (
        <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 'var(--r)', background: 'var(--glass-field)', border: '1px solid var(--glass-border)', fontSize: 12 }}>
          <span style={{ color: '#a78bfa', fontWeight: 700 }}>Copiloto</span>
          {sugestao.objecao && sugestao.objecao !== 'nenhuma' && <span style={{ color: 'var(--text-2)' }}> · objeção: <b>{sugestao.objecao}</b></span>}
          {sugestao.dica && <div style={{ color: 'var(--text-2)', marginTop: 2 }}>{sugestao.dica}</div>}
          <div style={{ color: '#6b7280', marginTop: 2, fontSize: 11 }}>Rascunho na caixa abaixo — revise e envie.</div>
        </div>
      )}

      {mostrarTpl && pelaMaia && (
        <div style={{ marginTop: 10, padding: 10, borderRadius: 'var(--r)', background: 'var(--bg)', border: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em' }}><FileText size={12} /> Modelo pelo número da Maia</div>
            <button onClick={() => setMostrarTpl(false)} style={{ background: 'none', border: 'none', color: 'var(--text-faint)', cursor: 'pointer', fontSize: 14 }}>✕</button>
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--text-faint)', marginBottom: 8 }}>Aprovados pela Meta: reabrem a conversa mesmo depois de 24h. O nome e o negócio entram sozinhos. Depois de mandar, a IA para nessa conversa.</div>
          {modelosMaia === null ? (
            <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>Carregando…</div>
          ) : modelosMaia.length === 0 ? (
            <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>Nenhum modelo da Maia aprovado agora. Dá pra chamar pelo número da escola.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {modelosMaia.map(m => (
                <button key={m.nome} onClick={() => enviarModeloMaia(m.nome)} disabled={!!tplEnviando}
                  style={{ textAlign: 'left', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--r)', padding: '8px 10px', cursor: tplEnviando ? 'default' : 'pointer', opacity: tplEnviando && tplEnviando !== m.nome ? 0.5 : 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)' }}>{m.titulo}{tplEnviando === m.nome && <span style={{ color: 'var(--text-faint)', fontWeight: 400 }}> · enviando…</span>}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, whiteSpace: 'pre-wrap', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{m.texto}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {mostrarTpl && !pelaMaia && (
        <div style={{ marginTop: 10, padding: 10, borderRadius: 'var(--r)', background: 'var(--bg)', border: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em' }}><FileText size={12} /> Enviar template</div>
            <button onClick={() => setMostrarTpl(false)} style={{ background: 'none', border: 'none', color: 'var(--text-faint)', cursor: 'pointer', fontSize: 14 }}>✕</button>
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--text-faint)', marginBottom: 8 }}>Aprovados pela Meta — reabrem a conversa mesmo fora das 24h. As variáveis (nome, curso, cidade, datas, preço) são preenchidas automaticamente com os dados do lead.</div>
          {templates.length === 0 ? (
            <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>Nenhum template aprovado disponível.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
              {templates.map(t => (
                <button key={t.id} onClick={() => enviarTemplateSel(t.id)} disabled={!!tplEnviando}
                  style={{ textAlign: 'left', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--r)', padding: '8px 10px', cursor: tplEnviando ? 'default' : 'pointer', opacity: tplEnviando && tplEnviando !== t.id ? 0.5 : 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)' }}>{t.titulo || t.nome_meta}{tplEnviando === t.id && <span style={{ color: 'var(--text-faint)', fontWeight: 400 }}> · enviando…</span>}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, whiteSpace: 'pre-wrap', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{t.corpo}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'flex-end' }}>
        {/* ⚠️ Estes botões herdam o estilo do botão principal e trocam só o fundo. Sem cor própria, o ícone
            saía na cor feita pra ficar SOBRE a marca (branco) e sumia no tema claro (14/09/2026). */}
        <input ref={fileRef} type="file" style={{ display: 'none' }}
          accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt"
          onChange={e => { const f = e.target.files?.[0]; if (f) enviarAnexo(f); e.target.value = '' }} />
        {!pelaMaia && <button onClick={() => fileRef.current?.click()} disabled={enviando || gravando} title="Anexar arquivo"
          style={{ ...btnPrimary, background: 'var(--surface-2)', color: 'var(--text-2)', minWidth: 44, padding: '8px' }}><Paperclip size={15} /></button>}
        <button onClick={sugerirResposta} disabled={sugerindo || gravando} title="Sugerir resposta (Copiloto IA)"
          style={{ ...btnPrimary, background: 'var(--surface-2)', color: 'var(--text-2)', minWidth: 44, padding: '8px' }}>{sugerindo ? '…' : <Sparkles size={15} />}</button>
        {<button onClick={() => { if (pelaMaia && !mostrarTpl) abrirModelosMaia(); else { setMostrarTpl(v => !v); setErro('') } }} disabled={gravando} title={pelaMaia ? 'Modelo pelo número da Maia (reabre depois de 24h)' : 'Enviar template aprovado (reabre fora das 24h)'}
          style={{ ...btnPrimary, background: mostrarTpl ? 'var(--accent)' : 'var(--surface-2)', color: mostrarTpl ? 'var(--on-accent)' : 'var(--text-2)', minWidth: 44, padding: '8px' }}><FileText size={15} /></button>}
        <textarea ref={txtRef} rows={3} style={{ ...inp, flex: 1, resize: 'none', minHeight: 76, maxHeight: 160, lineHeight: 1.4, fontFamily: 'inherit' }}
          placeholder="Mensagem... (Shift+Enter pula linha)" value={texto} disabled={gravando}
          onChange={e => setTexto(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviarTexto() } }} />
        {texto.trim() ? (
          <button onClick={enviarTexto} disabled={enviando}
            style={{ ...btnPrimary, background: '#25D366', minWidth: 70 }}>
            {enviando ? '...' : 'Enviar'}
          </button>
        ) : pelaMaia ? (
          <button disabled style={{ ...btnPrimary, background: '#25D366', minWidth: 70, opacity: 0.5 }}>Enviar</button>
        ) : gravando ? (
          <button onClick={pararGravacao}
            style={{ ...btnPrimary, background: 'var(--red)', minWidth: 70 }}>
            ⏹ Parar
          </button>
        ) : (
          <button onClick={iniciarGravacao} disabled={enviando} title="Gravar áudio"
            style={{ ...btnPrimary, background: 'var(--surface-2)', color: 'var(--text-2)', minWidth: 70 }}>
            <Mic size={15} />
          </button>
        )}
      </div>
      {pelaMaia && <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 6 }}>Vai pelo número da Maia (texto ou modelo). Quando tu manda, a IA para nessa conversa (pra devolver: caixa da Maia, no WhatsApp).</div>}
      {gravando && <div style={{ fontSize: 11, color: 'var(--red)', marginTop: 6 }}>● Gravando... clica em Parar pra enviar</div>}
      {erro && <div style={{ fontSize: 11, color: 'var(--red)', marginTop: 6 }}>{erro}</div>}
    </div>
  )
}

interface ModalGanhoVincularProps {
  lead: Lead
  turma: Turma | undefined
  onFechar: () => void
}

function ModalGanhoVincular({ lead, turma, onFechar }: ModalGanhoVincularProps) {
  const [matriculas, setMatriculas] = useState<MatriculaDisponivel[]>([])
  const [matriculaSelecionada, setMatriculaSelecionada] = useState<string>('')
  const [motivoGanho, setMotivoGanho] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [mensagem, setMensagem] = useState('')
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    if (turma) carregarMatriculas()
  }, [turma])

  async function carregarMatriculas() {
    if (!turma) return
    setCarregando(true)
    
    const { data } = await supabase.from('matriculas')
      .select('id, aluno_id, valor_pago, data_compra, lead_id, forma_pagamento, status, alunos(nome, cpf)')
      .eq('turma_id', turma.id)
      .order('data_compra', { ascending: false })

    if (data) {
      // 19/10: cortesia e matrícula cancelada não são venda pra vincular a um lead (senão escondem o "Cadastrar nova venda")
      const disponiveis = data
        .filter((m: any) => (!m.lead_id || m.lead_id === lead.id) && m.forma_pagamento !== 'cortesia' && m.status !== 'cancelada')
        .map((m: any) => ({
          id: m.id, aluno_id: m.aluno_id, valor_pago: m.valor_pago,
          data_compra: m.data_compra, aluno_nome: m.alunos?.nome, aluno_cpf: m.alunos?.cpf,
        }))
      setMatriculas(disponiveis)
    }
    setCarregando(false)
  }

  async function confirmar() {
    if (!matriculaSelecionada || !turma) return
    setSalvando(true); setMensagem('')

    const mat = matriculas.find(m => m.id === matriculaSelecionada)
    if (!mat) { setSalvando(false); return }

    await supabase.from('matriculas').update({ lead_id: lead.id, vendedor_id: lead.vendedor_id || null }).eq('id', matriculaSelecionada)

    await supabase.from('leads').update({
      etapa: 'ganho',
      data_ganho: new Date().toISOString(),
      valor_venda: mat.valor_pago,
      matricula_id: matriculaSelecionada,
      motivo_ganho: motivoGanho.trim() || null,
      atualizado_em: new Date().toISOString(),
    }).eq('id', lead.id)
    // dispara a COMPRA pro Meta (CAPI) — marca a venda na campanha (não bloqueia)
    fetchAuth('/api/capi/purchase', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matricula_id: matriculaSelecionada }) }).catch(() => { })

    // Cancela tarefas pendentes (ganho encerra o ciclo)
    await supabase.from('tarefas_lead').update({
      cancelada: true,
      cancelada_em: new Date().toISOString(),
      atualizado_em: new Date().toISOString(),
    })
      .eq('lead_id', lead.id)
      .eq('concluida', false)
      .eq('cancelada', false)

    await supabase.from('lead_andamentos').insert({
      lead_id: lead.id, vendedor_id: lead.vendedor_id,
      tipo: 'mudanca_etapa',
      etapa_anterior: lead.etapa, etapa_nova: 'ganho',
      observacao: `Vinculado a matrícula de ${mat.aluno_nome} (R$ ${mat.valor_pago.toFixed(2)})${motivoGanho.trim() ? ' — ' + motivoGanho.trim() : ''}`,
    })

    setMensagem('Lead marcado como ganho!')
    setTimeout(onFechar, 800)
  }

  // ---- Cadastrar nova venda direto do lead (quando não há matrícula pra vincular) ----
  const [contas, setContas] = useState<{ id: string; nome: string }[]>([])
  const [modoVenda, setModoVenda] = useState(false)
  const [vNome, setVNome] = useState(lead.nome || '')
  const [vCpf, setVCpf] = useState('')
  const [vEmail, setVEmail] = useState((lead as any).email || '')
  const [vWhats, setVWhats] = useState(lead.whatsapp || '')
  const [vValor, setVValor] = useState('')
  const [vForma, setVForma] = useState('pix')
  const [vParcelas, setVParcelas] = useState('1')
  const [vConta, setVConta] = useState('')
  const [vData, setVData] = useState(hojeBR())

  useEffect(() => {
    supabase.from('contas_financeiras').select('id, nome').eq('ativo', true).order('nome').then(({ data }) => setContas((data as any) || []))
  }, [])
  useEffect(() => { if (turma?.preco_venda) setVValor(String(turma.preco_venda)) }, [turma])

  async function cadastrarVenda() {
    if (!turma) return
    const valorVenda = parseFloat(vValor)
    if (!valorVenda || valorVenda <= 0) { setMensagem('Erro: informe o valor da venda'); return }
    if (!vConta) { setMensagem('Erro: escolha em qual caixa o dinheiro entrou'); return }
    setSalvando(true); setMensagem('')
    try {
      // acha ou cria o aluno a partir dos dados (cpf > email > whatsapp)
      let alunoId: string | null = null
      if (vCpf.trim()) { const { data } = await supabase.from('alunos').select('id').eq('cpf', vCpf.trim()).maybeSingle(); if (data) alunoId = data.id }
      if (!alunoId && vEmail.trim()) { const { data } = await supabase.from('alunos').select('id').eq('email', vEmail.trim()).maybeSingle(); if (data) alunoId = data.id }
      if (!alunoId && vWhats.trim()) { const suf = vWhats.replace(/\D/g, '').slice(-8); if (suf.length >= 8) { const { data } = await supabase.from('alunos').select('id').ilike('whatsapp', `%${suf}`).maybeSingle(); if (data) alunoId = data.id } }
      if (!alunoId) {
        const { data: novo, error } = await supabase.from('alunos').insert({ nome: vNome || lead.nome, cpf: vCpf.trim() || null, email: vEmail.trim() || null, whatsapp: vWhats.trim() || null }).select('id').single()
        if (error || !novo) { setMensagem('Erro ao criar aluno: ' + (error?.message || '')); setSalvando(false); return }
        alunoId = novo.id
      }
      const numParcelas = vForma === 'cartao' ? 1 : (parseInt(vParcelas) || 1)
      // matrícula
      const { data: mat, error: eM } = await supabase.from('matriculas').insert({
        aluno_id: alunoId, turma_id: turma.id, valor_pago: valorVenda, data_compra: vData,
        forma_pagamento: vForma, parcelas: numParcelas, status: 'ativa', lead_id: lead.id, vendedor_id: lead.vendedor_id || null,
      }).select('id').single()
      if (eM || !mat) { setMensagem('Erro ao criar matrícula: ' + (eM?.message || '')); setSalvando(false); return }
      // lançamentos (parcelas) na caixa escolhida
      const valorParcela = valorVenda / numParcelas
      const base = new Date(vData + 'T12:00:00')
      const lanc: any[] = []
      for (let i = 0; i < numParcelas; i++) {
        const d = new Date(base); d.setMonth(d.getMonth() + i)
        const ds = d.toISOString().split('T')[0]
        lanc.push({
          tipo: 'receita', categoria: 'outro',
          descricao: `Matrícula ${vNome || lead.nome} (${vForma})${numParcelas > 1 ? ` ${i + 1}/${numParcelas}` : ''}`,
          valor: valorParcela, unidade: 'geral', mes_referencia: ds.substring(0, 7) + '-01',
          data_vencimento: ds, data_pagamento: i === 0 ? ds : null, status: i === 0 ? 'realizado' : 'previsto',
          turma_id: turma.id, conta_id: vConta,
        })
      }
      await supabase.from('lancamentos_empresa').insert(lanc)
      // receita realizada da turma + abate da prevista
      const { data: fin } = await supabase.from('financeiro_turma').select('receita_realizada').eq('turma_id', turma.id).maybeSingle()
      if (fin) await supabase.from('financeiro_turma').update({ receita_realizada: (fin.receita_realizada || 0) + valorVenda, atualizado_em: new Date().toISOString() }).eq('turma_id', turma.id)
      const { data: prev } = await supabase.from('lancamentos_empresa').select('id, valor').eq('turma_id', turma.id).eq('tipo', 'receita').eq('status', 'previsto').ilike('descricao', 'Receita prevista%').maybeSingle()
      if (prev) { const nv = Math.max(0, (prev.valor || 0) - valorVenda); if (nv === 0) await supabase.from('lancamentos_empresa').delete().eq('id', prev.id); else await supabase.from('lancamentos_empresa').update({ valor: nv }).eq('id', prev.id) }
      // LTV do aluno
      const { data: al } = await supabase.from('alunos').select('ltv').eq('id', alunoId).single()
      await supabase.from('alunos').update({ ltv: (al?.ltv || 0) + valorVenda }).eq('id', alunoId)
      // lead -> ganho
      await supabase.from('leads').update({ etapa: 'ganho', data_ganho: new Date().toISOString(), valor_venda: valorVenda, matricula_id: mat.id, motivo_ganho: motivoGanho.trim() || null, atualizado_em: new Date().toISOString() }).eq('id', lead.id)
      // dispara a COMPRA pro Meta (CAPI) — marca a venda na campanha (não bloqueia)
      fetchAuth('/api/capi/purchase', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matricula_id: mat.id }) }).catch(() => { })
      await supabase.from('tarefas_lead').update({ cancelada: true, cancelada_em: new Date().toISOString(), atualizado_em: new Date().toISOString() }).eq('lead_id', lead.id).eq('concluida', false).eq('cancelada', false)
      await supabase.from('lead_andamentos').insert({ lead_id: lead.id, vendedor_id: lead.vendedor_id, tipo: 'mudanca_etapa', etapa_anterior: lead.etapa, etapa_nova: 'ganho', observacao: `Venda cadastrada pelo CRM: ${vForma} ${numParcelas}x — R$ ${valorVenda.toFixed(2)}${motivoGanho.trim() ? ' — ' + motivoGanho.trim() : ''}` })
      setMensagem('Venda cadastrada e lead em ganho!')
      setTimeout(onFechar, 900)
    } catch (e: any) { setMensagem('Erro: ' + (e?.message || '')) } finally { setSalvando(false) }
  }

  const labelStyle = { fontSize: 12.5, fontWeight: 600, color: 'var(--text-2)', marginBottom: 5, display: 'block' as const }

  return (
    <div style={{ marginTop: 12, padding: 16, background: 'var(--green-bg)', borderRadius: 'var(--r)', border: '1px solid var(--green-strong)' }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--green-strong)', marginBottom: 12 }}>
        {modoVenda ? 'Cadastrar nova venda (dados do lead)' : 'Marcar ganho'}
      </div>

      {!turma && (
        <p style={{ fontSize: 12, color: 'var(--red)' }}>
          Este lead não está vinculado a uma turma. Vincule uma turma primeiro.
        </p>
      )}

      {turma && carregando && (
        <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Carregando...</p>
      )}

      {/* MODO VINCULAR: matrícula existente + atalho pra cadastrar nova */}
      {turma && !carregando && !modoVenda && (
        <>
          {matriculas.length > 0 ? (
            <>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}>Selecione a matrícula deste lead:</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                {matriculas.map(m => (
                  <div key={m.id} onClick={() => setMatriculaSelecionada(m.id)}
                    style={{ padding: 10, borderRadius: 'var(--r-sm)', cursor: 'pointer', border: matriculaSelecionada === m.id ? '2px solid var(--green-strong)' : '1px solid var(--border)', background: matriculaSelecionada === m.id ? 'var(--green-bg)' : 'var(--bg)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontSize: 13, color: 'var(--text)', fontWeight: 500 }}>{m.aluno_nome}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-faint)', marginTop: 2 }}>{m.aluno_cpf && `CPF: ${m.aluno_cpf} · `}{new Date(m.data_compra).toLocaleDateString('pt-BR')}</div>
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--green)', fontWeight: 600 }}>R$ {m.valor_pago.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 12 }}>
                <label style={labelStyle}>Motivo do ganho (opcional)</label>
                <textarea style={{ ...inp, resize: 'none', minHeight: 50 }} rows={2} placeholder="Ex: Fechou na virada do lote, cliente decidido" value={motivoGanho} onChange={e => setMotivoGanho(e.target.value)} />
              </div>
              {mensagem && <p style={{ marginTop: 10, fontSize: 12, color: mensagem.includes('Erro') ? 'var(--red)' : 'var(--green)' }}>{mensagem}</p>}
              <button onClick={confirmar} disabled={!matriculaSelecionada || salvando} style={{ ...btnPrimary, background: 'var(--green)', marginTop: 12, width: '100%', opacity: (matriculaSelecionada && !salvando) ? 1 : 0.5 }}>
                {salvando ? 'Vinculando...' : 'Confirmar vinculação'}
              </button>
            </>
          ) : (
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>Nenhuma matrícula existente pra vincular. Cadastre a venda com os dados do lead:</p>
          )}
          <button onClick={() => { setMensagem(''); setModoVenda(true) }} style={{ ...btnPrimary, background: matriculas.length > 0 ? 'var(--surface-2)' : 'var(--green)', marginTop: 10, width: '100%' }}>
            + Cadastrar nova venda (dados do lead)
          </button>
        </>
      )}

      {/* MODO NOVA VENDA: formulário com os dados do lead */}
      {turma && modoVenda && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div style={{ gridColumn: '1 / -1' }}><label style={labelStyle}>Aluno (quem vai cursar)</label><input style={inp} value={vNome} onChange={e => setVNome(e.target.value)} /></div>
            <div><label style={labelStyle}>CPF (opcional)</label><input style={inp} value={vCpf} onChange={e => setVCpf(e.target.value)} placeholder="000.000.000-00" /></div>
            <div><label style={labelStyle}>WhatsApp</label><input style={inp} value={vWhats} onChange={e => setVWhats(e.target.value)} /></div>
            <div style={{ gridColumn: '1 / -1' }}><label style={labelStyle}>Email (opcional)</label><input style={inp} value={vEmail} onChange={e => setVEmail(e.target.value)} /></div>
            <div><label style={labelStyle}>Valor da venda (R$)</label><input style={inp} type="number" value={vValor} onChange={e => setVValor(e.target.value)} /></div>
            <div><label style={labelStyle}>Data</label><input style={inp} type="date" value={vData} onChange={e => setVData(e.target.value)} /></div>
            <div><label style={labelStyle}>Forma de pagamento</label>
              <select style={inp} value={vForma} onChange={e => setVForma(e.target.value)}>
                <option value="pix">Pix</option><option value="cartao">Cartão</option><option value="boleto">Boleto</option><option value="dinheiro">Dinheiro</option>
              </select>
            </div>
            <div><label style={labelStyle}>Parcelas</label><input style={inp} type="number" min={1} value={vParcelas} onChange={e => setVParcelas(e.target.value)} disabled={vForma === 'cartao'} /></div>
            <div style={{ gridColumn: '1 / -1' }}><label style={labelStyle}>Caixa (onde o dinheiro entrou)</label>
              <select style={inp} value={vConta} onChange={e => setVConta(e.target.value)}>
                <option value="">Selecione a caixa...</option>
                {contas.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            <div style={{ gridColumn: '1 / -1' }}><label style={labelStyle}>Motivo do ganho (opcional)</label><textarea style={{ ...inp, resize: 'none', minHeight: 44 }} rows={2} value={motivoGanho} onChange={e => setMotivoGanho(e.target.value)} /></div>
          </div>
          {vForma === 'cartao' && <p style={{ fontSize: 10, color: 'var(--text-faint)', marginTop: 6 }}>Cartão entra como 1 lançamento (lança o valor que cair na caixa).</p>}
          {mensagem && <p style={{ marginTop: 10, fontSize: 12, color: mensagem.includes('Erro') ? 'var(--red)' : 'var(--green)' }}>{mensagem}</p>}
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button onClick={() => setModoVenda(false)} disabled={salvando} style={{ ...btnSecondary }}>Voltar</button>
            <button onClick={cadastrarVenda} disabled={salvando} style={{ ...btnPrimary, background: 'var(--green)', flex: 1, opacity: salvando ? 0.6 : 1 }}>
              {salvando ? 'Cadastrando...' : 'Cadastrar venda e dar ganho'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
