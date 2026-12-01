// Rastreador do Recado Encantado (10/10): cada passo do visitante vai pra /api/recado/evento, com a campanha de origem.
// Guarda um id anônimo no navegador e a primeira campanha (utm) que trouxe a pessoa. Sem dado pessoal.
(function () {
  var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch (e) { return null } }
  var vis = ls('recado_v'); if (!vis) { vis = (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)); ls('recado_v', vis) }
  var q = new URLSearchParams(location.search), utm = {}
  // o navegador do dono não conta (11/10): abrir o painel marca sozinho; ?eu=1 marca, ?eu=0 desmarca. Sem rastreio e sem Pixel.
  if (q.get('eu') === '1') ls('recado_eu', '1')
  if (q.get('eu') === '0') try { localStorage.removeItem('recado_eu') } catch (e) {}
  if (ls('recado_eu') === '1') { window.recadoRastro = { visitante: vis, utm: {}, envia: function () {}, compra: function () {}, origem: function () { return { visitante: vis, dono: true } } }; return }
  ;['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'fbclid'].forEach(function (k) { if (q.get(k)) utm[k] = q.get(k) })
  if (Object.keys(utm).length) ls('recado_utm', JSON.stringify(utm))   // a última campanha que trouxe a pessoa
  if (q.get('cupom')) ls('recado_cupom', q.get('cupom').toUpperCase())   // link com cupom: o formulário já vem preenchido
  try { utm = JSON.parse(ls('recado_utm') || '{}') } catch (e) { utm = {} }
  // 24/11 (Guto): só o vídeo avulso do Papai Noel está à venda. A página dele (/, /papai-noel) e o formulário são noel/encanto;
  // as páginas antigas de venda redirecionam pra /papai-noel (next.config.ts). A página da família (obrigado) não tem produto.
  var p = location.pathname, produto = (/papai-noel|pedido/.test(p) || p === "/") ? "noel/encanto" : null
  // Pixel da Meta (10/10): PageView em todas, ViewContent na página do produto, InitiateCheckout no envio do formulário,
  // AddPaymentInfo no "Pagar agora" e Purchase na página do pedido quando o pagamento confirma (recadoRastro.compra, 1 vez por pedido).
  var PIXEL = '1739805330556259', PRECO = { 'noel/encanto': (Date.now() < Date.parse('2026-12-11T00:00:00-03:00') ? 39.9 : 49.9) }
  !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s) }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js')
  fbq('init', PIXEL); fbq('track', 'PageView')
  var conteudo = function () { return produto ? { content_ids: [produto], content_type: 'product', value: PRECO[produto] || 0, currency: 'BRL' } : {} }
  if (produto && !/obrigado/.test(p)) fbq('track', 'ViewContent', conteudo())
  // 29/11: o servidor manda os mesmos eventos pela API de Conversões; o eventID igual faz a Meta contar uma vez só.
  // InitiateCheckout: id novo a cada envio do formulário (vai junto no pedido em origem().ic_id); AddPaymentInfo: 'api-' + código do pedido
  var PX = { form_envio: 'InitiateCheckout', pagar_clique: 'AddPaymentInfo', pix_copiado: 'AddPaymentInfo', cartao_clique: 'AddPaymentInfo' }, icId = null
  var cookie = function (k) { var m = document.cookie.match(new RegExp('(?:^|; )' + k + '=([^;]*)')); return m ? decodeURIComponent(m[1]) : null }
  function envia(evento, extra) {
    if (evento === 'form_envio') icId = 'ic-' + vis + '-' + Date.now().toString(36)
    var eid = evento === 'form_envio' ? icId : (extra && extra.pedido ? 'api-' + extra.pedido : null)
    if (PX[evento]) try { if (eid) fbq('track', PX[evento], conteudo(), { eventID: eid }); else fbq('track', PX[evento], conteudo()) } catch (e) {}
    var d = JSON.stringify(Object.assign({ evento: evento, visitante: vis, pagina: p + location.search.replace(/[?&](fbclid)=[^&]*/, ''), produto: produto, utm: utm, referrer: document.referrer || null }, extra || {}))
    try { if (navigator.sendBeacon) { navigator.sendBeacon('/api/recado/evento', new Blob([d], { type: 'text/plain' })); return } } catch (e) {}
    fetch('/api/recado/evento', { method: 'POST', body: d, keepalive: true }).catch(function () {})
  }
  // compra confirmada: dispara 1 vez por pedido (o código é o eventID, pra a Meta não contar duas vezes)
  function compra(codigo, valor, prod) {
    if (!codigo || ls('recado_px_' + codigo)) return; ls('recado_px_' + codigo, '1')
    try { fbq('track', 'Purchase', { content_ids: [prod || produto], content_type: 'product', value: +valor || 0, currency: 'BRL' }, { eventID: codigo }) } catch (e) {}
  }
  window.recadoRastro = { visitante: vis, utm: utm, envia: envia, compra: compra, origem: function () { return Object.assign({ visitante: vis }, utm, { fbp: cookie('_fbp'), fbc: cookie('_fbc'), ic_id: icId, url: location.origin + location.pathname }) } }
  // robôs fora do funil (13/10): navegador automatizado (revisão de anúncio da Meta) não manda evento nenhum, e a VISITA
  // só conta com a página visível de verdade por 1,5 s (o Instagram e o Facebook pré-carregam a página escondida antes do clique)
  if (navigator.webdriver || /bot|crawl|spider|facebookexternalhit|facebot|meta-externalagent|headlesschrome|lighthouse/i.test(navigator.userAgent || '')) { window.recadoRastro.envia = function () {}; return }
  ;(function () {
    var feito = false, t = null
    function confere() { clearTimeout(t); if (document.visibilityState === 'visible' && !feito) t = setTimeout(function () { if (!feito && document.visibilityState === 'visible') { feito = true; envia('visita') } }, 1500) }
    document.addEventListener('visibilitychange', confere); confere()
  })()
  // 30/11: até onde a pessoa rolou (rolagem: 25/50/75/100%, cada marca 1 vez) e quanto tempo ficou com a página na tela
  // (saida: segundos visíveis somados e a maior rolagem, mandado quando a página some: troca de app, fecha, volta pro anúncio)
  ;(function () {
    var feitas = {}, max = 0, soma = 0, ini = document.visibilityState === 'visible' ? Date.now() : 0, t = null
    function rola() {
      var d = document.documentElement, h = d.scrollHeight - window.innerHeight, y = window.scrollY || d.scrollTop || 0
      var pct = h <= 0 ? 100 : Math.min(100, Math.round(y * 100 / h)); if (pct > max) max = pct
      ;[25, 50, 75, 100].forEach(function (m) { if (max >= m && !feitas[m]) { feitas[m] = 1; envia('rolagem', { dados: { pct: m } }) } })
    }
    window.addEventListener('scroll', function () { clearTimeout(t); t = setTimeout(rola, 250) }, { passive: true })
    function sai() { if (!ini) return; soma += Date.now() - ini; ini = 0; envia('saida', { dados: { segundos: Math.round(soma / 1000), rolagem: max } }) }
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') sai(); else if (!ini) ini = Date.now() })
    window.addEventListener('pagehide', sai)
  })()
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href*="pedido.html"],a[href*="missao.html"],a[href*="#pacotes"],a[href*="#comecar"]')
    if (a) envia('cta', { dados: { texto: (a.textContent || '').trim().slice(0, 60) } })
  }, true)
  var comecou = false
  document.addEventListener('input', function (e) { if (!comecou && e.target.closest && e.target.closest('form')) { comecou = true; envia('form_inicio') } }, true)
  document.addEventListener('submit', function () { envia('form_envio') }, true)
  // até onde a pessoa chegou (11/10): cada campo preenchido manda 1 vez o nome e quanto do formulário já está feito.
  // Conta só os campos que aparecem na tela (cada produto mostra os seus). form_erro: o campo que barrou o envio.
  var feito = function (el) { return (el.type === 'radio' || el.type === 'checkbox') ? el.checked : String(el.value || '').trim() !== '' }
  var campos = {}, erros = {}
  function progresso(f) {
    var n = {}
    ;[].forEach.call(f.elements, function (el) { if (!el.name || /hidden|submit|button/.test(el.type) || !el.getClientRects().length) return; n[el.name] = n[el.name] || feito(el) })
    var k = Object.keys(n), ok = k.filter(function (x) { return n[x] }).length
    return { feitos: ok, total: k.length, pct: k.length ? Math.round(ok * 100 / k.length) : 0 }
  }
  document.addEventListener('change', function (e) {
    var el = e.target, f = el.closest && el.closest('form')
    if (!f || !el.name || campos[el.name] || !feito(el)) return
    campos[el.name] = 1; var pr = progresso(f)
    envia('form_campo', { dados: { campo: el.name, ordem: Object.keys(campos).length, pct: pr.pct, feitos: pr.feitos, total: pr.total } })
  }, true)
  document.addEventListener('invalid', function (e) { var el = e.target; if (!el.name || erros[el.name]) return; erros[el.name] = 1; envia('form_erro', { dados: { campo: el.name } }) }, true)
})()
