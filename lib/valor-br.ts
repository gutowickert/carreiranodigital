// VALOR DIGITADO → NÚMERO (17/12/2026, pedido do Rick). "1.500" é mil e quinhentos; antes virava 1,50,
// porque só se trocava a vírgula por ponto. Usado na tela e na rota de Clientes com recorrência, pra
// a pessoa ver na janela exatamente o que vai ser gravado.
//
// Na dúvida devolve NaN, e quem chama recusa: "1,500" pode ser 1,5 ou 1.500, e dinheiro não se adivinha.
export function valorBR(x: unknown): number {
  if (typeof x === 'number') return x
  const s = String(x ?? '').replace(/R\$/i, '').replace(/\s/g, '')
  if (/^\d+$/.test(s)) return Number(s)                                                   // 1500
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ''))                  // 1.500
  if (/^(\d+|\d{1,3}(\.\d{3})+),\d{1,2}$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'))   // 1.500,00
  if (/^\d+\.\d{1,2}$/.test(s)) return Number(s)                                          // 1500.50
  return NaN
}
