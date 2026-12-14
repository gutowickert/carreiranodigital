// Raio-X do Negócio: a PRÉVIA grátis, na hora (< 8 s). Só Google, campos básicos (barato): a ficha da pessoa e os 3 concorrentes,
// mais 1 frase verdadeira montada por regra (sem IA). Se não tiver certeza de qual ficha é a da pessoa, devolve os candidatos.
import type { Entrada, Previa } from './tipos'
import { fontesReais, escolherFicha, escolherConcorrentes, type Fontes, type FichaGoogle } from './coleta'
import { num1, inteiro } from './nota'

const nome1 = (s: string) => s.split(/\s+[|·-]\s+/)[0].trim()   // "Barbearia X - Campinas" -> "Barbearia X"

// a frase forte, por ordem de força. Só usa números que estão na tela.
export function destaque(voce: FichaGoogle | null, conc: FichaGoogle[]): string | null {
  if (!conc.length) return null
  if (!voce) {
    const top = [...conc].sort((a, b) => b.avaliacoes - a.avaliacoes)[0]
    return `Quem procura no Google encontra primeiro estes 3. O ${nome1(top.nome)} já tem ${inteiro(top.avaliacoes)} avaliações.`
  }
  const maisAv = [...conc].sort((a, b) => b.avaliacoes - a.avaliacoes)[0]
  if (voce.avaliacoes === 0) return `O ${nome1(maisAv.nome)} tem ${inteiro(maisAv.avaliacoes)} avaliações no Google, e o teu negócio ainda não tem nenhuma.`
  const vezes = maisAv.avaliacoes / voce.avaliacoes
  if (vezes >= 2) return `O ${nome1(maisAv.nome)} tem ${num1(vezes)} vezes mais avaliações que tu no Google (${inteiro(maisAv.avaliacoes)} contra ${inteiro(voce.avaliacoes)}).`
  const melhorNota = [...conc].filter(c => c.nota != null).sort((a, b) => (b.nota as number) - (a.nota as number))[0]
  if (melhorNota && voce.nota != null && (melhorNota.nota as number) - voce.nota >= 0.2) return `O ${nome1(melhorNota.nome)} tem nota ${num1(melhorNota.nota as number)} no Google; a tua é ${num1(voce.nota)}.`
  if (conc.every(c => voce.avaliacoes > c.avaliacoes)) return `Tu tem mais avaliações no Google que os 3 (${inteiro(voce.avaliacoes)}). O raio-x mostra onde eles estão na tua frente.`
  if (vezes > 1.1) return `O ${nome1(maisAv.nome)} tem ${inteiro(maisAv.avaliacoes)} avaliações no Google; tu tem ${inteiro(voce.avaliacoes)}.`
  return `Tu está no páreo com os 3 no Google (${inteiro(voce.avaliacoes)} avaliações). A diferença está no Instagram, no site e no atendimento, e é isso que o raio-x mostra.`
}

export async function previaGoogle(entrada: Entrada, fontes: Fontes = fontesReais): Promise<Previa> {
  const negocio = String(entrada.negocio || '').trim(), cidade = String(entrada.cidade || '').trim(), ramo = String(entrada.ramo || '').trim()
  if (!negocio || !cidade || !ramo) throw new Error('faltou o nome do negócio, a cidade ou o ramo')
  const teto = <T,>(p: Promise<T>, ms: number, padrao: T) => Promise.race([p.catch(() => padrao), new Promise<T>(r => setTimeout(() => r(padrao), ms))])

  const [porId, candidatos, lista] = await Promise.all([
    entrada.place_id ? teto(fontes.googleDetalhe(entrada.place_id, false), 6_500, null) : Promise.resolve(null),
    entrada.place_id ? Promise.resolve([] as FichaGoogle[]) : teto(fontes.googleBuscar(`${negocio} ${cidade}`, 5, false), 6_500, [] as FichaGoogle[]),
    teto(fontes.googleBuscar(`${ramo} em ${cidade}`, 12, false), 6_500, [] as FichaGoogle[]),
  ])

  let achado: FichaGoogle | null = porId
  let certo = !!porId
  if (!achado) { const e = escolherFicha(negocio, candidatos); achado = e.ficha; certo = e.certo }
  const conc = escolherConcorrentes(lista, achado, negocio)
  const foto = achado && certo && achado.foto_ref ? await teto(fontes.fotoUrl(achado.foto_ref), 1_200, null) : null
  return {
    achado: achado && certo ? { place_id: achado.place_id, nome: achado.nome, endereco: achado.endereco, nota: achado.nota, avaliacoes: achado.avaliacoes, foto } : null,
    candidatos: achado && certo ? [] : candidatos.filter(c => c.funcionando).slice(0, 5).map(c => ({ place_id: c.place_id, nome: c.nome, endereco: c.endereco })),
    concorrentes: conc.map(c => ({ nome: c.nome, nota: c.nota, avaliacoes: c.avaliacoes, endereco: c.endereco })),
    destaque: destaque(achado && certo ? achado : null, conc),
  }
}
