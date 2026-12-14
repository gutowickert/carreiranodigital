// Datas que vendem: o gerador de arte (13/12). Monta a imagem do post 1080x1350 (a medida do feed; serve pro status do WhatsApp) no
// próprio navegador, com 3 modelos: "faixa", "cartao" e "foto". Usado na área do aluno (missão 4) e no exemplo da página de vendas.
// A foto do aluno (se ele puser) nunca sai do aparelho: é desenhada aqui e só vai junto na imagem que ele baixa.
// window.DatArte.desenha(canvas, { modelo, negocio, titulo, apoio, chamada, cor, foto, selo }) → Promise
(function () {
  'use strict'
  var L = 1080, A = 1350
  var TIT = '"Bricolage Grotesque", "Manrope", system-ui, sans-serif', TXT = '"Manrope", system-ui, sans-serif'

  function rgb(hex) { var h = String(hex || '#6d28d9').replace('#', ''); if (h.length === 3) h = h.replace(/(.)/g, '$1$1'); var n = parseInt(h, 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255] }
  function escuro(hex) { var c = rgb(hex).map(function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4) }); return (.2126 * c[0] + .7152 * c[1] + .0722 * c[2]) < .45 }
  function mistura(hex, branco) { var c = rgb(hex); return 'rgb(' + c.map(function (v) { return Math.round(v + (255 - v) * branco) }).join(',') + ')' }
  function sombra(hex, preto) { var c = rgb(hex); return 'rgb(' + c.map(function (v) { return Math.round(v * (1 - preto)) }).join(',') + ')' }

  // quebra o texto em linhas que cabem na largura; diminui a fonte até caber no máximo de linhas
  function encaixa(ctx, texto, fam, peso, tam, min, larg, maxLin) {
    texto = String(texto || '').trim()
    for (var t = tam; t >= min; t -= 4) {
      ctx.font = peso + ' ' + t + 'px ' + fam
      var pal = texto.split(/\s+/), lin = [], at = ''
      for (var i = 0; i < pal.length; i++) { var p = at ? at + ' ' + pal[i] : pal[i]; if (ctx.measureText(p).width > larg && at) { lin.push(at); at = pal[i] } else at = p }
      if (at) lin.push(at)
      if (lin.length <= maxLin && lin.every(function (l) { return ctx.measureText(l).width <= larg })) return { linhas: lin, tam: t }
    }
    return { linhas: lin.slice(0, maxLin), tam: min }
  }
  function escreve(ctx, r, x, y, alt, cor, alinha) {
    ctx.fillStyle = cor; ctx.textAlign = alinha || 'left'; ctx.textBaseline = 'top'
    r.linhas.forEach(function (l, i) { ctx.fillText(l, x, y + i * r.tam * alt) })
    return y + r.linhas.length * r.tam * alt
  }
  function retRed(ctx, x, y, w, h, raio) { ctx.beginPath(); ctx.moveTo(x + raio, y); ctx.arcTo(x + w, y, x + w, y + h, raio); ctx.arcTo(x + w, y + h, x, y + h, raio); ctx.arcTo(x, y + h, x, y, raio); ctx.arcTo(x, y, x + w, y, raio); ctx.closePath() }
  function pilula(ctx, texto, x, y, fundo, frente, tam, centro) {
    ctx.font = '800 ' + tam + 'px ' + TXT
    var w = ctx.measureText(texto).width + tam * 1.6, h = tam * 2.1, x0 = centro ? x - w / 2 : x
    ctx.fillStyle = fundo; retRed(ctx, x0, y, w, h, h / 2); ctx.fill()
    ctx.fillStyle = frente; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(texto, x0 + w / 2, y + h / 2 + 1)
    return h
  }
  function cobre(ctx, img, x, y, w, h) {
    var ri = img.naturalWidth / img.naturalHeight, rr = w / h, sw, sh, sx, sy
    if (ri > rr) { sh = img.naturalHeight; sw = sh * rr; sx = (img.naturalWidth - sw) / 2; sy = 0 } else { sw = img.naturalWidth; sh = sw / rr; sx = 0; sy = (img.naturalHeight - sh) / 2 }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
  }
  // o selo é desenhado pela direita: ajusta o x pra caber
  function seloDireita(ctx, selo) {
    if (!selo) return
    ctx.font = '800 30px ' + TXT; var w = ctx.measureText(selo).width + 48
    pilula(ctx, selo, L - 44 - w, 44, '#ffffff', '#6d28d9', 30, false)
  }

  function faixa(ctx, o) {
    var cor = o.cor, claro = !escuro(cor), frente = claro ? '#17122a' : '#ffffff', suave = claro ? 'rgba(23,18,42,.78)' : 'rgba(255,255,255,.9)'
    ctx.fillStyle = cor; ctx.fillRect(0, 0, L, A)
    ctx.fillStyle = claro ? sombra(cor, .08) : mistura(cor, .1)
    ctx.beginPath(); ctx.arc(L - 60, 250, 330, 0, Math.PI * 2); ctx.fill()
    var y = 120
    ctx.font = '800 34px ' + TXT; ctx.fillStyle = suave; ctx.textAlign = 'left'; ctx.textBaseline = 'top'
    ctx.fillText(String(o.negocio || '').toUpperCase().slice(0, 40), 90, y); y += 90
    var temFoto = !!o.foto
    var t = encaixa(ctx, o.titulo, TIT, '800', temFoto ? 112 : 136, 64, L - 180, temFoto ? 3 : 4)
    y = escreve(ctx, t, 90, y, 1.02, frente) + 36
    var ap = encaixa(ctx, o.apoio, TXT, '600', 46, 30, L - 180, 3)
    y = escreve(ctx, ap, 90, y, 1.32, suave)
    if (temFoto) { var fy = Math.max(y + 50, 760), fh = A - 200 - fy; if (fh > 160) { ctx.save(); retRed(ctx, 90, fy, L - 180, fh, 36); ctx.clip(); cobre(ctx, o.foto, 90, fy, L - 180, fh); ctx.restore() } }
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, A - 170, L, 170)
    var ch = encaixa(ctx, o.chamada, TXT, '800', 44, 28, L - 180, 1)
    ctx.font = '800 ' + ch.tam + 'px ' + TXT; ctx.fillStyle = claro ? '#17122a' : cor; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
    ctx.fillText(ch.linhas[0] || '', 90, A - 85)
  }

  function cartao(ctx, o) {
    var cor = o.cor, claro = !escuro(cor), dest = claro ? sombra(cor, .55) : cor
    ctx.fillStyle = mistura(cor, .88); ctx.fillRect(0, 0, L, A)
    ctx.fillStyle = mistura(cor, .72); ctx.beginPath(); ctx.arc(80, 120, 220, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(L - 40, A - 90, 260, 0, Math.PI * 2); ctx.fill()
    var x = 80, y = 150, w = L - 160, h = A - 300
    ctx.save(); ctx.shadowColor = 'rgba(23,18,42,.12)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18; ctx.fillStyle = '#ffffff'; retRed(ctx, x, y, w, h, 48); ctx.fill(); ctx.restore()
    var cy = y + 80
    if (o.foto) { ctx.save(); retRed(ctx, x + 50, cy, w - 100, 400, 30); ctx.clip(); cobre(ctx, o.foto, x + 50, cy, w - 100, 400); ctx.restore(); cy += 450 }
    ctx.font = '800 32px ' + TXT; ctx.fillStyle = dest; ctx.textAlign = 'center'; ctx.textBaseline = 'top'
    ctx.fillText(String(o.negocio || '').toUpperCase().slice(0, 40), L / 2, cy); cy += 80
    var t = encaixa(ctx, o.titulo, TIT, '800', o.foto ? 96 : 124, 58, w - 120, o.foto ? 2 : 4)
    cy = escreve(ctx, t, L / 2, cy, 1.04, '#17122a', 'center') + 34
    var ap = encaixa(ctx, o.apoio, TXT, '600', 42, 28, w - 140, 3)
    cy = escreve(ctx, ap, L / 2, cy, 1.34, '#3d3654', 'center')
    var ch = encaixa(ctx, o.chamada, TXT, '800', 40, 26, w - 200, 1)
    pilula(ctx, ch.linhas[0] || '', L / 2, y + h - 150, cor, claro ? '#17122a' : '#ffffff', ch.tam, true)
  }

  function foto(ctx, o) {
    var cor = o.cor, claro = !escuro(cor), frente = claro ? '#17122a' : '#ffffff', suave = claro ? 'rgba(23,18,42,.8)' : 'rgba(255,255,255,.9)'
    var alto = 800
    if (o.foto) cobre(ctx, o.foto, 0, 0, L, alto)
    else {
      ctx.fillStyle = mistura(cor, .8); ctx.fillRect(0, 0, L, alto)
      ctx.strokeStyle = mistura(cor, .6); ctx.lineWidth = 6; ctx.setLineDash([22, 18]); retRed(ctx, 90, 90, L - 180, alto - 180, 40); ctx.stroke(); ctx.setLineDash([])
      ctx.font = '700 40px ' + TXT; ctx.fillStyle = sombra(cor, .3); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText('Aqui entra uma foto real', L / 2, alto / 2 - 28); ctx.fillText('do teu produto ou da tua loja', L / 2, alto / 2 + 28)
    }
    ctx.fillStyle = cor; ctx.fillRect(0, alto, L, A - alto)
    var tagH = pilula(ctx, String(o.negocio || '').slice(0, 36), 80, alto - 50, '#ffffff', claro ? '#17122a' : cor, 32, false)
    var y = alto + 80
    var t = encaixa(ctx, o.titulo, TIT, '800', 100, 56, L - 160, 2)
    y = escreve(ctx, t, 80, y, 1.02, frente) + 22
    var ap = encaixa(ctx, o.apoio, TXT, '600', 40, 26, L - 160, 2)
    y = escreve(ctx, ap, 80, y, 1.3, suave)
    var ch = encaixa(ctx, o.chamada, TXT, '800', 38, 24, L - 160, 1)
    ctx.font = '800 ' + ch.tam + 'px ' + TXT; ctx.fillStyle = frente; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'
    ctx.fillText(ch.linhas[0] || '', 80, A - 70)
    return tagH
  }

  var MODELOS = { faixa: faixa, cartao: cartao, foto: foto }
  var fontes = null
  function carregaFontes() {
    if (fontes) return fontes
    fontes = !document.fonts || !document.fonts.load ? Promise.resolve() : Promise.all([
      document.fonts.load('800 100px "Bricolage Grotesque"'), document.fonts.load('600 40px "Manrope"'), document.fonts.load('800 40px "Manrope"'),
    ]).catch(function () {})
    return fontes
  }
  function desenha(canvas, o) {
    o = Object.assign({ modelo: 'faixa', negocio: 'Teu negócio', titulo: 'O título da oferta', apoio: 'O que a pessoa ganha, numa frase curta', chamada: 'Até 24/12 · chama no WhatsApp', cor: '#6d28d9' }, o || {})
    if (!/^#[0-9a-f]{3,6}$/i.test(o.cor)) o.cor = '#6d28d9'
    canvas.width = L; canvas.height = A
    return carregaFontes().then(function () {
      var ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, L, A)
      ;(MODELOS[o.modelo] || faixa)(ctx, o)
      seloDireita(ctx, o.selo)
    })
  }
  window.DatArte = { desenha: desenha, modelos: Object.keys(MODELOS), largura: L, altura: A, escuro: escuro }
})()
