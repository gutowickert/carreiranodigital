'use client'

// "MARCAR COM O GUTO" NO CARD DO LEAD (30/11/2026, pedido do Nando). Na ligação, o Rick abre, vê os horários livres do Guto
// (ou do Mateus, ou do Nando) nos próximos 3 dias úteis e marca a reunião com o cliente na agenda dele num toque. Quem decide
// livre/ocupado é o servidor (app/api/agenda/livres); o compromisso fica na agenda da pessoa e no "Meus" de quem marcou.
import { useState } from 'react'
import { fetchAuth } from '@/lib/api'
import { CalendarPlus, X } from 'lucide-react'

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const primeiro = (n?: string) => (n || '').split(' ')[0]

export default function MarcarComTime({ leadId, nome }: { leadId: string; nome?: string | null }) {
  const [aberto, setAberto] = useState(false)
  const [pessoas, setPessoas] = useState<{ id: string; nome: string }[]>([])
  const [pessoa, setPessoa] = useState('')
  const [dias, setDias] = useState<{ dia: string; horas: string[] }[]>([])
  const [escolha, setEscolha] = useState('')
  const [titulo, setTitulo] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [msg, setMsg] = useState('')
  const [feito, setFeito] = useState('')

  async function carregar(quem?: string) {
    setCarregando(true); setMsg(''); setEscolha('')
    const j = await fetchAuth(`/api/agenda/livres${quem ? `?pessoa=${quem}` : ''}`).then(r => r.json()).catch(() => null)
    setCarregando(false)
    if (!j?.ok) { setMsg(j?.error || 'Não consegui ler a agenda agora.'); return }
    setPessoas(j.pessoas || []); setPessoa(j.pessoa || ''); setDias(j.dias || [])
  }
  function abrir() {
    if (aberto) { setAberto(false); return }
    setAberto(true); setFeito(''); setTitulo(`Reunião com ${nome || 'o cliente'}`)
    carregar()
  }
  async function marcar() {
    if (!escolha || !pessoa) return
    setSalvando(true); setMsg('')
    const j = await fetchAuth('/api/agenda/livres', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pessoa, inicio: escolha, leadId, titulo }) }).then(r => r.json()).catch(() => null)
    setSalvando(false)
    if (!j?.ok) { setMsg(j?.error || 'Não consegui marcar.'); carregar(pessoa); return }
    setFeito(`Marcado na agenda do ${j.pessoa}: ${rotuloDia(escolha.slice(0, 10), escolha)} às ${horaBR(escolha)}h.`)
    setAberto(false)
  }

  const nomeAlvo = primeiro(pessoas.find(p => p.id === pessoa)?.nome) || 'Guto'
  return (
    <>
      <button onClick={abrir} title="Ver os horários livres e marcar a reunião na agenda"
        style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 'var(--r)', border: '1px solid var(--border-strong)', background: aberto ? 'var(--accent-bg)' : 'var(--glass-field)', color: aberto ? 'var(--accent-soft)' : 'var(--text-2)', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
        <CalendarPlus size={14} /> Marcar com o {nomeAlvo}
      </button>
      {feito && !aberto && <span style={{ fontSize: 12, color: 'var(--green)', fontWeight: 600 }}>✓ {feito}</span>}
      {aberto && (
        <div style={{ flexBasis: '100%', marginTop: 4, padding: 12, borderRadius: 'var(--r)', background: 'var(--bg)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>Com quem:</span>
            {pessoas.map(p => (
              <button key={p.id} onClick={() => { if (p.id !== pessoa) carregar(p.id) }}
                style={{ ...chip(p.id === pessoa) }}>{primeiro(p.nome)}</button>
            ))}
            <div style={{ flex: 1 }} />
            <button onClick={() => setAberto(false)} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--text-faint)', cursor: 'pointer' }}><X size={15} /></button>
          </div>
          {carregando ? <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>Lendo a agenda…</div> : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {dias.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>Sem horário livre nos próximos dias.</div>}
              {dias.map(d => (
                <div key={d.dia} style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', minWidth: 74 }}>{rotuloDia(d.dia)}</span>
                  {d.horas.length ? d.horas.map(h => (
                    <button key={h} onClick={() => setEscolha(h)} style={chip(escolha === h)}>{horaBR(h)}h</button>
                  )) : <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>cheio</span>}
                </div>
              ))}
            </div>
          )}
          {escolha && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Assunto"
                style={{ flex: '1 1 200px', backgroundColor: 'var(--glass-field)', border: '1px solid var(--border-strong)', borderRadius: 'var(--r)', padding: '7px 10px', fontSize: 13, color: 'var(--text)' }} />
              <button onClick={marcar} disabled={salvando}
                style={{ background: 'var(--grad)', color: 'var(--on-accent)', border: 'none', borderRadius: 'var(--r)', padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', opacity: salvando ? 0.6 : 1 }}>
                {salvando ? 'Marcando…' : `Marcar ${rotuloDia(escolha.slice(0, 10), escolha)} às ${horaBR(escolha)}h com o ${nomeAlvo}`}
              </button>
            </div>
          )}
          {msg && <div style={{ fontSize: 12, color: 'var(--red)' }}>{msg}</div>}
          <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>Reunião de 1 hora. Fica na agenda do {nomeAlvo} e no teu "Meus". Só conta como ocupado o que está na agenda.</div>
        </div>
      )}
    </>
  )
}

// horário de Brasília, mesmo com o navegador em outro fuso
const horaBR = (iso: string) => (new Date(iso).getUTCHours() + 21) % 24
function rotuloDia(dia: string, _iso?: string) {
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)
  const amanha = new Date(Date.now() - 3 * 3600e3 + 864e5).toISOString().slice(0, 10)
  if (dia === hoje) return 'hoje'
  if (dia === amanha) return 'amanhã'
  return `${DIAS[new Date(dia + 'T12:00:00Z').getUTCDay()]} ${dia.slice(8, 10)}/${dia.slice(5, 7)}`
}
const chip = (on: boolean): React.CSSProperties => ({
  padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer',
  border: `1px solid ${on ? 'var(--accent)' : 'var(--border-strong)'}`, background: on ? 'var(--accent-bg)' : 'var(--surface)', color: on ? 'var(--accent-soft)' : 'var(--text-2)',
})
