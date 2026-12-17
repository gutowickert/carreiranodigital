// 17/12: pagamento dos produtos digitais em 2 passos (Datas e Clientes de Volta).
// Passo 1: só nome e WhatsApp -> vira contato no CRM (/api/produto/interesse) pra equipe chamar se não pagar.
// Passo 2: o resto do formulário que já existia (e-mail, CPF, total e "Ir pro pagamento"), sem mudar o envio do pedido.
// Uso: <script src="/js/passo-contato.js" data-produto="datas"></script> depois do script do checkout.
(function () {
  var s = document.currentScript, produto = s && s.getAttribute('data-produto')
  var form = document.getElementById('ck')
  if (!form || !produto || !form.nome || !form.whatsapp) return
  var so = function (v) { return String(v || '').replace(/\D/g, '') }
  var zapOk = function (z) { z = so(z); return z.length === 11 && z[2] === '9' && +z.slice(0, 2) >= 11 }
  var lab = function (el) { return el.closest('label') || el }

  var p1 = document.createElement('div'), p2 = document.createElement('div')
  p1.className = 'ck-p1'; p2.className = 'ck-p2'
  var resto = [].slice.call(form.children)
  form.insertBefore(p1, form.firstChild)
  p1.appendChild(lab(form.nome)); p1.appendChild(lab(form.whatsapp))
  resto.forEach(function (el) { if (el !== lab(form.nome) && el !== lab(form.whatsapp)) p2.appendChild(el) })
  form.appendChild(p2)
  var erro1 = document.createElement('p'); erro1.className = 'erro'; erro1.setAttribute('role', 'alert'); erro1.hidden = true
  var bt = document.createElement('button'); bt.type = 'button'; bt.className = 'cta largo'; bt.textContent = 'Continuar'
  var nota = document.createElement('p'); nota.className = 'ck-nota'; nota.textContent = 'No próximo passo: e-mail e pagamento no Pix ou no cartão.'
  p1.appendChild(erro1); p1.appendChild(bt); p1.appendChild(nota)
  p2.hidden = true

  function origem() {
    var o = {}
    try { var f = window.datRastro || window.cdvRastro; if (typeof f === 'function') o = f() || {} } catch (_) {}
    var q = new URLSearchParams(location.search)
    ;['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'fbclid'].forEach(function (k) { if (!o[k] && q.get(k)) o[k] = q.get(k) })
    var m = document.cookie.match(/(?:^|; )_fbp=([^;]+)/); if (m && !o.fbp) o.fbp = m[1]
    return o
  }
  function seguir() {
    erro1.hidden = true
    if (form.nome.value.trim().length < 3) { erro1.textContent = 'Escreve o teu nome.'; erro1.hidden = false; form.nome.focus(); return }
    if (!zapOk(form.whatsapp.value)) { erro1.textContent = 'Confere o WhatsApp: precisa do DDD e dos 9 números do celular.'; erro1.hidden = false; form.whatsapp.focus(); return }
    try {
      fetch('/api/produto/interesse', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ produto: produto, nome: form.nome.value.trim(), whatsapp: so(form.whatsapp.value), origem: origem() }) }).catch(function () {})
    } catch (_) {}
    bt.hidden = true; nota.hidden = true; p2.hidden = false
    var prox = form.email || p2.querySelector('input'); if (prox) prox.focus()
  }
  bt.addEventListener('click', seguir)
  // Enter no 1º passo: segue pro 2º em vez de tentar mandar o pedido
  form.addEventListener('submit', function (e) { if (p2.hidden) { e.preventDefault(); e.stopImmediatePropagation(); seguir() } }, true)
})()
