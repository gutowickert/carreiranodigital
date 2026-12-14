// Rastreador do Clientes de Volta (12/12), copiado da lógica do public/recado/rastro.js, com o pixel da escola.
// Guarda um id anônimo no navegador e a última campanha (utm) que trouxe a pessoa. Sem dado pessoal.
// window.cdvRastro() devolve o objeto "origem" que vai junto no POST /api/clientesdevolta/pedido.
// cdvRastro.checkout() dispara o InitiateCheckout com um id novo (ic_id), que o servidor repete pela API de Conversões (a Meta conta uma vez).
// cdvRastro.compra(codigo, valor) dispara o Purchase 1 vez por pedido, com o código como eventID (o mesmo do servidor).
// ?eu=1 marca o navegador do dono (sem Pixel), ?eu=0 desmarca. ?teste=1 marca os pedidos deste navegador como teste (não vão pra Meta).
(function () {
  var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch (e) { return null } }
  var vis = ls('cdv_v'); if (!vis) { vis = (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)); ls('cdv_v', vis) }
  var q = new URLSearchParams(location.search), utm = {}
  if (q.get('eu') === '1') ls('cdv_eu', '1')
  if (q.get('eu') === '0') try { localStorage.removeItem('cdv_eu') } catch (e) {}
  if (q.get('teste') === '1') ls('cdv_teste', '1')
  if (q.get('teste') === '0') try { localStorage.removeItem('cdv_teste') } catch (e) {}
  var teste = ls('cdv_teste') === '1'
  ;['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid'].forEach(function (k) { if (q.get(k)) utm[k] = q.get(k) })
  if (Object.keys(utm).length) ls('cdv_utm', JSON.stringify(utm))
  try { utm = JSON.parse(ls('cdv_utm') || '{}') } catch (e) { utm = {} }
  var cookie = function (k) { var m = document.cookie.match(new RegExp('(?:^|; )' + k + '=([^;]*)')); return m ? decodeURIComponent(m[1]) : null }
  var icId = null

  // navegador do dono: nada de Pixel, e o pedido vai marcado como "dono"
  if (ls('cdv_eu') === '1') {
    var dono = function () { return Object.assign({ visitante: vis, dono: true }, teste ? { teste: true } : {}) }
    dono.checkout = function () {}; dono.compra = function () {}; dono.visitante = vis
    window.cdvRastro = dono; return
  }

  var PIXEL = '3968641693466078'
  !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s) }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js')
  // robôs (revisão de anúncio da Meta, navegador automatizado) não contam
  var robo = navigator.webdriver || /bot|crawl|spider|facebookexternalhit|facebot|meta-externalagent|headlesschrome|lighthouse/i.test(navigator.userAgent || '')
  if (!robo) { fbq('init', PIXEL); fbq('track', 'PageView') }

  function origem() {
    return Object.assign({ visitante: vis }, utm, { fbp: cookie('_fbp'), fbc: cookie('_fbc'), ic_id: icId, url: location.origin + location.pathname }, teste ? { teste: true } : {})
  }
  origem.visitante = vis
  origem.checkout = function (valor) {
    if (icId) return icId   // 14/12: dispara 1 vez, ao ABRIR o pagamento (antes só no envio: a Meta ficava sem sinal)
    icId = 'ic-' + vis + '-' + Date.now().toString(36)
    if (!robo && !teste) try { fbq('track', 'InitiateCheckout', { content_ids: ['clientesdevolta'], content_type: 'product', value: +valor || 135, currency: 'BRL' }, { eventID: icId }) } catch (e) {}
    return icId
  }
  origem.compra = function (codigo, valor, produto) {
    if (!codigo || ls('cdv_px_' + codigo)) return; ls('cdv_px_' + codigo, '1')
    if (!robo && !teste) try { fbq('track', 'Purchase', { content_ids: [produto || 'clientesdevolta'], content_type: 'product', value: +valor || 0, currency: 'BRL' }, { eventID: codigo }) } catch (e) {}
  }
  origem.pagar = function (codigo) {   // tocou em pagar (copiou o Pix ou abriu o cartão): AddPaymentInfo com o mesmo id do servidor
    if (!robo && !teste && codigo) try { fbq('track', 'AddPaymentInfo', {}, { eventID: 'api-' + codigo }) } catch (e) {}
  }
  window.cdvRastro = origem
})()
