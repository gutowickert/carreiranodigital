// Raio-X do Negócio: a ponte entre a loja (lib/raiox-loja, app/api/raiox) e o motor (lib/raiox, feito pela outra frente).
// Tudo que a loja usa do motor passa por aqui, com as assinaturas do contrato (ESPEC.md):
//   previaGoogle(entrada) => Promise<Previa>          (rápida, < 8 s: Google da pessoa + 3 concorrentes)
//   gerarRaioX(entrada, aoProgresso?) => Promise<RaioX> (2 a 4 minutos: coleta completa + relatório)
export { previaGoogle } from '@/lib/raiox/previa'
export { gerarRaioX } from '@/lib/raiox/motor'
export type { Entrada, Previa, RaioX, Negocio, NotaArea, Area } from '@/lib/raiox/tipos'
// as avaliações que o cliente cola entram pela coleta (fontes do Google embrulhadas em lib/raiox-loja/avaliacoes.ts)
export { fontesReais } from '@/lib/raiox/coleta'
export type { Fontes, Avaliacao, FichaGoogle } from '@/lib/raiox/coleta'
