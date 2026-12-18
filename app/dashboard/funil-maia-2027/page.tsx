'use client'

// Funil do "Contrata a Maia 2027" por anúncio (18/12, pedido do Guto). Lê /api/maia/funil-2027.
// Do anúncio (Meta) à reserva paga (CRM), uma linha por anúncio (C1L..C5L, V1L) e o total, com a escada do funil.
import { useEffect, useState } from 'react'
import { fetchAuth } from '@/lib/api'

const card = { backgroundColor: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '12px' } as React.CSSProperties
const inp = { backgroundColor: 'var(--surface-2)', border: '1px solid var(--border-strong)', borderRadius: '8px', padding: '8px 12px', fontSize: '13px', color: 'var(--text)', outline: 'none' } as React.CSSProperties

const TZ = 'America/Sao_Paulo'
const INICIO = '2026-12-18'
function hojeStr() { return new Date().toLocaleDateString('en-CA', { timeZone: TZ }) }
function addDays(s: string, d: number) { const [y, m, dd] = s.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1, dd)); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10) }
const int = (n: number | null | undefined) => (n == null ? '-' : n.toLocaleString('pt-BR'))
const reais = (n: number | null | undefined) => (n == null ? '-' : 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0)
const tempo = (s: number | null | undefined) => (s == null ? '-' : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`)

type Linha = {
  chave: string; visitas: number; leram: number; tocaram: number; mandaram: number; desistiram: number
  qualificados: number; fora: number; ligacaoMarcada: number; ligacaoFeita: number; naoAtendeu: number; reservaPaga: number
  partes: Record<string, number>; tempoMediano: number | null; sessoesComTempo: number
  foraMotivos: { motivo: string; qt: number }[]; receita: number
  gasto: number | null; impressoes: number | null; cliques: number | null; custo: Record<string, number | null>
}
type Dados = {
  ok: boolean; error?: string; de: string; ate: string; buscado_em: string; total: Linha; anuncios: Linha[]
  fontes: { meta: { ok: boolean; motivo?: string; obs?: string }; desistiram: string; internos_excluidos: number; leads_no_periodo: number }
}

const PARTES: [string, string][] = [
  ['viu_agencia', 'A agência'], ['viu_atendimento', 'O atendimento'], ['viu_oferta', 'A oferta'], ['viu_perguntas', 'Perguntas'], ['viu_final', 'Convite final'],
]

// as colunas da tabela, na ordem do funil
const COLS: { k: keyof Linha | string; rot: string; fmt?: (l: Linha) => string; custo?: string }[] = [
  { k: 'gasto', rot: 'Gasto', fmt: l => reais(l.gasto) },
  { k: 'cliques', rot: 'Cliques', fmt: l => int(l.cliques), custo: 'cliques' },
  { k: 'visitas', rot: 'Visitas', custo: 'visitas' },
  { k: 'leram', rot: 'Leram' },
  { k: 'tempoMediano', rot: 'Tempo (mediana)', fmt: l => tempo(l.tempoMediano) },
  { k: 'tocaram', rot: 'Tocaram no WhatsApp', custo: 'tocaram' },
  { k: 'mandaram', rot: 'Mandaram mensagem', custo: 'mandaram' },
  { k: 'desistiram', rot: 'Desistiram no WhatsApp' },
  { k: 'qualificados', rot: 'Qualificados', custo: 'qualificados' },
  { k: 'fora', rot: 'Fora do perfil' },
  { k: 'ligacaoMarcada', rot: 'Ligação marcada', custo: 'ligacaoMarcada' },
  { k: 'ligacaoFeita', rot: 'Ligação feita', custo: 'ligacaoFeita' },
  { k: 'naoAtendeu', rot: 'Não atendeu' },
  { k: 'reservaPaga', rot: 'Reserva paga', custo: 'reservaPaga' },
  { k: 'receita', rot: 'Receita', fmt: l => reais(l.receita) },
]

export default function FunilMaia2027() {
  const hoje = hojeStr()
  const [de, setDe] = useState(INICIO)
  const [ate, setAte] = useState(hoje)
  const [comCusto, setComCusto] = useState(false)
  const [carregando, setCarregando] = useState(true)
  const [d, setD] = useState<Dados | null>(null)
  const [vez, setVez] = useState(0)

  useEffect(() => { (async () => {
    setCarregando(true)
    try { const r = await fetchAuth(`/api/maia/funil-2027?de=${de}&ate=${ate}`); setD(await r.json()) } catch { setD(null) }
    setCarregando(false)
  })() }, [de, ate, vez])

  const atalhos: [string, string][] = [['Desde 18/12', INICIO], ['Hoje', hoje], ['Últimos 3 dias', addDays(hoje, -2)], ['Últimos 7 dias', addDays(hoje, -6)]]

  return (
    <div style={{ padding: '32px 40px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 700, color: 'var(--text)', margin: 0 }}>Funil do Contrata a Maia 2027</h1>
          <p style={{ fontSize: 13, color: 'var(--text-faint)', marginTop: 4 }}>Do anúncio à reserva paga, anúncio por anúncio. Visitas do time (?interno=1) ficam fora.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {atalhos.map(([rot, dDe]) => (
            <button key={rot} onClick={() => { setDe(dDe); setAte(hoje) }}
              style={{ ...inp, cursor: 'pointer', ...(de === dDe && ate === hoje ? { background: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--on-accent)' } : {}) }}>{rot}</button>
          ))}
          <input type="date" value={de} onChange={e => setDe(e.target.value)} style={inp} />
          <span style={{ color: 'var(--text-faint)' }}>até</span>
          <input type="date" value={ate} onChange={e => setAte(e.target.value)} style={inp} />
          <button onClick={() => setVez(v => v + 1)} style={{ ...inp, cursor: 'pointer' }}>Atualizar</button>
        </div>
      </div>

      {carregando && <div style={{ padding: 40, color: 'var(--text-faint)' }}>Carregando o funil...</div>}
      {!carregando && !d?.ok && <div style={{ ...card, padding: 14, background: 'var(--red-bg)' }}><span style={{ fontSize: 13, color: 'var(--red)' }}>Não deu pra carregar{d?.error ? `: ${d.error}` : ''}.</span></div>}
      {!carregando && d?.ok && <Conteudo d={d} comCusto={comCusto} setComCusto={setComCusto} />}
    </div>
  )
}

function Conteudo({ d, comCusto, setComCusto }: { d: Dados; comCusto: boolean; setComCusto: (v: boolean) => void }) {
  const t = d.total
  const temGasto = t.gasto != null
  const etapas: { rot: string; n: number | null; desc: string }[] = [
    { rot: 'Cliques no anúncio', n: t.cliques, desc: 'pela Meta' },
    { rot: 'Visitas na página', n: t.visitas, desc: 'pessoas diferentes que abriram a página' },
    { rot: 'Leram', n: t.leram, desc: 'rolaram metade ou ficaram 20 s ou mais' },
    { rot: 'Viram a oferta', n: t.partes.viu_oferta || 0, desc: 'a seção Contrata a Maia 2027 apareceu na tela' },
    { rot: 'Tocaram no WhatsApp', n: t.tocaram, desc: 'tocaram num botão da página' },
    { rot: 'Mandaram mensagem', n: t.mandaram, desc: 'viraram lead no CRM (funil maia2027)' },
    { rot: 'Qualificados', n: t.qualificados, desc: 'responderam as perguntas e passaram no filtro' },
    { rot: 'Ligação marcada', n: t.ligacaoMarcada, desc: 'reunião com o time marcada' },
    { rot: 'Ligação feita', n: t.ligacaoFeita, desc: 'o vendedor falou com a pessoa' },
    { rot: 'Reserva paga', n: t.reservaPaga, desc: 'pagou o link da reserva' },
  ]
  const topo = Math.max(...etapas.map(e => e.n || 0), 1)

  const numeros: [string, string, string?][] = [
    ['Gasto', reais(t.gasto), temGasto ? undefined : 'sem leitura da Meta'],
    ['Visitas', int(t.visitas)],
    ['Tempo na página', tempo(t.tempoMediano), `mediana de ${int(t.sessoesComTempo)} sessões`],
    ['Mandaram mensagem', int(t.mandaram), t.custo.mandaram != null ? `${reais(t.custo.mandaram)} por mensagem` : undefined],
    ['Ligações marcadas', int(t.ligacaoMarcada), t.custo.ligacaoMarcada != null ? `${reais(t.custo.ligacaoMarcada)} por ligação` : undefined],
    ['Reservas pagas', int(t.reservaPaga), `receita ${reais(t.receita)}`],
  ]

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 20 }}>
        {numeros.map(([rot, v, sub]) => (
          <div key={rot} style={{ ...card, padding: '14px 16px' }}>
            <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{rot}</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text)', marginTop: 4 }}>{v}</div>
            {sub && <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 2 }}>{sub}</div>}
          </div>
        ))}
      </div>

      {!d.fontes.meta.ok && (
        <div style={{ ...card, padding: '10px 14px', marginBottom: 16, fontSize: 12, color: 'var(--text-muted)' }}>
          Sem leitura da Meta agora ({d.fontes.meta.motivo}). Gasto, cliques e custo por etapa ficam em branco; o resto do funil vale.
        </div>
      )}

      {/* a escada do funil total */}
      <div style={{ ...card, padding: 20, marginBottom: 24 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-2)', marginBottom: 16 }}>A escada do funil (total)</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {etapas.map((e, i) => {
            const n = e.n
            const ant = i > 0 ? etapas[i - 1].n : null
            const w = n ? Math.max(2, Math.round((n / topo) * 100)) : 0
            return (
              <div key={e.rot}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 3, gap: 12 }}>
                  <span style={{ fontSize: 13, color: 'var(--text)', fontWeight: 600 }}>{e.rot} <span style={{ fontSize: 11, color: 'var(--text-faint)', fontWeight: 400 }}>· {e.desc}</span></span>
                  <span style={{ fontSize: 13, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>
                    {int(n)}
                    {ant != null && n != null && ant > 0 && <span style={{ color: 'var(--text-faint)', fontSize: 11, marginLeft: 6 }}>{pct(n, ant)}% da etapa anterior</span>}
                  </span>
                </div>
                <div style={{ background: 'var(--surface-2)', borderRadius: 6, height: 20, overflow: 'hidden' }}>
                  <div style={{ width: `${w}%`, height: '100%', background: 'var(--accent)', opacity: 1 - i * 0.06, borderRadius: 6 }} />
                </div>
              </div>
            )
          })}
        </div>
        <p style={{ fontSize: 11, color: 'var(--text-faint)', margin: '14px 0 0' }}>
          Desistiram no WhatsApp: <b style={{ color: 'var(--text-muted)' }}>{int(t.desistiram)}</b> ({d.fontes.desistiram}).
          {' '}Não atendeu a ligação: <b style={{ color: 'var(--text-muted)' }}>{int(t.naoAtendeu)}</b>.
          {' '}Visitantes do time fora da conta: {int(d.fontes.internos_excluidos)}.
        </p>
      </div>

      {/* tabela por anúncio */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '0 0 10px', flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)', margin: 0 }}>Por anúncio</h2>
        <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6, cursor: temGasto ? 'pointer' : 'default', opacity: temGasto ? 1 : 0.5 }}>
          <input type="checkbox" checked={comCusto && temGasto} disabled={!temGasto} onChange={e => setComCusto(e.target.checked)} /> Mostrar o custo por etapa
        </label>
      </div>
      <div style={{ ...card, padding: 0, overflowX: 'auto', marginBottom: 24 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1200 }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border)' }}>
              <th style={th(true)}>Anúncio</th>
              {COLS.map(c => <th key={String(c.k)} style={th(false)}>{c.rot}</th>)}
            </tr>
          </thead>
          <tbody>
            {[...d.anuncios, t].map(l => {
              const ehTotal = l === t
              return (
                <tr key={l.chave + (ehTotal ? '-t' : '')} style={{ borderBottom: '1px solid var(--border)', background: ehTotal ? 'var(--surface-2)' : undefined }}>
                  <td style={{ ...td, textAlign: 'left', fontWeight: 600, color: 'var(--text)' }}>{l.chave}</td>
                  {COLS.map(c => {
                    const v = c.fmt ? c.fmt(l) : int((l as any)[c.k])
                    const cu = comCusto && c.custo ? l.custo[c.custo] : null
                    return (
                      <td key={String(c.k)} style={{ ...td, fontWeight: ehTotal ? 700 : 400 }}>
                        {v}
                        {comCusto && c.custo && <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>{cu != null ? reais(cu) + ' cada' : '-'}</div>}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* partes vistas e fora do perfil */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16, marginBottom: 32 }}>
        <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-2)', padding: '14px 14px 6px' }}>Que partes da página viram</div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr style={{ borderBottom: '1px solid var(--border)' }}><th style={th(true)}>Anúncio</th><th style={th(false)}>Visitas</th>{PARTES.map(([k, r]) => <th key={k} style={th(false)}>{r}</th>)}</tr></thead>
            <tbody>
              {[...d.anuncios, t].map(l => (
                <tr key={l.chave + '-p'} style={{ borderBottom: '1px solid var(--border)', background: l === t ? 'var(--surface-2)' : undefined }}>
                  <td style={{ ...td, textAlign: 'left', fontWeight: 600, color: 'var(--text)' }}>{l.chave}</td>
                  <td style={td}>{int(l.visitas)}</td>
                  {PARTES.map(([k]) => <td key={k} style={td}>{int(l.partes[k] || 0)}{l.visitas > 0 && <span style={{ fontSize: 10, color: 'var(--text-faint)', marginLeft: 4 }}>{pct(l.partes[k] || 0, l.visitas)}%</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ ...card, padding: '14px 16px' }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-2)', marginBottom: 8 }}>Fora do perfil, por motivo</div>
          {t.foraMotivos.length === 0 ? <p style={{ fontSize: 13, color: 'var(--text-faint)', margin: 0 }}>Ninguém fora do perfil no período.</p> : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {t.foraMotivos.map(m => (
                <div key={m.motivo} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-2)', gap: 12 }}>
                  <span>{m.motivo}</span><b>{int(m.qt)}</b>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <p style={{ fontSize: 11, color: 'var(--text-faint)', margin: '0 0 32px' }}>
        Fontes: gasto e cliques pela Meta{d.fontes.meta.obs ? ` (${d.fontes.meta.obs})` : ''}; visitas, leitura, tempo e toques pelo site; mensagem, qualificação, ligação e reserva pelo CRM da escola
        ({int(d.fontes.leads_no_periodo)} leads do funil no período). Leads sem anúncio identificado ficam na linha própria. Atualizado às {new Date(d.buscado_em).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })}.
      </p>
    </>
  )
}

const th = (esq: boolean): React.CSSProperties => ({ textAlign: esq ? 'left' : 'right', padding: '10px 12px', fontSize: 11, color: 'var(--text-faint)', fontWeight: 500, whiteSpace: 'nowrap' })
const td: React.CSSProperties = { padding: '9px 12px', textAlign: 'right', fontSize: 13, color: 'var(--text-2)', whiteSpace: 'nowrap' }
