// Raio-X do Negócio com a Maia: o CONTRATO entre o motor (lib/raiox/*) e a loja/páginas (public/raiox, app/api/raiox, lib/raiox-loja).
// Especificação: Clientes\Escola\Raio-X do negocio 14-12\ESPEC.md. Não mudar sem combinar com as duas frentes.

export type Entrada = { negocio: string; cidade: string; ramo: string; instagram?: string; site?: string; place_id?: string }
export type Previa = {
  achado: { place_id: string; nome: string; endereco: string; nota: number | null; avaliacoes: number; foto?: string | null } | null
  candidatos: { place_id: string; nome: string; endereco: string }[]       // se não tiver certeza de qual é
  concorrentes: { nome: string; nota: number | null; avaliacoes: number; endereco: string }[]  // até 3
  destaque: string | null                                                  // 1 frase verdadeira, montada por regra (sem IA)
}
export type Area = 'google' | 'instagram' | 'site' | 'atendimento' | 'anuncios'
export type NotaArea = { area: Area; nota: number | null; porque: { regra: string; ok: boolean; valor: string; peso: number; pontos: number | null }[] }
// peso = quanto a regra vale na área; pontos = de 0 a 1 o quanto cumpriu (null = não deu pra ver, fica fora).
// nota da área = soma(peso x pontos) / soma(peso das regras com pontos) x 10, com 1 casa
export type Negocio = {
  nome: string; ehVoce: boolean; nota_geral: number | null; areas: NotaArea[]
  google?: { nota: number | null; avaliacoes: number; fotos: number; tem_horario: boolean; site: string | null; maps: string | null; telefone: string | null }
  instagram?: { usuario: string; seguidores: number; posts_30d: number; dias_ultimo: number | null; engaj_medio: number; videos_ult9: number; bio: string } | null
  site?: { url: string; abre: boolean; velocidade_celular: number | null; whatsapp: boolean; pixel: boolean; tag_google: boolean } | null
  anuncios?: { ativos: number | null; link_biblioteca: string }
}
export type RaioX = {
  versao: 1; gerado_em: string; entrada: Entrada
  voce: Negocio; concorrentes: Negocio[]; posicao: number | null          // 1 = melhor
  clientes_dizem: { elogios_voce: string[]; reclamacoes_voce: string[]; elogios_deles_que_voce_nao_tem: string[]; sem_resposta: { autor: string; nota: number; texto: string; resposta_pronta: string }[] }
  instagram_funciona: { melhores: { link: string; tipo: string; engaj: number; por_que: string }[]; piores: { link: string; tipo: string; engaj: number; por_que: string }[]; padrao: string } | null
  pronto: { bio: string | null; posts: { legenda: string; o_que_mostrar: string }[]; pedir_avaliacao: string; anuncio: { texto: string; titulo: string } }
  plano: { semana: number; foco: string; tarefas: string[] }[]            // 4 semanas
  resumo_maia: string                                                      // 3 a 5 frases da Maia abrindo o relatório
  premissas: string[]                                                      // como a nota foi calculada, em português simples
  faltou: string[]                                                         // o que não deu pra ver e por quê
}
