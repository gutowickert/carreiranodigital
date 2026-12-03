// A IMAGEM DA ANÁLISE DE 2 EM 2 DIAS (13/11): um card vertical 1080x1350, claro, com a logo e as cores do negócio, os números
// grandes (investido, conversas, custo por conversa, métrica secundária, vendas), o anúncio da vez (miniatura do criativo,
// se tiver) e a conclusão (segue / segura / sugiro mudar). Os textos vêm PRONTOS do sistema (lib/maia/relatorios-conta.ts,
// cardAnalise): aqui só monta e fotografa. Nada inventado.
// Tarefa da fila: tipo 'relatorio' (a peça é a análise). Gancho em oficina.js: fazTarefa chama fazTarefaAnalise.
// Teste sem fila: node oficina.js --teste-analise <dados.json> [--logo <arq>] [--foto <arq>] [--marca '{...}'] [--saida <arq.jpg>]
const { abreNavegador, coresDaMarca, fontesDaMarca, RESERVA, carregaPagina, esc: escComum, dataUri, mimeDoArquivo, contraste, textoSobre, fs, path } = require('./comum')

const W = 1080, H = 1350
// "R$" e o número nunca ficam em linhas diferentes
const esc = s => escComum(String(s == null ? '' : s).replace(/R\$\s?(?=\d)/g, 'R$\u00a0'))

// mistura uma cor com o branco (t = quanto da cor fica), pra ter os fundos claros na cor da marca
function clara(hex, t) {
  const n = parseInt(hex.slice(1), 16), m = c => Math.round(c * t + 255 * (1 - t))
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(m).map(x => x.toString(16).padStart(2, '0')).join('')
}

// 03/12 (Guto: "ficou amador"): o card foi redesenhado pra ler em 3 segundos no celular. De cima pra baixo: a faixa na cor do
// negócio com a CONCLUSÃO em letra grande (o que fazer), os 5 números num painel só (o investido em destaque), o porquê numa
// caixa clara, o anúncio da vez numa linha e o rodapé. Os textos continuam os que o sistema manda (cardAnalise), sem cortar nada
const SELO = { segue: 'Tudo certo', segura: 'Ainda em teste', mudar: 'Mudança sugerida' }
function html({ d, logo, foto, cores, fontes }) {
  const C = cores
  // a cor de destaque precisa aparecer no branco: se a primária é clara demais, usa um grafite
  const tinta = contraste(C.primaria, '#ffffff') >= 3 ? C.primaria : '#2b2a27'
  const sobre = textoSobre(tinta)
  const tipo = d.conclusao?.tipo || 'segue'
  const st = tipo === 'mudar' ? { cor: '#c2410c', fundo: '#fff1e6' } : tipo === 'segura' ? { cor: '#b45309', fundo: '#fff4dc' } : { cor: '#15803d', fundo: '#e3f5e8' }
  const nums = (d.numeros || []).slice(0, 5)
  const tile = (x, i) => `<div class="t t${i}"><b>${esc(x.valor)}</b><span>${esc(x.rotulo)}</span></div>`
  const itens = d.conclusao?.itens || []
  const T = `"${fontes.titulo}",${RESERVA}`
  return `<!doctype html><html><head><meta charset="utf-8">
<link href="${fontes.link}" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden}
body{background:${clara(tinta, 0.05)};color:#1b1a18;font-family:"${fontes.texto}",${RESERVA};-webkit-font-smoothing:antialiased;display:flex;flex-direction:column}
#faixa{flex:none;position:relative;background:${tinta};color:${sobre};padding:56px 64px 104px;overflow:hidden}
#faixa::after{content:"";position:absolute;right:-180px;top:-220px;width:620px;height:620px;border-radius:50%;background:${sobre === '#ffffff' ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.05)'}}
#cab{position:relative;z-index:1;display:flex;align-items:center;gap:24px;height:92px}
#logo{flex:none;width:92px;height:92px;border-radius:24px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden}
#logo img{max-width:78px;max-height:78px;object-fit:contain}
#cab .tx{min-width:0;flex:1}
#neg{font-family:${T};font-weight:800;font-size:40px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#sub{margin-top:4px;font-size:27px;font-weight:600;opacity:.78;white-space:nowrap}
#selo{position:relative;z-index:1;display:inline-flex;align-items:center;gap:14px;margin-top:44px;background:#fff;color:${st.cor};border-radius:999px;padding:12px 28px 12px 22px;font-size:27px;font-weight:800;letter-spacing:.02em}
#selo i{width:18px;height:18px;border-radius:50%;background:${st.cor}}
#ct{position:relative;z-index:1;margin-top:22px;font-family:${T};font-weight:900;font-size:88px;line-height:1.02;letter-spacing:-.02em}
#nums{flex:none;position:relative;z-index:2;margin:-72px 64px 0;background:#fff;border-radius:36px;box-shadow:0 18px 44px rgba(20,18,30,.10),0 2px 6px rgba(20,18,30,.06);display:grid;grid-template-columns:repeat(6,1fr);overflow:hidden}
.t{grid-column:span 2;padding:30px 30px 28px;min-width:0;display:flex;flex-direction:column;gap:10px;border-left:2px solid ${clara(tinta, 0.10)};border-top:2px solid ${clara(tinta, 0.10)}}
.t0,.t3{border-left:0}.t0,.t1,.t2{border-top:0}
.t3,.t4{grid-column:span 3}
.t b{display:block;font-family:${T};font-weight:800;font-size:60px;line-height:1;color:#1b1a18;white-space:nowrap;letter-spacing:-.02em}
.t0 b{color:${tinta}}
.t span{font-size:26px;font-weight:600;line-height:1.2;color:#66625b;max-height:64px;overflow:hidden}
#pq{flex:1;min-height:0;margin:28px 64px 0;background:${st.fundo};border-radius:32px;padding:34px 40px;display:flex;flex-direction:column;overflow:hidden}
#pq small{flex:none;font-size:23px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:${st.cor}}
#ci{margin-top:14px;font-size:32px;line-height:1.32;color:#2d2a26;flex:1;min-height:0;overflow:hidden}
#ci p+p{margin-top:14px}
#ci.lista p{position:relative;padding-left:36px}#ci.lista p::before{content:"";position:absolute;left:4px;top:.5em;width:14px;height:14px;border-radius:50%;background:${st.cor}}
#ad{flex:none;margin:24px 64px 0;background:#fff;border:2px solid ${clara(tinta, 0.10)};border-radius:28px;display:flex;align-items:center;gap:26px;padding:20px 28px 20px 18px;min-height:150px;max-height:250px;overflow:hidden}
#ad .mini{flex:none;width:92px;height:114px;border-radius:16px;overflow:hidden;background:${clara(tinta, 0.12)}}
#ad .mini img{width:100%;height:100%;object-fit:cover}
#ad .ic{flex:none;width:84px;height:84px;border-radius:22px;background:${clara(tinta, 0.10)};display:flex;align-items:center;justify-content:center}
#ad .tx{min-width:0;flex:1;max-height:210px;overflow:hidden}
#ad small{display:block;font-size:21px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#8a857d}
#adn{margin-top:4px;font-family:${T};font-weight:800;font-size:34px;line-height:1.15}
#adl{margin-top:6px;font-size:24px;line-height:1.25;color:#66625b}
#rod{flex:none;height:116px;margin:0 64px;display:flex;align-items:center;justify-content:space-between;gap:24px}
#rod .maia{display:flex;align-items:center;gap:14px;font-size:25px;font-weight:600;color:#77726a}
#rod .maia i{width:14px;height:14px;border-radius:50%;background:${tinta}}
#perg{flex:none;background:${tinta};color:${sobre};border-radius:999px;padding:18px 40px;font-size:32px;font-weight:800}
</style></head><body>
<div id="faixa">
<div id="cab">${logo ? `<div id="logo"><img src="${logo}"></div>` : ''}<div class="tx"><div id="neg">${esc(d.negocio)}</div><div id="sub">${esc(d.titulo || 'Análise dos anúncios')} · ${esc(d.periodo)}</div></div></div>
<div id="selo"><i></i>${esc(SELO[tipo] || 'Conclusão')}</div>
<div id="ct">${esc(d.conclusao?.titulo || '')}</div>
</div>
<div id="nums">${nums.map(tile).join('')}</div>
<div id="pq"><small>${tipo === 'mudar' ? 'O que eu sugiro' : 'Por quê'}</small><div id="ci"${itens.length > 1 ? ' class="lista"' : ''}>${itens.map(x => `<p>${esc(x)}</p>`).join('')}</div></div>
${d.anuncio ? `<div id="ad">${foto ? `<div class="mini"><img src="${foto}"></div>` : `<div class="ic"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="${tinta}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg></div>`}<div class="tx"><small>O anúncio da vez</small><div id="adn">${esc(d.anuncio.nome)}</div>${d.anuncio.linha ? `<div id="adl">${esc(d.anuncio.linha)}</div>` : ''}</div></div>` : ''}
<div id="rod"><span class="maia"><i></i>Maia · o teu time de marketing</span>${d.pergunta ? `<span id="perg">${esc(d.pergunta)}</span>` : ''}</div>
</body></html>`
}

// encolhe o que não cabe (números, título, nome do anúncio, o porquê), sem sair do card
const ajusta = pg => pg.evaluate(() => {
  const passa = el => el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2
  const out = []
  const reduz = (el, min, caixa) => { let t = parseFloat(getComputedStyle(el).fontSize); while ((passa(el) || (caixa && passa(caixa))) && t > min) { t -= 2; el.style.fontSize = t + 'px' } if (passa(el) || (caixa && passa(caixa))) out.push(el.id || el.className) }
  // os números: só a largura conta (a altura da linha do número grande dá falso aperto)
  document.querySelectorAll('.t b').forEach(b => { b.style.overflow = 'hidden'; let t = parseFloat(getComputedStyle(b).fontSize); while (b.scrollWidth > b.clientWidth + 2 && t > 34) { t -= 2; b.style.fontSize = t + 'px' } })
  // todos os números do painel no mesmo tamanho (o menor que coube), pra não ficar desencontrado
  const bs = [...document.querySelectorAll('.t b')], menor = Math.min(...bs.map(b => parseFloat(getComputedStyle(b).fontSize)))
  bs.forEach(b => { b.style.fontSize = menor + 'px' })
  const ct = document.getElementById('ct'), faixa = document.getElementById('faixa')
  // o título: numa linha só quando dá (até 64px); senão em duas, no tamanho que couber
  if (ct) { const t0 = parseFloat(getComputedStyle(ct).fontSize); let t = t0; while (ct.scrollHeight > 1.3 * t && t > 64) { t -= 4; ct.style.fontSize = t + 'px' } if (ct.scrollHeight > 1.3 * t) { t = t0; ct.style.fontSize = t + 'px'; while (ct.scrollHeight > 2.2 * t && t > 48) { t -= 4; ct.style.fontSize = t + 'px' } } }
  const ci = document.getElementById('ci'); if (ci) reduz(ci, 22)
  document.querySelectorAll('.t span').forEach(e => reduz(e, 18))
  // o anúncio: o nome e a linha encolhem juntos até caber na caixa (no máximo 3 linhas de nome)
  const tx = document.querySelector('#ad .tx'), adn = document.getElementById('adn'), adl = document.getElementById('adl')
  if (tx) { let a = 34, l = 24; while (passa(tx) && a > 24) { a -= 2; l = Math.max(19, l - 1); adn.style.fontSize = a + 'px'; if (adl) adl.style.fontSize = l + 'px' } if (passa(tx)) out.push('ad') }
  const neg = document.getElementById('neg'); if (neg) { let t = parseFloat(getComputedStyle(neg).fontSize); while (neg.scrollWidth > neg.clientWidth + 2 && t > 28) { t -= 2; neg.style.fontSize = t + 'px' } }
  if (faixa && faixa.scrollHeight > faixa.clientHeight + 2) out.push('faixa')
  return out
})

// gera a imagem e grava em "saida" (.jpg ou .png)
async function gerarAnalise({ dados, marca, logo, foto, saida, navegador }) {
  const cores = coresDaMarca(marca || {}), fontes = fontesDaMarca(marca || {})
  const fotoUri = foto ? (/^data:/.test(foto) ? foto : dataUri(fs.readFileSync(foto), mimeDoArquivo(foto) || 'image/jpeg')) : null
  const br = navegador || await abreNavegador()
  try {
    const pg = await br.newPage()
    await pg.setViewport({ width: W, height: H, deviceScaleFactor: 1 })
    await carregaPagina(pg, html({ d: dados, logo, foto: fotoUri, cores, fontes }), fontes)
    const apertado = await ajusta(pg)
    const jpg = /\.jpe?g$/i.test(saida)
    await pg.screenshot({ path: saida, type: jpg ? 'jpeg' : 'png', ...(jpg ? { quality: 92 } : {}) })
    await pg.close()
    return { apertado }
  } finally { if (!navegador) await br.close() }
}

// a tarefa da fila (as funções de baixar/devolver vêm do oficina.js, pra não repetir)
async function fazTarefaAnalise(job, f) {
  const { tarefa, negocio } = job
  const pasta = f.pasta
  const marca = (negocio && negocio.marca) || {}
  const logo = await f.logoComoDataUri(marca.logo_url, pasta)
  const d = job.analise || {}
  let foto = null
  if (d.anuncio_url) { try { const b = await f.baixa(d.anuncio_url, path.join(pasta, 'anuncio'), 'image/jpeg'); if (/^image\//.test(mimeDoArquivo(b.arq) || b.mime)) foto = b.arq } catch (e) { f.log('  (miniatura do anúncio não baixou, segue sem: ' + e.message + ')') } }
  const saida = path.join(pasta, 'analise.jpg')
  const r = await gerarAnalise({ dados: d, marca, logo, foto, saida })
  f.log(`  análise pronta${r.apertado.length ? ' (texto apertado: ' + r.apertado.join(',') + ')' : ''}`)
  const up = job.upload && job.upload.arte
  if (up && up.url) {
    const res = await f.tenta(f.absoluto(up.url), { method: 'PUT', headers: { 'content-type': 'image/jpeg', 'x-upsert': 'true' }, body: fs.readFileSync(saida) })
    if (!res.ok) throw new Error(`o armazenamento não aceitou a imagem (${res.status})`)
    await f.devolve({ tarefa_id: tarefa.id, caminho: up.caminho, mime: 'image/jpeg' })
  } else await f.devolve({ tarefa_id: tarefa.id, arquivo_b64: fs.readFileSync(saida).toString('base64'), mime: 'image/jpeg' })
}

module.exports = { gerarAnalise, fazTarefaAnalise }










