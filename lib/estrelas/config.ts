// Mais estrelas no Google (13/12/2026): produto digital da escola, R$ 130 (Pix ou até 12x no cartão), acesso por 12 meses.
// A Maia guia o dono de negócio local a pedir avaliação no Google pros clientes, do jeito certo (dentro das regras do Google),
// e a responder cada avaliação. Meta medida: 30 avaliações novas em 30 dias. Cópia independente do Clientes de Volta (lib/clientesdevolta).
// Mexer aqui muda o preço cobrado (o servidor calcula; a página não manda preço).
export const estConfig = {
  marca: 'Mais estrelas no Google',
  preco: 130,
  prefixo: 'EST-',
  // a meta que o painel mede (avaliações novas desde o começo) e o prazo dela
  meta: { avaliacoes: 30, dias: 30 },
  acessoMeses: 12,
  // endereço público das páginas (obrigado, área do aluno, volta do Asaas)
  urlSite: (process.env.EST_URL_SITE || process.env.CDV_URL_SITE || 'https://www.carreiranodigital.com').replace(/\/$/, ''),
  // IA da área do aluno: limite de mensagens por aluno (igual ao Clientes de Volta desde 13/12)
  limiteMensagens: 150,
  avisoMensagens: 130,
  modelo: process.env.EST_MODELO || 'claude-opus-5-5',
  // ferramenta "Pedir em levas": no máximo 40 pedidos por dia (o WhatsApp bloqueia número que manda demais de uma vez)
  ondaPorDia: 40,
}

export const linkAcesso = (token: string) => `${estConfig.urlSite}/estrelas/app.html?t=${encodeURIComponent(token)}`
export const linkObrigado = (codigo: string) => `${estConfig.urlSite}/estrelas/obrigado.html?c=${encodeURIComponent(codigo)}`
export const reais = (v: number) => 'R$ ' + (+v || 0).toFixed(2).replace('.', ',')
export const limpaCodigo = (s: unknown) => String(s || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 30)
export const limpaToken = (s: unknown) => String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80)
