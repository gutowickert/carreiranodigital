'use client'

import { useEffect, useState } from 'react'
import { fetchAuth } from '@/lib/api'
import { ehServicoMensal, ehMaia, OFERTAS_MAIA } from '@/lib/proposta-produtos'
// o mesmo card do funil, que se carrega sozinho e abre por cima da tela — confere o lead sem sair daqui
import LeadCardModal from '@/components/LeadCard'

// GERAR ORÇAMENTO — passos 1 e 2: escolher o lead e preparar a proposta.
// A geração com IA (passo 3) entra depois; o botão já existe e avisa que está por vir.
//
// A tela está no menu, em Vendas, e liberada pro perfil de vendedor (components/Layout.tsx).
//
// De onde vem cada coisa:
//   /api/orcamentos/candidatos → leads que já falaram (ligação transcrita e/ou WhatsApp)
//   /api/orcamentos/preparar   → o material daquele lead, o produto e o preço DO CADASTRO

const card: React.CSSProperties = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: 18 }
const inp: React.CSSProperties = { background: 'var(--surface-2)', border: '1px solid var(--border-strong)', borderRadius: 'var(--r)', padding: '9px 12px', fontSize: 14, color: 'var(--text)', width: '100%' }
const lbl: React.CSSProperties = { fontSize: 11.5, color: 'var(--text-faint)', display: 'block', marginBottom: 4 }
const btn: React.CSSProperties = { border: 'none', borderRadius: 'var(--r)', padding: '10px 16px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }
const btnPrimario: React.CSSProperties = { ...btn, background: 'var(--grad)', color: '#fff' }
const btnSec: React.CSSProperties = { ...btn, background: 'var(--surface-2)', color: 'var(--text-2)', border: '1px solid var(--border-strong)', fontWeight: 600 }
const rot: React.CSSProperties = { fontSize: 10.5, fontWeight: 800, letterSpacing: '.11em', textTransform: 'uppercase', color: 'var(--text-faint)' }

const dinheiro = (n: number | null | undefined) =>
  n == null ? '—' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (d?: string | null) => (d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—')
const fone = (t?: string | null) => {
  const d = (t || '').replace(/\D/g, '').replace(/^55/, '')
  return d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : t || '—'
}

/**
 * A TURMA DA PROPOSTA.
 *
 * ⚠️ SÓ APARECE PRA PRODUTO VENDIDO POR TURMA, e aí é OBRIGATÓRIA. Antes a data do curso era
 * digitada na capa: funciona no dia em que a pessoa lembra, e no dia em que não lembrar o cliente
 * recebe a data de uma turma que já passou. Quem decide se é obrigatória é o servidor
 * (lib/proposta-produtos); aqui a tela só mostra o que o servidor mandou.
 *
 * A lista já vem filtrada: só turma em vendas e que ainda não começou.
 */
function SeletorDeTurma({ produto, valor, onMuda }: { produto: any; valor: string; onMuda: (v: string) => void }) {
  if (!produto?.exige_turma) return null
  const turmas = produto.turmas || []
  return (
    <label style={{ display: 'block' }}>
      <span style={lbl}>Turma <b style={{ color: 'var(--red)' }}>*</b> — sai impressa na proposta</span>
      {turmas.length ? (
        <select style={{ ...inp, cursor: 'pointer', borderColor: valor ? 'var(--border-strong)' : 'var(--red)' }}
          value={valor} onChange={e => onMuda(e.target.value)}>
          <option value="">escolhe a turma…</option>
          {turmas.map((t: any) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
        </select>
      ) : (
        <p style={{ fontSize: 12.5, color: 'var(--amber)', margin: '2px 0 0' }}>
          Não há turma aberta deste curso. Cadastra a turma em Turmas antes de montar a proposta —
          sem data, ela não pode ser publicada.
        </p>
      )}
    </label>
  )
}

function Chip({ tom, children }: { tom: 'marca' | 'bom' | 'info' | 'atencao' | 'neutro'; children: React.ReactNode }) {
  const cores: Record<string, React.CSSProperties> = {
    marca: { background: 'var(--accent-bg)', color: 'var(--accent-soft)' },
    bom: { background: 'var(--green-bg)', color: 'var(--green)' },
    info: { background: 'var(--blue-bg)', color: 'var(--blue)' },
    atencao: { background: 'var(--amber-bg)', color: 'var(--amber)' },
    neutro: { background: 'var(--surface-2)', color: 'var(--text-faint)', border: '1px solid var(--border-strong)' },
  }
  return (
    <span style={{ ...cores[tom], display: 'inline-flex', alignItems: 'center', gap: 5, borderRadius: 999, padding: '4px 10px', fontSize: 10.5, fontWeight: 800, letterSpacing: '.07em', textTransform: 'uppercase' }}>
      {children}
    </span>
  )
}

// AS NOVIDADES DAS PROPOSTAS (08/10/2026, pedido do Nando): quem abriu, quem voltou a abrir e quem
// aceitou nos últimos 7 dias. Abrir esta tela zera o balão do menu neste aparelho; a faixa verde do
// aceite (components/Layout.tsx) só some com "Dei seguimento", que vale pra todos.
const ROTULO_EVENTO: Record<string, { txt: string; ic: string; cor: string }> = {
  aceitou: { txt: 'ACEITOU a proposta', ic: '✅', cor: 'var(--green)' },
  voltou: { txt: 'voltou a abrir a proposta', ic: '🔁', cor: 'var(--accent)' },
  abriu: { txt: 'abriu a proposta', ic: '👀', cor: 'var(--blue)' },
}
function NovidadesPropostas({ abrirCard }: { abrirCard: (id: string) => void }) {
  const [ev, setEv] = useState<any[] | null>(null)
  const [visto, setVisto] = useState(0)
  useEffect(() => {
    let antes = 0
    try { antes = Number(localStorage.getItem('propostas_visto_em') || 0); localStorage.setItem('propostas_visto_em', String(Date.now())) } catch { /* sem localStorage */ }
    setVisto(antes)
    window.dispatchEvent(new Event('propostas:novidades'))
    fetchAuth('/api/orcamentos/novidades').then(r => r.json()).then(j => setEv(j?.ok ? j.eventos || [] : [])).catch(() => setEv([]))
  }, [])
  if (!ev || !ev.length) return null
  const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  return (
    <div style={{ ...card, marginTop: 14, padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <b style={{ fontSize: 14, color: 'var(--text)' }}>Novidades das propostas</b>
        <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>últimos 7 dias · abrir esta tela zera o balão do menu</span>
      </div>
      <div style={{ maxHeight: 320, overflowY: 'auto' }}>
        {ev.slice(0, 40).map((e, i) => {
          const r = ROTULO_EVENTO[e.tipo] || ROTULO_EVENTO.abriu
          const novo = +new Date(e.em) > visto
          return (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px', borderTop: i ? '1px solid var(--border)' : 0, background: e.tipo === 'aceitou' ? 'var(--green-bg)' : 'transparent' }}>
              <span style={{ fontSize: 16 }}>{r.ic}</span>
              <div style={{ flex: 1, minWidth: 0, fontSize: 13.5, color: 'var(--text-2)' }}>
                <b style={{ color: 'var(--text)' }}>{e.cliente || 'Cliente'}</b> <span style={{ color: r.cor, fontWeight: e.tipo === 'aceitou' ? 800 : 600 }}>{r.txt}</span>
                <span style={{ color: 'var(--text-faint)' }}> · {e.produto || '—'} · {e.detalhe}</span>
              </div>
              {novo && <span style={{ fontSize: 10.5, fontWeight: 800, color: '#fff', background: 'var(--green)', borderRadius: 99, padding: '2px 7px' }}>NOVO</span>}
              <span style={{ fontSize: 12, color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>{quando(e.em)}</span>
              {e.lead_id && <button onClick={() => abrirCard(e.lead_id)} style={{ background: 'var(--surface-2)', color: 'var(--text-2)', border: '1px solid var(--border-strong)', borderRadius: 8, padding: '5px 10px', fontSize: 12.5, cursor: 'pointer', font: 'inherit' }}>Cartão</button>}
            </div>
          )
        })}
      </div>
    </div>
  )
}


// TODAS AS PROPOSTAS JÁ FEITAS (25/11/2026, pedido do Nando: "o Rick precisa ver as propostas já feitas"). Antes elas só
// apareciam depois de escolher a pessoa ("Já feitos pra este lead"). Aqui é a lista inteira, as mais novas primeiro,
// com o que o cliente fez com ela. "Abrir" leva pro mesmo lugar do "Já feitos" (edita a publicada, continua o rascunho).
function PropostasFeitas({ abrir, abrirCard }: { abrir: (leadId: string, id: string) => void; abrirCard: (id: string) => void }) {
  const [lista, setLista] = useState<any[] | null>(null)
  const [filtro, setFiltro] = useState<'todas' | 'aceitas' | 'abertas' | 'nao' | 'rascunho'>('todas')
  const [q, setQ] = useState('')
  const [mostrar, setMostrar] = useState(15)
  useEffect(() => {
    fetchAuth('/api/orcamentos/lista').then(r => r.json()).then(j => setLista(j?.ok ? j.propostas || [] : [])).catch(() => setLista([]))
  }, [])
  if (!lista) return <div style={{ ...card, marginTop: 16, fontSize: 13, color: 'var(--text-faint)' }}>Carregando as propostas já feitas…</div>
  if (!lista.length) return null
  const de = (p: any, f: typeof filtro) => f === 'todas' ? true : f === 'aceitas' ? !!p.aceito_em
    : f === 'abertas' ? p.situacao === 'publicado' && !p.aceito_em && p.aberturas > 0
    : f === 'nao' ? p.situacao === 'publicado' && !p.aceito_em && !p.aberturas
    : p.situacao === 'rascunho'
  const b = q.trim().toLowerCase()
  const vis = lista.filter(p => de(p, filtro) && (!b || `${p.cliente || ''} ${p.lead_nome || ''} ${p.produto || ''}`.toLowerCase().includes(b)))
  const dt = (iso: string | null) => iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }) : '—'
  const situacao = (p: any) => p.aceito_em ? { txt: `Aceitou em ${dt(p.aceito_em)}`, cor: 'var(--green)' }
    : p.situacao === 'rascunho' ? { txt: 'Rascunho', cor: 'var(--text-faint)' }
    : p.aberturas ? { txt: `Abriu ${p.aberturas}x · última ${dt(p.ultima_abertura)}`, cor: 'var(--blue)' }
    : { txt: 'Ainda não abriu', cor: 'var(--amber)' }
  const FILTROS: [typeof filtro, string][] = [['todas', 'Todas'], ['aceitas', 'Aceitas'], ['abertas', 'Abriram'], ['nao', 'Não abriram'], ['rascunho', 'Rascunhos']]
  return (
    <div style={{ ...card, marginTop: 16, padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '14px 16px', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', borderBottom: '1px solid var(--border)' }}>
        <b style={{ fontSize: 14.5, color: 'var(--text)', marginRight: 'auto' }}>Propostas já feitas</b>
        <input style={{ ...inp, width: 'auto', flex: '0 1 240px', padding: '7px 10px', fontSize: 13 }} placeholder="Buscar cliente ou produto" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar proposta" />
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '10px 16px 4px' }}>
        {FILTROS.map(([k, n]) => {
          const on = filtro === k
          return <button key={k} onClick={() => { setFiltro(k); setMostrar(15) }} style={{ border: '1px solid ' + (on ? 'var(--text)' : 'var(--border-strong)'), background: on ? 'var(--text)' : 'transparent', color: on ? 'var(--bg)' : 'var(--text-muted)', borderRadius: 999, padding: '3px 11px', fontSize: 12.5, cursor: 'pointer', font: 'inherit' }}>
            {n} <span style={{ opacity: .65 }}>{lista.filter(p => de(p, k)).length}</span></button>
        })}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
          <thead><tr>{['Cliente', 'O quê', 'Valor', 'Feita', 'Situação', ''].map((h, i) => <th key={i} style={{ textAlign: i === 2 ? 'right' : 'left', fontSize: 11.5, fontWeight: 500, color: 'var(--text-faint)', padding: '10px 16px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
          <tbody>
            {vis.slice(0, mostrar).map(p => {
              const s = situacao(p)
              return (
                <tr key={p.id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '10px 16px', fontSize: 13.5, color: 'var(--text)', fontWeight: 500 }}>{p.cliente || '—'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 13, color: 'var(--text-muted)' }}>{p.produto || '—'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 13, textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{p.valor != null ? dinheiro(p.valor) : '—'}</td>
                  <td style={{ padding: '10px 16px', fontSize: 12.5, color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>{dt(p.publicado_em || p.criado_em)}</td>
                  <td style={{ padding: '10px 16px', fontSize: 12.5, color: s.cor, whiteSpace: 'nowrap' }}>{s.txt}</td>
                  <td style={{ padding: '8px 16px', whiteSpace: 'nowrap', textAlign: 'right' }}>
                    <span style={{ display: 'inline-flex', gap: 6 }}>
                      {p.situacao === 'publicado' && p.slug && <a href={`/proposta/${p.slug}?eu=1`} target="_blank" rel="noopener" style={{ ...btnSec, textDecoration: 'none', padding: '5px 10px', fontSize: 12.5 }} title="Abre sem contar como abertura do cliente">ver</a>}
                      {p.lead_id && <button onClick={() => abrir(p.lead_id, p.id)} style={{ ...btnSec, padding: '5px 10px', fontSize: 12.5 }}>{p.situacao === 'publicado' ? (p.aceito_em ? 'abrir' : 'editar') : 'continuar'}</button>}
                      {p.lead_id && <button onClick={() => abrirCard(p.lead_id)} style={{ ...btnSec, padding: '5px 10px', fontSize: 12.5 }}>cartão</button>}
                    </span>
                  </td>
                </tr>
              )
            })}
            {!vis.length && <tr><td colSpan={6} style={{ padding: '18px 16px', fontSize: 13, color: 'var(--text-faint)' }}>Nenhuma proposta nesse filtro.</td></tr>}
          </tbody>
        </table>
      </div>
      {vis.length > mostrar && <button onClick={() => setMostrar(m => m + 30)} style={{ ...btnSec, margin: '10px 16px 14px' }}>Mostrar mais ({vis.length - mostrar})</button>}
    </div>
  )
}

export default function GerarOrcamento() {
  const [busca, setBusca] = useState('')
  const [itens, setItens] = useState<any[]>([])
  // os produtos que a escola vende COM proposta escrita — vêm junto da lista de leads
  const [produtosDaCasa, setProdutosDaCasa] = useState<any[]>([])
  const [carregando, setCarregando] = useState(true)
  const [msg, setMsg] = useState('')

  const [leadId, setLeadId] = useState<string | null>(null)
  const [cardAberto, setCardAberto] = useState<string | null>(null)   // card do lead por cima da tela

  // passo 3: o rascunho gerado
  const [orc, setOrc] = useState<any>(null)
  const [medido, setMedido] = useState<any>(null)
  const [gerando, setGerando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [salvo, setSalvo] = useState('')
  const [link, setLink] = useState('')   // endereço da proposta, depois de publicada
  const [dados, setDados] = useState<any>(null)
  // o nome que sai NA PROPOSTA (o cadastro do lead segue como está) e o produto escolhido
  const [clienteNome, setClienteNome] = useState('')
  const [produtoId, setProdutoId] = useState('')
  const [turmaId, setTurmaId] = useState('')
  const [preparando, setPreparando] = useState(false)

  // o que o vendedor escolhe/preenche no passo 2
  const [usar, setUsar] = useState<Record<string, boolean>>({})
  const [contexto, setContexto] = useState({ o_que_vende: '', regiao: '' })
  const [preco, setPreco] = useState({ vista: '', parcelas: '', parcelado: '' })
  // serviço mensal (Sistema CND + Marketing): a condição além da mensalidade, escrita por quem vende
  const [condicao, setCondicao] = useState('')

  async function carregar(q = '') {
    setCarregando(true)
    const j = await fetchAuth('/api/orcamentos/candidatos' + (q ? `?q=${encodeURIComponent(q)}` : '')).then(r => r.json()).catch(() => null)
    if (j?.ok) { setItens(j.itens || []); setProdutosDaCasa(j.produtos || []); setMsg('') }
    // erro cru não ajuda ninguém: "sem sessao" quer dizer que o login caiu, e o caminho é entrar de novo
    else if (j?.error === 'sem sessao') { setItens([]); setMsg('Teu login caiu. Entra de novo pra continuar.') }
    else setMsg(j?.error || 'não consegui carregar os leads')
    setCarregando(false)
  }
  useEffect(() => { carregar() }, [])

  // ?lead=<id> abre direto o passo 2 desse lead — é por onde o "Montar proposta" das Reuniões chega
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('lead')
    if (id) preparar(id)
  }, [])

  // busca com respiro: só consulta 400ms depois da última tecla
  useEffect(() => {
    const t = setTimeout(() => { carregar(busca.trim()) }, 400)
    return () => clearTimeout(t)
  }, [busca])

  async function preparar(id: string) {
    setLeadId(id); setDados(null); setPreparando(true); setMsg('')
    const j = await fetchAuth(`/api/orcamentos/preparar?lead_id=${id}`).then(r => r.json()).catch(() => null)
    setPreparando(false)
    if (!j?.ok) { setMsg(j?.error || 'não consegui preparar'); return }
    setDados(j)
    // por padrão, usa todo o material que existe: é o que descreve melhor a pessoa
    const marcados: Record<string, boolean> = {}
    for (const l of j.fontes.ligacoes) marcados['lig:' + l.id] = true
    for (const c of j.fontes.conversas) marcados['con:' + c.id] = true
    for (const r of j.fontes.reunioes || []) marcados['reu:' + r.id] = true
    setUsar(marcados)
    setCondicao('')
    setContexto({ o_que_vende: j.contexto.o_que_vende || '', regiao: j.contexto.regiao || '' })
    setClienteNome(j.lead?.nome || '')
    // ⚠️ A ESCOLHA DO PASSO 1 MANDA. A sugestão vem da turma do lead, que pode ser o curso que ele
    // JÁ fez — e se ela sobrescrevesse o que a pessoa acabou de escolher, o passo 1 seria enfeite.
    // Só cai na sugestão quem não escolheu nada.
    const jaEscolhido = produtoId && (j.produtos || []).some((p: any) => p.id === produtoId)
    const alvo = jaEscolhido ? produtoId : (j.produto_sugerido || '')
    setProdutoId(alvo)
    const sug = (j.produtos || []).find((p: any) => p.id === alvo)
    // uma turma só? já deixa escolhida — obrigar a clicar no único item não protege ninguém
    if (!(jaEscolhido && turmaId)) setTurmaId(sug?.exige_turma && sug.turmas?.length === 1 ? sug.turmas[0].id : '')
    // o parcelamento vem sugerido pela convenção da escola (à vista + R$ 200, em 6x); dá pra trocar
    const pEscolhido = (j.produtos || []).find((p: any) => p.id === alvo)
    setPreco({
      // o preço e o PARCELAMENTO seguem o produto escolhido; só caem no da turma do lead quando é
      // o mesmo produto. Cada um parcela em vezes diferentes (Deu Venda 10x, ANL 6x).
      vista: pEscolhido?.preco_venda != null ? String(pEscolhido.preco_venda)
        : j.produto?.preco_vista != null ? String(j.produto.preco_vista) : '',
      parcelas: String(pEscolhido?.parcelas ?? j.produto?.parcelas ?? ''),
      parcelado: String(pEscolhido?.preco_parcelado ?? j.produto?.preco_parcelado ?? ''),
    })
  }

  async function gerar() {
    if (!dados) return
    setGerando(true); setMsg(''); setSalvo('')
    const corpo = {
      lead_id: dados.lead.id,
      ligacoes: dados.fontes.ligacoes.filter((l: any) => usar['lig:' + l.id]).map((l: any) => l.id),
      conversas: dados.fontes.conversas.filter((c: any) => usar['con:' + c.id]).map((c: any) => c.id),
      reunioes: (dados.fontes.reunioes || []).filter((r: any) => usar['reu:' + r.id]).map((r: any) => r.id),
      condicao,
      o_que_vende: contexto.o_que_vende,
      regiao: contexto.regiao,
      preco_vista: preco.vista,
      parcelas: preco.parcelas,
      preco_parcelado: preco.parcelado,
      cliente_nome: clienteNome,
      produto_id: produtoId || null,
      turma_id: turmaId || null,
    }
    const j = await fetchAuth('/api/orcamentos/gerar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
      .then(r => r.json()).catch(() => null)
    setGerando(false)
    if (!j?.ok) { setMsg(j?.error || 'não consegui gerar'); return }
    setOrc(j.orcamento); setMedido(j.medido)
  }

  // REABRIR UM RASCUNHO. O trabalho sempre foi salvo; faltava o caminho de volta — quem saía da tela
  // gerava outro do zero, e o lead ficava com dois orçamentos do mesmo dia.
  async function abrirAnterior(id: string) {
    setMsg(''); setSalvo('')
    const j = await fetchAuth(`/api/orcamentos/abrir?id=${id}`).then(r => r.json()).catch(() => null)
    // o aviso de erro mora no topo da página, longe do botão: sem levar a pessoa até ele, uma
    // falha fica tão silenciosa quanto o sucesso ficava
    if (!j?.ok) {
      setMsg(j?.error || 'não consegui abrir')
      setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 60)
      return
    }
    const o = j.orcamento
    setOrc(o); setMedido(null)
    setClienteNome(o.cliente_nome || dados?.lead?.nome || '')
    setProdutoId(o.produto_id || '')
    setTurmaId(o.turma_id || '')
    setPreco({
      vista: o.preco_vista != null ? String(o.preco_vista) : '',
      parcelas: o.parcelas != null ? String(o.parcelas) : '',
      parcelado: o.preco_parcelado != null ? String(o.preco_parcelado) : '',
    })
    setCondicao(String(o.contexto?.condicao || ''))
    // ⚠️ LEVA A PESSOA ATÉ O QUE ABRIU. O editor nasce bem abaixo desta lista, fora da tela: quem
    // clicava em "editar" via a página parada e concluía que o botão não funcionava. Funcionava —
    // só tinha aberto onde ninguém estava olhando.
    setTimeout(() => {
      document.getElementById('editor-proposta')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
    setSalvo(o.aceito_em
      ? 'O cliente já aceitou esta proposta — ela virou o registro do combinado. Pra mudar, gera uma nova.'
      : o.situacao === 'publicado'
        ? 'Esta proposta já está no ar. O que tu salvar aqui muda a página do cliente na hora, no mesmo link — e fica registrado no histórico do lead.'
        : 'Rascunho reaberto.')
  }

  // o produto escolhido agora, com a lista de turmas que o servidor mandou
  const produtoEscolhido = (dados?.produtos || []).find((p: any) => p.id === produtoId) || null
  // serviço mensal: os três campos de preço viram valor por mês, prazo e implantação (lib/proposta-produtos)
  const mensal = ehServicoMensal(produtoEscolhido?.nome)
  // a Maia (30/11/2026): mensal sem fidelidade; o 3º campo é o 1º mês com a implantação, e os botões preenchem as 2 ofertas
  const maia = ehMaia(produtoEscolhido?.nome)
  const ofertasMaia = maia ? (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {OFERTAS_MAIA.map(o => {
        const on = preco.vista === o.vista && preco.parcelado === o.primeiro && !preco.parcelas
        return (
          <button key={o.chave} type="button" onClick={() => { setPreco({ vista: o.vista, parcelas: '', parcelado: o.primeiro }); setSalvo('') }}
            style={{ flex: '1 1 200px', textAlign: 'left', cursor: 'pointer', padding: '9px 12px', borderRadius: 'var(--r)',
              border: `1px solid ${on ? 'var(--accent)' : 'var(--border)'}`, background: on ? 'var(--accent-bg)' : 'var(--surface)', color: 'var(--text)' }}>
            <div style={{ fontSize: 13, fontWeight: 800 }}>{on ? '✓ ' : ''}{o.rotulo}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{o.detalhe} · sem fidelidade</div>
          </button>
        )
      })}
    </div>
  ) : null

  // o texto que vale: o que o vendedor escreveu, e na falta dele o que a IA escreveu
  const textoDaObjecao = (o: any) => (o.texto_final ?? o.texto_ia ?? '')

  function mexerNaObjecao(ordem: number, mudanca: any) {
    setOrc((o: any) => ({ ...o, objecoes: (o.objecoes || []).map((x: any) => (x.ordem === ordem ? { ...x, ...mudanca } : x)) }))
    setSalvo('')
  }

  async function publicar() {
    if (!orc) return
    setSalvando(true); setMsg('')
    // salva antes de publicar: o que está na tela é o que o cliente vai ler
    const s = await fetchAuth('/api/orcamentos/salvar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: orc.id, capa: orc.capa, objecoes: orc.objecoes, preco_vista: preco.vista, parcelas: preco.parcelas, preco_parcelado: preco.parcelado, condicao, cliente_nome: clienteNome, turma_id: turmaId || null }) })
      .then(r => r.json()).catch(() => null)
    if (!s?.ok) { setSalvando(false); setMsg(s?.error || 'não consegui salvar antes de publicar'); return }

    const j = await fetchAuth('/api/orcamentos/publicar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: orc.id }) })
      .then(r => r.json()).catch(() => null)
    setSalvando(false)
    if (!j?.ok) { setMsg(j?.error || 'não consegui publicar'); return }
    setOrc((o: any) => ({ ...o, situacao: 'publicado', slug: j.slug }))
    setLink(j.url)
    try { await navigator.clipboard.writeText(j.url); setSalvo('Link copiado.') } catch { setSalvo('Publicado.') }
  }

  async function salvarRascunho() {
    if (!orc) return
    setSalvando(true)
    const j = await fetchAuth('/api/orcamentos/salvar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: orc.id, capa: orc.capa, objecoes: orc.objecoes, preco_vista: preco.vista, parcelas: preco.parcelas, preco_parcelado: preco.parcelado, condicao, cliente_nome: clienteNome, turma_id: turmaId || null }) })
      .then(r => r.json()).catch(() => null)
    setSalvando(false)
    if (!j?.ok) { setMsg(j?.error || 'não consegui salvar'); return }
    setOrc(j.orcamento); setSalvo('Rascunho salvo.')
  }

  async function apagarRascunho(a: any) {
    if (!confirm(`Apagar este rascunho${a.titulo ? ` ("${a.titulo.slice(0, 50)}…")` : ''}? Não dá pra desfazer.`)) return
    setMsg('')
    const j = await fetchAuth('/api/orcamentos/apagar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: a.id }) })
      .then(r => r.json()).catch(() => null)
    if (!j?.ok) { setMsg(j?.error || 'não consegui apagar'); window.scrollTo({ top: 0, behavior: 'smooth' }); return }
    // some da lista sem recarregar a tela inteira: quem apagou está no meio de um trabalho
    setDados((d: any) => ({ ...d, anteriores: (d.anteriores || []).filter((x: any) => x.id !== a.id) }))
    if (orc?.id === a.id) { setOrc(null); setMedido(null) }
  }

  const voltar = () => { setLeadId(null); setDados(null); setUsar({}); setOrc(null); setMedido(null); setMsg(''); setSalvo('') }
  const marcadas = Object.values(usar).filter(Boolean).length

  return (
    <div style={{ padding: '28px clamp(16px, 4vw, 32px)', maxWidth: 1080, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 className="display" style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Gerar orçamento</h1>
          <p style={{ fontSize: 13, color: 'var(--text-faint)', margin: '4px 0 0' }}>
            A proposta sai do que a pessoa já disse — ligação ou WhatsApp — com o preço do cadastro.
          </p>
        </div>
      </div>

      {msg && <div style={{ ...card, marginTop: 14, color: 'var(--amber)', fontSize: 13.5 }}>{msg}</div>}

      {!leadId && <NovidadesPropostas abrirCard={setCardAberto} />}
      {!leadId && <PropostasFeitas abrirCard={setCardAberto} abrir={async (lid, id) => { await preparar(lid); await abrirAnterior(id) }} />}

      {/* o card do lead por cima da tela: confere, fecha, e segue de onde parou */}
      {cardAberto && <LeadCardModal leadId={cardAberto} onClose={() => setCardAberto(null)} />}

      {/* ─────────── passo 1: O QUE está sendo vendido.
           Ficava depois do lead, e quem abria a tela via só uma lista de nomes: não dava pra
           saber que a escola vende dois produtos com proposta, nem qual. Agora é a primeira
           pergunta, que é a ordem em que a venda acontece — primeiro o que, depois pra quem. */}
      {!leadId && produtosDaCasa.length > 1 && (
        <div style={{ ...card, marginTop: 16 }}>
          <div style={rot}>Passo 1 · o que tu vai propor</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
            {produtosDaCasa.map((p: any) => {
              const escolhido = produtoId === p.id
              return (
                <button key={p.id} onClick={() => {
                  setProdutoId(escolhido ? '' : p.id)
                  setTurmaId(p.exige_turma && p.turmas?.length === 1 ? p.turmas[0].id : '')
                  if (!escolhido) setPreco({
                    vista: p.preco_venda != null ? String(p.preco_venda) : '',
                    parcelas: p.parcelas != null ? String(p.parcelas) : '',
                    parcelado: p.preco_parcelado != null ? String(p.preco_parcelado) : '',
                  })
                }}
                  style={{
                    flex: '1 1 260px', textAlign: 'left', cursor: 'pointer', padding: '14px 16px',
                    background: escolhido ? 'var(--accent-bg)' : 'var(--surface-2)',
                    border: `1.5px solid ${escolhido ? 'var(--accent)' : 'var(--border)'}`,
                    borderRadius: 'var(--r)', color: 'var(--text)',
                  }}>
                  <div style={{ fontSize: 14.5, fontWeight: 800 }}>{p.nome}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 3 }}>
                    {p.preco_venda != null ? `${dinheiro(p.preco_venda)} à vista` : 'preço no cadastro'}
                    {p.exige_turma ? ` · ${p.turmas.length} turma${p.turmas.length === 1 ? '' : 's'} aberta${p.turmas.length === 1 ? '' : 's'}` : ' · implantação individual'}
                  </div>
                </button>
              )
            })}
          </div>
          {produtoId && (
            <div style={{ marginTop: 12 }}>
              <SeletorDeTurma produto={produtosDaCasa.find((p: any) => p.id === produtoId)} valor={turmaId} onMuda={setTurmaId} />
            </div>
          )}
          <p style={{ fontSize: 12.5, color: 'var(--text-faint)', margin: '12px 0 0' }}>
            Dá pra trocar depois de escolher a pessoa — isto é só pra já começar no produto certo.
          </p>
        </div>
      )}

      {/* ─────────── passo 2: escolher o lead */}
      {!leadId && (
        <div style={{ ...card, marginTop: 16 }}>
          <div style={rot}>{produtosDaCasa.length > 1 ? 'Passo 2' : 'Passo 1'} · quem vai receber</div>
          <input
            style={{ ...inp, marginTop: 10 }}
            placeholder="Buscar por nome ou telefone"
            value={busca}
            onChange={e => setBusca(e.target.value)}
            aria-label="Buscar lead"
          />

          {carregando && <p style={{ fontSize: 13, color: 'var(--text-faint)', marginTop: 14 }}>Procurando quem tem conversa pra virar proposta…</p>}

          {/* sem aviso de erro em cima: senão a tela diz "ninguém por aqui" quando o problema foi o login */}
          {!carregando && !itens.length && !msg && (
            <p style={{ fontSize: 13, color: 'var(--text-faint)', marginTop: 14 }}>
              Ninguém por aqui. Entram os leads com ligação transcrita, conversa de WhatsApp ou reunião por vídeo nos últimos 30 dias.
            </p>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
            {itens.map(i => (
              <button key={i.lead_id} onClick={() => preparar(i.lead_id)}
                style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', textAlign: 'left', width: '100%', cursor: 'pointer', background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 'var(--r)', padding: '12px 14px' }}>
                <span style={{ flex: '1 1 220px', minWidth: 0 }}>
                  <span style={{ fontWeight: 700, color: 'var(--text)' }}>{i.nome}</span>
                  <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text-faint)', marginTop: 3 }}>
                    {[
                      i.fontes.ligacao && `ligação de ${i.fontes.ligacao.minutos} min em ${dia(i.fontes.ligacao.em)}`,
                      i.fontes.conversa && `${i.fontes.conversa.mensagens} mensagens (${i.fontes.conversa.doCliente} do cliente)`,
                      i.fontes.reuniao && `reunião${i.fontes.reuniao.minutos ? ` de ${i.fontes.reuniao.minutos} min` : ''} em ${dia(i.fontes.reuniao.em)}`,
                    ].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <Chip tom="marca">{i.etapa_label}</Chip>
                  {i.intencao === 'upsell' && <Chip tom="bom">Cliente · upsell</Chip>}
                  {i.intencao === 'retomada' && <Chip tom="info">Retomada</Chip>}
                  {i.material === 'curto' && <Chip tom="neutro">Material curto</Chip>}
                </span>
                {/* confere se é a pessoa certa SEM sair daqui: o card abre por cima, fecha e segue */}
                <span role="button" tabIndex={0}
                  onClick={e => { e.stopPropagation(); setCardAberto(i.lead_id) }}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); setCardAberto(i.lead_id) } }}
                  style={{ fontSize: 12.5, color: 'var(--text-muted)', textDecoration: 'underline', textUnderlineOffset: 3, cursor: 'pointer' }}>
                  ver card
                </span>
                <span style={{ ...btnSec, padding: '8px 13px' }}>Preparar</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ─────────── passo 2: preparar */}
      {leadId && (
        <>
          {preparando && <div style={{ ...card, marginTop: 16, color: 'var(--text-faint)', fontSize: 13.5 }}>Lendo o que essa pessoa já disse…</div>}

          {dados && (
            <>
              <div style={{ ...card, marginTop: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <div>
                    <div style={rot}>Passo 2 · preparar</div>
                    <h2 style={{ fontSize: 19, fontWeight: 800, margin: '6px 0 2px' }}>{dados.lead.nome}</h2>
                    <p style={{ fontSize: 13, color: 'var(--text-faint)', margin: 0 }}>
                      {fone(dados.lead.whatsapp)} · {dados.lead.etapa_label} · veio de {dados.lead.origem || '—'}
                      {dados.lead.campanha ? ` · ${dados.lead.campanha}` : ''}
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button onClick={() => setCardAberto(dados.lead.id)} style={btnSec}>Abrir card</button>
                    <button onClick={voltar} style={btnSec}>Trocar de lead</button>
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 14, marginTop: 14 }}>
                {/* o que a IA vai ler */}
                <div style={card}>
                  <div style={rot}>O que a IA vai ler</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                    {dados.fontes.ligacoes.map((l: any) => {
                      const chave = 'lig:' + l.id
                      return (
                        <button key={chave} onClick={() => setUsar(u => ({ ...u, [chave]: !u[chave] }))}
                          style={{ display: 'flex', gap: 10, textAlign: 'left', cursor: 'pointer', background: usar[chave] ? 'var(--accent-bg)' : 'var(--surface-2)', border: `1px solid ${usar[chave] ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 'var(--r)', padding: 12 }}>
                          <span style={{ flex: 'none', width: 18, height: 18, borderRadius: 5, display: 'grid', placeItems: 'center', fontSize: 11, background: usar[chave] ? 'var(--accent)' : 'var(--surface)', border: '1.5px solid var(--border-strong)', color: '#fff' }}>{usar[chave] ? '✓' : ''}</span>
                          <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
                            <b style={{ color: 'var(--text)' }}>Ligação de {l.minutos} min · {dia(l.em)}</b>
                            <span style={{ display: 'block', marginTop: 6, paddingLeft: 10, borderLeft: '2px solid var(--border-strong)', color: 'var(--text-faint)', fontStyle: 'italic' }}>
                              {l.trecho.slice(0, 150)}…
                            </span>
                          </span>
                        </button>
                      )
                    })}

                    {dados.fontes.conversas.map((c: any) => {
                      const chave = 'con:' + c.id
                      return (
                        <button key={chave} onClick={() => setUsar(u => ({ ...u, [chave]: !u[chave] }))}
                          style={{ display: 'flex', gap: 10, textAlign: 'left', cursor: 'pointer', background: usar[chave] ? 'var(--accent-bg)' : 'var(--surface-2)', border: `1px solid ${usar[chave] ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 'var(--r)', padding: 12 }}>
                          <span style={{ flex: 'none', width: 18, height: 18, borderRadius: 5, display: 'grid', placeItems: 'center', fontSize: 11, background: usar[chave] ? 'var(--accent)' : 'var(--surface)', border: '1.5px solid var(--border-strong)', color: '#fff' }}>{usar[chave] ? '✓' : ''}</span>
                          <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
                            <b style={{ color: 'var(--text)' }}>WhatsApp · {c.mensagens} mensagens ({c.do_cliente} do cliente)</b>
                            {c.trechos.slice(0, 2).map((t: string, n: number) => (
                              <span key={n} style={{ display: 'block', marginTop: 6, paddingLeft: 10, borderLeft: '2px solid var(--border-strong)', color: 'var(--text-faint)', fontStyle: 'italic' }}>
                                “{t.slice(0, 120)}”
                              </span>
                            ))}
                          </span>
                        </button>
                      )
                    })}

                    {(dados.fontes.reunioes || []).map((r: any) => {
                      const chave = 'reu:' + r.id
                      return (
                        <button key={chave} onClick={() => setUsar(u => ({ ...u, [chave]: !u[chave] }))}
                          style={{ display: 'flex', gap: 10, textAlign: 'left', cursor: 'pointer', background: usar[chave] ? 'var(--accent-bg)' : 'var(--surface-2)', border: `1px solid ${usar[chave] ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 'var(--r)', padding: 12 }}>
                          <span style={{ flex: 'none', width: 18, height: 18, borderRadius: 5, display: 'grid', placeItems: 'center', fontSize: 11, background: usar[chave] ? 'var(--accent)' : 'var(--surface)', border: '1.5px solid var(--border-strong)', color: '#fff' }}>{usar[chave] ? '✓' : ''}</span>
                          <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
                            <b style={{ color: 'var(--text)' }}>Reunião{r.minutos ? ` de ${r.minutos} min` : ''} · {dia(r.em)} · {r.titulo}</b>
                            {r.trecho && (
                              <span style={{ display: 'block', marginTop: 6, paddingLeft: 10, borderLeft: '2px solid var(--border-strong)', color: 'var(--text-faint)', fontStyle: 'italic' }}>
                                {r.trecho.slice(0, 180)}…
                              </span>
                            )}
                          </span>
                        </button>
                      )
                    })}

                    {!dados.fontes.ligacoes.length && !dados.fontes.conversas.length && !(dados.fontes.reunioes || []).length && (
                      <p style={{ fontSize: 13, color: 'var(--text-faint)' }}>Nada gravado por aqui. A proposta sai no modelo padrão, sem a página de objeções.</p>
                    )}
                  </div>
                  {dados.fontes.material === 'curto' && (
                    <p style={{ fontSize: 12.5, color: 'var(--amber)', marginTop: 10 }}>
                      Material curto. Dá pra gerar, mas provavelmente sem objeções pra responder.
                    </p>
                  )}
                </div>

                {/* o que a IA não tem como saber */}
                <div style={card}>
                  <div style={rot}>O que a IA não tem como saber</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                    <label style={{ display: 'block' }}>
                      <span style={lbl}>O que o negócio dele vende, em uma linha</span>
                      <input style={inp} value={contexto.o_que_vende} placeholder="ex.: material elétrico: cabos, disjuntores, iluminação"
                        onChange={e => setContexto(c => ({ ...c, o_que_vende: e.target.value }))} />
                    </label>
                    <label style={{ display: 'block' }}>
                      <span style={lbl}>Região que ele atende</span>
                      <input style={inp} value={contexto.regiao} placeholder="ex.: Vale do Taquari"
                        onChange={e => setContexto(c => ({ ...c, regiao: e.target.value }))} />
                    </label>
                    <p style={{ fontSize: 12.5, color: 'var(--text-faint)', margin: 0 }}>
                      Em branco, a IA não inventa: escreve sem exemplo de produto.
                    </p>
                  </div>
                </div>

                {/* produto e preço */}
                <div style={card}>
                  <div style={rot}>Produto e condição</div>
                  {dados.produtos?.length ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                      {/* O NOME QUE SAI NA PROPOSTA. O cadastro costuma ter o apelido do WhatsApp —
                          "Jose Poa 2" saiu na capa e no endereço do link. Mudar aqui não mexe no lead. */}
                      <label style={{ display: 'block' }}>
                        <span style={lbl}>Nome do cliente na proposta (no cadastro: {dados.lead.nome})</span>
                        <input style={inp} value={clienteNome} onChange={e => setClienteNome(e.target.value)}
                          placeholder="como o cliente se chama de verdade" />
                      </label>

                      {/* O PRODUTO. Antes vinha travado na turma do lead — que pode ser o curso que
                          ele JÁ fez, e foi o que aconteceu. Só aparecem produtos com proposta escrita. */}
                      <label style={{ display: 'block' }}>
                        <span style={lbl}>Produto desta proposta</span>
                        <select style={{ ...inp, cursor: 'pointer' }} value={produtoId}
                          onChange={e => {
                            setProdutoId(e.target.value)
                            const p = dados.produtos.find((x: any) => x.id === e.target.value)
                            // turma de um curso não vale pro outro: some junto com o produto antigo
                            setTurmaId(p?.exige_turma && p.turmas?.length === 1 ? p.turmas[0].id : '')
                            if (p?.preco_venda != null) setPreco(v => ({ ...v, vista: String(p.preco_venda) }))
                          }}>
                          <option value="">escolhe o produto…</option>
                          {dados.produtos.map((p: any) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                        </select>
                      </label>
                      {dados.produto_da_turma && produtoId && dados.produto_da_turma.id !== produtoId && (
                        <p style={{ fontSize: 12.5, color: 'var(--amber)', margin: 0 }}>
                          No CRM este lead está ligado a <b>{dados.produto_da_turma.nome}</b>. A proposta vai sair com o produto escolhido acima — confere se é o certo.
                        </p>
                      )}
                      <SeletorDeTurma produto={produtoEscolhido} valor={turmaId} onMuda={setTurmaId} />
                      {ofertasMaia}

                      <label style={{ display: 'block' }}>
                        <span style={lbl}>{mensal ? 'Valor por mês' : 'À vista'}{!mensal && dados.produto?.preco_vista != null ? ` (do cadastro: ${dinheiro(dados.produto.preco_vista)} · ${dados.produto.origem_preco})` : ''}</span>
                        <input style={inp} value={preco.vista} onChange={e => setPreco(p => ({ ...p, vista: e.target.value }))} inputMode="decimal" />
                      </label>
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <label style={{ flex: '1 1 110px' }}>
                          <span style={lbl}>{maia ? 'Prazo (meses, opcional)' : mensal ? 'Prazo (meses)' : 'Parcelas'}</span>
                          <input style={inp} value={preco.parcelas} placeholder={maia ? 'em branco = sem fidelidade' : mensal ? 'quantos meses' : 'quantas vezes'} inputMode="numeric"
                            onChange={e => setPreco(p => ({ ...p, parcelas: e.target.value }))} />
                        </label>
                        <label style={{ flex: '1 1 140px' }}>
                          <span style={lbl}>{maia ? '1º mês (com a implantação)' : mensal ? 'Implantação' : 'Valor da parcela'}</span>
                          <input style={inp} value={preco.parcelado} placeholder={maia ? 'em branco = igual ao mês' : mensal ? 'em branco = isenta' : 'valor de cada parcela'} inputMode="decimal"
                            onChange={e => setPreco(p => ({ ...p, parcelado: e.target.value }))} />
                        </label>
                      </div>
                      {mensal && (
                        <label style={{ display: 'block' }}>
                          <span style={lbl}>Condição extra (opcional)</span>
                          <input style={inp} value={condicao} placeholder="ex.: + 10% de cada assinatura nova"
                            onChange={e => setCondicao(e.target.value)} />
                        </label>
                      )}
                      <p style={{ fontSize: 12.5, color: 'var(--blue)', margin: 0 }}>
                        O preço nunca sai da conversa: vem do cadastro. Se tu mudar aqui, fica registrado quem mudou.
                      </p>
                    </div>
                  ) : (
                    <p style={{ fontSize: 13, color: 'var(--amber)', marginTop: 10 }}>
                      Nenhum produto tem proposta escrita ainda. Hoje só o Deu Venda tem — pra oferecer outro, o texto dele precisa ser escrito antes.
                    </p>
                  )}
                </div>
              </div>

              {/* JÁ FEITOS PRA ESTE LEAD. Isto aqui era uma frase solta dizendo "1 orçamento(s)
                  anterior(es)", sem nada pra clicar: o rascunho ficava salvo e inalcançável, e quem
                  voltava na tela gerava outro do zero. Agora abre. */}
              {dados.anteriores?.length > 0 && (
                <div style={{ ...card, marginTop: 14 }}>
                  <div style={rot}>Já feitos pra este lead</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                    {dados.anteriores.map((a: any) => (
                      <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
                        <Chip tom={a.situacao === 'publicado' ? 'bom' : 'neutro'}>{a.situacao === 'publicado' ? 'publicado' : 'rascunho'}</Chip>
                        <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {a.titulo || 'sem título ainda'}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>
                            {new Date(a.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}
                            {a.produto_nome ? ` · ${a.produto_nome}` : ''}
                            {a.cliente_nome ? ` · como "${a.cliente_nome}"` : ''}
                          </div>
                        </div>
                        {a.situacao === 'publicado' && a.slug && (
                          <a href={`/proposta/${a.slug}?eu=1`} target="_blank" rel="noopener" style={{ ...btnSec, textDecoration: 'none' }} title="Abre sem contar como abertura do cliente">ver</a>
                        )}
                        {/* O botão diz o que ele FAZ. Enquanto publicado não se editava, "abrir"
                            era honesto; agora edita, e ninguém procura edição atrás de "abrir" —
                            o Rick não achou onde mexer na proposta do Pires. */}
                        <button onClick={() => abrirAnterior(a.id)} style={a.situacao === 'publicado' && !a.aceito_em ? btnPrimario : btnSec}>
                          {a.situacao === 'publicado' ? (a.aceito_em ? 'ver (aceita)' : 'editar') : 'continuar este rascunho'}
                        </button>
                        {/* Só rascunho. Publicado o cliente pode já ter o link — apagar deixaria a
                            página dele em branco, e ele não tem como saber por quê. */}
                        {a.situacao !== 'publicado' && (
                          <button onClick={() => apagarRascunho(a)} title="Apagar este rascunho"
                            style={{ ...btnSec, color: 'var(--red)', padding: '10px 12px' }}>apagar</button>
                        )}
                      </div>
                    ))}
                  </div>
                  {dados.anteriores.some((a: any) => a.situacao === 'rascunho') && (
                    <p style={{ fontSize: 12.5, color: 'var(--amber)', margin: '10px 0 0' }}>
                      Já existe rascunho deste lead. Continua ele em vez de gerar outro — gerar de novo cria mais um e gasta IA à toa.
                    </p>
                  )}
                </div>
              )}

              {/* barra de ação */}
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 16 }}>
                <button onClick={gerar} disabled={gerando || !marcadas}
                  style={{ ...btnPrimario, opacity: gerando || !marcadas ? .55 : 1, cursor: gerando || !marcadas ? 'not-allowed' : 'pointer' }}>
                  {gerando ? 'Lendo a conversa e escrevendo…' : orc ? 'Gerar de novo' : 'Gerar rascunho'}
                </button>
                <button onClick={voltar} style={btnSec}>Voltar</button>
                <span style={{ fontSize: 12.5, color: 'var(--text-faint)' }}>
                  {marcadas} fonte{marcadas === 1 ? '' : 's'} marcada{marcadas === 1 ? '' : 's'} · {dados.fontes.caracteres.toLocaleString('pt-BR')} caracteres de conversa

                </span>
              </div>
              {gerando && <p style={{ fontSize: 12.5, color: 'var(--text-faint)', marginTop: 8 }}>Leva uns 30 segundos numa ligação longa.</p>}

              {/* ─────────── passo 3: revisar, editar e aprovar */}
              {orc && (
                <div id="editor-proposta" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 14, marginTop: 16 }}>
                  {/* capa */}
                  <div style={card}>
                    <div style={rot}>Passo 3 · a capa da proposta</div>
                    <p style={{ fontSize: 12.5, color: 'var(--text-faint)', margin: '6px 0 12px' }}>
                      Escreve por cima à vontade: o que ficar aqui é o que o cliente lê.
                    </p>
                    <label style={{ display: 'block', marginBottom: 10 }}>
                      <span style={lbl}>Título</span>
                      <input style={inp} value={orc.capa?.titulo || ''}
                        onChange={e => { setOrc((o: any) => ({ ...o, capa: { ...o.capa, titulo: e.target.value } })); setSalvo('') }} />
                    </label>
                    <label style={{ display: 'block' }}>
                      <span style={lbl}>Subtítulo</span>
                      <textarea style={{ ...inp, minHeight: 90, resize: 'vertical' }} value={orc.capa?.subtitulo || ''}
                        onChange={e => { setOrc((o: any) => ({ ...o, capa: { ...o.capa, subtitulo: e.target.value } })); setSalvo('') }} />
                    </label>

                    {/* ⚠️ O VALOR SE EDITA AQUI, ONDE SE EDITA O RESTO.
                        Estes campos já existiam — lá em cima, no passo 2, que é a parte de GERAR.
                        Quem abria uma proposta publicada caía direto no passo 3 e via só capa e
                        objeções: concluía, com razão, que preço e parcelamento não davam pra
                        mexer. O que é editável precisa estar no lugar onde se edita.
                        É o MESMO estado dos campos de cima — mudar num muda no outro. */}
                    <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                      {/* ⚠️ O TÍTULO SEGUE O PRODUTO. Fixo em "Turma, valor e parcelamento", ele
                          escrevia "turma" numa proposta de implantação individual, que não tem
                          turma nenhuma — e ler "turma" ali é exatamente onde alguém troca os
                          produtos na cabeça. */}
                      <div style={rot}>{produtoEscolhido?.exige_turma ? 'Turma, valor e parcelamento' : mensal ? 'Valor, prazo e condição' : 'Valor e parcelamento'}</div>
                      <div style={{ marginTop: 10 }}>
                        <SeletorDeTurma produto={produtoEscolhido} valor={turmaId} onMuda={v => { setTurmaId(v); setSalvo('') }} />
                        {ofertasMaia}
                      </div>
                      <label style={{ display: 'block', marginTop: 10 }}>
                        <span style={lbl}>Nome do cliente na proposta (o cadastro do lead não muda)</span>
                        <input style={inp} value={clienteNome}
                          onChange={e => { setClienteNome(e.target.value); setSalvo('') }} />
                      </label>
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
                        <label style={{ flex: '1 1 130px' }}>
                          <span style={lbl}>{mensal ? 'Valor por mês' : 'À vista'}</span>
                          <input style={inp} value={preco.vista} inputMode="decimal"
                            onChange={e => { setPreco(p => ({ ...p, vista: e.target.value })); setSalvo('') }} />
                        </label>
                        <label style={{ flex: '0 1 90px' }}>
                          <span style={lbl}>{maia ? 'Meses (opcional)' : mensal ? 'Meses' : 'Parcelas'}</span>
                          <input style={inp} value={preco.parcelas} placeholder={maia ? 'sem fidelidade' : mensal ? 'prazo' : 'quantas vezes'} inputMode="numeric"
                            onChange={e => { setPreco(p => ({ ...p, parcelas: e.target.value })); setSalvo('') }} />
                        </label>
                        <label style={{ flex: '1 1 130px' }}>
                          <span style={lbl}>{maia ? '1º mês (com a implantação)' : mensal ? 'Implantação' : 'Valor da parcela'}</span>
                          <input style={inp} value={preco.parcelado} placeholder={maia ? 'em branco = igual ao mês' : mensal ? 'em branco = isenta' : 'valor de cada parcela'} inputMode="decimal"
                            onChange={e => { setPreco(p => ({ ...p, parcelado: e.target.value })); setSalvo('') }} />
                        </label>
                      </div>
                      {mensal && (
                        <label style={{ display: 'block', marginTop: 10 }}>
                          <span style={lbl}>Condição extra (opcional)</span>
                          <input style={inp} value={condicao} placeholder="ex.: + 10% de cada assinatura nova"
                            onChange={e => { setCondicao(e.target.value); setSalvo('') }} />
                        </label>
                      )}
                      <p style={{ fontSize: 12, color: 'var(--text-faint)', margin: '9px 0 0' }}>
                        {maia
                          ? '1º mês em branco sai igual à mensalidade; prazo em branco = mês a mês, sem fidelidade.'
                          : mensal
                          ? 'Implantação em branco sai como "isenta". A condição extra aparece no investimento e no aceite.'
                          : 'Deixa parcelas e valor da parcela em branco pra proposta sair só com o à vista.'}
                      </p>
                    </div>

                    {medido && (
                      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                        <span style={{ fontSize: 12.5, color: 'var(--text-faint)' }}>
                          {medido.tokens_entrada.toLocaleString('pt-BR')} tokens lidos · {medido.tokens_saida.toLocaleString('pt-BR')} escritos ·{' '}
                          <b style={{ color: 'var(--text-2)' }}>US$ {medido.custo_usd.toFixed(3)}</b>
                        </span>
                        {medido.descartadas > 0 && (
                          <span style={{ fontSize: 12.5, color: 'var(--amber)' }}>
                            {medido.descartadas} resposta(s) descartada(s): a citação não existia na conversa.
                          </span>
                        )}
                        {medido.sem_material && (
                          <span style={{ fontSize: 12.5, color: 'var(--amber)' }}>Material curto demais: saiu sem objeções.</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* objeções */}
                  <div style={card}>
                    <div style={rot}>O que a IA ouviu</div>
                    <p style={{ fontSize: 12.5, color: 'var(--text-faint)', margin: '6px 0 12px' }}>
                      Cada ponto cita uma frase da conversa. Aprova, reescreve, ou tira.
                    </p>

                    {!orc.objecoes?.length && (
                      <p style={{ fontSize: 13, color: 'var(--text-faint)' }}>
                        Nenhuma objeção encontrada nesse material. A proposta sai no modelo padrão.
                      </p>
                    )}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {(orc.objecoes || []).map((o: any) => (
                        <div key={o.ordem} style={{
                          background: 'var(--surface-2)', borderRadius: 'var(--r)', padding: 13,
                          border: `1px solid ${o.situacao === 'aprovada' ? 'var(--green)' : o.situacao === 'fora' ? 'var(--border)' : 'var(--border-strong)'}`,
                          opacity: o.situacao === 'fora' ? .5 : 1,
                        }}>
                          <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text)' }}>{o.titulo}</div>
                          <div style={{ fontSize: 12.5, color: 'var(--text-faint)', fontStyle: 'italic', margin: '7px 0', paddingLeft: 10, borderLeft: '2px solid var(--accent)' }}>
                            “{o.citacao}”
                          </div>
                          <textarea
                            style={{ ...inp, minHeight: 86, resize: 'vertical', fontSize: 13 }}
                            value={textoDaObjecao(o)}
                            onChange={e => mexerNaObjecao(o.ordem, { texto_final: e.target.value })}
                          />
                          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginTop: 9, alignItems: 'center' }}>
                            <button onClick={() => mexerNaObjecao(o.ordem, { situacao: o.situacao === 'aprovada' ? 'pendente' : 'aprovada' })}
                              style={{ ...btnSec, padding: '6px 12px', fontSize: 12.5, ...(o.situacao === 'aprovada' ? { background: 'var(--green-bg)', color: 'var(--green)', borderColor: 'var(--green)' } : {}) }}>
                              {o.situacao === 'aprovada' ? '✓ Aprovada' : 'Aprovar'}
                            </button>
                            <button onClick={() => mexerNaObjecao(o.ordem, { situacao: o.situacao === 'fora' ? 'pendente' : 'fora' })}
                              style={{ ...btnSec, padding: '6px 12px', fontSize: 12.5, ...(o.situacao === 'fora' ? { background: 'var(--red-bg)', color: 'var(--red)', borderColor: 'var(--red)' } : {}) }}>
                              {o.situacao === 'fora' ? 'Fora da proposta' : 'Tirar'}
                            </button>
                            {o.texto_final && o.texto_final !== o.texto_ia && (
                              <span style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>reescrito por ti</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                      {/* O botão diz o que vai acontecer. Em rascunho, guarda; no ar, publica a
                          mudança na hora, no mesmo link — e quem clica precisa saber disso antes. */}
                      <button onClick={salvarRascunho} disabled={salvando || !!orc.aceito_em} style={{ ...btnPrimario, opacity: salvando || orc.aceito_em ? .6 : 1 }}>
                        {salvando ? 'Salvando…' : orc.situacao === 'publicado' ? 'Salvar e atualizar a página do cliente' : 'Salvar rascunho'}
                      </button>
                      {/* VER COMO FICOU, SEM PUBLICAR. Publicar é caminho sem volta — dali em
                          diante existe uma proposta no ar, pronta pra ser mandada. Conferir o
                          resultado não podia custar isso. Salva antes de abrir, senão a prévia
                          mostraria a versão anterior e a pessoa conferiria a proposta errada. */}
                      <button onClick={async () => {
                        // ⚠️ A ABA ABRE ANTES DO SALVAR. `window.open` depois de um `await` perde o
                        // vínculo com o clique e o navegador bloqueia como pop-up — o botão
                        // pareceria quebrado sem nenhum erro na tela.
                        const aba = window.open('', '_blank')
                        if (!orc.aceito_em) await salvarRascunho()
                        if (aba) aba.location.href = `/proposta/${orc.id}`
                      }} disabled={salvando} style={{ ...btnSec, opacity: salvando ? .55 : 1 }}>
                        👁️ Ver como ficou
                      </button>
                      <button onClick={publicar} disabled={salvando || orc.situacao === 'publicado'}
                        style={{ ...btnSec, opacity: salvando || orc.situacao === 'publicado' ? .55 : 1 }}>
                        {orc.situacao === 'publicado' ? 'Publicada' : 'Publicar e copiar link'}
                      </button>
                      {salvo && <span style={{ fontSize: 12.5, color: 'var(--green)' }}>{salvo}</span>}
                    </div>

                    {link && (
                      <div style={{ marginTop: 12, padding: 12, background: 'var(--surface-2)', border: '1px solid var(--green)', borderRadius: 'var(--r)', display: 'flex', flexDirection: 'column', gap: 9 }}>
                        <span style={{ fontSize: 12.5, color: 'var(--text-faint)' }}>O link da proposta — abre sem login, em qualquer celular:</span>
                        <a href={link} target="_blank" rel="noopener" style={{ fontSize: 13.5, color: 'var(--accent-soft)', wordBreak: 'break-all' }}>{link}</a>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button onClick={() => { navigator.clipboard?.writeText(link); setSalvo('Link copiado.') }} style={{ ...btnSec, padding: '7px 13px', fontSize: 12.5 }}>Copiar de novo</button>
                          {/* a mensagem se apresenta: quem manda, o que é e que abre no navegador.
                              Link solto, sem contexto, é o que faz o cliente pensar em golpe. */}
                          {dados.lead.whatsapp && (
                            <a href={`https://wa.me/${(dados.lead.whatsapp || '').replace(/\D/g, '')}?text=${encodeURIComponent(
                              `Oi ${dados.lead.nome.split(' ')[0]}, aqui é da Carreira no Digital. Segue a proposta${orc.produto_nome ? ` do ${orc.produto_nome}` : ''} que a gente conversou: ${link} — é a nossa página, abre direto no navegador. Qualquer dúvida me chama por aqui.`)}`}
                              target="_blank" rel="noopener" style={{ ...btnSec, padding: '7px 13px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
                              Enviar no WhatsApp
                            </a>
                          )}
                          <a href={link} target="_blank" rel="noopener" style={{ ...btnSec, padding: '7px 13px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Abrir pra conferir</a>
                        </div>
                        <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>
                          Quem abrir o link fica registrado. Publicada, a proposta não muda mais: pra corrigir, gera outra.
                        </span>
                      </div>
                    )}

                    <p style={{ fontSize: 12.5, color: 'var(--text-faint)', marginTop: 8 }}>
                      Publicar não mexe na etapa do funil nem cria tarefa: só deixa a proposta pronta pra enviar.
                    </p>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
