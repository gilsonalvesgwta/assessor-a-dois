/* Dúvidas sobre o que o assessor faz, com o passo a passo. As mesmas respostas valem no WhatsApp, no painel (Ajuda) e para a IA. */
const { semAcento } = require('./categorias');
const site = () => (process.env.PUBLIC_URL || '').replace(/\/$/, '').replace(/^https?:\/\//, '');
const navegador = () => `*No celular*
1. Toque no link que eu mando aqui na conversa.
2. Se o celular perguntar com o que abrir, escolha *Chrome* ou *Safari*.
3. O painel abre já na sua conta. Não precisa de senha.

*No computador*
1. Abra o navegador (Chrome, Edge, Firefox ou Safari).
2. Clique na barra de endereço, no alto da tela, e digite *${site()}*
3. Aperte *Enter*.
4. Digite o seu WhatsApp com DDD, o mesmo desta conversa, e clique em *Receber código no WhatsApp*.
5. O código de 6 números chega aqui. Digite no computador e clique em *Entrar*.

*Para achar fácil depois*
• Android, no Chrome: toque nos três pontinhos e em *Adicionar à tela inicial*.
• iPhone, no Safari: toque em Compartilhar e em *Adicionar à Tela de Início*.

*Se não abrir:* o link vale 30 minutos e uma vez só. Mande *painel* que eu envio outro.`;
const T = [
  { id: 'relatorio', titulo: 'Posso mandar investimentos, faturas e resumos para montar o relatório?', todas: [/\b(fatura|faturas|extrato|extratos|resumo de contas?|resumos)\b/, /\b(investid\w*|investiment\w*|relatorio|alimentar|plataforma)\b/], texto: () => `*Sim.* Tudo o que você mandar aqui entra no relatório do painel. Faça assim:

1. *Quanto tem guardado ou investido:* escreva _tenho 15 mil investidos no Nubank_ e _saldo do Itaú 2300_, ou mande a foto da tela. Aparece em *Relatório › O que vocês têm*. Não soma na renda do mês.
2. *Fatura do cartão:* mande o PDF ou a foto. Eu mostro o que achei e só anoto depois do seu *sim*.
3. *Extrato ou resumo de contas:* do mesmo jeito. Eu anoto só os gastos. O dinheiro que entrou fica de fora, porque pode ser resgate ou transferência.
4. *Renda:* me diga você: _salário 4200 todo dia 5_.

Se mandar o extrato e a fatura do mesmo mês, eu não repito a compra que já estiver anotada com a mesma data e o mesmo valor.

Para ver o resultado, mande *painel* ou *planilha*.` },
  { id: 'agenda', titulo: 'Como uso a agenda e os lembretes?', todas: [/\b(agenda\w*|compromissos?|consulta|reuniao)\b/], texto: () => `Escreva o que é, o dia e a hora: _consulta no pediatra dia 5 às 14h_. Eu marco e pergunto com quanto tempo antes quer o lembrete.\n\n• *Só meu ou da família:* o que é da família aparece para os dois, e o lembrete vai para os dois. O que é só seu, só você vê.\n• Ver: *agenda*, _agenda de amanhã_, _agenda da semana_\n• Mudar: _remarca a consulta para sexta às 10h_\n• Tirar: _cancela a consulta_\n• Lembrete: _1 dia antes_, _2 horas antes_, _1 dia e 1 hora antes_\n\nNo painel, abra *Agenda*. Compromisso que se repete toda semana ainda não existe: marque um de cada vez.` },
  { id: 'pdf', titulo: 'Como recebo o relatório em PDF?', todas: [/\b(relatorio|pdf)\b/, /\b(receb\w*|baix\w*|mand\w*|gera\w*|quero|imprimir)\b/, /\b(relatorio)\b/], texto: () => 'Mande *pdf* e eu envio o arquivo aqui na conversa. Ele traz quanto entrou e quanto saiu, a porcentagem de cada pessoa nas entradas e nos gastos, e todos os gastos um por um, com quem fez.\n\n• Outro mês: _pdf de novembro_\n• Só de uma pessoa: _pdf dos meus gastos_ ou _pdf da minha esposa_\n\nGasto particular aparece só com o valor. No painel: *Relatório › Baixar PDF*.' },
  { id: 'pessoa', titulo: 'Como vejo só os gastos de uma pessoa, ou um por um?', todas: [/\b(gastos?|despesas?)\b/, /\b(cada (um|pessoa)|so (os )?meus|separad\w+|um por um|detalh\w+|individual)\b/], texto: () => '• Só os seus: _meus gastos_\n• Só da outra pessoa: _gastos da minha esposa_, ou o nome dela\n• Dos dois: _nossos gastos_\n• Uma categoria aberta: _detalhe outros_\n• Tudo, um por um: *lista tudo*\n\nA resposta sempre diz de quem são os gastos. Se algo caiu em Outros, me ensine: _aldemir é mercado_.' },
  { id: 'dolar', titulo: 'Gasto em dólar: você separa o valor em dólar, a cotação e o valor em reais?', todas: [/\b(dolar|dolares|euro|euros|cotacao|moeda estrangeira|outra moeda|us\$)/], texto: () => `*Sim, eu distingo os dois.* Do extrato ou da fatura eu guardo:
• o valor em dólar (US$ 40)
• a cotação que o seu cartão usou (R$ 5,60)
• o valor cobrado em reais (R$ 224), que é o que conta no mês

*Como fazer*
1. Mande o PDF ou a foto do extrato. Confira a lista que eu mostro e responda *sim*.
2. Ou escreva na hora: _uber 40 dólares, cotação 5,60_ ou _uber 40 dólares, deu 224 reais_.
3. Se você não disser a cotação, eu uso a do Banco Central do dia e aviso. O valor do cartão costuma ser um pouco maior; para corrigir, diga _era 224_.

O IOF, quando vem em linha separada, vira um gasto à parte. Para ver o total em dólar, pergunte: _quanto gastei em dólar?_` },
  { id: 'painel', titulo: 'Como abro o painel no celular ou no computador?', todas: [/\b(painel|sistema|navegador|site|acess\w+|login)\b/], texto: () => `No painel você confere tudo, vê os gráficos, edita e apaga. Mande *painel* aqui e eu envio o seu link.\n\n${navegador()}` },
  { id: 'entradas', titulo: 'Por que o dinheiro do extrato não soma na renda?', todas: [/\b(entrada|entradas|renda|rendas|salario|receita)\b/, /\b(extrato|soma\w*|conta|como|cadastr\w+|colocar|anot\w+|informar|duplicad\w+|errad\w+)\b/], texto: () => `Porque nem todo dinheiro que cai na conta é renda: pode ser resgate de investimento, transferência ou devolução. *A renda é só o que você me diz.*

*Como informar*
• Todo mês: _salário 4200 todo dia 5_
• Uma vez só: _recebi 300 de comissão_
• Mudou o valor: _salário agora é 4500_

*Como conferir:* mande *entradas* e eu listo uma por uma. No painel, abra *Entradas*: dá para editar, apagar ou tirar da conta o que não for renda.` },
  { id: 'corrigir', titulo: 'Como corrijo ou apago algo?', todas: [/\b(corrig\w+|corrij\w+|edit\w+|alter\w+|mudar|apag\w+|exclu\w+|errad\w+|errei)\b/], texto: () => `• O último: _era 115_, _foi ontem_, _apaga_\n• Outro: _o mercado foi 95_, _soma 15 no uber_, _apaga o uber_\n• Escolher de uma lista: *editar*\n• Voltar atrás: *desfazer*\n\nNo painel, toque no lápis ao lado do lançamento.` },
  { id: 'arquivos', titulo: 'Posso mandar foto, áudio, PDF, extrato ou fatura?', todas: [/\b(foto|audio|pdf|cupom|nota|extrato|fatura|arquivo|comprovante|boleto|print)\b/], texto: () => `*Sim.*\n• *Áudio:* conte vários gastos de uma vez. Eu separo.\n• *Cupom ou comprovante:* mande a foto e eu anoto o total.\n• *Boleto:* eu guardo o valor e o vencimento e aviso antes.\n• *Extrato ou fatura:* mande o PDF, a foto ou o arquivo OFX ou CSV. Eu mostro a lista e só anoto depois do seu *sim*. Do extrato entram só os gastos.` },
  { id: 'saldos', titulo: 'Como informo quanto tenho na conta e investido?', todas: [/\b(investid\w*|investiment\w*|saldos?|poupanca|patrimonio|guardado|em conta|na conta)\b/, /\b(como|consegu\w*|pode|posso|mandar|informar|colocar|registr\w+|cadastr\w+|da para|da pra)\b/], texto: () => `Escreva _tenho 15 mil investidos no Nubank_ ou _saldo do Itaú 2300_, ou mande a foto da tela do banco.\n\nFica em *Relatório › O que vocês têm*, com a data. Não soma na renda. Para atualizar, mande o valor novo. Para ver, mande *patrimônio*.\n\nEu não recomendo onde investir.` },
  { id: 'cartoes', titulo: 'Como funcionam os cartões e as faturas?', todas: [/\b(cartao|cartoes|faturas?)\b/, /\b(como|cadastr\w+|funciona\w*|fecha\w*|limite|soma|duas vezes|pag\w+)\b/], texto: () => 'Cadastre uma vez: _cartão Nubank fecha dia 3 vence dia 10 limite 5000_. Depois diga o cartão ao anotar: _mercado 85 no Nubank_.\n\n• *fatura*: quanto está, quando fecha e o limite livre\n• _paguei a fatura do Nubank_: dá baixa\n\nA compra conta no mês em que foi feita. Por isso, pagar a fatura *não soma de novo*. No painel, abra *Cartões*.' },
  { id: 'planejar', titulo: 'Como sei se uma compra cabe no mês?', todas: [/\b(cabe|simul\w+|proximos meses|projecao|planejar|prever|previsao)\b/], texto: () => 'Pergunte antes de comprar: _posso comprar uma geladeira de 3600 em 6x?_. Eu olho este mês e os próximos, com contas, parcelas e o que é para guardar.\n\nNo painel, *Planejar* mostra a conta aberta, os 12 meses à frente, a reserva e como dividir as despesas.' },
  { id: 'nosdois', titulo: 'O que é a área Nós dois?', todas: [/\b(nos dois|cartas?|encontro do mes|recados?)\b/, /\b(como|o que|onde|funciona|serve|guarda\w*|grava\w*|quem le|ve|ler)\b/], texto: () => 'É o espaço da conversa de vocês:\n\n• *Cartas*: mais de 100 perguntas para conversar. Mande *carta*. O que vocês respondem não é guardado.\n• *Encontro do mês*: celebrar, conversar, decidir e acompanhar.\n• *Recados*: _recado: obrigado por hoje_. Só quem escreveu e quem recebeu leem.\n• *Combinados*: valem quando os dois confirmam.' },
  { id: 'sino', titulo: 'O que é o sininho do painel?', todas: [/\b(sininho|sino|notificac(ao|oes))\b/, /\b(painel|aplicativo|app|sininho|sino|sistema|dentro)\b/], texto: () => 'É onde ficam os avisos dentro do painel, no alto da tela. Mostra quanto dá para gastar hoje, contas a vencer, limites, o dia da reunião e o que a outra pessoa anotou. O número mostra quantos você ainda não viu.\n\nO sininho funciona mesmo que você tenha parado os avisos no WhatsApp. Para abrir o painel, mande *painel*.' },
  { id: 'novidades', titulo: 'A outra pessoa fica sabendo quando eu anoto?', todas: [/\b(novidades?|fica sabendo|notifica\w*|avis\w+)\b/, /\b(par|esposa|marido|conjuge|ele|ela|outr[oa]|mulher)\b/], texto: () => 'Sim. Quando um anota um gasto ou uma entrada, o outro recebe um aviso no WhatsApp alguns minutos depois. O que vem seguido chega junto, numa mensagem só.\n\n• Se for só seu ou surpresa, diga *particular*: _presente 150 particular_. Não vira aviso.\n• Só uma vez por dia: *novidades uma vez por dia*\n• Não receber: *parar novidades*\n• Voltar: *voltar novidades*\n\nCada um escolhe por si, aqui ou em *Ajustes*, no painel.' },
  { id: 'contas', titulo: 'Como cadastro contas fixas e recebo avisos?', todas: [/\b(contas? fixas?|conta de|boletos?|vencimento|aluguel|avis\w+|lembr\w+)\b/], texto: () => `Escreva o nome, o valor e o dia: _luz 180 todo dia 15_. Eu aviso antes, no dia e se passar. Quando pagar, diga _paguei a luz_.\n\nO lembrete de anotar chega todo dia. Para mudar a hora: _lembrete diário às 21h_. Só uma vez por semana: *uma vez por semana*. Para parar os lembretes: *parar lembretes*. Para não receber nenhum aviso: *parar avisos*.\n\nQuem fica uma semana sem escrever passa a receber cada vez menos, e eu pergunto se quer continuar.` },
  { id: 'sonhos', titulo: 'Como crio um sonho ou mudo o valor dele?', todas: [/\b(sonhos?|metas?|juntar|guardar|viagem)\b/], texto: () => `• Criar: _juntar 5 mil para viajar até outubro_\n• Mudar o valor: _a viagem custa 6 mil_\n• Guardar: _guardei 200 para a viagem_\n\nEu divido o que falta pelos meses até a data. Exemplo: R$ 5.000 em 10 meses são R$ 500 por mês. No painel, abra *Sonhos*.` },
  { id: 'limites', titulo: 'Como defino um limite de gastos?', todas: [/\b(limites?|teto|orcamento)\b/], texto: () => 'Escreva _limite de restaurante 400_ para o mês ou _limite da semana 500_ para tudo o que varia. Eu aviso antes de estourar.' },
  { id: 'dupla', titulo: 'Como outra pessoa usa comigo?', todas: [/\b(esposa|marido|par|conjuge|filh[oa]|outra pessoa|convid\w+|duas pessoas|junto)\b/, /\b(como|posso|pode|consegu\w*|da para|da pra|convid\w+|adicion\w+|cadastr\w+)\b/], texto: () => 'Mande *convidar* e o número da pessoa. Eu confiro, explico tudo para ela e, quando aceitar, vocês usam a mesma conta, cada um no seu WhatsApp. São até duas pessoas.\n\nGasto só seu: _presente 150 particular_. O outro vê o valor, nunca o detalhe.' },
  { id: 'planilha', titulo: 'Como baixo a planilha?', todas: [/\b(planilha|excel)\b/], texto: () => 'Mande *planilha* e abra o link. O Excel sai com tudo o que foi anotado até aquele momento: entradas, gastos, contas, sonhos e saldos.' },
  { id: 'seguranca', titulo: 'É seguro? Você entra no meu banco?', todas: [/\b(segur\w+|senha|privacidade|sigilo|acessa meu banco|conecta\w*|banco)\b/, /\b(segur\w+|senha|privacidade|sigilo|conecta\w*|acess\w+|entra)\b/], texto: () => 'Eu não entro no seu banco, não peço senha e não movimento dinheiro. Só guardo o que você me manda. Fotos e áudios não ficam guardados. No painel, em *Ajustes*, dá para baixar tudo, e para apagar mande _apagar tudo_.' },
];
const PERGUNTA = /\?|^(como|onde|quando eu|o que e|pra que|para que|tem como|da pra|da para|posso|pode|consigo|consegue|voce|vc|sera que|e possivel|existe|preciso saber|me explica|me ensina|duvida|nao entendi|nao sei como)\b|\b(voce|vc|ce) (consegue|sabe|pode|vai conseguir|entende|aceita|le)\b|\b(tirar? uma duvida|tenho uma duvida|me explica|me ensina|como (eu )?(faco|funciona|coloco|cadastro|uso|abro|acesso|mando|vejo)|tem como|da pra|e possivel|consegue distinguir)\b/;
const CAPACIDADE = /\b(voce|vc|ce) (consegue|sabe|pode|vai conseguir|entende|aceita|le)\b|\bduvida\b|\b(como (eu )?(faco|coloco|cadastro|uso|mando|informo|corrijo|mudo|crio|defino|baixo|convido))\b|\b(posso|consigo|tem como|da pra|da para|e possivel) (eu )?(te )?(mandar|enviar|colocar|cadastrar|usar|informar|convidar|editar|corrigir|apagar|mudar|baixar)\b|\bse eu (te |lhe )?(mandar|enviar)\b/;
const AVISA_PAR = /\b(avis\w+|notific\w+|fica sabendo|recebe|ve)\b.*\b(quando|do que|o que|tudo que|cada vez que) eu (anot|gast|lanc|registr|coloc|receb|compr)\w*/;
/* Devolve a resposta pronta, ou null quando não é dúvida sobre o serviço */
function achar(texto) {
  const t = semAcento(texto).replace(/\s+/g, ' ').trim(); if (PERGUNTA.test(t) && /\b(sininho|sino)\b/.test(t)) return T.find((k) => k.id === 'sino').texto(); if (PERGUNTA.test(t) && AVISA_PAR.test(t) && !/\d/.test(t)) return T.find((k) => k.id === 'novidades').texto(); if (!PERGUNTA.test(t) || !CAPACIDADE.test(t)) return null;
  const x = T.find((k) => k.id !== 'painel' && k.todas.every((re) => re.test(t))); return x ? x.texto() : null;
}
const lista = () => T.map((k) => ({ id: k.id, titulo: k.titulo, texto: k.texto() }));
const manual = () => T.map((k) => `## ${k.titulo}\n${k.texto()}`).join('\n').replace(/\*/g, '').slice(0, 12000);

/* Qualquer jeito de pedir o painel. passo=true quando a pessoa não sabe como abrir */
function pedePainel(texto) {
  const t = semAcento(texto).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(); if (/\d/.test(t) || t.split(' ').length > 26 || /\b(convite|planilha|excel|apag\w+|zer\w+|aula|pix|boleto|cartao|banco|gastei|paguei)\b/.test(t)) return null;
  const coisa = /\b(painel|sistema|plataforma|dashboard|site|aplicativo|app|navegador|login|link|minha conta|meus graficos|os graficos)\b/.test(t); const verbo = /\b(acess\w*|entr(ar|o|a)|abr(ir|e|o|iu)|ver|vejo|visualizar|link|mand\w*|envi\w*|quero|queria|cade|onde|como|login|logar|usar|passa|perdi|expirou|venceu|funciona)\b/.test(t);
  const so = /^(painel|link|login|acesso|acessar|entrar|site|sistema|plataforma|dashboard|app|aplicativo|navegador)$/.test(t); if (!so && !(coisa && verbo) && !/\b(quero|como|preciso|link (de|do|para)) (o )?(acess(ar|o)|entrar)\b/.test(t)) return null;
  if (/^como (funciona|usar|uso)\b/.test(t) && !/\b(painel|navegador|site)\b/.test(t)) return null;
  return { passo: /\b(como|navegador|chrome|safari|computador|pc|notebook|passo|nao (consigo|consegui|abre|abriu|entra|entrou|sei|funciona|funcionou)|dificuldade|ajuda|explica|ensina|internet)\b/.test(t) };
}
const textoPainel = (link, passo) => `🖥️ *Seu painel*\n${link}\n\nToque para abrir: já entra na sua conta. O link vale 30 minutos e uma vez só, e é só seu, não encaminhe.\n\nLá você confere tudo, vê os gráficos, edita e apaga.${passo ? `\n\n${navegador()}` : `\n\nNo computador, digite *${site()}* no navegador. Se tiver dificuldade, mande *como acessar o painel*.`}`;
module.exports = { achar, lista, manual, pedePainel, textoPainel };
