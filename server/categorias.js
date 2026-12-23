/* Categorias que todo casal recebe. "termos" são raízes sem acento usadas para reconhecer o gasto. */
const CATEGORIAS = [
  ['moradia', 'Moradia', 'casa', 'despesa', 1, 'aluguel condominio financiamento da casa|prestacao da casa|iptu|reforma|material de construcao|rent|mortgage'],
  ['contas_casa', 'Contas da casa', 'luz', 'despesa', 1, 'luz|energia|agua|gas de cozinha|botijao|internet|telefone|celular|conta de gas|wifi|saneamento'],
  ['mercado', 'Mercado', 'mercado', 'despesa', 1, 'mercado|supermercado|feira|hortifruti|acougue|padaria|sacolao|atacadao|atacado|assai|carrefour|walmart|costco|publix|target|aldi|compras do mes'],
  ['restaurante', 'Restaurante e delivery', 'restaurante', 'despesa', 0, 'restaurante|lanche|lanchonete|pizza|pizzaria|ifood|delivery|almoco|jantar|janta|cafe|cafeteria|hamburguer|sushi|churrascaria|sorvete|acai|bar|cerveja|mcdonalds|burger king|starbucks|uber eats|doordash|rodizio|padoca|marmita|pastel'],
  ['transporte', 'Transporte', 'carro', 'despesa', 1, 'gasolina|combustivel|etanol|alcool|diesel|abasteci|posto|uber|99|taxi|onibus|metro|estacionamento|pedagio|oficina|mecanico|pneu|ipva|seguro do carro|troca de oleo|lavagem|passagem de onibus|moto|parcela do carro|prestacao do carro|gas station|toll'],
  ['saude', 'Saúde', 'saude', 'despesa', 1, 'farmacia|remedio|medico|consulta|dentista|exame|plano de saude|hospital|psicologo|terapia|vacina|oculos|academia|suplemento|drogaria'],
  ['filhos', 'Filhos', 'filhos', 'despesa', 1, 'fralda|fraldas|bebe|creche|baba|brinquedo|pediatra|leite em po|escolinha|filho|filha|mesada'],
  ['educacao', 'Educação', 'educacao', 'despesa', 1, 'escola|faculdade|curso|livro|livros|material escolar|mensalidade escolar|ingles|matricula'],
  ['lazer', 'Lazer e viagem', 'lazer', 'despesa', 0, 'cinema|passeio|viagem|hotel|airbnb|passagem aerea|parque|show|teatro|festa|ingresso|praia|jogo|clube|pousada'],
  ['compras', 'Roupas e compras', 'compras', 'despesa', 0, 'roupa|roupas|sapato|tenis|shopping|shopee|shein|mercado livre|amazon|loja|movel|moveis|eletrodomestico|tv|televisao|geladeira|sofa|notebook|celular novo|perfume|presente|presentes|magalu'],
  ['assinaturas', 'Assinaturas', 'assinatura', 'despesa', 0, 'netflix|spotify|youtube premium|disney|hbo|max|prime video|globoplay|assinatura|icloud|google one|apple music|paramount'],
  ['beleza', 'Cuidados pessoais', 'beleza', 'despesa', 0, 'salao|cabelo|cabeleireiro|barbeiro|barbearia|unha|manicure|maquiagem|estetica|depilacao|cosmetico|corte de cabelo'],
  ['pets', 'Pets', 'pets', 'despesa', 1, 'racao|petshop|pet shop|pet|veterinario|cachorro|gato|banho e tosa'],
  ['doacoes', 'Dízimo e doações', 'doacao', 'despesa', 1, 'dizimo|oferta|doacao|igreja|primicia|missoes|esmola'],
  ['dividas', 'Dívidas e juros', 'divida', 'despesa', 1, 'emprestimo|divida|juros|cheque especial|acordo|renegociacao|tarifa|anuidade|multa|rotativo'],
  ['patrimonio', 'Patrimônio', 'patrimonio', 'despesa', 1, 'consorcio|investimento|poupanca|previdencia|tesouro|aplicacao|parcela do consorcio'],
  ['outros', 'Outros', 'outros', 'despesa', 0, ''],
  ['salario', 'Salário', 'salario', 'receita', 0, 'salario|pagamento da empresa|adiantamento|decimo terceiro|13|ferias|contracheque|paycheck|holerite|pro labore|prolabore'],
  ['extra', 'Renda extra', 'extra', 'receita', 0, 'freela|bico|extra|comissao|venda|vendi|hora extra|gorjeta|aluguel recebido|cliente|servico|tips'],
  ['outras_receitas', 'Outras entradas', 'entrada', 'receita', 0, 'reembolso|restituicao|presente recebido|cashback|devolucao'],
].map(([chave, nome, icone, tipo, essencial, termos]) => ({ chave, nome, icone, tipo, essencial, termos: termos ? termos.replace('aluguel condominio financiamento', 'aluguel|condominio|financiamento').split('|') : [] }));

const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const temTermo = (texto, termo) => new RegExp(`(^|[^a-z0-9])${termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(s|es)?($|[^a-z0-9])`).test(texto);

/* Acha a categoria pelo termo mais longo; o que o casal ensinou vale primeiro. */
function reconhecer(descricao, tipo = 'despesa', ctx = {}) {
  const t = semAcento(descricao);
  let melhor = null; let tam = 0;
  for (const a of ctx.aprendizado || []) if (a.termo.length > tam && temTermo(t, a.termo)) { melhor = { id: a.categoria_id }; tam = a.termo.length; }
  if (melhor) return melhor;
  for (const c of ctx.proprias || []) { const n = semAcento(c.nome); if (c.tipo === tipo && n.length > tam && temTermo(t, n)) { melhor = { id: c.id }; tam = n.length; } }
  for (const c of CATEGORIAS) if (c.tipo === tipo) for (const termo of c.termos) if (termo.length > tam && temTermo(t, termo)) { melhor = { chave: c.chave }; tam = termo.length; }
  return melhor;
}
module.exports = { CATEGORIAS, semAcento, reconhecer, temTermo };
