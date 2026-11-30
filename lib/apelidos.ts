// COMO O TIME CHAMA CADA UM (30/11/2026): no cadastro o Guto e o Nando são os dois "Luis", e "Marcar com o Luis" ou
// "Luis livre" não diz de quem é. Vale pro botão do card (components/MarcarComTime) e pra faixa "livre" da agenda.
const APELIDOS: Record<string, string> = {
  'f3861b55-9bee-4ffc-ad35-3eebdc1f7cd6': 'Guto',
  'a37df4fd-f6f9-4603-a66a-e7258ad43004': 'Nando',
}
export const apelido = (id: string | null | undefined, nome?: string | null) =>
  (id && APELIDOS[id]) || (nome || '').trim().split(' ')[0] || ''
