'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, Plus, X } from 'lucide-react'
import { fetchAuth } from '@/lib/api'
import { hojeBR } from '@/lib/periodos'
import { valorBR } from '@/lib/valor-br'
import { Botao, CabecalhoPagina, Card, Chip } from '@/components/ui'
import { Projecao, type ItemProjecao } from './Projecao'

// CLIENTES COM RECORRÊNCIA (13/10/2026, pedido do Rick) — os clientes do CRM que pagam por mês.
// Desde 17/12/2026 a tela é POR MÊS: totais no topo, uma linha por cliente (quem falta pagar em cima)
// e o "Lançar pagamento" já na linha. Clicar no nome abre todos os meses daquele cliente. No topo, a
// projeção de 12 meses (./Projecao), que também serve pra escolher o mês.
// O pagamento lança a receita no financeiro (com caixa, pra aparecer no Fluxo). Valor, dia e início vêm
// do cadastro em Sistemas → Clientes do CRM. A regra de não duplicar está na rota (app/api/financeiro/recorrentes).

// `rotulo` só vem na adesão/implantação; mensalidade vem com null
type Mes = { mes: string; vence: string; valor: number; situacao: 'pago' | 'vencido' | 'a_vencer'; pagoEm: string | null; lancamentoId: string | null; rotulo: string | null }
type Cliente = { id: string; nome: string; contrato: string; produto: string | null; valor: number | null; dia: number | null; desde: string | null; falta: string | null; meses: Mes[] }
type Caixa = { id: string; nome: string }
type Cancelado = { id: string; nome: string; contrato: string; produto: string | null; canceladoEm: string | null; pagos: { mes: string; valor: number; pagoEm: string | null; rotulo: string | null }[] }

const card: React.CSSProperties = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12 }
const fmt = (v: number) => (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const br = (d?: string | null) => d ? d.slice(0, 10).split('-').reverse().join('/') : '—'
const nomeMes = (mes: string) => {
  const d = new Date(mes + 'T12:00:00')
  return `${d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}/${mes.slice(2, 4)}`
}
const mesPorExtenso = (mes: string) => `${new Date(mes + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'long' })} ${mes.slice(0, 4)}`
const somaMes = (mes: string, n: number) => {
  const t = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + n
  return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}-01`
}
const soma = (xs: { valor: number }[]) => xs.reduce((s, x) => s + x.valor, 0)

const COR = {
  pago: { cor: 'var(--green)' },
  vencido: { cor: 'var(--red)' },
  a_vencer: { cor: 'var(--text-2)' },
}
const textoSituacao = (m: Mes) =>
  m.situacao === 'pago' ? `Pago${m.pagoEm ? ` em ${br(m.pagoEm).slice(0, 5)}` : ''}`
    : m.situacao === 'vencido' ? `Venceu em ${br(m.vence).slice(0, 5)}` : `Vence em ${br(m.vence).slice(0, 5)}`

export default function ClientesRecorrencia() {
  const [clientes, setClientes] = useState<Cliente[]>([])
  const [cancelados, setCancelados] = useState<Cancelado[]>([])
  const [caixas, setCaixas] = useState<Caixa[]>([])
  const [mes, setMes] = useState(() => hojeBR().slice(0, 7) + '-01')
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [pagar, setPagar] = useState<{ c: Cliente; m: Mes } | null>(null)
  const [adicionar, setAdicionar] = useState(false)
  // clientes abertos (começa tudo fechado; continua aberto depois de lançar um pagamento)
  const [abertos, setAbertos] = useState<Record<string, boolean>>({})

  async function carregar() {
    const j = await fetchAuth('/api/financeiro/recorrentes').then(r => r.json()).catch(() => null)
    setCarregando(false)
    if (!j?.ok) { setErro(j?.error === 'só administradores' ? 'Esta tela é só para administradores.' : (j?.error || 'não consegui carregar')); return }
    setClientes(j.clientes || []); setCancelados(j.cancelados || []); setCaixas(j.caixas || []); setErro('')
  }
  useEffect(() => { carregar() }, [])

  const mesAtual = hojeBR().slice(0, 7) + '-01'
  const todosMeses = [...clientes.flatMap(c => c.meses.map(m => m.mes)), ...cancelados.flatMap(c => c.pagos.map(p => p.mes)), mesAtual]
  const primeiro = todosMeses.reduce((a, b) => a < b ? a : b)
  const ultimo = somaMes(mesAtual, 12)

  // quem tem atraso vem primeiro, depois quem ainda vai vencer, depois quem já pagou
  const linhas = clientes.filter(c => !c.falta || c.meses.length).map(c => {
    const doMes = c.meses.filter(m => m.mes === mes)
    const atrasosFora = c.meses.filter(m => m.situacao === 'vencido' && m.mes !== mes)
    const aberto = doMes.filter(m => m.situacao !== 'pago')
    const ordem = atrasosFora.length || doMes.some(m => m.situacao === 'vencido') ? 0 : aberto.length ? 1 : doMes.length ? 2 : 3
    return { c, doMes, atrasosFora, ordem, vence: aberto[0]?.vence || '' }
  }).sort((a, b) => a.ordem - b.ordem || a.vence.localeCompare(b.vence) || a.c.nome.localeCompare(b.c.nome, 'pt-BR'))
  const incompletos = clientes.filter(c => c.falta)

  const cobrancasDoMes = linhas.flatMap(l => l.doMes)
  const aReceber = cobrancasDoMes.filter(m => m.situacao === 'a_vencer')
  const recebidoCancelados = soma(cancelados.flatMap(c => c.pagos.filter(p => p.mes === mes)))
  const recebido = soma(cobrancasDoMes.filter(m => m.situacao === 'pago')) + recebidoCancelados
  // atraso é de qualquer mês: dívida de novembro não pode sumir porque a tela está em dezembro
  const atrasos = clientes.flatMap(c => c.meses.filter(m => m.situacao === 'vencido'))

  const doze = Array.from({ length: 12 }, (_, i) => somaMes(mesAtual, i))
  const itens: ItemProjecao[] = [
    ...clientes.flatMap(c => c.meses.map(m => ({ mes: m.mes, nome: c.nome, rotulo: m.rotulo, valor: m.valor, pago: m.situacao === 'pago' }))),
    ...cancelados.flatMap(c => c.pagos.map(p => ({ mes: p.mes, nome: c.nome, rotulo: p.rotulo, valor: p.valor, pago: true }))),
  ]
  const totalDoMes = recebido + soma(cobrancasDoMes.filter(m => m.situacao !== 'pago'))

  const alternar = (id: string) => setAbertos(a => ({ ...a, [id]: !a[id] }))

  return (
    <div style={{ padding: '28px clamp(12px, 3vw, 32px)', maxWidth: 1100, margin: '0 auto' }}>
      <CabecalhoPagina titulo="Clientes com recorrência"
        sub={<>Valor, dia e início da cobrança se mudam em <Link href="/dashboard/instalacoes" style={{ color: 'var(--accent-soft)' }}>Clientes do CRM</Link>.</>}
        acoes={!erro && <Botao icone={Plus} onClick={() => setAdicionar(true)}>Adicionar cliente</Botao>} />

      {erro && <div style={{ background: 'var(--red-bg)', border: '1px solid var(--red)', borderRadius: 10, padding: '12px 16px', fontSize: 13.5, color: 'var(--red)', marginBottom: 16 }}>{erro}</div>}

      {carregando ? (
        <p style={{ fontSize: 13, color: 'var(--text-faint)' }}>Carregando...</p>
      ) : !erro && (
        <>
          {itens.length > 0 && <Projecao meses={doze} itens={itens} mes={mes} onMes={setMes} />}

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
            <h2 className="display" style={{ fontSize: 21, fontWeight: 700, color: 'var(--text)', margin: 0, minWidth: 190 }}><span style={{ display: 'inline-block', textTransform: 'capitalize' }}>{mesPorExtenso(mes)}</span></h2>
            <Botao tamanho="sm" icone={ChevronLeft} onClick={() => setMes(somaMes(mes, -1))} disabled={mes <= primeiro} aria-label="Mês anterior" style={{ padding: 7, opacity: mes <= primeiro ? .35 : 1 }} />
            <Botao tamanho="sm" icone={ChevronRight} onClick={() => setMes(somaMes(mes, 1))} disabled={mes >= ultimo} aria-label="Próximo mês" style={{ padding: 7, opacity: mes >= ultimo ? .35 : 1 }} />
            {mes !== mesAtual && <Botao tamanho="sm" tom="fantasma" onClick={() => setMes(mesAtual)} style={{ color: 'var(--accent-soft)' }}>Voltar pro mês atual</Botao>}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 12 }}>
            <Total titulo="Recebido" valor={recebido} cor="var(--green)" parte={totalDoMes ? recebido / totalDoMes : 0}
              nota={`${totalDoMes ? Math.round(recebido / totalDoMes * 100) : 0}% do mês${recebidoCancelados ? ` · inclui ${fmt(recebidoCancelados)} de cancelados` : ''}`} />
            <Total titulo="A receber" valor={soma(aReceber)} cor="var(--text)" nota={aReceber.length ? `${aReceber.length} ainda a vencer no mês` : 'nada a vencer no mês'} />
            <Total titulo="Em atraso" valor={soma(atrasos)} cor={atrasos.length ? 'var(--red)' : 'var(--text-muted)'} alerta={atrasos.length > 0} nota={atrasos.length ? `${atrasos.length} vencida${atrasos.length > 1 ? 's' : ''}, somando todos os meses` : 'ninguém em atraso'} />
          </div>

          {linhas.length === 0 && incompletos.length === 0 && (
            <p style={{ fontSize: 13, color: 'var(--text-faint)' }}>Nenhum cliente do CRM com contrato ligado. Cadastre em Clientes do CRM.</p>
          )}

          {linhas.length > 0 && (
            <Card pad={0} style={{ overflow: 'hidden' }}>
              {/* no celular não guarda o lugar do botão em quem já pagou: o valor encosta na direita */}
              <style>{`@media (max-width: 640px) { .rec-vazio { display: none } }`}</style>
              {linhas.map(({ c, doMes, atrasosFora }, i) => (
                <div key={c.id} style={{ borderTop: i ? '1px solid var(--border)' : 'none' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 14px', padding: '13px 18px' }}>
                    <button type="button" onClick={() => alternar(c.id)} aria-expanded={!!abertos[c.id]} title={abertos[c.id] ? 'Recolher' : 'Ver todos os meses'} style={botaoNome}>
                      <Inicial nome={c.nome} />
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 5px', fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>{c.nome}<span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><EtiquetaProduto produto={c.produto} /><Seta aberta={!!abertos[c.id]} /></span></span>
                        <span style={{ display: 'block', fontSize: 12, color: 'var(--text-faint)', marginTop: 1 }}>
                          {c.dia ? `Todo dia ${c.dia}` : ''}{c.contrato !== c.nome ? `${c.dia ? ' · ' : ''}${c.contrato}` : ''}
                        </span>
                        {atrasosFora.length > 0 && (
                          <span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--red)', marginTop: 3 }}>
                            Em atraso de outro mês: {atrasosFora.map(m => m.rotulo || nomeMes(m.mes)).join(', ')}
                          </span>
                        )}
                      </span>
                    </button>
                    <div style={{ flex: '2 1 420px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {doMes.length === 0 && <span style={{ fontSize: 13, color: 'var(--text-faint)' }}>Sem cobrança neste mês{c.desde && c.desde.slice(0, 7) > mes.slice(0, 7) ? ` · começa em ${nomeMes(c.desde)}` : ''}</span>}
                      {doMes.map(m => (
                        <div key={m.lancamentoId || m.mes} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 14px', minHeight: 30 }}>
                          <span style={{ flex: '1 1 150px' }}><Situacao m={m} /></span>
                          <span className="tnum" style={{ flex: '0 0 100px', textAlign: 'right', fontSize: 14.5, fontWeight: 700, color: 'var(--text)' }}>{fmt(m.valor)}</span>
                          <span className={m.situacao === 'pago' ? 'rec-vazio' : undefined} style={{ flex: '0 0 138px', textAlign: 'right' }}>
                            {m.situacao !== 'pago' && <Botao tom="principal" tamanho="sm" onClick={() => setPagar({ c, m })}>Lançar pagamento</Botao>}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {abertos[c.id] && (
                    <div style={{ overflowX: 'auto', padding: '0 18px 14px' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid var(--border)' }}>
                            {['Mês', 'Vencimento', 'Valor', 'Situação', ''].map((h, k) => (
                              <th key={k} style={{ textAlign: k === 2 ? 'right' : 'left', padding: '8px 10px', fontSize: 11, color: 'var(--text-faint)', fontWeight: 500 }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {c.meses.map(m => (
                            <tr key={m.lancamentoId || m.mes} style={{ borderBottom: '1px solid var(--border)', background: m.situacao === 'vencido' ? 'var(--red-bg)' : 'transparent' }}>
                              <td style={{ ...td, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}><span style={{ display: 'inline-block', textTransform: 'capitalize' }}>{nomeMes(m.mes)}</span>{m.rotulo ? ` · ${m.rotulo}` : ''}</td>
                              <td style={{ ...td, color: 'var(--text-muted)' }}>{br(m.vence)}</td>
                              <td className="tnum" style={{ ...td, color: 'var(--text-2)', textAlign: 'right', whiteSpace: 'nowrap' }}>{fmt(m.valor)}</td>
                              <td style={{ ...td, fontWeight: 700, color: COR[m.situacao].cor, whiteSpace: 'nowrap' }}>{m.situacao === 'pago' ? `✓ ${textoSituacao(m)}` : m.situacao === 'vencido' ? 'Vencido' : 'A vencer'}</td>
                              <td style={{ ...td, textAlign: 'right' }}>{m.situacao !== 'pago' && <Botao tamanho="sm" onClick={() => setPagar({ c, m })}>Lançar pagamento</Botao>}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </Card>
          )}

          {incompletos.map(c => (
            <div key={c.id} style={{ ...card, padding: 16, borderColor: 'var(--amber)', marginTop: 10 }}>
              <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 5px', fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{c.nome}<EtiquetaProduto produto={c.produto} /></span>
              <p style={{ fontSize: 13, color: 'var(--amber)', margin: '6px 0 0' }}>
                Falta o <b>{c.falta}</b>. Preencha em <Link href="/dashboard/instalacoes" style={{ color: 'var(--accent)' }}>Clientes do CRM</Link> (botão editar) e os meses aparecem aqui.
              </p>
            </div>
          ))}

          {/* cancelados à parte (17/12/2026, pedido do Rick): só o que foi pago, sem mês a vencer */}
          {cancelados.length > 0 && (
            <>
              <h2 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-muted)', margin: '26px 0 10px' }}>Cancelados</h2>
              <Card pad={0} style={{ overflow: 'hidden' }}>
                {cancelados.map((c, i) => (
                  <div key={c.id} style={{ borderTop: i ? '1px solid var(--border)' : 'none' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 14px', padding: '13px 18px' }}>
                      <button type="button" onClick={() => alternar(c.id)} aria-expanded={!!abertos[c.id]} title={abertos[c.id] ? 'Recolher' : 'Ver os pagamentos'} style={botaoNome}>
                        <Inicial nome={c.nome} apagada />
                        <span style={{ minWidth: 0 }}>
                          <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 5px', fontSize: 15, fontWeight: 700, color: 'var(--text-muted)' }}>{c.nome}<span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><EtiquetaProduto produto={c.produto} /><Seta aberta={!!abertos[c.id]} /></span></span>
                          {c.contrato !== c.nome && <span style={{ display: 'block', fontSize: 12, color: 'var(--text-faint)', marginTop: 1 }}>{c.contrato}</span>}
                        </span>
                      </button>
                      <div style={{ flex: '2 1 420px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 14px', fontSize: 13, color: 'var(--text-2)' }}>
                        <span style={{ flex: '1 1 150px' }}><Chip>Cancelado{c.canceladoEm ? ` em ${br(c.canceladoEm)}` : ''}</Chip></span>
                        <span>Recebido no total: <b>{fmt(soma(c.pagos))}</b></span>
                      </div>
                    </div>
                    {abertos[c.id] && (c.pagos.length === 0
                      ? <p style={{ fontSize: 13, color: 'var(--text-faint)', margin: 0, padding: '0 18px 14px 36px' }}>Nenhum pagamento lançado.</p>
                      : <div style={{ padding: '0 18px 14px' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <tbody>
                          {c.pagos.map((p, k) => (
                            <tr key={k} style={{ borderTop: '1px solid var(--border)' }}>
                              <td style={{ ...td, fontWeight: 700, color: 'var(--text)' }}><span style={{ display: 'inline-block', textTransform: 'capitalize' }}>{nomeMes(p.mes)}</span>{p.rotulo ? ` · ${p.rotulo}` : ''}</td>
                              <td className="tnum" style={{ ...td, color: 'var(--text-2)', textAlign: 'right' }}>{fmt(p.valor)}</td>
                              <td style={{ ...td, fontWeight: 700, color: 'var(--green)' }}>✓ Pago{p.pagoEm ? ` em ${br(p.pagoEm)}` : ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table></div>)}
                  </div>
                ))}
              </Card>
            </>
          )}
        </>
      )}

      {pagar && <ModalPagar c={pagar.c} m={pagar.m} caixas={caixas} onFechar={() => setPagar(null)} onSalvo={() => { setPagar(null); carregar() }} />}
      {adicionar && <ModalAdicionar onFechar={() => setAdicionar(false)} onSalvo={(id) => { setAdicionar(false); setAbertos(a => ({ ...a, [id]: true })); carregar() }} />}
    </div>
  )
}

function Total({ titulo, valor, cor, nota, parte, alerta }: { titulo: string; valor: number; cor: string; nota: string; parte?: number; alerta?: boolean }) {
  return (
    <Card pad="15px 18px" style={alerta ? { borderColor: 'var(--red)' } : undefined}>
      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 600 }}>{titulo}</div>
      <div className="display" style={{ fontSize: 27, fontWeight: 700, lineHeight: 1.15, color: cor, margin: '3px 0 5px' }}>{fmt(valor)}</div>
      {parte !== undefined && (
        <div style={{ height: 5, borderRadius: 99, background: 'var(--green-bg)', margin: '0 0 7px', overflow: 'hidden' }}>
          <div style={{ width: `${Math.min(100, parte * 100)}%`, height: '100%', borderRadius: 99, background: 'var(--green)' }} />
        </div>
      )}
      <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{nota}</div>
    </Card>
  )
}

function Situacao({ m }: { m: Mes }) {
  const texto = m.rotulo ? `${m.rotulo}: ${textoSituacao(m).replace(/^[PV]/, x => x.toLowerCase())}` : textoSituacao(m)
  if (m.situacao === 'pago') return <Chip tom="bom" icone={Check}>{texto}</Chip>
  if (m.situacao === 'vencido') return <Chip tom="ruim" icone={AlertCircle}>{texto}</Chip>
  return <Chip tom="marca" icone={Clock}>{texto}</Chip>
}

function Inicial({ nome, apagada }: { nome: string; apagada?: boolean }) {
  return (
    <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 'var(--r)', flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 15, fontWeight: 800, background: apagada ? 'var(--surface-2)' : 'var(--accent-bg)', color: apagada ? 'var(--text-faint)' : 'var(--accent-soft)' }}>
      {nome.replace(/^espaço /i, '').trim().charAt(0).toUpperCase()}
    </span>
  )
}

/** O que o cliente contratou (17/12/2026, pedido do Rick). Sai do produto do contrato, então vale também pros próximos.
 *  Sem verde, amarelo nem vermelho: essas cores já dizem pago, pendência e atraso. */
const COR_PRODUTO: Record<string, React.CSSProperties> = {
  maia: { color: 'var(--blue)', background: 'var(--blue-bg)' },
  crm_trafego: { color: 'light-dark(#0e7490, #67e8f9)', background: 'light-dark(#d5f1f7, #0c3440)' },
  deu_venda: { color: 'light-dark(#be185d, #f9a8d4)', background: 'light-dark(#fce1ee, #42152d)' },
  combo: { color: 'light-dark(#86198f, #e9a8f8)', background: 'light-dark(#f6dffa, #3a1545)' },
}
function EtiquetaProduto({ produto }: { produto: string | null }) {
  const nome = PRODUTOS.find(([v]) => v === produto)?.[1]
  return nome ? <Chip pequeno title={`Produto: ${nome}`} style={{ padding: '1px 8px', ...COR_PRODUTO[produto!] }}>{nome}</Chip> : null
}

function Seta({ aberta }: { aberta: boolean }) {
  return <ChevronDown size={15} style={{ color: 'var(--text-faint)', flexShrink: 0, transform: aberta ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
}

/** Embaixo do campo de valor: o que o sistema entendeu. Antes "1.500" virava R$ 1,50 sem ninguém ver. */
function ValorEntendido({ texto }: { texto: string }) {
  if (!texto.trim()) return null
  const v = valorBR(texto)
  return Number.isFinite(v) && v > 0
    ? <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>= {fmt(v)}</span>
    : <span style={{ fontSize: 11.5, color: 'var(--red)' }}>Escreva como 1500 ou 1.500,00</span>
}

// "+ Adicionar cliente" (13/11/2026, pedido do Rick): cliente que não passou pelo CRM. A rota cria o
// contrato (em manutenção, sem encontros) e o cadastro em Clientes do CRM; nenhum lançamento nasce aqui.
const PRODUTOS: [string, string][] = [['crm', 'Sistema'], ['crm_trafego', 'CRM + Tráfego'], ['deu_venda', 'Deu Venda'], ['combo', 'Deu Venda + CRM + Tráfego'], ['maia', 'Maia']]

function ModalAdicionar({ onFechar, onSalvo }: { onFechar: () => void; onSalvo: (id: string) => void }) {
  const [f, setF] = useState({ nome: '', produto: '', valor: '', dia: '', desde: '' })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  async function salvar() {
    if (!f.nome.trim()) { setErro('Falta o nome do cliente.'); return }
    if (!f.produto) { setErro('Escolha o que o cliente contratou.'); return }
    if (!f.valor.trim()) { setErro('Falta o valor da mensalidade.'); return }
    if (!(valorBR(f.valor) > 0)) { setErro('Confira o valor da mensalidade.'); return }
    if (!f.dia.trim()) { setErro('Falta o dia do vencimento.'); return }
    if (!f.desde) { setErro('Falta a partir de quando cobra.'); return }
    setSalvando(true); setErro('')
    const j = await fetchAuth('/api/financeiro/recorrentes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'novo_cliente', ...f }),
    }).then(r => r.json()).catch(() => null)
    setSalvando(false)
    if (!j?.ok) { setErro(j?.error || 'não consegui adicionar'); return }
    onSalvo(j.id)
  }

  return (
    <div onClick={onFechar} style={{ position: 'fixed', inset: 0, background: 'rgba(8,4,20,.55)', backdropFilter: 'blur(6px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ ...card, padding: 22, width: 440, maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Adicionar cliente</h2>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '4px 0 0' }}>Para cliente que não passou pelo CRM.</p>
          </div>
          <button onClick={onFechar} aria-label="Fechar" style={{ background: 'transparent', border: '1px solid var(--border)', borderRadius: '50%', width: 30, height: 30, color: 'var(--text-muted)', cursor: 'pointer' }}><X size={15} /></button>
        </div>

        <div><label style={lbl}>Nome do cliente *</label><input style={inp} value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} autoFocus /></div>
        <div><label style={lbl}>O que contratou *</label>
          <select style={inp} value={f.produto} onChange={e => setF({ ...f, produto: e.target.value })}>
            <option value="">Escolha</option>
            {PRODUTOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 100px', gap: 10 }}>
          <div><label style={lbl}>Mensalidade (R$) *</label><input style={inp} value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} placeholder="1.500,00" inputMode="decimal" /><ValorEntendido texto={f.valor} /></div>
          <div><label style={lbl}>Vence dia *</label><input style={inp} value={f.dia} onChange={e => setF({ ...f, dia: e.target.value })} placeholder="10" inputMode="numeric" /></div>
        </div>
        <div><label style={lbl}>Cobrar a partir de *</label><input type="date" style={inp} value={f.desde} onChange={e => setF({ ...f, desde: e.target.value })} /></div>
        <p style={{ fontSize: 12, color: 'var(--text-faint)', margin: 0, lineHeight: 1.5 }}>
          O cliente também aparece em Clientes do CRM, onde dá para corrigir valor, dia e início depois. Nenhum lançamento é criado agora: o pagamento de cada mês continua no &quot;Lançar pagamento&quot;.
        </p>

        {erro && <p style={{ fontSize: 12.5, color: 'var(--red)', margin: 0 }}>{erro}</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onFechar} style={{ ...btnSec, flex: 1 }}>Cancelar</button>
          <button onClick={salvar} disabled={salvando} style={{ ...btnPri, flex: 1 }}>{salvando ? 'Adicionando…' : 'Adicionar'}</button>
        </div>
      </div>
    </div>
  )
}

function ModalPagar({ c, m, caixas, onFechar, onSalvo }: { c: Cliente; m: Mes; caixas: Caixa[]; onFechar: () => void; onSalvo: () => void }) {
  const [contaId, setContaId] = useState('')
  const [data, setData] = useState(hojeBR())
  const [valor, setValor] = useState(m.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  async function salvar() {
    if (!contaId) { setErro('Escolha o caixa onde o dinheiro entrou.'); return }
    if (!(valorBR(valor) > 0)) { setErro('Confira o valor.'); return }
    setSalvando(true); setErro('')
    const j = await fetchAuth('/api/financeiro/recorrentes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projeto_id: c.id, mes: m.mes, conta_id: contaId, data_pagamento: data, valor, ...(m.rotulo ? { adesao_id: m.lancamentoId } : {}) }),
    }).then(r => r.json()).catch(() => null)
    setSalvando(false)
    if (!j?.ok) { setErro(j?.error || 'não consegui lançar'); return }
    onSalvo()
  }

  return (
    <div onClick={onFechar} style={{ position: 'fixed', inset: 0, background: 'rgba(8,4,20,.55)', backdropFilter: 'blur(6px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ ...card, padding: 22, width: 420, maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)', margin: 0 }}>Lançar pagamento</h2>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '4px 0 0' }}>{c.nome} · {m.rotulo ? `${m.rotulo}, vencimento ${br(m.vence)}` : `mensalidade de ${nomeMes(m.mes)}`}</p>
          </div>
          <button onClick={onFechar} aria-label="Fechar" style={{ background: 'transparent', border: '1px solid var(--border)', borderRadius: '50%', width: 30, height: 30, color: 'var(--text-muted)', cursor: 'pointer' }}><X size={15} /></button>
        </div>

        <div><label style={lbl}>Caixa onde o dinheiro entrou *</label>
          <select style={inp} value={contaId} onChange={e => setContaId(e.target.value)} autoFocus>
            <option value="">Escolha o caixa</option>
            {caixas.map(k => <option key={k.id} value={k.id}>{k.nome}</option>)}
          </select>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div><label style={lbl}>Data do pagamento</label><input type="date" style={inp} value={data} max={hojeBR()} onChange={e => setData(e.target.value)} /></div>
          <div><label style={lbl}>Valor (R$)</label><input style={inp} value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" /><ValorEntendido texto={valor} /></div>
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-faint)', margin: 0, lineHeight: 1.5 }}>
          Entra em Lançamentos como receita realizada, natureza &quot;Mensalidade de cliente&quot;. Errou? Corrija na tela de Lançamentos.
        </p>

        {erro && <p style={{ fontSize: 12.5, color: 'var(--red)', margin: 0 }}>{erro}</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onFechar} style={{ ...btnSec, flex: 1 }}>Cancelar</button>
          <button onClick={salvar} disabled={salvando} style={{ ...btnPri, flex: 1 }}>{salvando ? 'Lançando…' : 'Confirmar pagamento'}</button>
        </div>
      </div>
    </div>
  )
}

const btnPri = { padding: '9px 16px', background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 8, fontSize: 13.5, fontWeight: 700, cursor: 'pointer' } as React.CSSProperties
const btnSec = { padding: '7px 13px', background: 'transparent', color: 'var(--text-2)', border: '1px solid var(--border-strong)', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' } as React.CSSProperties
const botaoNome = { flex: '3 1 330px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, background: 'transparent', border: 'none', padding: 0, textAlign: 'left', cursor: 'pointer' } as React.CSSProperties
const inp = { background: 'var(--surface-2)', border: '1px solid var(--border-strong)', borderRadius: 8, padding: '9px 12px', color: 'var(--text)', fontSize: 14, outline: 'none', width: '100%' } as React.CSSProperties
const td = { padding: '8px 10px', fontSize: 13 } as React.CSSProperties
const lbl = { fontSize: 11.5, color: 'var(--text-muted)', display: 'block', marginBottom: 4 } as React.CSSProperties
