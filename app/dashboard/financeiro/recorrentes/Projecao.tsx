'use client'

import { useState } from 'react'
import { Card } from '@/components/ui'

// PROJEÇÃO DE 12 MESES (17/12/2026, pedido do Rick) — quanto entra de mensalidade e adesão do mês atual
// em diante. Soma os mesmos meses que a lista mostra (a rota já manda 12 à frente); não lê nem grava nada.
// Clicar numa coluna leva a lista de baixo pra aquele mês.

export type ItemProjecao = { mes: string; nome: string; rotulo: string | null; valor: number; pago: boolean }

const ALTURA = 84
const fmt = (v: number) => (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const fmt0 = (v: number) => (v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })
const emMil = (v: number) => (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })
const curto = (mes: string) => new Date(mes + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')
const extenso = (mes: string) => `${new Date(mes + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'long' })} de ${mes.slice(0, 4)}`
const soma = (xs: { valor: number }[]) => xs.reduce((s, x) => s + x.valor, 0)

// o verde do tema escuro é claro demais pra barra ao lado do roxo: um tom abaixo, nos dois temas
const COR_RECEBIDO = 'color-mix(in oklab, var(--green) 88%, #000)'
const COR_PREVISTO = 'var(--accent)'

export function Projecao({ meses, itens, mes, onMes }: { meses: string[]; itens: ItemProjecao[]; mes: string; onMes: (m: string) => void }) {
  const [dica, setDica] = useState<number | null>(null)
  const dados = meses.map(m => {
    const doMes = itens.filter(i => i.mes === m)
    return { mes: m, doMes, pago: soma(doMes.filter(i => i.pago)), previsto: soma(doMes.filter(i => !i.pago)) }
  })
  const maior = Math.max(...dados.map(d => d.pago + d.previsto), 1)
  const totalPrevisto = soma(dados.map(d => ({ valor: d.previsto })))
  const totalPago = soma(dados.map(d => ({ valor: d.pago })))
  const px = (v: number) => v > 0 ? Math.max(3, Math.round(v / maior * ALTURA)) : 0
  const d = dica == null ? null : dados[dica]

  return (
    <Card pad="14px 20px" style={{ marginBottom: 20 }}>
      <style>{`.proj-cel { display: none } @media (max-width: 640px) { .proj-mil { display: none } .proj-cel { display: inline } }`}</style>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px 28px' }}>
      <div style={{ flex: '1 1 230px' }}>
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)' }}>Previsto para entrar em 12 meses</div>
          <div className="display" style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.1, color: 'var(--text)' }}>
            <span style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-muted)', marginRight: 5, letterSpacing: 0 }}>R$</span>{fmt0(totalPrevisto)}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 14, fontSize: 12, color: 'var(--text-2)', margin: '8px 0 6px' }}>
          {totalPago > 0 && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><i style={{ ...quadrado, background: COR_RECEBIDO }} />Já recebido</span>}
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><i style={{ ...quadrado, background: COR_PREVISTO }} />Previsto</span>
        </div>
      <p style={{ fontSize: 12, color: 'var(--text-faint)', margin: 0, lineHeight: 1.45, maxWidth: 300 }}><span className="proj-cel">Valores em mil reais. </span>Conta os clientes e valores cadastrados hoje. Clique num mês para ver a lista dele.</p>
      </div>

      <div onMouseLeave={() => setDica(null)} style={{ flex: '0 1 636px', minWidth: 'min(100%, 420px)', position: 'relative', display: 'grid', gridTemplateColumns: `repeat(${dados.length}, minmax(0, 1fr))` }}>
        {dados.map((x, i) => {
          const total = x.pago + x.previsto, aqui = x.mes === mes
          return (
            <button key={x.mes} type="button" onClick={() => onMes(x.mes)} onMouseEnter={() => setDica(i)} onFocus={() => setDica(i)} onBlur={() => setDica(null)}
              aria-pressed={aqui} aria-label={`${extenso(x.mes)}: ${fmt(total)}${x.pago ? `, sendo ${fmt(x.pago)} já recebidos` : ''}`}
              style={{ background: aqui ? 'var(--surface-2)' : 'transparent', border: 'none', borderRadius: 'var(--r)', padding: '6px 0 3px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', minWidth: 0 }}>
              <span style={{ fontSize: 12, fontWeight: aqui ? 800 : 600, color: aqui ? 'var(--text)' : 'var(--text-2)', marginBottom: 4, whiteSpace: 'nowrap' }}>{emMil(total)}<span className="proj-mil"> mil</span></span>
              <span style={{ width: 'min(24px, 64%)', height: ALTURA, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 2, opacity: dica == null || dica === i ? 1 : .55, transition: 'opacity .12s' }}>
                {x.previsto > 0 && <span style={{ height: px(x.previsto), background: COR_PREVISTO, borderRadius: '4px 4px 0 0' }} />}
                {x.pago > 0 && <span style={{ height: px(x.pago), background: COR_RECEBIDO, borderRadius: x.previsto > 0 ? 0 : '4px 4px 0 0' }} />}
              </span>
              <span style={{ alignSelf: 'stretch', borderTop: '1px solid var(--border-strong)', paddingTop: 5, fontSize: 12, fontWeight: aqui ? 800 : 500, color: aqui ? 'var(--text)' : 'var(--text-muted)' }}>{curto(x.mes)}</span>
              <span style={{ fontSize: 10.5, color: 'var(--text-faint)', height: 13, lineHeight: '13px' }}>{i === 0 || x.mes.slice(5, 7) === '01' ? x.mes.slice(0, 4) : ''}</span>
            </button>
          )
        })}

        {d && dica != null && (
          <div role="status" style={{
            position: 'absolute', top: 0, zIndex: 5, pointerEvents: 'none', width: 250, maxWidth: '70vw',
            ...(dica < dados.length / 2 ? { left: `calc(${(dica + 1) / dados.length * 100}% + 4px)` } : { right: `calc(${(1 - dica / dados.length) * 100}% + 4px)` }),
            background: 'var(--surface)', border: '1px solid var(--border-strong)', borderRadius: 'var(--r)', boxShadow: 'var(--shadow-lg)', padding: '11px 13px',
          }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)', marginBottom: 7 }}><span style={{ display: 'inline-block', textTransform: 'capitalize' }}>{extenso(d.mes).split(' ')[0]}</span> de {d.mes.slice(0, 4)}</div>
            {[...d.doMes].sort((a, b) => b.valor - a.valor).map((i, k) => (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--text-2)', padding: '2px 0' }}>
                <i style={{ ...quadrado, background: i.pago ? COR_RECEBIDO : COR_PREVISTO }} />
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.nome}{i.rotulo ? ` (${i.rotulo.toLowerCase()})` : ''}</span>
                <span className="tnum">{fmt(i.valor)}</span>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', marginTop: 6, paddingTop: 6, fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}><span>Total</span><span className="tnum">{fmt(d.pago + d.previsto)}</span></div>
          </div>
        )}
      </div>

      </div>
    </Card>
  )
}

const quadrado: React.CSSProperties = { display: 'inline-block', width: 10, height: 10, borderRadius: 3, flexShrink: 0 }
