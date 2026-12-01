// Maia: as PÁGINAS DE GRAVAÇÃO (01/12, Guto: "a orientação que a Amanda recebeu não dá pra entender; tinha que ser uma orientação
// legal, numa página, pra eles gravarem"). Duas páginas públicas, só leitura, sem login, pelo link com token (noindex):
//   - /maia/pauta/<token>    a pauta de gravação da semana (pauta-semana.ts): um cartão por post
//   - /maia/material/<token> o pedido de vídeos e fotos pros próximos anúncios (material.ts, modo performance)
// Padrão claro do painel da Maia: fundo lavanda, cartões brancos, roxo, sem emoji. Feita pra abrir no celular, na loja.
// Enquanto a equipe não aprovou, a página mostra a faixa "Prévia" (o link só vai pra loja depois da aprovação).
import { horaLocal, fusoDo } from './horario'

const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
const dowDe = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay()
const ddmm = (d: string) => `${String(d).slice(8, 10)}/${String(d).slice(5, 7)}`
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const diaLongo = (d: string) => `${cap(SEMANA[dowDe(d)])}, ${ddmm(d)}`
const somaDias = (dia: string, n: number) => new Date(Date.parse(dia + 'T12:00:00Z') + n * 86400e3).toISOString().slice(0, 10)
const foneBonito = (t: string) => { const d = String(t || '').replace(/\D/g, ''); return /^55\d{10,11}$/.test(d) ? `(${d.slice(2, 4)}) ${d.slice(4, d.length - 4)}-${d.slice(-4)}` : d }

// ícones de traço (sem emoji)
const ICON: Record<string, string> = {
  cena: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
  lugar: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  pessoa: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.2-3.6 4-5.5 7-5.5s5.8 1.9 7 5.5"/>',
  celular: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  relogio: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  fala: '<path d="M4 5h16v10H9l-5 4z"/>',
  luz: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  exemplo: '<path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h5"/>',
  porque: '<circle cx="12" cy="12" r="8.5"/><path d="M12 16v-4M12 8h.01"/>',
  enviar: '<path d="M21 3 10 14"/><path d="M21 3l-7 18-4-7-7-4z"/>',
  check: '<path d="m5 12 4.5 4.5L19 7"/>',
}
const ic = (n: string) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n] || ''}</svg>`

const CSS = `
@font-face{font-family:'Manrope';font-style:normal;font-weight:400 800;font-display:swap;src:url(/maia/fontes/manrope-latin.woff2) format('woff2')}
@font-face{font-family:'Bricolage Grotesque';font-style:normal;font-weight:300 800;font-stretch:75% 100%;font-display:swap;src:url(/maia/fontes/bricolage-latin.woff2) format('woff2')}
:root{--bg:#f7f5fc;--surface:#fff;--surface-2:#f3f0fa;--border:#ebe6f5;--border-strong:#dcd5ec;--text:#1b1530;--text-2:#423a5c;--muted:#6b6485;--accent:#7c3aed;--accent-soft:#6d28d9;--accent-bg:#f1ebfe;--accent-line:#c4b5fd;--amber:#92400e;--amber-bg:#fef3c7;--green:#166534;--green-bg:#dcfce7}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.55 'Manrope',system-ui,-apple-system,'Segoe UI',sans-serif}
h1,h2,h3{font-family:'Bricolage Grotesque','Manrope',sans-serif;font-variation-settings:'opsz' 48,'wdth' 92;font-weight:700;letter-spacing:-.02em;line-height:1.2;margin:0;text-wrap:balance}
.w{max-width:680px;margin:0 auto;padding:20px 16px 48px}
.topo{display:flex;align-items:center;gap:10px;margin-bottom:18px}
.topo img{width:40px;height:40px;border-radius:12px;object-fit:cover;flex:none;background:var(--accent-bg)}
.topo b{display:block;font-size:15px}
.topo span{display:block;font-size:13px;color:var(--muted)}
.previa{background:var(--amber-bg);color:var(--amber);border-radius:14px;padding:12px 14px;font-size:14px;font-weight:600;margin-bottom:16px}
.cabeca h1{font-size:28px}
.cabeca p{color:var(--text-2);margin:8px 0 0}
.prazo{display:inline-flex;align-items:center;gap:8px;margin-top:14px;background:var(--accent);color:#fff;border-radius:999px;padding:8px 14px;font-weight:700;font-size:14px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:20px;padding:18px;margin-top:16px;box-shadow:0 1px 2px rgba(27,21,48,.04)}
.dicas h2{font-size:18px;margin-bottom:10px}
.dicas ul{margin:0;padding:0;list-style:none;display:grid;gap:10px}
.dicas li{display:flex;gap:10px;align-items:flex-start;color:var(--text-2);font-size:15px}
.dicas li svg{color:var(--accent);flex:none;margin-top:3px}
.item .faixa{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
.chip{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:3px 10px;font-size:12.5px;font-weight:700;background:var(--surface-2);color:var(--text-2)}
.chip.roxo{background:var(--accent-bg);color:var(--accent-soft)}
.chip.ok{background:var(--green-bg);color:var(--green)}
.num{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:9px;background:var(--accent);color:#fff;font-weight:800;font-size:14px;margin-right:8px;vertical-align:2px}
.item h2{font-size:21px;margin-bottom:12px}
.lin{display:grid;grid-template-columns:22px 1fr;gap:10px;padding:10px 0;border-top:1px solid var(--border)}
.lin svg{color:var(--accent);margin-top:2px}
.lin b{display:block;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);font-weight:800;margin-bottom:2px}
.lin p{margin:0;color:var(--text);white-space:pre-line}
.fala{background:var(--accent-bg);border-left:4px solid var(--accent);border-radius:12px;padding:10px 12px;margin-top:4px;color:var(--text);font-style:italic}
.fala small{display:block;font-style:normal;color:var(--muted);font-size:12.5px;margin-top:6px}
.porque{font-size:13.5px;color:var(--muted);margin:10px 0 0}
.mandar h2{font-size:20px;margin-bottom:8px}
.mandar ol{margin:8px 0 0;padding-left:20px;color:var(--text-2)}
.mandar li{margin:6px 0}
.botao{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:14px;background:var(--accent);color:#fff;text-decoration:none;font-weight:800;border-radius:14px;padding:14px 16px;font-size:16px}
.botao:focus-visible{outline:3px solid var(--accent-line);outline-offset:2px}
.rodape{text-align:center;color:var(--muted);font-size:12.5px;margin-top:28px}
.base{font-size:14.5px;color:var(--text-2);margin:10px 0 0}
@media (min-width:720px){.w{padding-top:36px}.cabeca h1{font-size:34px}.card{padding:22px 24px}}
@media print{body{background:#fff}.card{break-inside:avoid;box-shadow:none}.botao,.previa{display:none}}
`

function casca(titulo: string, corpo: string) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#f7f5fc">
<title>${esc(titulo)}</title><style>${CSS}</style></head><body><main class="w">${corpo}</main></body></html>`
}
const topo = (neg: any, oque: string) => `<div class="topo"><img src="/maia/img/maia-avatar.webp" alt="" width="40" height="40"><div><b>${esc(neg?.nome || 'Maia')}</b><span>${esc(oque)}</span></div></div>`
const linha = (icone: string, rot: string, txt: any) => String(txt || '').trim() ? `<div class="lin">${ic(icone)}<div><b>${esc(rot)}</b><p>${esc(txt)}</p></div></div>` : ''
const previaHtml = (previa: boolean) => previa ? '<div class="previa" role="note">Prévia: esta página ainda não foi mandada pra loja. Ela só vai depois que a equipe aprovar no painel.</div>' : ''

// "como mandar": pelo WhatsApp da Maia (o mesmo número da conversa), até o prazo
async function comoMandar(prazo: string | null, extra: string) {
  const { numeroMaia } = await import('./painel-dono')
  const num = numeroMaia()
  return `<section class="card mandar" aria-labelledby="t-mandar"><h2 id="t-mandar">Como mandar</h2>
<ol><li>Grava com o celular, do jeito que está aqui. Não precisa editar, pôr música nem texto: a Maia faz isso.</li>
<li>Manda pelo WhatsApp da Maia, na mesma conversa em que chegou este link${num ? ` (${esc(foneBonito(num))})` : ''}. Pode mandar um de cada vez.</li>
<li>${prazo ? `Manda até <b>${esc(diaLongo(prazo).toLowerCase())}</b>.` : 'Manda assim que gravar.'} ${esc(extra)}</li></ol>
${num ? `<a class="botao" href="https://wa.me/${esc(num)}">${ic('enviar')}Abrir a conversa com a Maia</a>` : ''}</section>`
}

const DICAS = `<section class="card dicas" aria-labelledby="t-dicas"><h2 id="t-dicas">Antes de gravar</h2><ul>
<li>${ic('celular')}<span>Celular sempre <b>em pé</b> (na vertical). Limpa a lente com a camiseta antes.</span></li>
<li>${ic('luz')}<span>Luz de frente: de frente pra janela ou com a luz do lugar acesa. Nunca de costas pra janela.</span></li>
<li>${ic('fala')}<span>Quando alguém fala: lugar sem barulho, celular perto de quem fala. Não precisa decorar, é só falar do teu jeito.</span></li>
<li>${ic('relogio')}<span>Deu errado? Grava de novo, é rapidinho. Manda o que ficou melhor.</span></li></ul></section>`

// ─────────────── a pauta da semana
export async function htmlPauta(ev: any, neg: any, op: { agora?: Date } = {}) {
  const { PADRAO } = await import('./pauta-semana')
  const d = ev.detalhe || {}
  const itens: any[] = d.itens || []
  const previa = d.status === 'aprovar_equipe'
  const hoje = horaLocal(op.agora || new Date(), fusoDo(neg)).data
  const prazo = d.prazo || (itens.length ? (somaDias(itens[0].dia, -1) < hoje ? hoje : somaDias(itens[0].dia, -1)) : null)
  const titulo = d.extra ? 'O resto desta semana' : itens.length ? `Semana de ${ddmm(itens[0].dia)} a ${ddmm(itens[itens.length - 1].dia)}` : 'Pauta da semana'
  const FORM: Record<string, string> = { video: 'Vídeo curto', foto: 'Foto', carrossel: '4 fotos (carrossel)' }
  const cards = itens.map(i => {
    const P = (PADRAO as any)[i.formato] || PADRAO.foto
    const vespera = somaDias(i.dia, -1)
    return `<article class="card item" aria-labelledby="it-${i.n}">
<div class="faixa"><span class="chip roxo">Post de ${esc(diaLongo(i.dia).toLowerCase())}</span><span class="chip">${esc(FORM[i.formato] || i.formato)}</span>${i.recebido ? `<span class="chip ok">${ic('check')}Recebido</span>` : `<span class="chip">Grava até ${esc(SEMANA[dowDe(vespera)])}</span>`}</div>
<h2 id="it-${i.n}"><span class="num">${i.n}</span>${esc(i.titulo)}</h2>
${linha('cena', 'O que gravar', i.o_que_gravar)}
${linha('lugar', 'Onde', i.onde)}
${linha('pessoa', 'Quem aparece', i.quem)}
${linha('celular', 'Como segurar o celular', [/em p[ée]|vertical/i.test(String(i.como || '')) ? '' : 'Em pé (na vertical).', i.como || P.como].filter(Boolean).join(' '))}
${linha('relogio', 'Duração', i.duracao || P.duracao)}
${i.fala ? `<div class="lin">${ic('fala')}<div><b>Fala sugerida</b><div class="fala">"${esc(i.fala)}"<small>É uma ideia: fala do teu jeito, não precisa decorar.</small></div></div></div>` : ''}
${linha('luz', 'Luz e som', i.luz_som || P.luz_som)}
${linha('exemplo', 'Exemplo de como fica', i.exemplo)}
${i.pergunta ? linha('fala', 'Pergunta pra legenda', i.pergunta) : ''}
${i.porque ? `<p class="porque">Por que esse post: ${esc(i.porque)}</p>` : ''}
</article>`
  }).join('')
  const corpo = `${topo(neg, 'Pauta de gravação')}${previaHtml(previa)}
<header class="cabeca"><h1>${esc(titulo)}</h1><p>${itens.length === 1 ? 'O post' : `Os ${itens.length} posts`} do Instagram e do Facebook. Aqui está o passo a passo de cada gravação.</p>
${prazo ? `<span class="prazo">${ic('relogio')}Grava até ${esc(diaLongo(prazo).toLowerCase())}</span>` : ''}</header>
${DICAS}${cards}${await comoMandar(prazo, 'Se não der tudo até lá, cada um vale até a véspera do dia dele.')}
<p class="rodape">Pauta feita pela Maia pra ${esc(neg?.nome || 'o negócio')}.</p>`
  return casca(`Pauta de gravação · ${neg?.nome || 'Maia'}`, corpo)
}

// ─────────────── o pedido de material pros anúncios
export async function htmlMaterial(ev: any, neg: any) {
  const d = ev.detalhe || {}
  const itens: any[] = d.itens || []
  const previa = ['aprovar_equipe', 'segurado_estrategia'].includes(d.status)
  const prazo = d.prazo || null
  const v = d.base?.vencedor
  const base = v ? `<p class="base">O anúncio "${esc(v.nome)}" foi o que mais funcionou nos últimos dias. Agora a gente quer mais nesse jeito, com cenas novas, e um de teste.</p>` : '<p class="base">A campanha está no ar há uns dias. Agora a gente grava o material do próximo lote de anúncios.</p>'
  const est = d.estrategia?.acoes?.length ? '<p class="base">Segue o plano da quinzena que já foi aprovado.</p>' : ''
  const cards = itens.map(i => `<article class="card item" aria-labelledby="it-${i.n}">
<div class="faixa"><span class="chip roxo">${i.tipo === 'video' ? 'Vídeo' : 'Foto'}</span><span class="chip">${i.estilo === 'teste' ? 'De teste' : 'No jeito do que funcionou'}</span></div>
<h2 id="it-${i.n}"><span class="num">${i.n}</span>${esc(i.titulo)}</h2>
${linha('cena', 'O que mostrar', i.o_que_mostrar)}
${linha('lugar', 'Onde', i.onde)}
${linha('pessoa', 'Quem aparece', i.quem)}
${linha('celular', 'Enquadramento', [/em p[ée]|vertical/i.test(String(i.enquadramento || '')) ? '' : 'Celular em pé (na vertical).', i.enquadramento].filter(Boolean).join(' '))}
${linha('relogio', 'Duração', i.duracao)}
${linha('exemplo', 'Exemplo de como fica', i.exemplo)}
${i.porque ? `<p class="porque">Por quê: ${esc(i.porque)}</p>` : ''}
</article>`).join('')
  const corpo = `${topo(neg, 'Material pros anúncios')}${previaHtml(previa)}
<header class="cabeca"><h1>Vídeos e fotos pros próximos anúncios</h1>${base}${est}
${prazo ? `<span class="prazo">${ic('relogio')}Grava até ${esc(diaLongo(prazo).toLowerCase())}</span>` : ''}</header>
${DICAS}${cards || '<section class="card"><p>O pedido ainda está sendo montado.</p></section>'}${await comoMandar(prazo, '')}
<p class="rodape">Pedido feito pela Maia pra ${esc(neg?.nome || 'o negócio')}.</p>`
  return casca(`Material pros anúncios · ${neg?.nome || 'Maia'}`, corpo)
}

export const paginaNaoAchada = (oque: string) => casca('Página não encontrada', `<section class="card" style="text-align:center;margin-top:40px"><h1 style="font-size:24px">Não achei essa ${esc(oque)}</h1><p class="base">Confere o link que a Maia mandou no WhatsApp.</p></section>`)
