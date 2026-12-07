'use client'
import { useEffect, useRef, useState } from 'react'

// As partes que mexem da página /maia/lotericas: a demonstração no celular, a contagem até 12/12 e o selo da condição.

declare global { interface Window { fbq?: (...a: any[]) => void } }
const fbq = (...a: any[]) => { try { window.fbq?.(...a) } catch { /* sem pixel */ } }

// ---------- a condição de dezembro (implantação pela metade até 12/12 23h59, Brasília). Depois disso, some sozinha ----------
export const FIM_METADE = Date.parse('2026-12-12T23:59:59-03:00')
function useAgora(passo = 1000) {
  const [agora, setAgora] = useState<number | null>(null)
  useEffect(() => { setAgora(Date.now()); const t = setInterval(() => setAgora(Date.now()), passo); return () => clearInterval(t) }, [passo])
  return agora
}

// mostra o que vier dentro só enquanto a condição vale (no servidor e antes de montar, não mostra nada: sem piscar errado)
export function SoNaCondicao({ children }: { children: React.ReactNode }) {
  const agora = useAgora(60000)
  if (agora === null || agora > FIM_METADE) return null
  return <>{children}</>
}

export function Contagem() {
  const agora = useAgora()
  if (agora === null || agora > FIM_METADE) return null
  const s = Math.max(0, Math.floor((FIM_METADE - agora) / 1000))
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), seg = s % 60
  const dd = (n: number) => String(n).padStart(2, '0')
  return (
    <div className="lt-contagem" role="timer" aria-label={`Faltam ${d} dias e ${h} horas para o fim da condição`}>
      <p className="lt-contagem-tit">Implantação pela <b>metade do preço</b> até sábado, 12/12</p>
      <div className="lt-relogio">
        <span><b>{d}</b><small>{d === 1 ? 'dia' : 'dias'}</small></span>
        <span><b>{dd(h)}</b><small>horas</small></span>
        <span><b>{dd(m)}</b><small>min</small></span>
        <span><b>{dd(seg)}</b><small>seg</small></span>
      </div>
      <p className="lt-contagem-pe">Até 23h59 de 12/12, horário de Brasília. O valor o nosso time te passa na conversa.</p>
    </div>
  )
}

// ---------- a demonstração: uma venda de bolão às 23h, passo a passo (roteiro fiel ao que a Maia faz) ----------
type Msg = { de: 'cliente' | 'maia' | 'aviso'; hora: string; texto?: string; boloes?: boolean; anexo?: string }
const ROTEIRO: Msg[] = [
  { de: 'cliente', hora: '23:04', texto: 'Boa noite! Ainda dá pra pegar cota da Mega da Virada?' },
  { de: 'maia', hora: '23:04', texto: 'Boa noite! Aqui é da Lotérica Exemplo. Dá sim! Estes são os 3 bolões da Virada mais procurados:' },
  { de: 'maia', hora: '23:04', boloes: true },
  { de: 'cliente', hora: '23:05', texto: 'O de 29. Como funciona a cota?' },
  { de: 'maia', hora: '23:05', texto: 'A cota é a sua parte do bolão. Esse tem 10 jogos de 7 números: se algum for premiado, o prêmio é dividido entre as cotas.' },
  { de: 'maia', hora: '23:05', texto: 'Pra separar a sua, me manda seu nome completo e o CPF. Eles vão no verso da cota: o bilhete é ao portador, e com seus dados só você retira o prêmio.' },
  { de: 'cliente', hora: '23:07', texto: 'Maria Souza, CPF 000.000.000-00' },
  { de: 'maia', hora: '23:07', texto: 'Obrigada, Maria! Pix da lotérica (chave CNPJ): 00.000.000/0001-00, valor R$ 29,00. Depois me manda o comprovante aqui.' },
  { de: 'cliente', hora: '23:09', anexo: 'comprovante-pix.pdf' },
  { de: 'maia', hora: '23:09', texto: 'Recebi o comprovante! A equipe confere de manhã e te manda a foto da sua cota com seu nome. Boa sorte!' },
  { de: 'aviso', hora: '23:09', texto: 'Aviso pra equipe: Maria Souza · Virada, cota R$ 29 · comprovante recebido às 23h09 · conferir o Pix de manhã.' },
]

export function Demo() {
  const [n, setN] = useState(1)
  const [tocando, setTocando] = useState(false)
  const contou = useRef(false)
  const tela = useRef<HTMLDivElement>(null)
  const fim = n >= ROTEIRO.length
  const marca = (acao: string) => { if (!contou.current) { contou.current = true; fbq('trackCustom', 'DemoMaia', { content_category: 'Lotérica', acao }) } }

  useEffect(() => { const t = tela.current; if (t) t.scrollTo({ top: t.scrollHeight, behavior: 'smooth' }) }, [n])
  useEffect(() => {
    if (!tocando) return
    if (fim) { setTocando(false); return }
    const t = setTimeout(() => setN(x => x + 1), 1700)
    return () => clearTimeout(t)
  }, [tocando, n, fim])

  const proxima = () => { marca('proxima'); setTocando(false); setN(x => Math.min(ROTEIRO.length, x + 1)) }
  const sozinho = () => { marca('sozinho'); if (fim) setN(1); setTocando(true) }
  const recomeca = () => { setTocando(false); setN(1) }

  return (
    <div className="lt-demo">
      <div className="lt-cel" aria-live="polite">
        <div className="lt-cel-topo">
          <span className="lt-cel-av" aria-hidden="true">LE</span>
          <span><b>Lotérica Exemplo</b><small>online</small></span>
          <span className="lt-cel-ex">exemplo</span>
        </div>
        <div className="lt-cel-tela" ref={tela}>
          <span className="lt-cel-dia">HOJE</span>
          {ROTEIRO.slice(0, n).map((m, i) => (
            m.de === 'aviso'
              ? <div key={i} className="lt-aviso"><b>Pra equipe</b>{m.texto!.replace(/^Aviso pra equipe: /, '')}</div>
              : <div key={i} className={'lt-bal ' + (m.de === 'cliente' ? 'in' : 'out')}>
                  {m.boloes ? (
                    <div className="lt-boloes">
                      <div><b>Virada · 10 jogos de 7 números</b><span>cota R$ 29</span></div>
                      <div><b>Virada · 1 jogo de 12 números</b><span>cota R$ 150</span></div>
                      <div><b>Virada · 1 jogo de 15 números</b><span>cota R$ 405</span></div>
                      <small>Qual você quer? Posso te mostrar outros também.</small>
                    </div>
                  ) : m.anexo ? <span className="lt-anexo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M14 2v6h6" fill="none" stroke="currentColor" strokeWidth="2" /></svg>{m.anexo}</span> : m.texto}
                  <i>{m.hora}</i>
                </div>
          ))}
        </div>
      </div>
      <div className="lt-demo-botoes">
        <button className="lt-btn" onClick={proxima} disabled={fim}>{fim ? 'Venda feita' : 'Próxima mensagem'}</button>
        <button className="lt-btn-2" onClick={fim ? recomeca : sozinho} disabled={tocando}>{fim ? 'Ver de novo' : tocando ? 'Tocando...' : 'Tocar sozinho'}</button>
      </div>
      <p className="lt-demo-pe">Conversa de exemplo, com dados fictícios. É assim que a Maia atende na lotérica cliente.</p>
    </div>
  )
}
