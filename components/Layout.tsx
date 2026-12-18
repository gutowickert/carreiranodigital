'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useState, useEffect, useRef, createContext, useContext } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { fetchAuth } from '@/lib/api'
import NotifCelular from '@/components/NotifCelular'
import ThemeToggle from '@/components/ThemeToggle'
import Logo3D from '@/components/Logo3D'
import VidroToggle from '@/components/VidroToggle'
import Paleta, { type Tela } from '@/components/Paleta'
import {
  LayoutDashboard, CalendarDays, Bot, Sparkles, Map, BadgeCheck, Workflow, Coins, Phone, MessageCircle, Columns3,
  Layers, Package, Trophy, CalendarClock, ListChecks, ClipboardCheck, PackageCheck, Megaphone, TrendingUp, Activity,
  Globe, Gauge, Smile, GraduationCap, UserCheck, Send, CalendarRange, MessageSquareText, FileText, List, Wallet,
  ArrowLeftRight, Receipt, Tags, Settings2, UserX, ThumbsDown, ListTodo, DoorOpen, MapPin, Blocks, PiggyBank,
  RefreshCw, Users, UserCog, Settings, Building2, Webhook, LogOut, Menu, X, ChevronDown, Circle, Percent, Handshake, Search,
  Server, Video, CreditCard, Presentation, KeyRound, BarChart3, Mic, Archive,
  type LucideIcon,
} from 'lucide-react'
import { CANAL_CAMPAINHA } from '@/lib/campainha'

const CND_ID = '00000000-0000-0000-0000-0000000000cd'

// Um ícone por tela (Lucide). Tela sem ícone aqui recebe um ponto — e é sinal pra cadastrar.
const ICONES: Record<string, LucideIcon> = {
  '/dashboard': LayoutDashboard, '/dashboard/minha-semana': ListChecks, '/dashboard/agenda': CalendarDays, '/dashboard/gravacoes': Mic,
  '/dashboard/maquina': Sparkles, '/dashboard/agente-interno': Bot, '/dashboard/followup-ia': Sparkles, '/dashboard/mapa-funil': Map,
  '/dashboard/qualidade-ia': BadgeCheck, '/dashboard/ia-fds': BadgeCheck, '/dashboard/automacao-ia': Workflow, '/dashboard/ia-uso': Coins,
  '/dashboard/ia-plantao': Bot, '/dashboard/ligacoes': Phone, '/dashboard/chamadas': Video, '/dashboard/reunioes': Presentation, '/dashboard/whatsapp': MessageCircle, '/dashboard/crm': Columns3, '/dashboard/lotes': Layers,
  '/dashboard/produtos': Package, '/dashboard/crm/resultados': Trophy, '/dashboard/turmas-mensagens': CalendarClock,
  '/dashboard/tarefas/leads': ListChecks, '/dashboard/fechamento': ClipboardCheck, '/dashboard/entregas': PackageCheck,
  '/dashboard/orcamentos': FileText,
  '/dashboard/bi': BarChart3, '/dashboard/captacao': Megaphone, '/dashboard/analise-conversao': TrendingUp, '/dashboard/trafego': Activity,
  '/dashboard/entregas/trafego': Activity, '/dashboard/entregas/monitor': Activity, '/dashboard/funil-site': Globe, '/dashboard/velocidade-venda': Gauge, '/dashboard/nps': Smile,
  '/dashboard/turmas': GraduationCap, '/dashboard/chamada': UserCheck, '/dashboard/disparos': Send, '/dashboard/lancamento-maia': Sparkles,
  '/dashboard/agenda-disparos': CalendarRange, '/dashboard/followup-templates': MessageSquareText,
  '/dashboard/disparos/relatorios': FileText, '/dashboard/listas': List,
  '/dashboard/financeiro': Wallet, '/dashboard/financeiro/fluxo': TrendingUp, '/dashboard/transferencias': ArrowLeftRight, '/dashboard/financeiro/transferencias': ArrowLeftRight,
  '/dashboard/financeiro/custos': Receipt, '/dashboard/financeiro/receitas': Coins, '/dashboard/financeiro/contas-pagar': CreditCard, '/dashboard/financeiro/naturezas': Tags, '/dashboard/comissoes': Percent,
  '/dashboard/financeiro/notas-fiscais': FileText, '/dashboard/financeiro/relatorios': BarChart3, '/dashboard/financeiro/recorrentes': CalendarClock,
  '/dashboard/vendedores': Handshake,
  '/dashboard/crm/config': Settings2, '/dashboard/matriculas-orfas': UserX, '/dashboard/motivos-perda': ThumbsDown,
  '/dashboard/tarefas/templates': ListTodo, '/dashboard/salas': DoorOpen, '/dashboard/cidades': MapPin, '/dashboard/modulos': Blocks,
  '/dashboard/financeiro/caixas': PiggyBank, '/dashboard/financeiro/recalcular-trafego': RefreshCw,
  '/dashboard/alunos': Users, '/dashboard/professores': UserCog, '/dashboard/usuarios': Users,
  '/dashboard/configuracoes': Settings, '/dashboard/admin/orgs': Building2, '/dashboard/webhook-logs': Webhook,
  '/dashboard/instalacoes': Server, '/dashboard/arquivo': Archive,
}

// Evita o menu ser renderizado 2x (algumas páginas embrulham em <Layout> e o
// dashboard/layout.tsx também). Se já estiver dentro de um Layout, não duplica.
const LayoutMontado = createContext(false)

// `juntas`: telas que viraram ABAS desta (24/11/2026, menu novo). O item do menu abre a primeira que a pessoa
// pode ver, e em qualquer uma delas aparece a faixa de abas em cima. As permissões continuam por href.
type Item = { nome: string; href: string; feat?: string; juntas?: Item[] }
type Grupo = { titulo: string; itens: Item[] }
type Perfil = { id: string; nome: string; email: string; papel: string; setor: string; crm_interno: boolean; crm_externo: boolean; leads_escopo: string; wa_caixa: boolean }

// Agente Interno: só estes 3 (Guto, Nando, Rick), mesmo os outros sendo admin.
const AGENTE_PERMITIDOS = ['guto.wickert@gmail.com', 'debairros@hotmail.com', 'ricardovognach@hotmail.com', 'tizonmidia@gmail.com']

// OS GRUPOS DO MENU — MENU NOVO (24/11/2026, aprovado pelo Nando na proposta "Escola: menu novo e cara nova").
// Medido no banco (16 a 23/11): Rick, Guto e Mateus vivem em WhatsApp, Funil, tarefas, agenda e financeiro.
// De 71 telas para 22 itens: as parecidas viraram ABAS de uma tela só (`juntas`), e as da escola antiga
// (sala de aula) foram pro ARQUIVO — saíram do menu, mas a tela existe, o endereço funciona e nada foi apagado
// (lista em ARQUIVO, logo abaixo). Os hrefs são os mesmos de antes: as permissões (itemPermitido) não mudaram.
const grupos: Grupo[] = [
  {
    titulo: '',
    itens: [
      { nome: 'Início', href: '/dashboard', juntas: [
        { nome: 'Painel', href: '/dashboard' },
        { nome: 'Minha semana', href: '/dashboard/minha-semana' },
      ] },
      { nome: 'WhatsApp', href: '/dashboard/whatsapp', juntas: [
        { nome: 'Escola', href: '/dashboard/whatsapp' },
        // o número da Maia (24/11/2026): as conversas da vendedora da Maia, separadas do número da escola
        { nome: 'Maia', href: '/dashboard/whatsapp/maia' },
        // 18/12: o funil do anúncio do Contrata a Maia 2027 (do clique à reserva paga), ao lado das conversas da Maia
        { nome: 'Funil da Maia', href: '/dashboard/funil-maia-2027' },
        { nome: 'Plantão da IA', href: '/dashboard/ia-plantao' },
      ] },
      { nome: 'Funil', href: '/dashboard/crm' },
      { nome: 'Tarefas', href: '/dashboard/tarefas/leads' },
      { nome: 'Agenda', href: '/dashboard/agenda' },
    ],
  },
  {
    // ÁREA PRÓPRIA, por decisão do dono (25/09/2026). O título vem de organizacoes.config.maquina.nome — ver rotulo().
    titulo: 'Máquina CND',
    itens: [
      { nome: 'Trabalhar', href: '/dashboard/maquina', feat: 'maquina' },
    ],
  },
  {
    titulo: 'Vendas',
    itens: [
      { nome: 'Gerar orçamento', href: '/dashboard/orcamentos' },
      { nome: 'Ligações', href: '/dashboard/ligacoes' },
      { nome: 'Reuniões e chamadas', href: '/dashboard/reunioes', juntas: [
        { nome: 'Reuniões', href: '/dashboard/reunioes' },
        { nome: 'Chamadas', href: '/dashboard/chamadas' },
        { nome: 'Gravações', href: '/dashboard/gravacoes' },
      ] },
      // turma não morreu: as Imersões Deu Venda e a turma do quiz da Maia são turmas. Saiu só a sala de aula.
      { nome: 'Produtos e turmas', href: '/dashboard/turmas', juntas: [
        { nome: 'Turmas', href: '/dashboard/turmas', feat: 'escola' },
        { nome: 'Datas', href: '/dashboard/turmas-mensagens', feat: 'escola' },
        { nome: 'Alunos', href: '/dashboard/alunos', feat: 'escola' },
        { nome: 'Produtos', href: '/dashboard/produtos' },
        { nome: 'Fechamento', href: '/dashboard/fechamento' },
      ] },
      { nome: 'Entregas', href: '/dashboard/entregas', juntas: [
        { nome: 'Entregas', href: '/dashboard/entregas' },
        { nome: 'Monitor', href: '/dashboard/entregas/monitor' },
      ] },
    ],
  },
  {
    titulo: 'Marketing',
    itens: [
      { nome: 'Disparos', href: '/dashboard/disparos', juntas: [
        { nome: 'Disparar', href: '/dashboard/disparos' },
        { nome: 'Agenda', href: '/dashboard/agenda-disparos' },
        { nome: 'Relatório', href: '/dashboard/disparos/relatorios' },
        { nome: 'Listas', href: '/dashboard/listas' },
        // os templates (cadência e disparo) — o Rick usa no dia a dia; ficou escondido na Central da IA na 1ª versão
        { nome: 'Templates', href: '/dashboard/followup-templates' },
      ] },
      { nome: 'Tráfego e site', href: '/dashboard/trafego', juntas: [
        { nome: 'Tráfego', href: '/dashboard/trafego' },
        { nome: 'Captação', href: '/dashboard/captacao' },
        { nome: 'Funil do site', href: '/dashboard/funil-site' },
      ] },
      { nome: 'Lançamento Maia', href: '/dashboard/lancamento-maia' },
    ],
  },
  {
    titulo: 'Números',
    itens: [
      // 02/12/2026 (pedido do Nando): o painel que junta tudo, com comparação. Só admin (tem dinheiro).
      { nome: 'Painel BI', href: '/dashboard/bi' },
      { nome: 'Resultados', href: '/dashboard/crm/resultados', juntas: [
        { nome: 'Resultados', href: '/dashboard/crm/resultados' },
        { nome: 'Conversão', href: '/dashboard/analise-conversao' },
        { nome: 'Velocidade de venda', href: '/dashboard/velocidade-venda' },
      ] },
    ],
  },
  {
    // saiu de Números em 01/10/2026 (pedido do Rick): o dinheiro ganhou grupo próprio
    titulo: 'Financeiro',
    itens: [
      { nome: 'Lançamentos', href: '/dashboard/financeiro' },
      { nome: 'Fluxo de caixa', href: '/dashboard/financeiro/fluxo' },
      { nome: 'Contas a pagar', href: '/dashboard/financeiro/contas-pagar' },
      // 13/10/2026 (pedido do Rick): as mensalidades dos clientes do CRM, 12 meses, com o "pagou".
      // 25/11 (pedido do Nando): item próprio no Financeiro, não mais aba de Contas a pagar
      { nome: 'Clientes com recorrência', href: '/dashboard/financeiro/recorrentes' },
      { nome: 'Relatórios', href: '/dashboard/financeiro/receitas', juntas: [
        { nome: 'Receitas', href: '/dashboard/financeiro/receitas' },
        { nome: 'Despesas', href: '/dashboard/financeiro/custos' },
        { nome: 'Transferências', href: '/dashboard/financeiro/transferencias' },
      ] },
      // 25/11 (pedido do Nando): a Nota fiscal saiu de dentro de Relatórios e é item próprio
      // 07/10/2026 (pedido do Rick): por enquanto só confere as vendas; gerar a nota é a etapa 2, com o Guto
      { nome: 'Nota fiscal', href: '/dashboard/financeiro/notas-fiscais' },
    ],
  },
  {
    titulo: 'Inteligência',
    itens: [
      { nome: 'Central da IA', href: '/dashboard/agente-interno', juntas: [
        { nome: 'Agente interno', href: '/dashboard/agente-interno' },
        { nome: 'Follow-up automático', href: '/dashboard/followup-ia' },
        { nome: 'Mapa do funil', href: '/dashboard/mapa-funil' },
        { nome: 'Qualidade', href: '/dashboard/qualidade-ia' },
        { nome: 'Fim de semana', href: '/dashboard/ia-fds' },
        { nome: 'Automação', href: '/dashboard/automacao-ia' },
        { nome: 'Custo', href: '/dashboard/ia-uso' },
      ] },
    ],
  },
  {
    // O software que a gente vende, visto de fora. Só admin (ver itemPermitido): aqui aparece o endereço do
    // sistema de cada cliente e o valor do contrato dele.
    titulo: 'CND',
    itens: [
      { nome: 'Clientes do sistema', href: '/dashboard/instalacoes', juntas: [
        { nome: 'Clientes do CRM', href: '/dashboard/instalacoes' },
        { nome: 'Manual', href: '/dashboard/sistemas/manual' },
      ] },
    ],
  },
  {
    titulo: 'Ajustes',
    itens: [
      { nome: 'Ajustes', href: '/dashboard/crm/config', juntas: [
        { nome: 'Config CRM', href: '/dashboard/crm/config' },
        { nome: 'Motivos de perda', href: '/dashboard/motivos-perda' },
        { nome: 'Modelos de tarefas', href: '/dashboard/tarefas/templates' },
        { nome: 'Naturezas', href: '/dashboard/financeiro/naturezas' },
        { nome: 'Caixas', href: '/dashboard/financeiro/caixas' },
        { nome: 'Recalcular tráfego', href: '/dashboard/financeiro/recalcular-trafego' },
        { nome: 'Usuários', href: '/dashboard/usuarios' },
        { nome: 'Configurações', href: '/dashboard/configuracoes' },
        { nome: 'Webhook logs', href: '/dashboard/webhook-logs' },
      ] },
      { nome: 'Arquivo', href: '/dashboard/arquivo' },
    ],
  },
]

// O ARQUIVO (24/11/2026): telas que saíram do menu porque ninguém usa mais (medido no banco). Continuam no ar
// pelo endereço e na tela /dashboard/arquivo; nada foi apagado. Pra voltar ao menu: tirar daqui e pôr num grupo.
export const ARQUIVO: { nome: string; href: string; porque: string }[] = [
  { nome: 'Chamada', href: '/dashboard/chamada', porque: 'Última presença marcada em 19/08/2026.' },
  { nome: 'Professores', href: '/dashboard/professores', porque: 'Sem mudança desde 04/07/2026.' },
  { nome: 'Salas', href: '/dashboard/salas', porque: 'Sem mudança desde 04/07/2026.' },
  { nome: 'Módulos', href: '/dashboard/modulos', porque: '4 cadastros antigos.' },
  { nome: 'Agenda de aulas', href: '/dashboard/agenda/aulas', porque: 'Última aula marcada em 06/08/2026.' },
  { nome: 'NPS', href: '/dashboard/nps', porque: '7 respostas, a última em 10/07/2026.' },
  { nome: 'Cidades', href: '/dashboard/cidades', porque: '7 cidades, sem mudança desde 04/07/2026.' },
  { nome: 'Matrículas órfãs', href: '/dashboard/matriculas-orfas', porque: 'Ferramenta de conserto da época das turmas.' },
  { nome: 'Relatórios financeiros (em construção)', href: '/dashboard/financeiro/relatorios', porque: 'Estava marcada "em construção"; os relatórios de verdade estão em Financeiro → Relatórios.' },
  { nome: 'Organizações (SaaS)', href: '/dashboard/admin/orgs', porque: 'Os clientes são acompanhados pelo Deck.' },
  { nome: 'CRM externo', href: '/dashboard/crm-externo', porque: 'Nenhuma prospecção cadastrada.' },
]

// Bipe curto pra avisar nova mensagem (sem precisar de arquivo de áudio)
function bipe() {
  try {
    const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext
    const ctx = new AC()
    const o = ctx.createOscillator(); const g = ctx.createGain()
    o.connect(g); g.connect(ctx.destination)
    o.type = 'sine'; o.frequency.value = 880
    g.gain.setValueAtTime(0.12, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25)
    o.start(); o.stop(ctx.currentTime + 0.25)
    o.onended = () => ctx.close()
  } catch { /* ignore */ }
}

// Itens que o VENDEDOR pode ver (admin ve tudo). Por href.
function itemPermitido(href: string, p: Perfil): boolean {
  if (!href) return true // sub-título (rótulo) — visível; labels órfãos são limpos depois
  // Minha semana é de todo mundo (decisão do Nando, 27/09/2026)
  if (href === '/dashboard/minha-semana') return true
  // Reuniões por vídeo: todo o time vê (decisão do Nando, 08/10/2026)
  if (href === '/dashboard/reunioes') return true
  if (href === '/dashboard/gravacoes') return true
  // Plantão da IA (27/10/2026): quem atende o WhatsApp vê os avisos do plantão e o que a IA respondeu
  if (href === '/dashboard/ia-plantao') return p.papel === 'admin' || p.papel === 'gestor' || p.wa_caixa === true
  // A Máquina lê o sistema inteiro: só admin e comercial (decisão do dono, 25/09/2026). A rota
  // confere a mesma regra (lib/maquina-acesso) — o menu é só a primeira porta.
  if (href === '/dashboard/maquina') return p.papel !== 'professor' && p.setor !== 'professor' && (p.papel === 'admin' || p.setor === 'comercial')
  if (href === '/dashboard/agente-interno' || href === '/dashboard/qualidade-ia' || href === '/dashboard/ia-fds' || href === '/dashboard/automacao-ia' || href === '/dashboard/ia-uso') return AGENTE_PERMITIDOS.includes((p.email || '').toLowerCase())
  // Instalações é só de admin, e a rota confere de novo no servidor — menu escondido é decoração
  // se a rota responde pra qualquer um.
  if (href === '/dashboard/instalacoes' || href.startsWith('/dashboard/sistemas/')) return p.papel === 'admin'
  if (href === '/dashboard/arquivo') return p.papel === 'admin'
  if (href === '/dashboard/bi') return p.papel === 'admin'
  // a caixa do número da Maia: quem atende WhatsApp (igual à caixa da escola)
  if (href === '/dashboard/whatsapp/maia') return p.papel === 'admin' || p.wa_caixa === true
  if (href === '/dashboard/funil-maia-2027') return p.papel === 'admin' || p.wa_caixa === true
  if (p.papel === 'admin') return true

  // GESTOR — o degrau que faltava entre "vê tudo" e "vê quase nada".
  //
  // Antes só existia admin e vendedor: quem precisava trabalhar de verdade virava admin, e admin
  // enxerga financeiro, cadastros e a agenda de todo mundo. Esta lista NÃO é um chute — é o que o
  // Mateus respondeu que usa no dia a dia, tela por tela. Fora daqui: financeiro, cadastros,
  // comissões, usuários e as telas de IA.
  if (p.papel === 'gestor') {
    const doGestor = [
      '/dashboard', '/dashboard/agenda', '/dashboard/agenda/aulas',
      '/dashboard/crm', '/dashboard/crm/resultados',
      '/dashboard/ligacoes', '/dashboard/whatsapp',
      '/dashboard/lotes', '/dashboard/produtos',
      '/dashboard/turmas-mensagens', '/dashboard/tarefas/leads', '/dashboard/fechamento',
      '/dashboard/orcamentos',
      '/dashboard/analise-conversao',
      '/dashboard/turmas', '/dashboard/chamada', '/dashboard/alunos',
      // o Mateus foi pro Deu Venda (27/09/2026): acompanha as entregas dos clientes
      '/dashboard/entregas', '/dashboard/entregas/monitor',
      // toda a área de Marketing (28/09/2026, pedido do Guto): disparos, listas, captação, tráfego, funil do site
      '/dashboard/disparos', '/dashboard/lancamento-maia', '/dashboard/agenda-disparos', '/dashboard/followup-templates', '/dashboard/disparos/relatorios',
      '/dashboard/listas', '/dashboard/captacao', '/dashboard/trafego', '/dashboard/funil-site', '/dashboard/entregas/trafego',
    ]
    if (href === '/dashboard/whatsapp') return p.wa_caixa === true
    return doGestor.includes(href)
  }

  if (href === '/dashboard/whatsapp' || href === '/dashboard/whatsapp-disparos') return p.wa_caixa === true
  // base do vendedor
  const baseVendedor = ['/dashboard', '/dashboard/turmas', '/dashboard/lotes', '/dashboard/tarefas/leads', '/dashboard/agenda', '/dashboard/agenda/aulas', '/dashboard/alunos', '/dashboard/orcamentos']
  if (baseVendedor.includes(href)) return true
  // CRM interno
  if (p.crm_interno && (href === '/dashboard/crm' || href === '/dashboard/crm/resultados')) return true
  // CRM externo
  if (p.crm_externo && (href === '/dashboard/crm-externo' || href === '/dashboard/crm-externo/resultados')) return true
  return false
}

export default function Layout({ children }: { children: React.ReactNode }) {
  const jaMontado = useContext(LayoutMontado)
  if (jaMontado) return <>{children}</>
  return (
    <LayoutMontado.Provider value={true}>
      <LayoutInterno>{children}</LayoutInterno>
    </LayoutMontado.Provider>
  )
}

function LayoutInterno({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [abertos, setAbertos] = useState<Record<string, boolean>>(
    grupos.reduce((acc, g) => ({ ...acc, [g.titulo]: false }), {})
  )
  const [menuMobileAberto, setMenuMobileAberto] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  // a busca ⌘K (components/Paleta.tsx) — abre pelo teclado ou pela caixa no menu
  const [paletaAberta, setPaletaAberta] = useState(false)
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletaAberta(v => !v) }
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [])
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [checando, setChecando] = useState(true)
  const [waUnread, setWaUnread] = useState(0)
  const [dispUnread, setDispUnread] = useState(0)
  // não lidas do número da Maia (24/11/2026): vem da rota da caixa Maia, a cada minuto, só pra quem atende WhatsApp
  const [maiaUnread, setMaiaUnread] = useState(0)
  useEffect(() => {
    if (!perfil || !(perfil.papel === 'admin' || perfil.wa_caixa === true)) return
    let vivo = true
    const checar = () => fetchAuth('/api/maia-caixa').then(r => r.json()).then(j => { if (vivo && j?.ok) setMaiaUnread(j.naoLidas || 0) }).catch(() => { })
    checar()
    const t = setInterval(checar, 60000)
    return () => { vivo = false; clearInterval(t) }
  }, [perfil])
  // Balão vermelho da Agenda: o que é MEU e ainda não vi (regra em lib/agenda-balao.ts)
  const [agendaBalao, setAgendaBalao] = useState(0)
  // PROPOSTAS (08/10/2026): os aceites sem seguimento (faixa verde no topo) e o balão do que é novo
  const [aceites, setAceites] = useState<any[]>([])
  const [propBalao, setPropBalao] = useState(0)
  // PLANTÃO DA IA (27/10/2026): avisos que a IA deixou pro time (diretor, ligação, aceite...) e ainda abertos
  const [plantaoAvisos, setPlantaoAvisos] = useState(0)
  const waPrevRef = useRef(-1)
  // BALÕES DE TRABALHO PARADO (09/10/2026; o Nando aprovou em 08/10: "se faz sentido e facilitará para
  // os atendentes, sim"). Telas com coisa pra uma pessoa fazer que não avisavam ninguém:
  //  - Tarefas de Leads: tarefas VENCIDAS de lead que está com o time (as de lead com a IA o motor resolve
  //    sozinho; contar essas seria ruído). É a mesma tabela e o mesmo filtro que a tela mostra.
  //  - Produção (quem usa): pedido com prazo vencido e ainda não entregue.
  const [tarefasVenc, setTarefasVenc] = useState(0)
  const [producaoAtras, setProducaoAtras] = useState(0)

  useEffect(() => {
    function checkMobile() { setIsMobile(window.innerWidth < 768) }
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  // Guard: exige sessao + carrega o perfil (papel/flags)
  useEffect(() => {
    let ativo = true
    async function checar() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.replace('/login'); return }
      // login só do consultório (a Morgana, 07/11/2026): o painel da escola não é dela; vai pro /psi
      if ((session.user.app_metadata as Record<string, unknown> | undefined)?.papel === 'psi') { router.replace('/psi'); return }
      const { data: p } = await supabase.from('usuarios_perfil')
        .select('id, nome, email, papel, setor, crm_interno, crm_externo, leads_escopo, wa_caixa')
        .eq('id', session.user.id).single()
      if (!ativo) return
      if (!p) {
        // sem perfil na escola mas com perfil no consultório: é a Morgana sem a marca no login ainda. Vai pro /psi sem deslogar.
        const { data: psi } = await supabase.from('psi_perfil').select('owner_id').eq('owner_id', session.user.id).maybeSingle()
        if (!ativo) return
        if (psi) { router.replace('/psi'); return }
        await supabase.auth.signOut(); router.replace('/login'); return
      }
      // professor não usa o painel admin — vai pro portal dele
      if ((p as any).setor === 'professor' || (p as any).papel === 'professor') { router.replace('/professor'); return }
      setPerfil(p as Perfil)
      setChecando(false)
    }
    checar()
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (!session) router.replace('/login')
    })
    return () => { ativo = false; sub.subscription.unsubscribe() }
  }, [router])

  // Notificação de novas mensagens do WhatsApp (badge no menu + som + aviso do navegador)
  useEffect(() => {
    if (!perfil) return
    const temWa = perfil.papel === 'admin' || perfil.wa_caixa === true
    if (!temWa) return
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {})
    }
    let ativo = true
    async function checar() {
      const { data } = await supabase.from('wa_conversas').select('nao_lidas, canal').gt('nao_lidas', 0)
      if (!ativo) return
      const linhas = data || []
      // O número OFICIAL virou o atendimento principal → o inbox WhatsApp agora mostra
      // TODOS os canais, então o badge principal conta tudo. Disparos segue com o subconjunto oficial.
      const totOficial = linhas.filter((c: any) => c.canal === 'oficial').reduce((s: number, c: any) => s + (c.nao_lidas || 0), 0)
      const total = linhas.reduce((s: number, c: any) => s + (c.nao_lidas || 0), 0)
      setWaUnread(total)
      setDispUnread(totOficial)
      // só avisa quando AUMENTA (não na 1ª carga nem quando você lê)
      if (waPrevRef.current >= 0 && total > waPrevRef.current) {
        bipe()
        if ('Notification' in window && Notification.permission === 'granted') {
          try { new Notification('Carreira No Digital', { body: 'Nova mensagem no WhatsApp 💬' }) } catch { /* ignore */ }
        }
      }
      waPrevRef.current = total
    }
    checar()
    // CAMPAINHA (28/09/2026): o servidor avisa na hora que chega mensagem (lib/campainha.ts) — o bipe
    // sai em ~1s em vez de até 12s. Com ela ouvindo, a conferência periódica cai pra 1 min; se ela
    // não conectar ou cair, volta a conferir a cada 12s como antes. Nunca fica pior.
    let ouvindo = false, ultima = Date.now()
    const canal = supabase.channel(CANAL_CAMPAINHA)
      .on('broadcast', { event: 'nova' }, () => { ultima = Date.now(); checar() })
      .subscribe(st => { ouvindo = st === 'SUBSCRIBED' })
    const t = setInterval(() => {
      if (ouvindo && Date.now() - ultima < 60000) return
      ultima = Date.now(); checar()
    }, 12000)
    return () => { ativo = false; clearInterval(t); supabase.removeChannel(canal) }
  }, [perfil])

  // Balão da Agenda. Pergunta ao servidor a cada minuto (agenda muda devagar — o WhatsApp é que
  // precisa de 12s), ao voltar pra aba, e na hora em que a própria agenda avisa que algo foi lido,
  // concluído ou pego (evento `agenda:balao`). Com a aba escondida não pergunta.
  // `seq` descarta resposta velha: um poll lento não pode sobrescrever o número que a agenda acabou
  // de mandar.
  useEffect(() => {
    if (!perfil) return
    let ativo = true
    let seq = 0
    async function checar() {
      if (document.hidden) return
      const meu = ++seq
      const j = await fetchAuth('/api/agenda/balao').then(r => r.json()).catch(() => null)
      if (!ativo || meu !== seq) return
      // sem a tabela de leituras (instalação que não rodou o 22), o balão fica escondido
      setAgendaBalao(j?.ok && j.pronto ? j.total || 0 : 0)
    }
    function daAgenda(e: Event) {
      const total = (e as CustomEvent).detail?.total
      if (typeof total === 'number') { seq++; setAgendaBalao(total) } else checar()
    }
    const aoVoltar = () => { if (!document.hidden) checar() }
    checar()
    const t = setInterval(checar, 60000)
    window.addEventListener('agenda:balao', daAgenda)
    window.addEventListener('focus', aoVoltar)
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      ativo = false; clearInterval(t)
      window.removeEventListener('agenda:balao', daAgenda)
      window.removeEventListener('focus', aoVoltar)
      document.removeEventListener('visibilitychange', aoVoltar)
    }
  }, [perfil])

  // AS NOVIDADES DAS PROPOSTAS (08/10/2026, pedido do Nando: "hoje recebemos um push e já era").
  // O aceite vira FAIXA VERDE no topo de todas as telas até alguém clicar em "Dei seguimento" (vale pra
  // todos, fica no banco). Abriu / voltou / aceitou viram o balão do "Gerar orçamento" até a pessoa
  // abrir a lista de novidades na tela de orçamentos (esse "já vi" é por aparelho: localStorage).
  // Aceite novo também toca o bipe duas vezes e mostra o aviso do navegador.
  const vePropostas = !!perfil && itemPermitido('/dashboard/orcamentos', perfil)
  useEffect(() => {
    if (!vePropostas) return
    let ativo = true
    async function checar() {
      if (document.hidden) return
      const j = await fetchAuth('/api/orcamentos/novidades').then(r => r.json()).catch(() => null)
      if (!ativo || !j?.ok) return
      setAceites(j.aceites || [])
      let visto = 0, tocados: string[] = []
      try { visto = Number(localStorage.getItem('propostas_visto_em') || 0); tocados = JSON.parse(localStorage.getItem('propostas_aceites_avisados') || '[]') } catch { /* sem localStorage */ }
      setPropBalao((j.eventos || []).filter((e: any) => +new Date(e.em) > visto).length)
      const novos = (j.aceites || []).filter((a: any) => !tocados.includes(a.id))
      if (novos.length) {
        bipe(); setTimeout(bipe, 350)
        if ('Notification' in window && Notification.permission === 'granted') {
          try { new Notification('✅ Proposta aceita', { body: `${novos[0].cliente_nome || 'Um cliente'} aceitou a proposta. Dá seguimento.` }) } catch { /* ignore */ }
        }
        try { localStorage.setItem('propostas_aceites_avisados', JSON.stringify([...tocados, ...novos.map((a: any) => a.id)].slice(-200))) } catch { /* ignore */ }
      }
    }
    const aoVoltar = () => { if (!document.hidden) checar() }
    checar()
    const t = setInterval(checar, 60000)
    window.addEventListener('propostas:novidades', checar)
    window.addEventListener('focus', aoVoltar)
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      ativo = false; clearInterval(t)
      window.removeEventListener('propostas:novidades', checar)
      window.removeEventListener('focus', aoVoltar)
      document.removeEventListener('visibilitychange', aoVoltar)
    }
  }, [vePropostas])

  const vePlantao = !!perfil && itemPermitido('/dashboard/ia-plantao', perfil)
  useEffect(() => {
    if (!vePlantao) return
    let ativo = true
    let antes = -1
    async function checar() {
      if (document.hidden) return
      const j = await fetchAuth('/api/ia-plantao?contar=1').then(r => r.json()).catch(() => null)
      if (!ativo || !j?.ok) return
      const n = Number(j.abertos || 0)
      if (antes >= 0 && n > antes) bipe()   // aviso novo enquanto a tela está aberta: um bipe
      antes = n
      setPlantaoAvisos(n)
    }
    const aoVoltar = () => { if (!document.hidden) checar() }
    checar()
    const t = setInterval(checar, 60000)
    document.addEventListener('visibilitychange', aoVoltar)
    return () => { ativo = false; clearInterval(t); document.removeEventListener('visibilitychange', aoVoltar) }
  }, [vePlantao])

  async function deiSeguimento(id: string) {
    setAceites(a => a.filter(x => x.id !== id))
    await fetchAuth('/api/orcamentos/novidades', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }).catch(() => null)
    window.dispatchEvent(new Event('propostas:novidades'))
  }

  // Fecha menu ao trocar de página no mobile
  useEffect(() => { setMenuMobileAberto(false) }, [pathname])

  // MARCA da org (logo/nome/cor) — veste a cara do cliente
  const [marca, setMarca] = useState<any>(null)
  useEffect(() => { fetchAuth('/api/org/me').then(r => r.json()).then(j => { if (j?.ok) setMarca(j.org) }).catch(() => { }) }, [])

  useEffect(() => {
    if (!perfil) return
    let ativo = true
    const usaProducao = marca?.config?.features?.producao === true
    async function checar() {
      if (document.hidden) return
      const agora = new Date().toISOString()
      const vencidas = () => supabase.from('tarefas_lead').select('id', { count: 'exact', head: true }).eq('concluida', false).eq('cancelada', false).lt('data_vencimento', agora)
      const [{ count: todas }, { count: daIa }] = await Promise.all([
        vencidas(),
        supabase.from('tarefas_lead').select('id, leads!inner(atendido_por)', { count: 'exact', head: true }).eq('concluida', false).eq('cancelada', false).lt('data_vencimento', agora).eq('leads.atendido_por', 'ia'),
      ])
      if (ativo) setTarefasVenc(Math.max(0, (todas || 0) - (daIa || 0)))
      if (usaProducao) {
        const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
        const { count, error } = await supabase.from('pedidos_producao').select('id', { count: 'exact', head: true }).lt('prazo', hoje).not('status', 'in', '(entregue,cancelado)')
        if (ativo) setProducaoAtras(error ? 0 : (count || 0))
      }
    }
    const aoVoltar = () => { if (!document.hidden) checar() }
    checar()
    const t = setInterval(checar, 60000)
    window.addEventListener('focus', aoVoltar)
    return () => { ativo = false; clearInterval(t); window.removeEventListener('focus', aoVoltar) }
  }, [perfil, marca?.config?.features?.producao])

  function toggle(titulo: string) {
    setAbertos(prev => ({ ...prev, [titulo]: !prev[titulo] }))
  }

  async function sair() {
    await supabase.auth.signOut()
    router.replace('/login')
  }

  if (checando || !perfil) {
    return <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-faint)', fontSize: 14 }}>Carregando...</div>
  }

  // remove sub-títulos (href vazio) que ficaram sem nenhum item real logo abaixo
  const limpaLabels = (itens: Item[]): Item[] => itens.filter((it, i) => it.href || (itens[i + 1] && !!itens[i + 1].href))
  const feats = (marca?.config?.features) || {}
  const featOk = (i: Item) => {
    if (i.feat === 'superadmin') return marca?.id === CND_ID // só a CnD vê o painel do SaaS
    if (i.feat === 'maquina') return feats.maquina === true // opt-in: gasta dinheiro, só aparece ligada
    return !i.feat || feats[i.feat] !== false // opt-out: só some se explicitamente false
  }
  // a área da Máquina se chama como a empresa quiser (Máquina CND aqui, Studio Mkt na GAJA)
  const nomeMaquina = marca?.config?.maquina?.nome
  const rotulo = (g: Grupo): Grupo => g.titulo === 'Máquina CND' && nomeMaquina ? { ...g, titulo: nomeMaquina } : g
  // item com abas: fica só com as abas que a pessoa pode ver, e abre na primeira delas (some se não sobrar nenhuma)
  const resolveJuntas = (i: Item): Item | null => {
    if (!i.juntas) return i
    const vis = i.juntas.filter(j => itemPermitido(j.href, perfil!) && featOk(j))
    if (!vis.length) return null
    return { ...i, href: vis[0].href, juntas: vis }
  }
  const estaEm = (m: Item) => pathname === m.href || !!m.juntas?.some(j => pathname === j.href)
  const gruposVisiveis = grupos
    .map(rotulo)
    .map(g => ({ ...g, itens: limpaLabels(g.itens.map(resolveJuntas).filter((i): i is Item => !!i && itemPermitido(i.href, perfil!) && featOk(i))) }))
    .filter(g => g.itens.some(i => i.href))

  // NO CELULAR O SISTEMA É UM APP (27/09/2026, pedido do Guto: "layout de app super resolutivo").
  // Nada de menu lateral escondido atrás de um hambúrguer: barra fixa em cima (marca + busca + perfil),
  // ABAS fixas embaixo com as 4 telas que a pessoa vive (Painel, WhatsApp, Agenda, Funil) e "Mais",
  // que abre todo o menu em blocos grandes, tocáveis. As abas respeitam a permissão de cada um: quem
  // não tem caixa do WhatsApp ganha a Fila de Ligações no lugar.
  const permitido = (href: string) => gruposVisiveis.some(g => g.itens.some(i => i.href === href))
  const ABAS_CANDIDATAS: { href: string; nome: string; alternativa?: string; nomeAlt?: string }[] = [
    { href: '/dashboard', nome: 'Início' },
    { href: '/dashboard/whatsapp', nome: 'WhatsApp', alternativa: '/dashboard/ligacoes', nomeAlt: 'Ligações' },
    { href: '/dashboard/agenda', nome: 'Agenda' },
    { href: '/dashboard/crm', nome: 'Funil', alternativa: '/dashboard/tarefas/leads', nomeAlt: 'Tarefas' },
  ]
  const abas = ABAS_CANDIDATAS.map(a => permitido(a.href) ? { href: a.href, nome: a.nome } : (a.alternativa && permitido(a.alternativa)) ? { href: a.alternativa, nome: a.nomeAlt! } : null).filter(Boolean) as { href: string; nome: string }[]
  const abaAtiva = (href: string) => href === '/dashboard' ? pathname === '/dashboard' : (pathname === href || pathname.startsWith(href + '/'))
  const naAba = abas.some(a => abaAtiva(a.href))
  // o balão da agenda aparece também na Minha semana: é lá que o que é novo pra ti fica listado
  const balaoDe = (href: string) => href === '/dashboard/whatsapp' ? waUnread : (href === '/dashboard/agenda' || href === '/dashboard/minha-semana') ? agendaBalao : href === '/dashboard/orcamentos' ? propBalao : href === '/dashboard/ia-plantao' ? plantaoAvisos : 0
  // BALÃO QUE NÃO SE ESCONDE (08/10/2026, pedido do Nando olhando a Wood Arte; o mesmo do núcleo,
  // adaptado aos balões da escola): o número de cada tela morava só no item do menu. Com o grupo FECHADO
  // (ou dentro do "Mais" no celular) o item some e o número some junto. Agora toda contagem sai daqui,
  // e o que está escondido sobe pra quem está à vista: o título do grupo fechado e o botão "Mais".
  // Verde = mensagem ou cliente andando (WhatsApp, disparos, propostas). Vermelho = coisa pra FAZER (agenda).
  const contagemDe = (href: string): { n: number; acao: boolean } => {
    if (href === '/dashboard/whatsapp') return { n: waUnread, acao: false }
    if (href === '/dashboard/whatsapp/maia') return { n: maiaUnread, acao: false }
    if (href === '/dashboard/whatsapp-disparos') return { n: dispUnread, acao: false }
    if (href === '/dashboard/orcamentos') return { n: propBalao, acao: false }
    if (href === '/dashboard/ia-plantao') return { n: plantaoAvisos, acao: true }
    if (href === '/dashboard/agenda' || href === '/dashboard/minha-semana') return { n: agendaBalao, acao: true }
    if (href === '/dashboard/tarefas/leads') return { n: tarefasVenc, acao: true }
    if (href === '/dashboard/producao') return { n: producaoAtras, acao: true }
    return { n: 0, acao: false }
  }
  // Soma de uma lista de telas. Números que são o MESMO número não somam duas vezes: os disparos são
  // parte do WhatsApp, e Minha semana mostra o mesmo número da Agenda. `jaVisiveis` = telas cujo número
  // já aparece em outro lugar (as abas de baixo do celular).
  const somaDe = (hrefs: string[], jaVisiveis: string[] = []) => {
    const tem = new Set(hrefs)
    let msg = 0, acao = 0
    for (const h of tem) {
      if (h === '/dashboard/whatsapp-disparos' && (tem.has('/dashboard/whatsapp') || jaVisiveis.includes('/dashboard/whatsapp'))) continue
      if (h === '/dashboard/minha-semana' && (tem.has('/dashboard/agenda') || jaVisiveis.includes('/dashboard/agenda'))) continue
      const c = contagemDe(h)
      if (c.acao) acao += c.n; else msg += c.n
    }
    return { msg, acao }
  }
  const pilula = (n: number, acao: boolean, titulo?: string) => n > 0 ? (
    <span title={titulo} style={{ background: acao ? 'var(--red)' : '#25D366', color: acao ? '#fff' : '#063', borderRadius: 10, padding: '0 7px', fontSize: 11, fontWeight: 700, minWidth: 18, textAlign: 'center', letterSpacing: 0, textTransform: 'none' }}>{n > 99 ? '99+' : n}</span>
  ) : null

  return (
    <div className="sistema-cnd" style={{ display: 'flex', minHeight: '100vh', position: 'relative', ...(marca?.cor ? { ['--accent' as any]: marca.cor, ['--accent-soft' as any]: marca.cor } : {}) }}>
      {/* A luz atrás de tudo — é o que o vidro do menu e dos painéis desfoca. Fixa, desenhada uma vez. */}
      <div className="luz-de-fundo" aria-hidden="true" />

      {isMobile && (
        <>
          {/* a barra de cima: marca à esquerda, busca e perfil à direita */}
          <header className="app-topo vidro-menu">
            <Link href="/dashboard" aria-label="Painel" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none', minWidth: 0 }}>
              {marca?.logo_url
                ? <img src={marca.logo_url} alt={marca.nome || ''} style={{ height: 24, maxWidth: 150, objectFit: 'contain' }} />
                : (marca && marca.id !== CND_ID)
                  ? <span className="display" style={{ fontSize: 17, fontWeight: 800, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 180 }}>{marca.nome}</span>
                  : <img src="/logo-menu.png" alt="Carreira no Digital" style={{ height: 22, filter: 'drop-shadow(0 1px 0 rgba(0,0,0,.4))' }} />}
            </Link>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button onClick={() => setPaletaAberta(true)} aria-label="Buscar tela ou lead" className="app-topo-btn"><Search size={20} strokeWidth={1.9} /></button>
              <button onClick={() => setMenuMobileAberto(true)} aria-label="Abrir menu" className="app-topo-btn" style={{ padding: 4 }}>
                <span style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--grad)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13.5, fontWeight: 800, boxShadow: '0 3px 10px var(--glow)' }}>
                  {(perfil.nome || '?').trim().charAt(0).toUpperCase()}
                </span>
              </button>
            </div>
          </header>

          {/* as abas de baixo */}
          <nav className="app-abas vidro-menu" aria-label="Principal">
            {abas.map(a => {
              const Icone = ICONES[a.href] || Circle
              const ativo = abaAtiva(a.href)
              const balao = balaoDe(a.href)
              return (
                <Link key={a.href} href={a.href} className={'app-aba' + (ativo ? ' ativo' : '')}>
                  <span style={{ position: 'relative', lineHeight: 0 }}>
                    <Icone size={23} strokeWidth={ativo ? 2.2 : 1.8} />
                    {balao > 0 && <span className="app-balao" style={{ background: a.href !== '/dashboard/whatsapp' ? 'var(--red)' : '#25D366', color: a.href !== '/dashboard/whatsapp' ? '#fff' : '#063' }}>{balao > 99 ? '99+' : balao}</span>}
                  </span>
                  <span>{a.nome}</span>
                </Link>
              )
            })}
            <button onClick={() => setMenuMobileAberto(true)} className={'app-aba' + (!naAba && !menuMobileAberto ? ' ativo' : '')} aria-label="Mais telas">
              <span style={{ position: 'relative', lineHeight: 0 }}>
                <Menu size={23} strokeWidth={1.8} />
                {(() => {
                  const noMais = somaDe(gruposVisiveis.flatMap(g => g.itens.flatMap(i => i.juntas ? i.juntas.map(j => j.href) : [i.href])).filter(h => h && !abas.some(a => a.href === h)), abas.map(a => a.href))
                  const n = noMais.acao || noMais.msg
                  return n > 0 && <span className="app-balao" style={{ background: noMais.acao ? 'var(--red)' : '#25D366', color: noMais.acao ? '#fff' : '#063' }}>{n > 99 ? '99+' : n}</span>
                })()}
              </span>
              <span>Mais</span>
            </button>
          </nav>

          {/* "Mais": o menu inteiro em blocos, tela cheia */}
          {menuMobileAberto && (
            <div className="app-mais" role="dialog" aria-label="Menu">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--grad)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 800, flexShrink: 0, boxShadow: '0 4px 12px var(--glow)' }}>
                    {(perfil.nome || '?').trim().charAt(0).toUpperCase()}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{perfil.nome}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>{perfil.papel === 'admin' ? 'Administrador' : perfil.papel === 'gestor' ? 'Gestor' : 'Vendedor'}</div>
                  </div>
                </div>
                <button onClick={() => setMenuMobileAberto(false)} aria-label="Fechar menu" className="app-topo-btn"><X size={22} /></button>
              </div>

              <button onClick={() => { setMenuMobileAberto(false); setPaletaAberta(true) }} aria-label="Buscar tela ou lead"
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '13px 14px', fontSize: 15, color: 'var(--text-faint)', cursor: 'pointer', font: 'inherit', textAlign: 'left', margin: '14px 0 4px' }}>
                <Search size={18} style={{ flexShrink: 0 }} />
                <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Buscar tela ou lead…</span>
              </button>

              {gruposVisiveis.map((grupo, idx) => {
                const reais = grupo.itens.filter(i => i.href)
                if (!reais.length) return null
                return (
                  <section key={idx} style={{ marginTop: 18 }}>
                    <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.1em', padding: '0 2px 8px' }}>{grupo.titulo || 'Início'}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                      {reais.map(m => {
                        const Icone = ICONES[m.href] || Circle
                        const ativo = estaEm(m)
                        const { n: balao, acao: balaoAcao } = contagemDe(m.href)
                        return (
                          <Link key={m.href} href={m.href} className={'app-tile' + (ativo ? ' ativo' : '')}>
                            <span style={{ position: 'relative', lineHeight: 0 }}>
                              <Icone size={22} strokeWidth={1.75} />
                              {balao > 0 && <span className="app-balao" style={{ background: balaoAcao ? 'var(--red)' : '#25D366', color: balaoAcao ? '#fff' : '#063' }}>{balao > 99 ? '99+' : balao}</span>}
                            </span>
                            <span>{m.nome}</span>
                          </Link>
                        )
                      })}
                    </div>
                  </section>
                )
              })}

              <div style={{ marginTop: 26, paddingTop: 16, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 }}>Aparência</span>
                  <span style={{ display: 'flex', gap: 8 }}><VidroToggle compacto /><ThemeToggle compacto /></span>
                </div>
                {(perfil.papel === 'admin' || perfil.wa_caixa) && <NotifCelular />}
                <Link href="/dashboard/minha-senha" style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '13px', fontSize: 14, fontWeight: 700, color: 'var(--text-muted)', textDecoration: 'none', boxSizing: 'border-box' }}>
                  <KeyRound size={16} /> Trocar minha senha
                </Link>
                <button onClick={sair} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '13px', fontSize: 14, fontWeight: 700, color: 'var(--text-muted)', cursor: 'pointer', font: 'inherit' }}>
                  <LogOut size={16} /> Sair da conta
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {!isMobile && (
        <div style={{ flexShrink: 0, width: 236 }}>
          {/* Menu de vidro: fica parado, o que está atrás dele (a luz) também — o navegador desfoca uma
              vez e guarda. Segue o tema (antes era ilha escura); a marca ganha um prato escuro pra o
              logo de letras brancas ler nos dois. */}
          <div className="vidro-menu" style={{
            width: 236,
            borderRight: '1px solid var(--glass-border)',
            boxShadow: 'inset -1px 0 0 var(--glass-hi)',
            height: '100vh',
            position: 'fixed',
            top: 0,
            left: 0,
            display: 'flex',
            flexDirection: 'column',
            overflowY: 'auto',
            zIndex: 50,
          }}>
            {/* a marca em 3D flutua sozinha (components/Logo3D.tsx), sem chapa. Pra as letras brancas
                lerem nos dois temas, o topo do menu escurece em degradê atrás dela (pedido do Nando,
                05/10: sem a chapa, o roxo do fundo brigava com a letra) */}
            <div style={{ padding: '26px 0 30px', margin: '-12px 0 -14px', flexShrink: 0, display: 'flex', justifyContent: 'center',
              background: 'var(--sombra-logo)' }}>
              {marca?.logo_url
                ? <Logo3D src={marca.logo_url} largura={160} />
                : (marca && marca.id !== CND_ID)
                  ? <Logo3D texto={marca.nome} largura={160} />
                  : <Logo3D src="/logo-menu.png" largura={160} />}
            </div>

            {/* a caixa de busca: só abre a paleta (⌘K) — a busca de verdade acontece lá */}
            <div style={{ padding: '0 12px 6px', flexShrink: 0 }}>
              <button onClick={() => setPaletaAberta(true)} aria-label="Buscar tela ou lead (⌘K)"
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, background: 'var(--glass-field)', border: '1px solid var(--glass-border)', borderRadius: 'var(--r)', padding: '8px 10px', fontSize: 12.5, color: 'var(--text-faint)', cursor: 'pointer', font: 'inherit', textAlign: 'left' }}>
                <Search size={14} style={{ flexShrink: 0 }} />
                <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Buscar tela ou lead…</span>
                <kbd style={{ fontFamily: 'inherit', fontSize: 10.5, border: '1px solid var(--glass-border)', borderRadius: 5, padding: '0 5px', flexShrink: 0 }}>⌘K</kbd>
              </button>
            </div>

            <nav style={{ flex: 1, padding: '6px 12px 12px', display: 'flex', flexDirection: 'column' }}>
              {gruposVisiveis.map((grupo, idx) => (
                <div key={idx} style={{ marginBottom: grupo.titulo ? 8 : 4 }}>
                  {grupo.titulo && (
                    <button onClick={() => toggle(grupo.titulo)} style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--text-faint)',
                      fontSize: '10.5px',
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      letterSpacing: '0.1em',
                      marginTop: idx > 1 ? 4 : 0,
                    }}>
                      <span style={{ flex: 1, textAlign: 'left' }}>{grupo.titulo}</span>
                      {!abertos[grupo.titulo] && (() => {
                        const g = somaDe(grupo.itens.flatMap(i => i.juntas ? i.juntas.map(j => j.href) : [i.href]).filter(Boolean))
                        return (g.msg > 0 || g.acao > 0) && (
                          <span style={{ display: 'flex', gap: 4, marginRight: 6 }}>
                            {pilula(g.msg, false, 'Novidades aqui dentro (mensagens, propostas)')}
                            {pilula(g.acao, true, 'Coisas pra fazer aqui dentro')}
                          </span>
                        )
                      })()}
                      <ChevronDown size={12} style={{ transform: abertos[grupo.titulo] ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform .15s ease' }} />
                    </button>
                  )}
                  {(abertos[grupo.titulo] || !grupo.titulo) && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      {grupo.itens.map((m, mi) => {
                        if (!m.href) return (
                          <div key={'lbl-' + mi} style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.08em', padding: '10px 10px 2px 12px', opacity: .7 }}>{m.nome}</div>
                        )
                        const ativo = estaEm(m)
                        const Icone = ICONES[m.href] || Circle
                        return (
                          <Link key={m.href} href={m.href} className={'navItem' + (ativo ? ' ativo' : '')} style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            padding: '8px 10px',
                            borderRadius: 'var(--r)',
                            fontSize: '13.5px',
                            fontWeight: ativo ? 700 : 500,
                            textDecoration: 'none',
                            backgroundColor: ativo ? 'var(--nav-active-bg)' : 'transparent',
                            color: ativo ? 'var(--nav-active-text)' : 'var(--text-2)',
                            // a barrinha na cor da marca é o que diz "você está aqui"
                            boxShadow: ativo ? 'inset 2px 0 0 var(--accent)' : 'none',
                            transition: 'background-color .15s ease, color .15s ease',
                          }}>
                            <Icone size={17} strokeWidth={1.75} style={{ flexShrink: 0, opacity: ativo ? 1 : .8 }} />
                            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.nome}</span>
                            {m.href === '/dashboard/whatsapp' && waUnread > 0 && (
                              <span style={{ background: '#25D366', color: '#063', borderRadius: 10, padding: '0 7px', fontSize: 11, fontWeight: 700, minWidth: 18, textAlign: 'center' }}>
                                {waUnread > 99 ? '99+' : waUnread}
                              </span>
                            )}
                            {m.href === '/dashboard/whatsapp-disparos' && dispUnread > 0 && (
                              <span style={{ background: '#25D366', color: '#063', borderRadius: 10, padding: '0 7px', fontSize: 11, fontWeight: 700, minWidth: 18, textAlign: 'center' }}>
                                {dispUnread > 99 ? '99+' : dispUnread}
                              </span>
                            )}
                            {m.href === '/dashboard/tarefas/leads' && pilula(tarefasVenc, true, 'Tarefas vencidas de leads que estão com o time')}
                            {m.juntas && m.juntas.some(j => j.href === '/dashboard/whatsapp/maia') && pilula(maiaUnread, false, 'Mensagens não lidas no WhatsApp da Maia')}
                            {m.juntas && m.juntas.some(j => j.href === '/dashboard/ia-plantao') && pilula(plantaoAvisos, true, 'Avisos do plantão da IA esperando alguém do time')}
                            {m.href === '/dashboard/ia-plantao' && pilula(plantaoAvisos, true, 'Avisos do plantão da IA esperando alguém do time')}
                            {m.href === '/dashboard/producao' && pilula(producaoAtras, true, 'Pedidos com o prazo vencido e ainda não entregues')}
                            {/* vermelho, não verde: não é mensagem chegando, é coisa minha pra fazer */}
                            {/* propostas: verde, é cliente andando na direção da venda */}
                            {m.href === '/dashboard/orcamentos' && propBalao > 0 && (
                              <span title="Propostas abertas ou aceitas que você ainda não viu" style={{ background: 'var(--green)', color: '#fff', borderRadius: 10, padding: '0 7px', fontSize: 11, fontWeight: 700, minWidth: 18, textAlign: 'center' }}>
                                {propBalao > 99 ? '99+' : propBalao}
                              </span>
                            )}
                            {(m.href === '/dashboard/agenda' || m.href === '/dashboard/minha-semana') && agendaBalao > 0 && (
                              <span title="Coisas tuas na agenda que você ainda não viu" style={{ background: 'var(--red)', color: '#fff', borderRadius: 10, padding: '0 7px', fontSize: 11, fontWeight: 700, minWidth: 18, textAlign: 'center' }}>
                                {agendaBalao > 99 ? '99+' : agendaBalao}
                              </span>
                            )}
                          </Link>
                        )
                      })}
                    </div>
                  )}
                </div>
              ))}
            </nav>

            <div style={{ padding: '12px 12px 14px', borderTop: '1px solid var(--glass-border)', flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 4px 10px' }}>
                {/* o avatar é um dos poucos lugares do gradiente do logo */}
                <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'var(--grad)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 800, flexShrink: 0, boxShadow: '0 4px 12px var(--glow)' }}>
                  {(perfil.nome || '?').trim().charAt(0).toUpperCase()}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '13px', color: 'var(--text)', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{perfil.nome}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-faint)' }}>{perfil.papel === 'admin' ? 'Administrador' : perfil.papel === 'gestor' ? 'Gestor' : 'Vendedor'}</div>
                </div>
                <VidroToggle compacto />
                <ThemeToggle compacto />
              </div>
              {(perfil.papel === 'admin' || perfil.wa_caixa) && <NotifCelular />}
              <Link href="/dashboard/minha-senha" style={{ marginTop: 6, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, background: 'transparent', border: '1px solid var(--glass-border)', borderRadius: 'var(--r)', padding: '8px', fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)', textDecoration: 'none', boxSizing: 'border-box' }}>
                <KeyRound size={14} /> Trocar minha senha
              </Link>
              <button onClick={sair} style={{ marginTop: 6, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, background: 'transparent', border: '1px solid var(--glass-border)', borderRadius: 'var(--r)', padding: '8px', fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)', cursor: 'pointer' }}>
                <LogOut size={14} /> Sair
              </button>
            </div>
          </div>
        </div>
      )}

      {/* .conteudo: as regras do globals.css que vestem as telas antigas valem só aqui dentro */}
      <div className={'conteudo' + (isMobile ? ' app-miolo' : '')} style={{ flex: 1, minWidth: 0, position: 'relative', zIndex: 1 }}>
        {aceites.length > 0 && (
          <div style={{ position: 'sticky', top: 0, zIndex: 60, display: 'flex', flexDirection: 'column', gap: 6, padding: isMobile ? '8px 10px 0' : '10px 16px 0' }}>
            {aceites.map(a => (
              <div key={a.id} role="alert" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 14px', borderRadius: 14,
                background: 'linear-gradient(135deg, #16a34a, #059669)', color: '#fff', boxShadow: '0 10px 30px -10px rgba(5,150,105,.7)', border: '1px solid rgba(255,255,255,.25)' }}>
                <span style={{ fontSize: 22, lineHeight: 1 }}>🎉</span>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{a.cliente_nome || a.aceito_nome || 'Um cliente'} ACEITOU a proposta</div>
                  <div style={{ fontSize: 12.5, opacity: .92 }}>
                    {a.produto_nome || 'Proposta'} · {new Date(a.aceito_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                    {a.aceito_nome && a.aceito_nome !== a.cliente_nome ? ` · confirmou como "${a.aceito_nome}"` : ''} · dá seguimento agora
                  </div>
                </div>
                {a.lead_id && <Link href={`/dashboard/crm?lead=${a.lead_id}`} style={{ background: '#fff', color: '#065f46', fontWeight: 800, fontSize: 13, padding: '8px 12px', borderRadius: 10, textDecoration: 'none' }}>Abrir o cartão</Link>}
                <button onClick={() => deiSeguimento(a.id)} style={{ background: 'rgba(0,0,0,.18)', color: '#fff', border: '1px solid rgba(255,255,255,.45)', fontWeight: 700, fontSize: 13, padding: '8px 12px', borderRadius: 10, cursor: 'pointer', font: 'inherit' }}>Dei seguimento</button>
              </div>
            ))}
          </div>
        )}
        {(() => {
          // a faixa de abas das telas que viraram uma só (menu novo, 24/11/2026)
          const dono = gruposVisiveis.flatMap(g => g.itens).find(i => i.juntas && i.juntas.length > 1 && i.juntas.some(j => j.href === pathname))
          if (!dono) return null
          return (
            <nav className="abas-juntas" aria-label={dono.nome}>
              <span className="abas-juntas-tit">{dono.nome}</span>
              <span className="abas-juntas-seg">
                {dono.juntas!.map(j => {
                  const c = contagemDe(j.href)
                  return (
                    <Link key={j.href} href={j.href} aria-current={pathname === j.href ? 'page' : undefined}>
                      {j.nome}{c.n > 0 && <span className={'abas-juntas-n' + (c.acao ? ' acao' : '')}>{c.n > 99 ? '99+' : c.n}</span>}
                    </Link>
                  )
                })}
              </span>
            </nav>
          )
        })()}
        {children}
      </div>
      {paletaAberta && (
        <Paleta onFechar={() => setPaletaAberta(false)}
          telas={gruposVisiveis.flatMap(g => g.itens.filter(i => i.href).flatMap((i): Tela[] => (i.juntas && i.juntas.length > 1 ? i.juntas : [i]).map(j => ({ nome: j.nome === i.nome || !i.juntas ? j.nome : `${i.nome} · ${j.nome}`, href: j.href, grupo: g.titulo, icone: ICONES[j.href] }))))} />
      )}
    </div>
  )
}