/* Categorias que todo casal recebe. "termos" são raízes sem acento usadas para reconhecer o gasto. */
const CATEGORIAS = [
  ['moradia', 'Moradia', 'casa', 'despesa', 1, 'aluguel condominio financiamento da casa|prestacao da casa|iptu|reforma|material de construcao|rent|mortgage'],
  ['contas_casa', 'Contas da casa', 'luz', 'despesa', 1, 'luz|energia|agua|gas de cozinha|botijao|internet|telefone|celular|conta de gas|wifi|saneamento|copel|sanepar|enel|cemig|sabesp|copasa|celesc|casan'],
  ['mercado', 'Mercado', 'mercado', 'despesa', 1, 'mercado|supermercado|feira|hortifruti|acougue|padaria|sacolao|atacadao|atacado|assai|carrefour|walmart|costco|publix|target|aldi|compras do mes|pao|carne|churrasco|fruta|frutas|verdura|legumes|bebida|bebidas|produto de limpeza|mercearia|panificadora|confeitaria|emporio|casa de carnes|frigorifico|condor|muffato|angeloni|zaffari|festval|pao de acucar|sams club|trader joes|food lion|harris teeter|kroger|whole foods'],
  ['restaurante', 'Restaurante e delivery', 'restaurante', 'despesa', 0, 'restaurante|lanche|lanchonete|pizza|pizzaria|ifood|delivery|almoco|jantar|janta|cafe|cafeteria|hamburguer|sushi|churrascaria|sorvete|acai|bar|cerveja|mcdonalds|burger king|starbucks|uber eats|doordash|rodizio|padoca|marmita|pastel|mc donalds|habibs|subway|outback|esfiharia|hamburgueria|choperia|sorveteria|doceria|chick fil a|wendys'],
  ['transporte', 'Transporte', 'carro', 'despesa', 1, 'gasolina|combustivel|etanol|alcool|diesel|abasteci|posto|uber|99|taxi|onibus|metro|estacionamento|pedagio|oficina|mecanico|pneu|ipva|seguro do carro|troca de oleo|lavagem|passagem de onibus|moto|parcela do carro|prestacao do carro|gas station|toll|auto posto|ipiranga|petrobras|sem parar|veloe|conectcar|estapar|autopecas|auto pecas|borracharia'],
  ['saude', 'Saúde', 'saude', 'despesa', 1, 'farmacia|remedio|medico|consulta|dentista|exame|plano de saude|hospital|psicologo|terapia|vacina|oculos|academia|suplemento|drogaria|drogasil|droga raia|pague menos|panvel|nissei|laboratorio|clinica|odonto|smart fit|smartfit|walgreens|unimed'],
  ['filhos', 'Filhos', 'filhos', 'despesa', 1, 'fralda|fraldas|bebe|creche|baba|brinquedo|pediatra|leite em po|escolinha|filho|filha|mesada'],
  ['educacao', 'Educação', 'educacao', 'despesa', 1, 'escola|faculdade|curso|livro|livros|material escolar|mensalidade escolar|ingles|matricula'],
  ['lazer', 'Lazer e viagem', 'lazer', 'despesa', 0, 'cinema|passeio|viagem|hotel|airbnb|passagem aerea|parque|show|teatro|festa|ingresso|praia|jogo|clube|pousada'],
  ['compras', 'Roupas e compras', 'compras', 'despesa', 0, 'roupa|roupas|sapato|tenis|shopping|shopee|shein|mercado livre|amazon|loja|movel|moveis|eletrodomestico|tv|televisao|geladeira|sofa|notebook|celular novo|perfume|magalu|renner|riachuelo|havan|americanas|casas bahia|leroy merlin|aliexpress|mercadolivre|marketplace|zara|centauro|decathlon|kalunga|pernambucanas|temu'],
  ['assinaturas', 'Assinaturas', 'assinatura', 'despesa', 0, 'netflix|spotify|youtube premium|disney|hbo|max|prime video|globoplay|assinatura|icloud|google one|apple music|paramount|openai|chatgpt|canva|amazon prime'],
  ['beleza', 'Cuidados pessoais', 'beleza', 'despesa', 0, 'salao|cabelo|cabeleireiro|barbeiro|barbearia|unha|manicure|maquiagem|estetica|depilacao|cosmetico|corte de cabelo'],
  ['pets', 'Pets', 'pets', 'despesa', 1, 'racao|petshop|pet shop|pet|veterinario|cachorro|gato|banho e tosa|clinica veterinaria|veterinaria'],
  ['doacoes', 'Dízimo e ofertas', 'doacao', 'despesa', 1, 'dizimo|oferta|doacao|igreja|primicia|missoes|esmola'],
  ['dividas', 'Dívidas e parcelas', 'divida', 'despesa', 1, 'emprestimo|divida|juros|cheque especial|acordo|renegociacao|tarifa|anuidade|multa|rotativo'],
  ['patrimonio', 'Patrimônio', 'patrimonio', 'despesa', 1, 'consorcio|investimento|poupanca|previdencia|tesouro|aplicacao|parcela do consorcio'],
  ['presentes', 'Presentes', 'presente', 'despesa', 0, 'presente|presentes|lembrancinha|aniversario'],
  ['outros', 'Outros', 'outros', 'despesa', 0, ''],
  ['salario', 'Salário', 'salario', 'receita', 0, 'salario|pagamento da empresa|adiantamento|decimo terceiro|13|ferias|contracheque|paycheck|holerite|pro labore|prolabore'],
  ['extra', 'Renda extra', 'extra', 'receita', 0, 'freela|bico|extra|comissao|venda|vendi|hora extra|gorjeta|aluguel recebido|cliente|servico|tips'],
  ['outras_receitas', 'Outras entradas', 'entrada', 'receita', 0, 'reembolso|restituicao|presente recebido|cashback|devolucao'],
].map(([chave, nome, icone, tipo, essencial, termos]) => ({ variavel: tipo === 'despesa' && !['moradia', 'contas_casa', 'educacao', 'assinaturas', 'doacoes', 'dividas', 'patrimonio'].includes(chave) ? 1 : 0, chave, nome, icone, tipo, essencial, termos: termos ? termos.replace('aluguel condominio financiamento', 'aluguel|condominio|financiamento').split('|') : [] }));

const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const temTermo = (texto, termo) => new RegExp(`(^|[^a-z0-9])${termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(s|es)?($|[^a-z0-9])`).test(texto);

/* Acha a categoria pelo termo mais longo; o que o casal ensinou vale primeiro. */
function reconhecer(descricao, tipo = 'despesa', ctx = {}) {
  const t = semAcento(descricao);
  let melhor = null; let tam = 0;
  for (const a of ctx.aprendizado || []) if (a.termo.length > tam && temTermo(t, a.termo)) { melhor = { id: a.categoria_id }; tam = a.termo.length; }
  if (melhor) return { ...melhor, chave: ((ctx.proprias || []).find((c) => c.id === melhor.id) || {}).chave, termo: (ctx.aprendizado.find((a) => a.categoria_id === melhor.id && a.termo.length === tam) || {}).termo };
  for (const c of ctx.proprias || []) { const n = semAcento(c.nome); if (c.tipo === tipo && n.length > tam && temTermo(t, n)) { melhor = { id: c.id, chave: c.chave, termo: n }; tam = n.length; } }
  for (const c of CATEGORIAS) if (c.tipo === tipo) for (const termo of c.termos) if (termo.length > tam && temTermo(t, termo)) { melhor = { chave: c.chave, termo }; tam = termo.length; }
  return melhor;
}
/* Transforma o que a pessoa falou no nome do gasto: "tenho uma conta em aberto referente à conta de água" vira "Água". */
const ACENTOS = { irmao: 'irmão', pao: 'pão', agua: 'água', farmacia: 'farmácia', remedio: 'remédio', onibus: 'ônibus', metro: 'metrô', condominio: 'condomínio', acougue: 'açougue', almoco: 'almoço', cafe: 'café', acai: 'açaí', salao: 'salão', racao: 'ração', veterinario: 'veterinário', dizimo: 'dízimo', doacao: 'doação', emprestimo: 'empréstimo', divida: 'dívida', consorcio: 'consórcio', poupanca: 'poupança', salario: 'salário', comissao: 'comissão', credito: 'crédito', medico: 'médico', 'plano de saude': 'plano de saúde', oculos: 'óculos', bebe: 'bebê', baba: 'babá', movel: 'móvel', moveis: 'móveis', sofa: 'sofá', tenis: 'tênis', televisao: 'televisão', eletrodomestico: 'eletrodoméstico', estetica: 'estética', 'troca de oleo': 'troca de óleo', pedagio: 'pedágio', gas: 'gás', 'gas de cozinha': 'gás de cozinha', botijao: 'botijão', ferias: 'férias', mecanico: 'mecânico', combustivel: 'combustível', alcool: 'álcool', missoes: 'missões', primicia: 'primícia', restituicao: 'restituição', servico: 'serviço', iptu: 'IPTU', ipva: 'IPVA', tv: 'TV', ifood: 'iFood', 'material de construcao': 'material de construção', aplicacao: 'aplicação', previdencia: 'previdência', ingles: 'inglês', matricula: 'matrícula', cosmetico: 'cosmético', hbo: 'HBO' };
const VAZIAS = new Set(('a o as os um uma uns umas de do da dos das no na nos nas em com e ou para pra pro por pelo pela ao aos que se ja ainda so tambem entao ai la aqui ali agora hoje ontem isso isto esse essa este esta aquele aquela meu minha meus minhas nosso nossa nossos nossas seu sua eu voce vc ele ela nos gente ' +
  'fui foi era eram sao ser estou to tou esta ta estao tenho tem temos tinha tive teve ter vou vai vamos ir fiz fez fazer feito quero queria queremos preciso precisa precisamos devo deve devemos falta faltou faltam acabei acho sabe olha bom boa oi ola entao tipo assim aberto aberta abertas pendente atrasada atrasado vencida vencido vence vencer vencimento veio bota botar poe emprestei emprestou dei demos deixei levei levamos passei passamos peguei pegamos mandei fizemos esqueci acabou estava esposa marido referente relativo relativa sobre valor total reais real conto contos pila pilas dolares ' +
  'conta contas boleto fatura compra compras gasto gastos despesa despesas pagar paga pago pagou paguei pagamos pagou comprar comprei compramos comprou gastar gastei gastamos gastou custou deu saiu ficou chegou veio recebi recebemos receber recebo entrou entrada caiu ganhei coloquei anota anotar anote lanca lancar registra registrar coloca adiciona mais menos quase cerca uns mil mes dia semana amanha').split(' '));
const VERBOS = /\b(fui|foi|tenho|temos|tinha|preciso|devo|devemos|comprei|compramos|comprou|gastei|gastamos|gastou|paguei|pagamos|pagou|pagar|veio|chegou|faltou|falta|bota|botar|poe|coloca|anota|lanca|emprestei|emprestou|dei|demos|deixei|levei|levamos|passei|passamos|peguei|pegamos|mandei|fiz|fizemos|esqueci|acabou|acabei|deu|custou|ficou|saiu|recebi|receber|esta|estou|estava|referente|vence|venceu)\b/;
function nomeCurto(frase, termo = null) {
  const limpa = String(frase || '').replace(/r\$|us\$|\$/gi, ' ').replace(/[^\p{L}\p{N}&/'\s-]/gu, ' ').replace(/\s+/g, ' ').trim(); if (!limpa) return '';
  const palavras = limpa.split(' '); const uteis = palavras.filter((p) => !VAZIAS.has(semAcento(p)) && !/^[\d.,]+$/.test(p));
  const conversa = palavras.length > 4 || uteis.length > 3 || VERBOS.test(semAcento(limpa));
  let nome;
  if (!conversa) nome = limpa.replace(/^(?:(?:a|o|uma|um|minha|meu|nossa|nosso)\s+)?(?:conta|boleto|fatura|pagamento)s?\s+(?:de|da|do)\s+(?!casa\b)/i, '');
  else if (termo && temTermo(semAcento(limpa), termo)) nome = palavras.length > 1 && limpa.split(' ').find((p) => semAcento(p) === termo) || termo;
  else nome = uteis.slice(0, 3).join(' ');
  nome = nome.split(' ').map((p) => ACENTOS[semAcento(p)] || (p.length > 3 && p === p.toUpperCase() ? p.toLowerCase() : p)).join(' '); if (ACENTOS[semAcento(nome)]) nome = ACENTOS[semAcento(nome)];
  nome = nome.trim().slice(0, 40).trim(); return nome === 'iFood' ? nome : nome ? nome[0].toUpperCase() + nome.slice(1) : '';
}
module.exports = { nomeCurto, CATEGORIAS, semAcento, reconhecer, temTermo };
