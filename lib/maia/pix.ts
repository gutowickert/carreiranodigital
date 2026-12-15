// 15/12 (Zart, pedido da lotérica): o Pix vai também como link de uma página com o "Pix copia e cola" pronto,
// já com o valor da compra dentro do código. O cliente toca, copia e cola no app do banco: não erra chave nem valor.
// A página fica em carreiranodigital.com/pix/<slug>?v=81 (sem ?v= o código vai sem valor e o cliente digita no banco).

export type PaginaPix = { slug: string; nome: string; razao: string; cidade: string; uf: string; chave: string; chaveTexto: string; tipoChave: string; whats?: string; txid: string; nomePix?: string; cartao?: boolean }

export const PAGINAS_PIX: Record<string, PaginaPix> = {
  zart: {
    slug: 'zart', nome: 'Lotérica do Zart', razao: 'LOTERICA DO ZART LTDA', cidade: 'Estrela', uf: 'RS',
    chave: '16678018000187', chaveTexto: '16.678.018/0001-87', tipoChave: 'CNPJ', whats: '5551999831949', txid: 'LotericadoZart', nomePix: 'LOTERICA DO ZART LTDA.',
  },
}

// negócio da Maia → página do Pix (só quem pediu)
const DO_NEGOCIO: Record<string, string> = { 'fb0da70b-b512-45bc-9429-7016384f48e6': 'zart' }

export const paginaPixDo = (neg: any): PaginaPix | null => PAGINAS_PIX[DO_NEGOCIO[String(neg?.id || '')] || String(neg?.contexto?.pix_pagina || '')] || null

const campo = (id: string, v: string) => id + String(v.length).padStart(2, '0') + v
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

function crc16(s: string): string {
  let c = 0xffff
  for (const b of Buffer.from(s, 'utf8')) {
    c ^= b << 8
    for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff
  }
  return c.toString(16).toUpperCase().padStart(4, '0')
}

// BR Code do Pix (padrão do Banco Central), estático, com ou sem valor
export function codigoPix(p: PaginaPix, valor?: number | null): string {
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', p.chave)
  const nome = semAcento(p.nomePix || p.razao).toUpperCase().slice(0, 25)
  const cidade = semAcento(p.cidade).toUpperCase().slice(0, 15)
  let s = campo('00', '01') + campo('26', conta) + campo('52', '0000') + campo('53', '986')
  if (valor && valor > 0) s += campo('54', valor.toFixed(2))
  s += campo('58', 'BR') + campo('59', nome) + campo('60', cidade) + campo('62', campo('05', p.txid.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***')) + '6304'
  return s + crc16(s)
}

export const valorDoTexto = (t: string): number | null => {
  const m = [...String(t || '').matchAll(/R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/g)].map(x => x[1])
  if (!m.length) return null
  const v = Number(m[m.length - 1].replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'))
  return v > 0 && v < 100000 ? v : null
}

export function linkPix(p: PaginaPix, valor?: number | null): string {
  const v = valor && valor > 0 ? (Number.isInteger(valor) ? String(valor) : valor.toFixed(2)) : ''
  return `https://www.carreiranodigital.com/pix/${p.slug}${v ? `?v=${v}` : ''}`
}

export const textoLinkPix = (p: PaginaPix, valor?: number | null) =>
  `Pra facilitar, toca no link, copia o código e cola no app do teu banco (em Pix copia e cola)${valor ? ', o valor já vai preenchido' : ''}:\n${linkPix(p, valor)}`

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
const reais = (v: number) => 'R$ ' + v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')

export function htmlPaginaPix(p: PaginaPix, valor?: number | null): string {
  const pix = codigoPix(p, valor)
  const fone = p.whats ? p.whats.replace(/^55(\d\d)(\d{5})(\d{4})$/, '($1) $2-$3') : ''
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pix ${esc(p.nome)}</title><meta name="robots" content="noindex">
<style>
:root{--bg:#0d3b8c;--card:#fff;--ink:#0b0b10;--mute:#5a6378;--acc:#ffc233;--line:#e3e7ef}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:grid;place-items:center;padding:24px 16px}
main{width:100%;max-width:440px}
.card{background:var(--card);border-radius:20px;padding:28px 24px;box-shadow:0 20px 50px #0004}
.tag{display:inline-block;background:var(--acc);font-weight:600;font-size:14px;padding:4px 12px;border-radius:99px;margin-bottom:14px}
h1{font-size:32px;line-height:1.05;margin:0}
.razao{color:var(--mute);margin:6px 0 20px}
dl{margin:0 0 24px;border-top:1px solid var(--line)}
dl div{display:flex;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid var(--line)}
dt{color:var(--mute)}dd{margin:0;font-weight:600;text-align:end}
dd.valor{font-size:22px}
button{font:inherit;cursor:pointer;width:100%;border-radius:14px}
.main{min-height:56px;border:0;background:var(--acc);font-weight:700;font-size:18px;color:var(--ink)}
.sec{min-height:48px;margin-top:10px;border:2px solid var(--line);background:none;font-weight:600;color:var(--ink)}
#ok{min-height:1.6em;margin:12px 0 0;text-align:center;font-weight:600;color:#127a3a}
#fb{display:none;width:100%;margin-top:10px;font:13px/1.4 monospace;padding:10px;border-radius:10px;border:1px solid var(--line)}
ol{margin:22px 0 0;padding-left:20px;color:var(--mute);font-size:15px}
footer{color:#dfe7f7;text-align:center;margin-top:22px;font-size:15px}
footer a{color:var(--acc);font-weight:600}
</style></head><body><main>
<section class="card">
<span class="tag">Pagamento por Pix</span>
<h1>${esc(p.nome)}</h1>
<p class="razao">${esc(p.razao)} · ${esc(p.cidade)}/${esc(p.uf)}</p>
<dl>
${valor ? `<div><dt>Valor</dt><dd class="valor">${reais(valor)}</dd></div>` : ''}
<div><dt>${esc(p.tipoChave)}</dt><dd>${esc(p.chaveTexto)}</dd></div>
<div><dt>Chave Pix</dt><dd>${esc(p.tipoChave)}</dd></div>
</dl>
<button class="main" id="cp">Copiar Pix copia e cola</button>
<button class="sec" id="ck">Copiar só a chave (${esc(p.tipoChave)})</button>
<p id="ok" role="status"></p>
<textarea id="fb" rows="4" readonly></textarea>
<ol>
<li>Toque em <b>Copiar Pix copia e cola</b>.</li>
<li>Abra o app do seu banco e escolha <b>Pix copia e cola</b>.</li>
<li>${valor ? 'Cole, confira o valor e confirme o pagamento.' : 'Cole, digite o valor e confirme o pagamento.'}</li>
<li>Depois, mande o comprovante na conversa do WhatsApp.</li>
</ol>
</section>
${fone ? `<footer>Dúvidas? WhatsApp <a href="https://wa.me/${p.whats}">${fone}</a></footer>` : ''}
</main>
<script>
const pix=${JSON.stringify(pix)},ok=document.getElementById('ok'),fb=document.getElementById('fb');
const copy=async(t,m)=>{try{await navigator.clipboard.writeText(t);ok.textContent=m;fb.style.display='none'}catch(e){fb.value=t;fb.style.display='block';fb.focus();fb.select();ok.textContent='Segure no texto abaixo e toque em Copiar.'}};
document.getElementById('cp').onclick=()=>copy(pix,'Código copiado! Agora cole no app do banco.');
document.getElementById('ck').onclick=()=>copy(${JSON.stringify(p.chave)},'Chave copiada!');
</script></body></html>`
}

// o cartão do Pix dentro do WhatsApp (botão "Copiar código Pix"): só com valor, e só nas páginas com cartao: true (ligado depois do teste)
export function cartaoPix(p: PaginaPix, valor: number, item = 'Compra') {
  const tipo = p.tipoChave === 'CNPJ' ? 'CNPJ' : p.tipoChave === 'CPF' ? 'CPF' : /mail/i.test(p.tipoChave) ? 'EMAIL' : /tel|fone|celular/i.test(p.tipoChave) ? 'PHONE' : 'EVP'
  return {
    codigo: codigoPix(p, valor), nome: p.razao, chave: p.chave, tipo: tipo as any, centavos: Math.round(valor * 100), item,
    ref: `${p.slug}-${Date.now().toString(36)}`,
    corpo: `Pix da ${p.nome}: toca em "Copiar código Pix" e cola no app do teu banco, em Pix copia e cola. O valor já vai certinho. Depois manda o comprovante aqui.`,
    rodape: `${p.razao} · CNPJ ${p.chaveTexto}`.slice(0, 60),
  }
}
