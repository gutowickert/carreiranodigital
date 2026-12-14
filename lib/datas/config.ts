// Datas que vendem (13/12/2026): produto digital da escola, R$ 90 POR DATA. Antes de cada data forte do comércio, a Maia monta com o
// dono de negócio local a campanha da data: a oferta que cabe na margem, as mensagens pra lista de clientes (WhatsApp), os posts e a arte,
// e o calendário de quando mandar cada coisa. Cópia independente do Clientes de Volta (lib/clientesdevolta), com prefixo próprio (dat_*).
// Mexer aqui muda o preço cobrado (o servidor calcula; a página não manda preço).
//
// AS DATAS SÃO SÓ CONFIGURAÇÃO (lista DATAS, logo abaixo). Pra pôr uma data nova à venda: preencher (ou conferir) o bloco dela e trocar
// "ativa" pra true. A página de vendas, o pedido, o e-mail, o financeiro, a Maia e o calendário da área do aluno leem daqui.
// A data à venda é a primeira da lista que está ativa e dentro da janela de venda (vendaDe <= agora <= vendaAte, horário de Brasília).

export type Etapa = { de: string; ate?: string; titulo: string; oque: string }   // datas AAAA-MM-DD (dia de Brasília)
export type DataComercial = {
  id: string                 // vai no pedido e no aluno (ex.: 'liquidacao-janeiro-2027')
  nome: string               // nome: "Liquidação de janeiro 2027"
  curto: string              // "A liquidação de janeiro" (gancho da página: "... está chegando.")
  ativa: boolean             // só as ativas vendem
  vendaDe: string            // ISO com fuso: a partir de quando vende
  vendaAte: string           // ISO com fuso: até quando vende (depois a página passa pra próxima)
  quando: string             // em texto, pra página e pra Maia
  gancho: string             // a frase de baixo do título da página
  porque: string             // por que esta data vende (página e Maia)
  ideias: string[]           // ideias de oferta por ramo (página: exemplos; Maia: ponto de partida)
  calendario: Etapa[]        // o calendário da campanha (página e área do aluno)
  exemplo: Exemplo            // o exemplo da página (negócio fictício, marcado como exemplo)
  contexto_ia: string        // o que a Maia precisa saber da data (vai no prompt)
  pronta?: Pronta            // a CAMPANHA PRONTA (14/12): as 5 perguntas e o que a Maia gera na hora. Sem isto, a data não vende.
}

// 14/12 (juiz + Guto): o produto entrega PRONTO. Depois do pagamento a pessoa responde 5 perguntas (uns 3 minutos) e, na hora, UMA
// geração da Maia monta a campanha inteira: a oferta com a conta, as 3 mensagens com o dia de mandar, 3 posts com legenda e a arte.
// O dia de cada mensagem e de cada post sai daqui (o código calcula a partir de hoje; a IA não escolhe data).
export type Pronta = {
  produtos: string           // a pergunta 3 (os produtos com preço)
  entrega: string            // a pergunta 4 (entrega/retirada e até quando)
  cor: string                // a cor padrão da arte (a pessoa troca no gerador)
  mensagens: { id: string; nome: string; de: string; ate?: string; pra: 'todos' | 'nao_comprou'; foco: string }[]   // 3, na ordem
  posts: { de: string; tema: string }[]                                                                            // 3, na ordem
  retaFinal?: { de: string; texto: string }   // a partir de "de" a página de vendas diz o que ainda dá tempo
}

export type Exemplo = {
  negocio: string; ramo: string; cor: string
  oferta: string; conta: string                      // a oferta e a conta da margem (como a Maia entrega no passo 1)
  titulo: string; apoio: string; chamada: string      // o texto da arte (passo 4)
  aviso: string; lembrete: string; ultima: string     // as 3 mensagens (passo 3)
}

export const DATAS: DataComercial[] = [
  {
    // 1ª DATA (decisão do Guto, 13/12/2026): o NATAL. Faltam 12 dias, então tudo gira em torno de "ainda dá tempo":
    // a campanha sai pronta em minutos depois do pagamento (5 perguntas e a Maia gera tudo; o chat fica pra ajustar), com o foco na
    // última semana: presente de última hora, entrega e retirada até a véspera, horário especial e a mensagem pra quem já comprou.
    // A venda fecha em vendaAte (terça 22/12, 23h59): depois disso não dá tempo de avisar a lista com folga. Pra mudar, é só trocar aqui.
    id: 'natal-2026', nome: 'Natal 2026', curto: 'O Natal', ativa: true,
    vendaDe: '2026-12-10T00:00:00-03:00', vendaAte: '2026-12-22T23:59:59-03:00',
    quando: 'de 14 a 24 de dezembro de 2026 (a última semana antes do Natal)',
    gancho: 'Ainda dá tempo. Na última semana, muita gente ainda não comprou o presente e vai comprar de quem lembrar dela primeiro. Responde 5 perguntas. Em minutos a campanha de Natal da tua loja fica pronta: oferta, mensagens com o dia de mandar, posts e arte. Tu confere e manda pros teus clientes.',
    porque: 'Na última semana antes do Natal o cliente não quer pesquisar: quer resolver o presente rápido, com alguém de confiança, com entrega ou retirada garantida até a véspera. Quem já comprou de ti confia em ti. Só falta tu avisar.',
    ideias: [
      'Loja de roupa, calçado e presentes: presente escolhido pelo WhatsApp, embrulhado e pronto pra retirar até a véspera',
      'Ótica e joalheria: vale-presente com a troca garantida depois do Natal',
      'Salão, barbearia e estética: horário especial na semana do Natal e vale-presente de um cuidado',
      'Doceria, padaria e restaurante: encomenda da ceia ou do doce, com retirada marcada no dia 24',
      'Pet shop: banho e tosa antes da festa, com horário reservado pra quem já é cliente',
      'Papelaria, livraria e brinquedo: o presente das crianças separado e embrulhado',
    ],
    calendario: [
      { de: '2026-12-13', ate: '2026-12-22', titulo: 'Responder 5 perguntas', oque: 'No dia em que tu comprar, uns 3 minutos. Em seguida a campanha está pronta: oferta, mensagens, posts e arte.' },
      { de: '2026-12-14', ate: '2026-12-18', titulo: 'Aviso pra tua lista', oque: 'A primeira mensagem pra quem já comprou de ti, até 40 pessoas por dia, de pessoa pra pessoa.' },
      { de: '2026-12-16', titulo: 'Post e stories de abertura', oque: 'O presente resolvido: escolhe pelo WhatsApp, a gente separa e embrulha.' },
      { de: '2026-12-19', titulo: 'Lembrete', oque: 'Uma vez só, curto, pra quem não respondeu o aviso.' },
      { de: '2026-12-21', titulo: 'Horário especial', oque: 'Post e status com o horário da semana do Natal e o último dia de entrega.' },
      { de: '2026-12-22', ate: '2026-12-23', titulo: 'Última chamada', oque: 'Só pra quem ainda não comprou: entrega ou retirada até a véspera, com o horário verdadeiro.' },
      { de: '2026-12-24', titulo: 'Véspera', oque: 'Status do WhatsApp com o horário de hoje e as retiradas marcadas.' },
      { de: '2026-12-28', titulo: 'O resultado', oque: 'Quanto vendeu, a mensagem de obrigado pra quem comprou e o que levar pra liquidação de janeiro.' },
    ],
    exemplo: {
      negocio: 'Loja Exemplo', ramo: 'loja de roupa e presentes', cor: '#b91c1c',
      oferta: 'Presente de Natal resolvido pelo WhatsApp: o cliente diz pra quem é e quanto quer gastar, a loja manda 3 opções com foto, separa, embrulha e entrega no bairro ou deixa pra retirar até as 16h do dia 24.',
      conta: 'Sem desconto: o que o cliente ganha é não perder tempo. A entrega no bairro custa uns R$ 10 e o presente médio é de R$ 150.',
      titulo: 'Teu presente resolvido', apoio: 'Escolhe pelo WhatsApp, a gente embrulha e entrega', chamada: 'Retirada até 24/12, 16h',
      aviso: 'Oi, Carla, tudo bem? Aqui é a Rosa, da Loja Exemplo. Se ainda falta algum presente de Natal, eu resolvo pra ti por aqui: tu me diz pra quem é e quanto quer gastar, eu te mando 3 opções com foto, embrulho e entrego no teu bairro ou deixo pronto pra retirar até o dia 24. Quer que eu separe umas ideias? Se preferir não receber esse tipo de aviso, é só me dizer.',
      lembrete: 'Oi, Carla, amanhã é o último dia de entrega no bairro. Na véspera, dia 24, a loja abre até as 16h pra retirada. Ainda falta algum presente?',
      ultima: 'Bom dia, Carla! Hoje a loja fica aberta até as 16h. Se ainda falta um presente, me manda pra quem é que eu deixo embrulhado pra tu retirar.',
    },
    pronta: {
      produtos: 'Os produtos que tu mais vende no Natal, com o preço (de 3 a 5)',
      entrega: 'Tu entrega ou o cliente retira? Até que dia e que horário, na semana do Natal?',
      cor: '#b91c1c',
      mensagens: [
        { id: 'aviso', nome: 'Aviso', de: '2026-12-14', ate: '2026-12-21', pra: 'todos', foco: 'o presente de Natal resolvido com quem a pessoa já confia: escolhe pelo WhatsApp, a loja separa, e entrega ou deixa pra retirar até o prazo verdadeiro. Termina com o pedido de "se preferir não receber esse tipo de aviso, é só me dizer".' },
        { id: 'ultima', nome: 'Última chamada', de: '2026-12-22', ate: '2026-12-23', pra: 'nao_comprou', foco: 'o último dia de entrega ou de encomenda, com o prazo verdadeiro. Curta.' },
        { id: 'vespera', nome: 'Véspera', de: '2026-12-24', pra: 'nao_comprou', foco: 'é dia 24: o horário de hoje e a retirada do presente de última hora. Curta, de manhã.' },
      ],
      posts: [
        { de: '2026-12-16', tema: 'abertura: o presente resolvido pelo WhatsApp (escolhe, a loja separa, entrega ou retirada)' },
        { de: '2026-12-21', tema: 'o horário da semana do Natal e o último dia de entrega ou retirada' },
        { de: '2026-12-24', tema: 'véspera: o horário de hoje e a retirada de última hora' },
      ],
      retaFinal: { de: '2026-12-20', texto: 'Reta final: ainda dá tempo da última chamada (22 e 23/12) e da mensagem da véspera (24/12). A campanha fica pronta em minutos e tu manda hoje mesmo.' },
    },
    contexto_ia: `A DATA DESTA CAMPANHA: NATAL 2026 (sexta 25/12; véspera quinta 24/12). AINDA DÁ TEMPO, MAS É A ÚLTIMA SEMANA.
- O aluno comprou entre 13 e 22/12. A campanha dele já foi gerada pronta (oferta, 3 mensagens, 3 posts): no chat tu AJUSTA o que ele pedir, rápido, sem refazer do zero e sem perguntar o que já está no perfil.
- O foco é a ÚLTIMA SEMANA: presente de última hora resolvido (escolhe pelo WhatsApp, a loja separa e embrulha), entrega e retirada até a véspera, horário especial, vale-presente (serve pra quem não sabe o tamanho ou o gosto), troca garantida depois do Natal, e a mensagem pra quem já comprou de ti.
- Nada de desconto de chamariz: na véspera do Natal o cliente paga pela solução, não pelo preço. Desconto só se for estoque parado e com a conta da margem.
- Prazos verdadeiros: último dia de entrega, horário da véspera, prazo de encomenda. Pergunta ao aluno; nunca inventa.
- Encomenda (ceia, doce, bolo): só o que ele consegue produzir; prazo real de encomenda e retirada marcada.
- Depois do Natal: a mensagem de obrigado pra quem comprou e a ponte pra liquidação de janeiro (próxima data).
- Calendário sugerido (ajusta à data de hoje; se ele entrou tarde, encaixa no que falta, sem fingir que dá tempo do que não dá):
  no dia da compra: a campanha sai pronta (5 perguntas).
  seg 14/12 a sex 18/12: aviso pra lista, até 40 por dia.
  qua 16/12: post e stories de abertura.
  sáb 19/12: lembrete, uma vez, pra quem não respondeu.
  seg 21/12: post e status com o horário especial e o último dia de entrega.
  ter 22/12 e qua 23/12: última chamada, só pra quem não comprou.
  qui 24/12: status da véspera com o horário e as retiradas.
  seg 28/12: resultado, obrigado pra quem comprou e a ponte pra liquidação de janeiro.`,
  },
  {
    // 2ª DATA: a LIQUIDAÇÃO DE JANEIRO, o saldão pós-Natal (26/12 a 31/1), à venda a partir de 23/12 (quando a venda do Natal fecha).
    // Por quê: o Natal (25/12) está a 12 dias, tarde demais pra montar oferta, lista e mensagens e ainda vender; janeiro é o mês fraco
    // de quase todo comércio, e o que sobrou do Natal vira dinheiro parado. Quem compra hoje monta com a Maia antes do Natal (ou na
    // semana seguinte) e abre o saldão no sábado 26/12. A volta às aulas é a 2ª data (à venda a partir de 5/1).
    id: 'liquidacao-janeiro-2027', nome: 'Liquidação de janeiro 2027', curto: 'A liquidação de janeiro', ativa: true,
    vendaDe: '2026-12-23T00:00:00-03:00', vendaAte: '2027-01-17T23:59:59-03:00',
    quando: 'de 26 de dezembro de 2026 a 31 de janeiro de 2027',
    gancho: 'Depois do Natal sobra estoque e o movimento cai. Responde 5 perguntas e, em minutos, o saldão de janeiro da tua loja fica pronto: a oferta pra girar o que sobrou, as mensagens com o dia de mandar, os posts e a arte. Tu confere e manda pros teus clientes.',
    porque: 'Janeiro é o mês mais fraco de quase todo comércio, e o que sobrou do Natal é dinheiro parado na prateleira. O cliente que já compra de ti está atrás de preço bom nessa época: se tu não avisar, ele compra no saldão de outro.',
    ideias: [
      'Loja de roupa e calçado: o que sobrou da coleção de Natal com preço de saldão, só nas peças paradas',
      'Loja de presentes e utilidades: kit do que sobrou com preço fechado',
      'Ótica: armação da coleção passada com a lente nova, só até acabar o estoque',
      'Salão e barbearia: horário vazio de janeiro com um serviço a mais pra quem já é cliente',
      'Material de construção: ponta de estoque e sobra de lote',
      'Pet shop e agropecuária: ração e acessório parado em kit',
    ],
    calendario: [
      { de: '2026-12-23', ate: '2026-12-26', titulo: 'Responder 5 perguntas', oque: 'Uns 3 minutos. Em seguida a campanha está pronta: oferta, mensagens, posts e arte.' },
      { de: '2026-12-26', titulo: 'Abertura do saldão', oque: 'O primeiro post e o status do WhatsApp. A oferta se ajusta ao que realmente sobrou do Natal.' },
      { de: '2026-12-28', ate: '2027-01-08', titulo: 'Aviso pra tua lista', oque: 'A primeira mensagem, até 40 pessoas por dia, de pessoa pra pessoa, até a lista acabar.' },
      { de: '2027-01-04', titulo: 'Segundo post', oque: 'O que ainda tem, com foto real do produto.' },
      { de: '2027-01-11', titulo: 'Lembrete', oque: 'Uma vez só, curto, pra quem não respondeu o aviso.' },
      { de: '2027-01-18', titulo: 'Terceiro post', oque: 'A reta final do saldão, com o prazo verdadeiro.' },
      { de: '2027-01-27', ate: '2027-01-29', titulo: 'Última chamada', oque: 'Só pra quem ainda não comprou, antes do fim real do saldão.' },
      { de: '2027-02-01', titulo: 'O resultado', oque: 'Quanto vendeu, quanto estoque girou e o que repetir no Carnaval.' },
    ],
    exemplo: {
      negocio: 'Loja Exemplo', ramo: 'loja de roupa', cor: '#b4235a',
      oferta: 'Saldão de janeiro só nas peças que sobraram do Natal: 30% a menos nelas, e quem já é cliente escolhe primeiro, de 26/12 a 31/1. O resto da loja segue com o preço normal.',
      conta: 'Peça de R$ 120 que custou R$ 55: com 30% a menos sai por R$ 84 e ainda sobram R$ 29. Parada na prateleira, não sobra nada.',
      titulo: 'Saldão de janeiro', apoio: 'As peças do Natal com 30% a menos, só o que sobrou', chamada: 'Até 31/1 · clientes escolhem primeiro',
      aviso: 'Oi, Carla, tudo bem? Aqui é a Rosa, da Loja Exemplo. Sobraram algumas peças da coleção de Natal e, antes de pôr na vitrine, separei pra quem já é cliente escolher primeiro: estão com 30% a menos até 31/1. Quer que eu te mande as fotos das que têm no teu tamanho? Se preferir não receber esse tipo de aviso, é só me dizer.',
      lembrete: 'Oi, Carla, só pra não passar: as peças do saldão ainda estão separadas, com 30% a menos. Te mando as fotos?',
      ultima: 'Oi, Carla, o saldão termina domingo, 31/1. Ainda tem duas peças no teu tamanho. Quer que eu deixe reservadas pra tu passar ver?',
    },
    pronta: {
      produtos: 'O que sobrou e tu quer girar, com o preço de saldão que tu aceita (de 3 a 5)',
      entrega: 'Até que dia vai o saldão? O cliente retira ou tu entrega?',
      cor: '#b4235a',
      mensagens: [
        { id: 'aviso', nome: 'Aviso', de: '2026-12-28', ate: '2027-01-08', pra: 'todos', foco: 'quem já é cliente escolhe primeiro o que sobrou do Natal, com o preço de saldão. Termina com o pedido de "se preferir não receber esse tipo de aviso, é só me dizer".' },
        { id: 'lembrete', nome: 'Lembrete', de: '2027-01-11', pra: 'nao_comprou', foco: 'curto: o saldão ainda está valendo, o que ainda tem.' },
        { id: 'ultima', nome: 'Última chamada', de: '2027-01-27', ate: '2027-01-29', pra: 'nao_comprou', foco: 'o fim real do saldão, com o prazo que a pessoa deu.' },
      ],
      posts: [
        { de: '2026-12-26', tema: 'abertura do saldão: o que sobrou do Natal com preço de saldão' },
        { de: '2027-01-04', tema: 'o que ainda tem, com foto real do produto' },
        { de: '2027-01-18', tema: 'a reta final do saldão, com o prazo verdadeiro' },
      ],
    },
    contexto_ia: `A DATA DESTA CAMPANHA: LIQUIDAÇÃO DE JANEIRO 2027 (o saldão depois do Natal)
- Período: de sábado 26/12/2026 a domingo 31/1/2027. Montagem com a Maia: de 23 a 26/12 (ou assim que o aluno entrar).
- O motivo: janeiro é o mês mais fraco de quase todo comércio, e o que sobrou do Natal é dinheiro parado. A oferta é pra girar ESSE estoque (ou encher a agenda vazia de janeiro, nos serviços), não pra baixar o preço da loja inteira.
- O aluno pode montar antes do Natal sem saber exatamente o que vai sobrar: combina com ele uma regra ("o que sobrar da coleção X entra com Y% a menos") e, no dia 26/12, ele confere o estoque e ajusta.
- Janeiro tem o bolso apertado (IPVA, IPTU, material escolar): parcelamento no cartão e kit com preço fechado ajudam. Nunca "sem juros".
- Prazo de fim REAL, escolhido pelo aluno (até 31/1). Nada de "últimas peças" se não for verdade.
- Ramo de serviço (salão, clínica, oficina, estética): a "liquidação" vira encher a agenda vazia de janeiro com algo a mais pra quem já é cliente, sem desconto de chamariz nos ramos com conselho.
- Calendário sugerido (ajusta à data de hoje):
  qua 23/12 a sáb 26/12: montar oferta, lista, mensagens e arte.
  sáb 26/12: abertura (post + status), oferta ajustada ao que sobrou. A campanha já sai pronta das 5 perguntas; no chat tu só ajusta.
  seg 28/12 a sex 8/1: aviso pra lista, até 40 por dia.
  seg 4/1: segundo post.
  seg 11/1: lembrete, uma vez, pra quem não respondeu.
  seg 18/1: terceiro post, reta final.
  qua 27/1 a sex 29/1: última chamada (fim real no domingo 31/1, se for o prazo dele).
  seg 1/2: resultado e o que repetir no Carnaval (6 a 10/2).`,
  },
  {
    // 3ª data: à venda a partir de 5/1. Conferida em 13/12.
    id: 'volta-as-aulas-2027', nome: 'Volta às aulas 2027', curto: 'A volta às aulas', ativa: true,
    vendaDe: '2027-01-05T00:00:00-03:00', vendaAte: '2027-01-31T23:59:59-03:00',
    quando: 'de 11 de janeiro ao começo das aulas na tua cidade (fevereiro de 2027)',
    gancho: 'Material, uniforme, mochila, tênis, óculos, corte de cabelo: a família compra tudo em poucas semanas. Responde 5 perguntas e, em minutos, a campanha da volta às aulas da tua loja fica pronta pra começar no dia 11/1.',
    porque: 'A volta às aulas é compra com data marcada: a família vai comprar de qualquer jeito. Quem avisa a própria lista primeiro leva essa venda.',
    ideias: ['Papelaria e livraria: manda a lista da escola, a gente separa e tu só retira', 'Loja de roupa e calçado: o kit da volta às aulas (tênis, mochila, uniforme)', 'Ótica: exame de vista antes das aulas', 'Salão e barbearia: corte da volta às aulas com horário reservado', 'Informática: revisão do notebook antes das aulas', 'Lanchonete e doceria: lanche da escola por encomenda'],
    calendario: [
      { de: '2027-01-05', ate: '2027-01-08', titulo: 'Responder 5 perguntas', oque: 'Uns 3 minutos. Em seguida a campanha está pronta.' },
      { de: '2027-01-11', titulo: 'Post de abertura', oque: 'O primeiro post e o status do WhatsApp.' },
      { de: '2027-01-12', ate: '2027-01-15', titulo: 'Aviso pra tua lista', oque: 'Até 40 pessoas por dia, começando por quem tem filho na escola.' },
      { de: '2027-01-20', titulo: 'Lembrete', oque: 'Uma vez só, pra quem não respondeu.' },
      { de: '2027-01-25', titulo: 'Segundo post', oque: 'O que mais saiu, com foto real.' },
      { de: '2027-02-01', ate: '2027-02-05', titulo: 'Última chamada', oque: 'Antes de as aulas voltarem na tua cidade. A Maia confere a data contigo.' },
      { de: '2027-02-08', titulo: 'O resultado', oque: 'Quanto vendeu e o que repetir no ano que vem.' },
    ],
    exemplo: {
      negocio: 'Papelaria Exemplo', ramo: 'papelaria', cor: '#1d4ed8',
      oferta: 'Lista de material pronta: o cliente manda a foto da lista da escola, a papelaria separa tudo e ele só retira, com hora marcada, até 6/2.',
      conta: 'Não tem desconto: a vantagem é não pegar fila. A venda média de lista é maior que a compra avulsa.',
      titulo: 'Tua lista de material pronta', apoio: 'Manda a lista da escola, a gente separa e tu só retira', chamada: 'Até 6/2 · só pra clientes',
      aviso: 'Oi, Carla, tudo bem? Aqui é a Rosa, da Papelaria Exemplo. Este ano dá pra fugir da fila: tu me manda a foto da lista de material da escola e eu separo tudo, é só passar e retirar. Pra quem já é cliente eu separo primeiro. Quer que eu separe a tua? Se preferir não receber esse tipo de aviso, é só me dizer.',
      lembrete: 'Oi, Carla, só pra não passar: ainda dá pra eu separar a tua lista de material. É só me mandar a foto dela por aqui.',
      ultima: 'Oi, Carla, as aulas voltam semana que vem. Ainda consigo separar a tua lista até sexta. Me manda a foto?',
    },
    pronta: {
      produtos: 'Os produtos ou serviços da volta às aulas, com o preço (de 3 a 5)',
      entrega: 'Até quando vale a campanha (as aulas voltam quando na tua cidade)? O cliente retira ou tu entrega?',
      cor: '#1d4ed8',
      mensagens: [
        { id: 'aviso', nome: 'Aviso', de: '2027-01-12', ate: '2027-01-15', pra: 'todos', foco: 'resolver a volta às aulas com quem a família já confia, sem fila. Termina com o pedido de "se preferir não receber esse tipo de aviso, é só me dizer".' },
        { id: 'lembrete', nome: 'Lembrete', de: '2027-01-20', pra: 'nao_comprou', foco: 'curto: ainda dá pra resolver antes das aulas.' },
        { id: 'ultima', nome: 'Última chamada', de: '2027-02-01', ate: '2027-02-05', pra: 'nao_comprou', foco: 'as aulas voltam já: o último prazo verdadeiro.' },
      ],
      posts: [
        { de: '2027-01-11', tema: 'abertura da volta às aulas' },
        { de: '2027-01-25', tema: 'o que mais saiu, com foto real' },
        { de: '2027-02-01', tema: 'a reta final antes das aulas' },
      ],
    },
    contexto_ia: `A DATA DESTA CAMPANHA: VOLTA ÀS AULAS 2027
- Campanha de segunda 11/1 até o começo das aulas na cidade do aluno (a maioria entre o fim de janeiro e a metade de fevereiro; muda por estado, rede e escola: pergunta a data na cidade dele em vez de afirmar).
- Compra com data marcada: material, uniforme, mochila, tênis, óculos, corte de cabelo, revisão do notebook, lanche.
- Ramo que não tem nada com escola: usa "volta da rotina" (fim das férias) e não força.
- Calendário sugerido: montar de 5 a 8/1; seg 11/1 post de abertura; 12 a 15/1 aviso (até 40 por dia, começando por quem tem filho na escola); qua 20/1 lembrete; seg 25/1 segundo post; 1 a 5/2 última chamada; seg 8/2 resultado.`,
  },
  // ---- PRÓXIMAS DATAS (até a Páscoa): datas certas e calendário. Conferir o texto e trocar "ativa" pra true na hora de vender. ----
  {
    id: 'carnaval-2027', nome: 'Carnaval 2027', curto: 'O Carnaval', ativa: false,
    vendaDe: '2027-01-15T00:00:00-03:00', vendaAte: '2027-01-31T23:59:59-03:00',
    quando: 'de 25 de janeiro a 10 de fevereiro de 2027 (Carnaval de 6 a 10/2)',
    gancho: 'Antes do feriado o cliente compra roupa, protetor, bebida, comida e serviço. A Maia monta contigo a campanha do Carnaval, pronta pra começar no dia 25/1.',
    porque: 'Quem viaja ou fica em casa no Carnaval se prepara na semana antes. Quem avisa a própria lista primeiro leva essa venda.',
    ideias: ['Roupa e calçado: o kit do Carnaval', 'Salão e barbearia: horário antes do feriado', 'Restaurante e mercado: encomenda pro feriado', 'Oficina: revisão antes da viagem'],
    calendario: [
      { de: '2027-01-20', ate: '2027-01-22', titulo: 'Montar com a Maia', oque: 'A oferta, a lista, as mensagens e a arte.' },
      { de: '2027-01-25', titulo: 'Post de abertura', oque: 'O primeiro post e o status do WhatsApp.' },
      { de: '2027-01-26', ate: '2027-01-29', titulo: 'Aviso pra tua lista', oque: 'Até 40 pessoas por dia.' },
      { de: '2027-02-02', titulo: 'Lembrete', oque: 'Uma vez só, pra quem não respondeu.' },
      { de: '2027-02-05', titulo: 'Última chamada', oque: 'Antes do feriado. Só com prazo verdadeiro.' },
      { de: '2027-02-15', titulo: 'O resultado', oque: 'Quanto vendeu e o que repetir na Páscoa.' },
    ],
    exemplo: { negocio: 'Loja Exemplo', ramo: 'loja de roupa', cor: '#c2410c', oferta: 'Peças leves pro Carnaval separadas no tamanho de cada cliente, com reserva pelo WhatsApp até 5/2.', conta: 'Sem desconto: a vantagem é a peça separada no tamanho certo.', titulo: 'Teu look do Carnaval', apoio: 'Escolhe pelo WhatsApp, a gente separa no teu tamanho', chamada: 'Até 5/2 · só pra clientes', aviso: 'Oi, Carla, tudo bem? Aqui é a Rosa, da Loja Exemplo. Chegaram as peças leves pro Carnaval e eu separei algumas no teu tamanho. Quer que eu te mande as fotos? Se preferir não receber esse tipo de aviso, é só me dizer.', lembrete: 'Oi, Carla, só pra não passar: as peças do Carnaval ainda estão separadas. Te mando as fotos?', ultima: 'Oi, Carla, o feriado começa sábado. Seguro as tuas peças até sexta. Quer passar ver?' },
    contexto_ia: `A DATA DESTA CAMPANHA: CARNAVAL 2027 (sábado 6/2 a quarta de cinzas 10/2)
- A compra acontece na semana antes do feriado. Campanha de 25/1 a 5/2. Feriado varia por cidade (ponto facultativo em muitas): pergunta se o negócio abre.
- Bebida alcoólica só pra maiores de 18.`,
  },
  {
    id: 'dia-da-mulher-2027', nome: 'Dia da Mulher 2027', curto: 'O Dia da Mulher', ativa: false,
    vendaDe: '2027-02-11T00:00:00-03:00', vendaAte: '2027-02-28T23:59:59-03:00',
    quando: 'de 1 a 8 de março de 2027 (segunda, 8/3)',
    gancho: 'Um presente, um cuidado, um mimo: o Dia da Mulher vende pra salão, loja, doceria e floricultura. A Maia monta contigo a campanha, pronta pra começar no dia 1/3.',
    porque: 'É uma data curta: quem avisa na semana certa leva a venda.',
    ideias: ['Salão e estética: vale-presente de um cuidado', 'Loja: presente pronto até um valor', 'Doceria e floricultura: encomenda com entrega no dia 8'],
    calendario: [
      { de: '2027-02-22', ate: '2027-02-26', titulo: 'Montar com a Maia', oque: 'A oferta, a lista, as mensagens e a arte.' },
      { de: '2027-03-01', titulo: 'Post de abertura', oque: 'O primeiro post e o status do WhatsApp.' },
      { de: '2027-03-01', ate: '2027-03-03', titulo: 'Aviso pra tua lista', oque: 'Até 40 pessoas por dia.' },
      { de: '2027-03-05', titulo: 'Última chamada', oque: 'Só com prazo verdadeiro.' },
      { de: '2027-03-10', titulo: 'O resultado', oque: 'Quanto vendeu e o que repetir.' },
    ],
    exemplo: { negocio: 'Salão Exemplo', ramo: 'salão', cor: '#9d174d', oferta: 'Vale-presente de escova e hidratação pra dar no Dia da Mulher, entregue num cartão, até 8/3.', conta: 'Sem desconto: o vale traz cliente nova pela mão de quem já é cliente.', titulo: 'Um cuidado de presente', apoio: 'Vale-presente de escova e hidratação, num cartão', chamada: 'Até 8/3 · pede pelo WhatsApp', aviso: 'Oi, Carla, tudo bem? Aqui é a Rosa, do Salão Exemplo. Pro Dia da Mulher eu fiz um vale-presente de escova e hidratação, entregue num cartão bonito. Quer que eu separe um pra alguém especial? Se preferir não receber esse tipo de aviso, é só me dizer.', lembrete: 'Oi, Carla, só pra não passar: ainda dá tempo de separar o vale-presente do Dia da Mulher.', ultima: 'Oi, Carla, o Dia da Mulher é segunda. Consigo deixar o teu vale pronto até sábado. Separo?' },
    contexto_ia: `A DATA DESTA CAMPANHA: DIA INTERNACIONAL DA MULHER 2027 (segunda 8/3)
- Data curta: campanha de 1 a 7/3. Cuidado com o tom: nada de clichê nem de estereótipo. Presente, cuidado, homenagem verdadeira.`,
  },
  {
    id: 'consumidor-2027', nome: 'Dia do Consumidor 2027', curto: 'O Dia do Consumidor', ativa: false,
    vendaDe: '2027-02-20T00:00:00-03:00', vendaAte: '2027-03-07T23:59:59-03:00',
    quando: 'de 10 a 15 de março de 2027 (segunda, 15/3)',
    gancho: 'A "Black Friday do primeiro semestre". A Maia monta contigo uma condição só pra quem já é cliente, pronta pra começar no dia 10/3.',
    porque: 'O cliente já espera uma condição nessa semana. É a hora de agradecer quem compra de ti.',
    ideias: ['Qualquer ramo: condição só pra quem já é cliente, por um dia ou uma semana', 'Serviço: o retorno ou a revisão com algo a mais'],
    calendario: [
      { de: '2027-03-03', ate: '2027-03-05', titulo: 'Montar com a Maia', oque: 'A oferta, a lista, as mensagens e a arte.' },
      { de: '2027-03-10', titulo: 'Aviso pra tua lista', oque: 'Até 40 pessoas por dia.' },
      { de: '2027-03-12', titulo: 'Lembrete', oque: 'Uma vez só.' },
      { de: '2027-03-15', titulo: 'O dia', oque: 'Última chamada e post do dia.' },
      { de: '2027-03-17', titulo: 'O resultado', oque: 'Quanto vendeu e o que repetir na Páscoa.' },
    ],
    exemplo: { negocio: 'Ótica Exemplo', ramo: 'ótica', cor: '#0f766e', oferta: 'Na semana do consumidor, quem já é cliente faz a limpeza e o ajuste do óculos de graça e leva a segunda armação pela metade, até 15/3.', conta: 'A segunda armação pela metade ainda deixa margem; o ajuste grátis traz o cliente pra loja.', titulo: 'Semana do cliente', apoio: 'Ajuste do óculos de graça e a 2ª armação pela metade', chamada: 'Até 15/3 · só pra clientes', aviso: 'Oi, Carla, tudo bem? Aqui é a Rosa, da Ótica Exemplo. Nesta semana do consumidor quem já é cliente faz o ajuste e a limpeza do óculos de graça, e a segunda armação sai pela metade. Quer marcar um horário? Se preferir não receber esse tipo de aviso, é só me dizer.', lembrete: 'Oi, Carla, só pra não passar: o ajuste de graça vale até segunda, 15/3.', ultima: 'Oi, Carla, hoje é o último dia da semana do cliente. Te espero?' },
    contexto_ia: `A DATA DESTA CAMPANHA: DIA DO CONSUMIDOR 2027 (segunda 15/3)
- Campanha curta, de 10 a 15/3. Agradecer quem já é cliente. Desconto só se a margem aguentar.`,
  },
  {
    id: 'pascoa-2027', nome: 'Páscoa 2027', curto: 'A Páscoa', ativa: false,
    vendaDe: '2027-02-20T00:00:00-03:00', vendaAte: '2027-03-14T23:59:59-03:00',
    quando: 'de 8 a 28 de março de 2027 (domingo de Páscoa, 28/3)',
    gancho: 'Chocolate, presente e almoço de domingo: a Páscoa vende pra muito ramo. A Maia monta contigo a campanha, pronta pra começar no dia 8/3.',
    porque: 'A compra da Páscoa é planejada: quem avisa antes pega a encomenda e o presente.',
    ideias: ['Doceria e padaria: ovo e colomba por encomenda', 'Loja: presente de Páscoa até um valor', 'Restaurante: almoço de domingo por encomenda'],
    calendario: [
      { de: '2027-03-03', ate: '2027-03-05', titulo: 'Montar com a Maia', oque: 'A oferta, a lista, as mensagens e a arte.' },
      { de: '2027-03-08', titulo: 'Post de abertura', oque: 'O primeiro post e o status do WhatsApp.' },
      { de: '2027-03-09', ate: '2027-03-12', titulo: 'Aviso pra tua lista', oque: 'Até 40 pessoas por dia.' },
      { de: '2027-03-17', titulo: 'Lembrete', oque: 'Uma vez só.' },
      { de: '2027-03-23', titulo: 'Última chamada das encomendas', oque: 'Só com prazo verdadeiro.' },
      { de: '2027-03-30', titulo: 'O resultado', oque: 'Quanto vendeu e o que repetir no Dia das Mães.' },
    ],
    exemplo: { negocio: 'Doceria Exemplo', ramo: 'doceria', cor: '#7c2d12', oferta: 'Ovos de Páscoa por encomenda, feitos na semana, e quem já é cliente escolhe o recheio primeiro, até 23/3.', conta: 'Encomenda paga na hora de pedir: produz só o que vendeu.', titulo: 'Ovo de Páscoa por encomenda', apoio: 'Feito na semana, com o recheio que tu escolher', chamada: 'Encomendas até 23/3', aviso: 'Oi, Carla, tudo bem? Aqui é a Rosa, da Doceria Exemplo. Abri as encomendas de Páscoa e quem já é cliente escolhe primeiro o recheio. Quer que eu te mande as opções? Se preferir não receber esse tipo de aviso, é só me dizer.', lembrete: 'Oi, Carla, só pra não passar: as encomendas de Páscoa estão abertas até 23/3.', ultima: 'Oi, Carla, amanhã fecho as encomendas de Páscoa. Separo o teu?' },
    contexto_ia: `A DATA DESTA CAMPANHA: PÁSCOA 2027 (domingo 28/3; sexta-feira santa 26/3)
- Compra planejada: encomenda com prazo real de produção. Campanha de 8/3 a 25/3.`,
  },
]

export const datConfig = {
  marca: 'Datas que vendem',
  preco: 90,                 // R$ 90 por data, no Pix ou em até 12x no cartão
  prefixo: 'DAT-',
  // endereço público das páginas (obrigado, área do aluno, volta do Asaas)
  urlSite: (process.env.DAT_URL_SITE || process.env.CDV_URL_SITE || 'https://www.carreiranodigital.com').replace(/\/$/, ''),
  // IA da área do aluno: limite de mensagens por aluno, por data comprada (aviso educado a partir do "aviso")
  limiteMensagens: 120,
  avisoMensagens: 100,
  modelo: process.env.DAT_MODELO || 'claude-opus-5-5',
  // ferramenta de fila: no máximo 40 contatos por dia (o WhatsApp bloqueia número que manda demais de uma vez)
  ondaPorDia: 40,
  // UPSELL (13/12, Guto): quem paga o Natal vê, na página de obrigado e só nela, a liquidação de janeiro por R$ 60 (sozinha custa R$ 90).
  // "Só nesta tela" é verdade: o R$ 60 só é aceito pelo /api/datas/upsell, uma vez por pedido do Natal, enquanto a pessoa não recusar e
  // até janelaMin minutos depois de ver o bloco. Quem recusar (ou viu e não comprou) recebe em emailDia um e-mail com janeiro a R$ 90.
  upsell: { de: 'natal-2026', para: 'liquidacao-janeiro-2027', preco: 60, janelaMin: 120, emailDia: '2026-12-23', prontaAte: '26/12' },
  // a campanha pronta (14/12): quantas vezes a pessoa pode gerar de novo com outras respostas, por data comprada (custo da IA)
  geracoesMax: 4,
}

// a data à venda agora (ou null se nenhuma: a página mostra "a próxima data abre em breve")
// Mais de uma pode estar à venda ao mesmo tempo (ex.: de 5 a 17/1, a liquidação e a volta às aulas): a página mostra a primeira
// e oferece as outras (/datas?data=ID). O pedido só aceita uma data que esteja à venda.
export const datasAVenda = (agora = Date.now()) => DATAS.filter(d => d.ativa && !!d.pronta && Date.parse(d.vendaDe) <= agora && agora <= Date.parse(d.vendaAte))
export function dataAVenda(id?: unknown, agora = Date.now()): DataComercial | null {
  const lista = datasAVenda(agora)
  return (id ? lista.find(d => d.id === String(id)) : null) || lista[0] || null
}
// a próxima a abrir (pra página dizer quando abre, se nenhuma estiver à venda)
export const proximaData = (agora = Date.now()) => DATAS.filter(d => d.ativa && !!d.pronta && Date.parse(d.vendaDe) > agora).sort((a, b) => Date.parse(a.vendaDe) - Date.parse(b.vendaDe))[0] || null
export const dataPorId = (id: unknown) => DATAS.find(d => d.id === String(id || '')) || null
// o que a página e a área do aluno recebem de uma data (sem as instruções da IA)
export const dataPublica = (d: DataComercial) => { const { contexto_ia: _c, ...resto } = d; return resto }

export const linkAcesso = (token: string) => `${datConfig.urlSite}/datas/app.html?t=${encodeURIComponent(token)}`
export const linkObrigado = (codigo: string) => `${datConfig.urlSite}/datas/obrigado.html?c=${encodeURIComponent(codigo)}`
export const reais = (v: number) => 'R$ ' + (+v || 0).toFixed(2).replace('.', ',')
export const limpaCodigo = (s: unknown) => String(s || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 30)
export const limpaToken = (s: unknown) => String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80)
