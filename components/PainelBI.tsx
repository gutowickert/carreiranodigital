'use client'

// O PAINEL BI DA ESCOLA — o visual (a página app/dashboard/bi liga o login e o menu) (02/12/2026, pedido do Nando: "capricha MUITO… área de BI nunca vista, hiper moderna, animada
// quando passa o mouse, maravilhosamente bonita e limpa"). Os números vêm de /api/bi (lib/bi.ts: regras de dado lá).
// Visual: vidro sobre aurora animada, números que contam ao chegar, luz que segue o mouse nos cartões, funil que
// cresce, rosca que desenha, gráfico com degradê. Tudo respeita "reduzir movimento" do aparelho e os dois temas.
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { hojeBR } from '@/lib/periodos'
import { ResponsiveContainer, ComposedChart, Area, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { Megaphone, Users, ShoppingBag, Wallet, Target, TrendingUp, Repeat, ArrowUpRight, ArrowDownRight, Sparkles, Trophy, Timer, Activity, Filter, Radio, Layers } from 'lucide-react'

// ── períodos ────────────────────────────────────────────────────────────────────────────────────────────────
const somaDias = (dia: string, n: number) => { const d = new Date(dia + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const PERIODOS = [
  { k: '7d', nome: '7 dias' }, { k: 'mes', nome: 'Este mês' }, { k: 'passado', nome: 'Mês passado' },
  { k: '90d', nome: '90 dias' }, { k: 'ano', nome: 'Este ano' },
] as const
type PK = typeof PERIODOS[number]['k']
function intervalo(k: PK) {
  const hoje = hojeBR()
  if (k === '7d') return { de: somaDias(hoje, -6), ate: hoje }
  if (k === '90d') return { de: somaDias(hoje, -89), ate: hoje }
  if (k === 'ano') return { de: hoje.slice(0, 4) + '-01-01', ate: hoje }
  if (k === 'passado') { const d = new Date(hoje.slice(0, 7) + '-01T12:00:00Z'); d.setUTCDate(0); const fim = d.toISOString().slice(0, 10); return { de: fim.slice(0, 7) + '-01', ate: fim } }
  return { de: hoje.slice(0, 7) + '-01', ate: hoje }
}

// ── formatos ────────────────────────────────────────────────────────────────────────────────────────────────
const brl = (v: number, compacto = false) => compacto && Math.abs(v) >= 10000
  ? 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil'
  : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: v % 1 ? 2 : 0 })
const int = (v: number) => Math.round(v).toLocaleString('pt-BR')
const pct = (v: number) => (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const iniciais = (n: string) => n.split(' ').filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase()
const variacao = (a: number | null, b: number | null) => (a == null || b == null || !b) ? null : (a - b) / Math.abs(b)

const reduzMovimento = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// o número que conta até o valor quando chega (e quando muda de período)
function useConta(alvo: number, ms = 1100) {
  const [v, setV] = useState(0)
  const de = useRef(0)
  useEffect(() => {
    if (reduzMovimento()) { setV(alvo); de.current = alvo; return }
    const ini = de.current, t0 = performance.now()
    let raf = 0
    const passo = (t: number) => {
      const x = Math.min(1, (t - t0) / ms)
      const e = x === 1 ? 1 : 1 - Math.pow(2, -10 * x)     // easeOutExpo
      setV(ini + (alvo - ini) * e)
      if (x < 1) raf = requestAnimationFrame(passo); else de.current = alvo
    }
    raf = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(raf)
  }, [alvo, ms])
  return v
}

// a luz que segue o mouse dentro do cartão
const luz = (e: React.MouseEvent<HTMLElement>) => {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
}

// ── mini gráfico do cartão ──────────────────────────────────────────────────────────────────────────────────
function Linha({ dados, cor, id }: { dados: number[]; cor: string; id: string }) {
  const W = 120, H = 36
  if (!dados.length) return null
  const max = Math.max(...dados, 1)
  const pts = dados.map((v, i) => [dados.length === 1 ? W : (i / (dados.length - 1)) * W, H - 3 - (v / max) * (H - 8)])
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ')
  return (
    <svg className="bi-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={cor} stopOpacity=".38" /><stop offset="100%" stopColor={cor} stopOpacity="0" /></linearGradient></defs>
      <path d={`${d} L${W} ${H} L0 ${H} Z`} fill={`url(#${id})`} className="bi-spark-area" />
      <path d={d} fill="none" stroke={cor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="bi-spark-linha" />
    </svg>
  )
}

// ── cartão de número ────────────────────────────────────────────────────────────────────────────────────────
function Cartao({ i, icone: Icone, rotulo, valor, formato, anterior, menorMelhor, linha, cor, dica, vazio }: {
  i: number; icone: any; rotulo: string; valor: number | null; formato: (v: number) => string; anterior: number | null
  menorMelhor?: boolean; linha?: number[]; cor: string; dica?: string; vazio?: string
}) {
  const v = useConta(valor ?? 0)
  const d = variacao(valor, anterior)
  const bom = d == null ? null : menorMelhor ? d < 0 : d > 0
  return (
    <div className="bi-cartao bi-in" style={{ ['--i' as any]: i, ['--cor' as any]: cor }} onMouseMove={luz} title={dica}>
      <div className="bi-cartao-topo">
        <span className="bi-icone"><Icone size={16} strokeWidth={2.2} /></span>
        <span className="bi-rotulo">{rotulo}</span>
      </div>
      <div className="bi-valor display">{valor == null ? <span className="bi-vazio">{vazio || '—'}</span> : formato(v)}</div>
      <div className="bi-cartao-pe">
        {d == null
          ? <span className="bi-delta neutro">{anterior ? 'sem base' : 'novo'}</span>
          : <span className={`bi-delta ${bom ? 'bom' : 'ruim'}`}>{d >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{pct(Math.abs(d))}</span>}
        {linha && linha.some(x => x) ? <Linha dados={linha} cor={cor} id={`sp${i}`} /> : null}
      </div>
    </div>
  )
}

// ── rosca das origens ───────────────────────────────────────────────────────────────────────────────────────
const CANAL: Record<string, { nome: string; cor: string; icone: any }> = {
  anuncio: { nome: 'Anúncio', cor: '#a78bfa', icone: Megaphone },
  disparo: { nome: 'Disparo', cor: '#38bdf8', icone: Radio },
  organico: { nome: 'Orgânico', cor: '#34d399', icone: Sparkles },
  sem_origem: { nome: 'Sem origem', cor: '#94a3b8', icone: Layers },
}
function Rosca({ fatias, ativa, onAtiva }: { fatias: { k: string; v: number; cor: string }[]; ativa: string | null; onAtiva: (k: string | null) => void }) {
  const total = fatias.reduce((s, f) => s + f.v, 0) || 1
  const R = 62, C = 2 * Math.PI * R
  let acum = 0
  return (
    <svg viewBox="0 0 160 160" className="bi-rosca" aria-hidden>
      <circle cx="80" cy="80" r={R} fill="none" stroke="var(--glass-field)" strokeWidth="18" />
      {fatias.map((f, idx) => {
        const parte = f.v / total, ini = acum; acum += parte
        return (
          <circle key={f.k} cx="80" cy="80" r={R} fill="none" stroke={f.cor} strokeLinecap="butt"
            strokeWidth={ativa === f.k ? 24 : 18} className="bi-rosca-fatia"
            style={{ ['--len' as any]: `${parte * C}`, ['--C' as any]: `${C}`, strokeDasharray: `${Math.max(0, parte * C - 2)} ${C}`, strokeDashoffset: -ini * C, animationDelay: `${200 + idx * 120}ms`, opacity: ativa && ativa !== f.k ? .35 : 1 }}
            onMouseEnter={() => onAtiva(f.k)} onMouseLeave={() => onAtiva(null)} />
        )
      })}
    </svg>
  )
}

// ── a dica do gráfico ───────────────────────────────────────────────────────────────────────────────────────
function Dica({ active, payload, label }: any) {
  if (!active || !payload?.length) return null
  const nomes: Record<string, string> = { faturamento: 'Vendas', recorrente: 'Mensalidades', investido: 'Investido na Meta', custos: 'Custos pagos' }
  return (
    <div className="bi-dica">
      <div className="bi-dica-t">{label}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="bi-dica-l"><span style={{ background: p.color }} />{nomes[p.dataKey] || p.dataKey}<b>{brl(p.value || 0)}</b></div>
      ))}
    </div>
  )
}

export default function PainelBI({ carregar }: { carregar: (de: string, ate: string) => Promise<any> }) {
  const [pk, setPk] = useState<PK>('mes')
  const [d, setD] = useState<any>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [canalAtivo, setCanalAtivo] = useState<string | null>(null)
  const [montado, setMontado] = useState(false)
  const per = useMemo(() => intervalo(pk), [pk])

  useEffect(() => {
    let vivo = true
    setCarregando(true); setErro(''); setMontado(false)
    carregar(per.de, per.ate).then(j => {
      if (!vivo) return
      if (!j?.ok) { setErro(j?.error || 'Não consegui montar o painel agora.'); setD(null) } else setD(j)
    }).catch(() => vivo && setErro('Falha de rede ao montar o painel.')).finally(() => {
      if (!vivo) return
      setCarregando(false)
      requestAnimationFrame(() => requestAnimationFrame(() => setMontado(true)))   // dispara as barras crescendo
    })
    return () => { vivo = false }
  }, [per.de, per.ate])

  const a = d?.atual, b = d?.anteriorNumeros
  const funilMax = d ? Math.max(...d.funil.map((f: any) => f.valor), 1) : 1
  const origemTotal = d ? d.origens.reduce((s: number, o: any) => s + o.faturamento, 0) : 0
  const prodMax = d ? Math.max(...d.produtos.map((p: any) => p.faturamento), 1) : 1
  const vendMax = d ? Math.max(...d.vendedores.map((v: any) => v.faturamento), 1) : 1
  const serie = d ? d.mesAMes.map((m: any) => ({ ...m, rotulo: MESES[Number(m.mes.slice(5, 7)) - 1] + '/' + m.mes.slice(2, 4) })) : []
  const idxPk = PERIODOS.findIndex(p => p.k === pk)

  return (
    <>
      <style>{CSS}</style>
      <div className="bi">
        <div className="bi-aurora" aria-hidden><i /><i /><i /></div>
        <div className="bi-grade" aria-hidden />

        {/* CABEÇALHO */}
        <header className="bi-cab bi-in" style={{ ['--i' as any]: 0 }}>
          <div>
            <div className="bi-selo"><Activity size={13} /> Inteligência do negócio</div>
            <h1 className="bi-titulo display">Painel BI</h1>
            <p className="bi-sub">
              {dataCurta(per.de)} a {dataCurta(per.ate)}
              {d && <> · comparado com {dataCurta(d.anterior.de)} a {dataCurta(d.anterior.ate)}</>}
            </p>
          </div>
          <nav className="bi-periodos" style={{ ['--n' as any]: PERIODOS.length, ['--x' as any]: idxPk }}>
            <span className="bi-periodos-pilula" aria-hidden />
            {PERIODOS.map(p => (
              <button key={p.k} onClick={() => setPk(p.k)} className={pk === p.k ? 'on' : ''}>{p.nome}</button>
            ))}
          </nav>
        </header>

        {erro && <div className="bi-aviso ruim bi-in">{erro}</div>}
        {d && !d.metaOk && <div className="bi-aviso bi-in">A Meta não respondeu agora: o investido, o custo por venda e o retorno aparecem vazios. O resto está certo.</div>}

        {carregando && !d ? (
          <div className="bi-cartoes">{Array.from({ length: 6 }, (_, i) => <div key={i} className="bi-cartao bi-esqueleto" />)}</div>
        ) : d && (
          <div className={carregando ? 'bi-recarregando' : ''}>
            {/* OS NÚMEROS */}
            <section className="bi-cartoes">
              <Cartao i={1} icone={Megaphone} rotulo="Investido em anúncio" valor={d.metaOk ? a.investido : null} anterior={d.metaOk ? b.investido : null} formato={v => brl(v, true)} cor="#a78bfa" vazio="sem Meta" dica="Gasto real na Meta no período" menorMelhor />
              <Cartao i={2} icone={Users} rotulo="Leads" valor={a.leads} anterior={b.leads} formato={int} cor="#38bdf8" linha={d.linhas.leads} dica="Quem chegou no período" />
              <Cartao i={3} icone={ShoppingBag} rotulo="Vendas" valor={a.vendas} anterior={b.vendas} formato={int} cor="#f472b6" linha={d.linhas.vendas} dica="Matrículas pagas no período" />
              <Cartao i={4} icone={Wallet} rotulo="Faturamento" valor={a.faturamento} anterior={b.faturamento} formato={v => brl(v, true)} cor="#34d399" linha={d.linhas.faturamento} dica="Soma das matrículas pagas (sem as mensalidades)" />
              <Cartao i={5} icone={Target} rotulo="Custo por venda" valor={a.custoPorVenda} anterior={b.custoPorVenda} formato={v => brl(v)} cor="#fbbf24" menorMelhor vazio={d.metaOk ? 'sem venda de anúncio' : 'sem Meta'} dica="Investido ÷ vendas que vieram de anúncio" />
              <Cartao i={6} icone={TrendingUp} rotulo="Retorno do anúncio" valor={a.retorno} anterior={b.retorno} formato={v => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'x'} cor="#c084fc" vazio={d.metaOk ? 'sem venda de anúncio' : 'sem Meta'} dica="Faturamento das vendas de anúncio ÷ investido" />
            </section>

            <section className="bi-faixa bi-in" style={{ ['--i' as any]: 7 }}>
              <div><span>Ticket médio</span><b>{brl(a.ticket)}</b></div>
              <div><span>Conversão dos leads</span><b>{pct(a.conversao)}</b></div>
              <div><span>Custo por lead</span><b>{a.custoPorLead != null ? brl(a.custoPorLead) : '—'}</b></div>
              <div><span><Repeat size={12} /> Mensalidades recebidas</span><b>{brl(a.recorrente)}</b></div>
              {d.orfas > 0 && <div title="Vendas sem lead ligado: entram no faturamento, mas não sabem de onde vieram"><span>Vendas sem origem</span><b>{d.orfas}</b></div>}
            </section>

            <div className="bi-duas">
              {/* FUNIL */}
              <section className="bi-bloco bi-in" style={{ ['--i' as any]: 8 }} onMouseMove={luz}>
                <h2><Filter size={15} /> O funil de quem chegou</h2>
                <div className="bi-funil">
                  {d.funil.map((f: any, idx: number) => {
                    const ant = idx ? d.funil[idx - 1].valor : null
                    return (
                      <div key={f.etapa} className="bi-funil-linha" style={{ ['--i' as any]: idx }}>
                        {idx > 0 && <div className="bi-funil-taxa">{ant ? pct(f.valor / ant) : '—'} passaram</div>}
                        <div className="bi-funil-barra-fundo">
                          <div className="bi-funil-barra" style={{ width: montado ? `${Math.max(4, (f.valor / funilMax) * 100)}%` : '112px', transitionDelay: `${idx * 140}ms`, ['--h' as any]: 265 - idx * 32 }}>
                            <span>{f.etapa}</span>
                          </div>
                          <b className="display">{int(f.valor)}</b>
                        </div>
                      </div>
                    )
                  })}
                </div>
                <p className="bi-nota">Conta a etapa mais longe que cada lead já chegou: quem negociou e depois perdeu conta como negociou.</p>
              </section>

              {/* ORIGENS */}
              <section className="bi-bloco bi-in" style={{ ['--i' as any]: 9 }} onMouseMove={luz}>
                <h2><Sparkles size={15} /> De onde vem o dinheiro</h2>
                <div className="bi-origem">
                  <div className="bi-rosca-caixa">
                    <Rosca fatias={d.origens.filter((o: any) => o.faturamento > 0).map((o: any) => ({ k: o.canal, v: o.faturamento, cor: CANAL[o.canal].cor }))} ativa={canalAtivo} onAtiva={setCanalAtivo} />
                    <div className="bi-rosca-meio">
                      {(() => { const o = d.origens.find((x: any) => x.canal === canalAtivo); return o
                        ? <><b className="display">{origemTotal ? pct(o.faturamento / origemTotal) : '—'}</b><span>{CANAL[o.canal].nome}</span></>
                        : <><b className="display">{brl(origemTotal, true)}</b><span>em vendas</span></> })()}
                    </div>
                  </div>
                  <div className="bi-origem-lista">
                    {d.origens.map((o: any) => {
                      const C = CANAL[o.canal]; const Ic = C.icone
                      return (
                        <div key={o.canal} className={`bi-origem-item ${canalAtivo === o.canal ? 'on' : ''}`} style={{ ['--cor' as any]: C.cor }}
                          onMouseEnter={() => setCanalAtivo(o.canal)} onMouseLeave={() => setCanalAtivo(null)}>
                          <span className="bi-origem-ic"><Ic size={14} /></span>
                          <div className="bi-origem-nome">{C.nome}<small>{o.leads ? `${int(o.leads)} leads · ` : ''}{int(o.vendas)} venda{o.vendas === 1 ? '' : 's'}{o.custoPorVenda ? ` · ${brl(o.custoPorVenda)}/venda` : ''}</small></div>
                          <b>{brl(o.faturamento, true)}</b>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </section>
            </div>

            {/* MÊS A MÊS */}
            <section className="bi-bloco bi-in" style={{ ['--i' as any]: 10 }} onMouseMove={luz}>
              <h2><Activity size={15} /> Seis meses de dinheiro<small>vendas e mensalidades que entraram × investido na Meta e custos pagos</small></h2>
              <div className="bi-grafico">
                <ResponsiveContainer width="100%" height={290}>
                  <ComposedChart data={serie} margin={{ top: 10, right: 8, left: 0, bottom: 0 }} barGap={4}>
                    <defs>
                      <linearGradient id="biFat" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#34d399" stopOpacity={.45} /><stop offset="100%" stopColor="#34d399" stopOpacity={0} /></linearGradient>
                      <linearGradient id="biRec" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#38bdf8" stopOpacity={.35} /><stop offset="100%" stopColor="#38bdf8" stopOpacity={0} /></linearGradient>
                      <linearGradient id="biInv" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#a78bfa" /><stop offset="100%" stopColor="#7c3aed" stopOpacity={.55} /></linearGradient>
                      <linearGradient id="biCus" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#fb7185" /><stop offset="100%" stopColor="#e11d48" stopOpacity={.5} /></linearGradient>
                    </defs>
                    <CartesianGrid stroke="var(--grid)" vertical={false} />
                    <XAxis dataKey="rotulo" tick={{ fill: 'var(--text-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: 'var(--text-faint)', fontSize: 11 }} axisLine={false} tickLine={false} width={56} tickFormatter={v => v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)} />
                    <Tooltip content={<Dica />} cursor={{ fill: 'var(--glass-field)', radius: 10 } as any} />
                    <Bar dataKey="investido" fill="url(#biInv)" radius={[8, 8, 2, 2]} maxBarSize={22} animationDuration={1100} />
                    <Bar dataKey="custos" fill="url(#biCus)" radius={[8, 8, 2, 2]} maxBarSize={22} animationDuration={1100} animationBegin={150} />
                    <Area type="monotone" dataKey="recorrente" stroke="#38bdf8" strokeWidth={2} fill="url(#biRec)" animationDuration={1400} animationBegin={250} dot={false} activeDot={{ r: 5, strokeWidth: 0 }} />
                    <Area type="monotone" dataKey="faturamento" stroke="#34d399" strokeWidth={2.6} fill="url(#biFat)" animationDuration={1400} dot={false} activeDot={{ r: 6, strokeWidth: 0 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <div className="bi-legenda">
                <span><i style={{ background: '#34d399' }} />Vendas</span><span><i style={{ background: '#38bdf8' }} />Mensalidades</span>
                <span><i style={{ background: '#a78bfa' }} />Investido na Meta</span><span><i style={{ background: '#fb7185' }} />Custos pagos</span>
              </div>
            </section>

            <div className="bi-duas">
              {/* PRODUTOS */}
              <section className="bi-bloco bi-in" style={{ ['--i' as any]: 11 }} onMouseMove={luz}>
                <h2><ShoppingBag size={15} /> O que vendeu</h2>
                {d.produtos.length === 0 ? <p className="bi-nota">Nenhuma venda no período.</p> : d.produtos.map((p: any, idx: number) => (
                  <div key={p.nome} className="bi-barra-item">
                    <div className="bi-barra-topo"><span>{p.nome}</span><b>{brl(p.faturamento, true)}</b></div>
                    <div className="bi-barra-fundo"><div className="bi-barra" style={{ width: montado ? `${(p.faturamento / prodMax) * 100}%` : '0%', transitionDelay: `${idx * 110}ms`, ['--h' as any]: 150 + idx * 40 }} /></div>
                    <small>{int(p.vendas)} {/Mensalidade/.test(p.nome) ? 'pagamento' : 'venda'}{p.vendas === 1 ? '' : 's'}</small>
                  </div>
                ))}
              </section>

              {/* VENDEDORES */}
              <section className="bi-bloco bi-in" style={{ ['--i' as any]: 12 }} onMouseMove={luz}>
                <h2><Trophy size={15} /> Quem vendeu<Link href="/dashboard/velocidade-venda" className="bi-link">velocidade de venda →</Link></h2>
                {d.vendedores.length === 0 ? <p className="bi-nota">Nenhuma venda no período.</p> : d.vendedores.map((v: any, idx: number) => (
                  <div key={v.nome} className="bi-vend" style={{ ['--i' as any]: idx }}>
                    <span className={`bi-pos p${idx}`}>{idx + 1}</span>
                    <span className="bi-avatar">{iniciais(v.nome)}</span>
                    <div className="bi-vend-meio">
                      <div className="bi-barra-topo"><span>{v.nome}</span><b>{brl(v.faturamento, true)}</b></div>
                      <div className="bi-barra-fundo fino"><div className="bi-barra" style={{ width: montado ? `${(v.faturamento / vendMax) * 100}%` : '0%', transitionDelay: `${idx * 110}ms`, ['--h' as any]: 290 - idx * 25 }} /></div>
                      <small>{int(v.vendas)} venda{v.vendas === 1 ? '' : 's'}{v.diasMedio != null ? <> · <Timer size={11} /> {v.diasMedio === 0 ? 'fecha no mesmo dia' : `${v.diasMedio} dia${v.diasMedio === 1 ? '' : 's'} pra fechar`}</> : ''}</small>
                    </div>
                  </div>
                ))}
              </section>
            </div>

            {/* CAMPANHAS */}
            {d.campanhas.length > 0 && (
              <section className="bi-bloco bi-in" style={{ ['--i' as any]: 13 }} onMouseMove={luz}>
                <h2><Megaphone size={15} /> Campanhas da Meta<Link href="/dashboard/trafego" className="bi-link">ver no Tráfego →</Link></h2>
                <div className="bi-tabela">
                  <div className="bi-tr cab"><span>Campanha</span><span>Investido</span><span>Leads</span><span>Vendas</span><span>Retorno</span></div>
                  {d.campanhas.map((c: any) => (
                    <div key={c.nome} className="bi-tr">
                      <span className="bi-camp">{c.nome}</span>
                      <span>{brl(c.gasto)}</span><span>{int(c.leads)}</span><span>{int(c.vendas)}</span>
                      <span><i className={`bi-roas ${c.retorno == null || c.retorno === 0 ? 'zero' : c.retorno >= 3 ? 'otimo' : c.retorno >= 1 ? 'ok' : 'ruim'}`}>{c.retorno ? c.retorno.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'x' : '—'}</i></span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* CAIXA */}
            <section className="bi-bloco bi-caixa bi-in" style={{ ['--i' as any]: 14 }} onMouseMove={luz}>
              <h2><Wallet size={15} /> O caixa do período<Link href="/dashboard/financeiro/fluxo" className="bi-link">fluxo de caixa →</Link></h2>
              <div className="bi-caixa-n">
                {(['receitas', 'custos', 'resultado'] as const).map(k => {
                  const v = d.caixa.atual[k], dv = variacao(v, d.caixa.anterior[k]), bom = dv == null ? null : k === 'custos' ? dv < 0 : dv > 0
                  return (
                    <div key={k} className={`bi-caixa-item ${k}`}>
                      <span>{k === 'receitas' ? 'Entrou' : k === 'custos' ? 'Saiu' : 'Sobrou'}</span>
                      <b className="display" style={k === 'resultado' ? { color: v >= 0 ? 'var(--green)' : 'var(--red)' } : undefined}>{brl(v, true)}</b>
                      {dv != null && <i className={`bi-delta ${bom ? 'bom' : 'ruim'}`}>{dv >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}{pct(Math.abs(dv))}</i>}
                    </div>
                  )
                })}
              </div>
              <p className="bi-nota">Do Financeiro: só o que foi pago de verdade (realizado) no período, pela data do pagamento.</p>
            </section>

            <p className="bi-rodape">Atualizado às {new Date(d.atualizadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}. Vendas = matrículas pagas; investido = gasto real na Meta.</p>
          </div>
        )}
      </div>
    </>
  )
}

const CSS = `
.bi { position: relative; padding: 26px clamp(14px, 3vw, 36px) 48px; max-width: 1440px; margin: 0 auto; isolation: isolate; }
.bi-aurora { position: absolute; inset: -40px 0 auto; height: 560px; z-index: -2; overflow: hidden; pointer-events: none; filter: blur(70px); opacity: .55; }
.bi-aurora i { position: absolute; border-radius: 50%; mix-blend-mode: screen; }
.bi-aurora i:nth-child(1) { width: 520px; height: 520px; left: -6%; top: -18%; background: radial-gradient(circle, #7c3aed 0%, transparent 62%); animation: biDeriva1 18s ease-in-out infinite alternate; }
.bi-aurora i:nth-child(2) { width: 460px; height: 460px; right: 4%; top: -10%; background: radial-gradient(circle, #db2777 0%, transparent 60%); animation: biDeriva2 22s ease-in-out infinite alternate; }
.bi-aurora i:nth-child(3) { width: 420px; height: 420px; left: 38%; top: 12%; background: radial-gradient(circle, #0ea5e9 0%, transparent 60%); animation: biDeriva3 26s ease-in-out infinite alternate; opacity: .7; }
[data-theme="light"] .bi-aurora { opacity: .28; }
[data-theme="light"] .bi-aurora i { mix-blend-mode: multiply; }
.bi-grade { position: absolute; inset: 0 0 auto; height: 520px; z-index: -1; pointer-events: none;
  background-image: linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px);
  background-size: 44px 44px; mask-image: radial-gradient(ellipse 70% 60% at 50% 0%, #000 30%, transparent 75%); -webkit-mask-image: radial-gradient(ellipse 70% 60% at 50% 0%, #000 30%, transparent 75%); }
@keyframes biDeriva1 { to { transform: translate(120px, 60px) scale(1.15); } }
@keyframes biDeriva2 { to { transform: translate(-140px, 80px) scale(.9); } }
@keyframes biDeriva3 { to { transform: translate(60px, -40px) scale(1.2); } }

.bi-in { animation: biEntra .8s cubic-bezier(.16,1,.3,1) both; animation-delay: calc(var(--i, 0) * 70ms); }
@keyframes biEntra { from { opacity: 0; transform: translateY(18px) scale(.985); filter: blur(6px); } to { opacity: 1; transform: none; filter: none; } }

.bi-cab { display: flex; align-items: flex-end; justify-content: space-between; gap: 18px; flex-wrap: wrap; margin-bottom: 22px; }
.bi-selo { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--accent-soft);
  padding: 5px 11px; border-radius: 999px; background: var(--accent-bg); border: 1px solid var(--glass-border); }
.bi-titulo { font-size: clamp(34px, 5vw, 52px); font-weight: 800; margin: 10px 0 4px; line-height: 1;
  background: linear-gradient(100deg, var(--text) 0%, var(--text) 35%, #c084fc 55%, #f472b6 70%, var(--text) 90%); background-size: 250% 100%;
  -webkit-background-clip: text; background-clip: text; color: transparent; animation: biBrilho 7s ease-in-out infinite; }
@keyframes biBrilho { 0%, 100% { background-position: 100% 0; } 50% { background-position: 0% 0; } }
.bi-sub { color: var(--text-muted); font-size: 13.5px; margin: 0; }

.bi-periodos { position: relative; display: grid; grid-template-columns: repeat(var(--n), 1fr); padding: 4px; border-radius: 14px;
  background: var(--glass); border: 1px solid var(--glass-border); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); box-shadow: var(--shadow-md); }
.bi-periodos button { position: relative; z-index: 1; border: 0; background: transparent; color: var(--text-muted); font-weight: 700; font-size: 13px;
  padding: 8px 14px; border-radius: 10px; cursor: pointer; transition: color .25s; white-space: nowrap; }
.bi-periodos button:hover { color: var(--text); }
.bi-periodos button.on { color: #fff; }
.bi-periodos-pilula { position: absolute; z-index: 0; top: 4px; bottom: 4px; left: 4px; width: calc((100% - 8px) / var(--n)); border-radius: 10px;
  background: var(--grad); box-shadow: 0 6px 20px var(--glow); transform: translateX(calc(var(--x) * 100%)); transition: transform .45s cubic-bezier(.16,1,.3,1); }
@media (max-width: 640px) { .bi-periodos { grid-template-columns: repeat(3, 1fr); width: 100%; } .bi-periodos-pilula { display: none; } .bi-periodos button.on { background: var(--grad); } }

.bi-aviso { padding: 10px 14px; border-radius: 12px; font-size: 13px; margin-bottom: 14px; background: var(--amber-bg); color: var(--amber); border: 1px solid color-mix(in srgb, var(--amber) 35%, transparent); }
.bi-aviso.ruim { background: var(--red-bg); color: var(--red); }

.bi-cartoes { display: grid; grid-template-columns: repeat(auto-fit, minmax(205px, 1fr)); gap: 14px; margin-bottom: 14px; }
.bi-cartao, .bi-bloco { position: relative; border-radius: 20px; background: var(--glass); border: 1px solid var(--glass-border);
  backdrop-filter: blur(18px) saturate(140%); -webkit-backdrop-filter: blur(18px) saturate(140%); box-shadow: var(--shadow-md); overflow: hidden; }
.bi-cartao::before, .bi-bloco::before { content: ''; position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .35s;
  background: radial-gradient(420px circle at var(--mx, 50%) var(--my, 0%), color-mix(in srgb, var(--cor, #a78bfa) 22%, transparent), transparent 45%); }
.bi-cartao::after { content: ''; position: absolute; inset: 0; border-radius: inherit; padding: 1px; pointer-events: none; opacity: 0; transition: opacity .35s;
  background: radial-gradient(300px circle at var(--mx, 50%) var(--my, 0%), var(--cor, #a78bfa), transparent 55%);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; }
.bi-cartao:hover::before, .bi-cartao:hover::after, .bi-bloco:hover::before { opacity: 1; }
.bi-cartao { padding: 16px 16px 14px; min-height: 142px; display: flex; flex-direction: column; transition: transform .45s cubic-bezier(.16,1,.3,1), box-shadow .45s; cursor: default; }
.bi-cartao:hover { transform: translateY(-6px); box-shadow: 0 22px 50px -12px color-mix(in srgb, var(--cor) 45%, transparent), var(--glass-shadow); }
.bi-cartao-topo { display: flex; align-items: center; gap: 9px; }
.bi-icone { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 10px; color: var(--cor);
  background: color-mix(in srgb, var(--cor) 16%, transparent); border: 1px solid color-mix(in srgb, var(--cor) 30%, transparent); transition: transform .5s cubic-bezier(.16,1,.3,1); }
.bi-cartao:hover .bi-icone { transform: rotate(-8deg) scale(1.12); }
.bi-rotulo { font-size: 12.5px; font-weight: 700; color: var(--text-muted); }
.bi-valor { font-size: clamp(24px, 2.4vw, 30px); font-weight: 800; color: var(--text); margin: 12px 0 auto; font-variant-numeric: tabular-nums; letter-spacing: -.02em; }
.bi-vazio { font-size: 14px; font-weight: 600; color: var(--text-faint); }
.bi-cartao-pe { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; margin-top: 10px; }
.bi-delta { display: inline-flex; align-items: center; gap: 2px; font-size: 12px; font-weight: 800; padding: 3px 8px; border-radius: 999px; font-style: normal; white-space: nowrap; }
.bi-delta.bom { color: var(--green); background: var(--green-bg); }
.bi-delta.ruim { color: var(--red); background: var(--red-bg); }
.bi-delta.neutro { color: var(--text-faint); background: var(--glass-field); font-weight: 700; }
.bi-spark { width: 120px; height: 36px; overflow: visible; }
.bi-spark-linha { stroke-dasharray: 1; stroke-dashoffset: 1; animation: biDesenha 1.6s .3s cubic-bezier(.65,0,.35,1) forwards; filter: drop-shadow(0 2px 6px var(--cor)); }
.bi-spark-area { opacity: 0; animation: biAparece 1s 1s forwards; }
@keyframes biDesenha { to { stroke-dashoffset: 0; } }
@keyframes biAparece { to { opacity: 1; } }
.bi-esqueleto { min-height: 142px; background: linear-gradient(100deg, var(--glass-field) 30%, var(--glass-sheen) 50%, var(--glass-field) 70%); background-size: 300% 100%; animation: biBrilhoEsq 1.4s linear infinite; }
@keyframes biBrilhoEsq { from { background-position: 100% 0; } to { background-position: -100% 0; } }
.bi-recarregando { opacity: .55; transition: opacity .3s; pointer-events: none; }

.bi-faixa { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
.bi-faixa > div { flex: 1 1 160px; display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 11px 15px; border-radius: 14px;
  background: var(--glass); border: 1px solid var(--glass-border); transition: transform .3s, border-color .3s; }
.bi-faixa > div:hover { transform: translateY(-2px); border-color: var(--accent-soft); }
.bi-faixa span { font-size: 12.5px; color: var(--text-muted); font-weight: 600; display: inline-flex; align-items: center; gap: 5px; }
.bi-faixa b { font-size: 15px; color: var(--text); font-variant-numeric: tabular-nums; }

.bi-duas { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr)); gap: 14px; margin-bottom: 14px; }
.bi-bloco { padding: 20px 20px 18px; margin-bottom: 14px; }
.bi-duas .bi-bloco { margin-bottom: 0; }
.bi-bloco h2 { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 15px; font-weight: 800; color: var(--text); margin: 0 0 16px; }
.bi-bloco h2 small { font-size: 12px; color: var(--text-faint); font-weight: 600; width: 100%; margin-top: -4px; }
.bi-bloco h2 svg { color: var(--accent-soft); }
.bi-link { margin-left: auto; font-size: 12px; font-weight: 700; color: var(--accent-soft); text-decoration: none; opacity: .75; transition: opacity .2s, transform .2s; }
.bi-link:hover { opacity: 1; transform: translateX(3px); }
.bi-nota { font-size: 11.5px; color: var(--text-faint); margin: 14px 0 0; line-height: 1.45; }

.bi-funil { display: flex; flex-direction: column; gap: 6px; }
.bi-funil-taxa { font-size: 11px; font-weight: 800; color: var(--text-faint); margin: 2px 0 4px 10px; display: flex; align-items: center; gap: 6px; }
.bi-funil-taxa::before { content: ''; width: 1px; height: 12px; background: var(--border-strong); }
.bi-funil-barra-fundo { display: flex; align-items: center; gap: 12px; }
.bi-funil-barra { height: 44px; border-radius: 12px; display: flex; align-items: center; padding: 0 14px; min-width: 112px; overflow: hidden;
  background: linear-gradient(90deg, hsl(var(--h) 85% 62%), hsl(calc(var(--h) + 30) 85% 60%)); box-shadow: 0 8px 24px -8px hsl(var(--h) 85% 55% / .6);
  transition: width 1.1s cubic-bezier(.16,1,.3,1), transform .3s, filter .3s; }
.bi-funil-barra span { color: #fff; font-weight: 800; font-size: 13px; white-space: nowrap; text-shadow: 0 1px 2px rgba(0,0,0,.25); }
.bi-funil-linha:hover .bi-funil-barra { transform: scaleY(1.08); filter: brightness(1.12) saturate(1.1); }
.bi-funil-barra-fundo b { font-size: 22px; font-weight: 800; color: var(--text); font-variant-numeric: tabular-nums; }

.bi-origem { display: grid; grid-template-columns: 180px 1fr; gap: 18px; align-items: center; }
@media (max-width: 520px) { .bi-origem { grid-template-columns: 1fr; justify-items: center; } }
.bi-rosca-caixa { position: relative; width: 180px; height: 180px; }
.bi-rosca { width: 100%; height: 100%; transform: rotate(-90deg); }
.bi-rosca-fatia { transition: stroke-width .3s cubic-bezier(.16,1,.3,1), opacity .3s; cursor: pointer; animation: biRosca 1.3s cubic-bezier(.16,1,.3,1) both; }
@keyframes biRosca { from { stroke-dasharray: 0 var(--C); } }
.bi-rosca-meio { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; pointer-events: none; }
.bi-rosca-meio b { font-size: 22px; font-weight: 800; color: var(--text); }
.bi-rosca-meio span { font-size: 11.5px; color: var(--text-muted); font-weight: 700; }
.bi-origem-lista { display: flex; flex-direction: column; gap: 8px; width: 100%; }
.bi-origem-item { display: flex; align-items: center; gap: 11px; padding: 10px 12px; border-radius: 14px; border: 1px solid transparent; transition: all .3s cubic-bezier(.16,1,.3,1); cursor: default; }
.bi-origem-item:hover, .bi-origem-item.on { background: color-mix(in srgb, var(--cor) 12%, transparent); border-color: color-mix(in srgb, var(--cor) 35%, transparent); transform: translateX(4px); }
.bi-origem-ic { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 10px; color: var(--cor); background: color-mix(in srgb, var(--cor) 16%, transparent); }
.bi-origem-nome { flex: 1; font-size: 13.5px; font-weight: 800; color: var(--text); display: flex; flex-direction: column; }
.bi-origem-nome small { font-size: 11.5px; color: var(--text-muted); font-weight: 600; }
.bi-origem-item b { font-size: 14px; color: var(--text); font-variant-numeric: tabular-nums; }

.bi-grafico { margin: 0 -6px; }
.bi-legenda { display: flex; flex-wrap: wrap; gap: 16px; justify-content: center; margin-top: 8px; }
.bi-legenda span { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-muted); font-weight: 700; }
.bi-legenda i { width: 10px; height: 10px; border-radius: 3px; }
.bi-dica { background: var(--surface); border: 1px solid var(--glass-border); border-radius: 14px; padding: 10px 12px; box-shadow: var(--shadow-lg); min-width: 200px; }
.bi-dica-t { font-size: 12px; font-weight: 800; color: var(--text); margin-bottom: 6px; text-transform: capitalize; }
.bi-dica-l { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--text-muted); padding: 2px 0; }
.bi-dica-l span { width: 8px; height: 8px; border-radius: 3px; }
.bi-dica-l b { margin-left: auto; color: var(--text); font-variant-numeric: tabular-nums; }

.bi-barra-item { margin-bottom: 14px; }
.bi-barra-topo { display: flex; justify-content: space-between; gap: 10px; font-size: 13px; font-weight: 700; color: var(--text); margin-bottom: 6px; }
.bi-barra-topo b { font-variant-numeric: tabular-nums; }
.bi-barra-fundo { height: 12px; border-radius: 999px; background: var(--glass-field); overflow: hidden; }
.bi-barra-fundo.fino { height: 8px; }
.bi-barra { height: 100%; border-radius: inherit; background: linear-gradient(90deg, hsl(var(--h) 80% 60%), hsl(calc(var(--h) + 40) 85% 62%));
  box-shadow: 0 0 16px hsl(var(--h) 85% 60% / .55); transition: width 1.2s cubic-bezier(.16,1,.3,1); position: relative; }
.bi-barra::after { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, rgba(255,255,255,.45), transparent); transform: translateX(-100%); }
.bi-barra-item:hover .bi-barra::after, .bi-vend:hover .bi-barra::after { animation: biVarre .9s ease; }
@keyframes biVarre { to { transform: translateX(100%); } }
.bi-barra-item small, .bi-vend small { font-size: 11.5px; color: var(--text-faint); font-weight: 600; display: inline-flex; align-items: center; gap: 4px; margin-top: 5px; }

.bi-vend { display: flex; align-items: center; gap: 12px; padding: 10px; margin: 0 -10px 4px; border-radius: 14px; transition: background .3s, transform .3s cubic-bezier(.16,1,.3,1); }
.bi-vend:hover { background: var(--glass-field); transform: translateX(4px); }
.bi-pos { width: 22px; font-size: 12px; font-weight: 900; color: var(--text-faint); text-align: center; }
.bi-pos.p0 { color: #fbbf24; } .bi-pos.p1 { color: #cbd5e1; } .bi-pos.p2 { color: #d97706; }
.bi-avatar { display: grid; place-items: center; width: 38px; height: 38px; flex-shrink: 0; border-radius: 12px; font-size: 13px; font-weight: 900; color: #fff;
  background: var(--grad); box-shadow: 0 6px 16px var(--glow); transition: transform .4s cubic-bezier(.16,1,.3,1); }
.bi-vend:hover .bi-avatar { transform: rotate(-6deg) scale(1.08); }
.bi-vend-meio { flex: 1; min-width: 0; }

.bi-tabela { display: flex; flex-direction: column; font-size: 13px; overflow-x: auto; }
.bi-tr { display: grid; grid-template-columns: minmax(180px, 2.4fr) repeat(4, minmax(70px, 1fr)); gap: 10px; align-items: center; padding: 10px 12px; border-radius: 12px; transition: background .25s; }
.bi-tr:not(.cab):hover { background: var(--glass-field); }
.bi-tr.cab { font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--text-faint); }
.bi-tr > span:not(.bi-camp) { text-align: right; font-variant-numeric: tabular-nums; color: var(--text); font-weight: 600; }
.bi-tr.cab > span { color: var(--text-faint); }
.bi-camp { font-weight: 700; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bi-roas { font-style: normal; font-weight: 800; font-size: 12px; padding: 3px 9px; border-radius: 999px; }
.bi-roas.otimo { color: var(--green); background: var(--green-bg); } .bi-roas.ok { color: var(--amber); background: var(--amber-bg); }
.bi-roas.ruim { color: var(--red); background: var(--red-bg); } .bi-roas.zero { color: var(--text-faint); background: var(--glass-field); }

.bi-caixa-n { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
.bi-caixa-item { padding: 16px; border-radius: 16px; background: var(--glass-field); border: 1px solid var(--glass-border); display: flex; flex-direction: column; gap: 6px; transition: transform .35s cubic-bezier(.16,1,.3,1); }
.bi-caixa-item:hover { transform: translateY(-3px); }
.bi-caixa-item span { font-size: 12px; font-weight: 800; color: var(--text-muted); text-transform: uppercase; letter-spacing: .06em; }
.bi-caixa-item b { font-size: 26px; font-weight: 800; color: var(--text); font-variant-numeric: tabular-nums; }
.bi-caixa-item .bi-delta { align-self: flex-start; }
.bi-rodape { text-align: center; font-size: 11.5px; color: var(--text-faint); margin-top: 18px; }

@media (max-width: 640px) {
  .bi { padding-top: 18px; }
  .bi-cartoes { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .bi-cartao { min-height: 122px; padding: 13px 12px 12px; border-radius: 16px; }
  .bi-valor { font-size: 22px; margin-top: 10px; }
  .bi-rotulo { font-size: 11.5px; }
  .bi-spark { width: 64px; height: 28px; }
  .bi-faixa > div { flex-basis: 100%; }
  .bi-bloco { padding: 16px 14px; border-radius: 18px; }
  .bi-tr { grid-template-columns: minmax(140px, 2fr) repeat(4, minmax(56px, 1fr)); font-size: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .bi *, .bi *::before, .bi *::after { animation: none !important; transition: none !important; }
  .bi-spark-linha { stroke-dashoffset: 0; } .bi-spark-area { opacity: 1; }
}
`
