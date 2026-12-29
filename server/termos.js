/* Documentos legais. O administrador edita em /admin; o que ele publica vira versão, com data e aceite registrado.
   Os textos abaixo são modelos de partida, escritos para o que este sistema faz. Precisam da revisão de um advogado antes de publicar. */
const { um, todos, rodar, transacao, cfg } = require('./db');
class Erro extends Error { constructor(m, status = 422) { super(m); this.status = status; } }

/* Campos que entram nos textos. Mudou aqui, muda em todos os documentos ainda não publicados */
const CAMPOS = {
  produto: ['Nome do produto', () => cfg('produto_nome')], empresa: ['Razão social', () => cfg('emp_razao')], cnpj: ['CNPJ', () => cfg('emp_cnpj')], endereco: ['Endereço completo', () => cfg('emp_endereco')], cidade: ['Cidade e estado', () => cfg('emp_cidade')],
  email: ['E-mail de atendimento', () => cfg('emp_email')], whatsapp: ['WhatsApp de atendimento', () => cfg('emp_whatsapp')], encarregado: ['Encarregado de dados (LGPD)', () => cfg('emp_encarregado')], encarregado_email: ['E-mail do encarregado', () => cfg('emp_encarregado_email') || cfg('emp_email')],
  hospedagem: ['Empresa e país da hospedagem', () => cfg('emp_hospedagem')], renovacao: ['Regra de renovação do plano', () => cfg('plano_renovacao')], site: ['Endereço do site', () => (process.env.PUBLIC_URL || 'http://localhost:3000')],
};
const DOCS = {
  termos: { titulo: 'Termos de uso', caminho: 'termos', resumo: 'O que o serviço faz, o que não faz e as regras de uso.' },
  privacidade: { titulo: 'Política de privacidade', caminho: 'privacidade', resumo: 'Que dados são guardados, para quê, por quanto tempo e os seus direitos.' },
  cancelamento: { titulo: 'Cancelamento e reembolso', caminho: 'cancelamento', resumo: 'Como desistir, cancelar e receber de volta.' },
  ia: { titulo: 'Uso de inteligência artificial', caminho: 'inteligencia-artificial', resumo: 'O que a inteligência artificial recebe e o que ela não faz.' },
};
const MODELOS = {
termos: `# Quem oferece o serviço
O {{produto}} é oferecido por {{empresa}}, CNPJ {{cnpj}}, com endereço em {{endereco}}, {{cidade}}. O atendimento é pelo e-mail {{email}} e pelo WhatsApp {{whatsapp}}.
Ao usar o serviço, você concorda com estes termos e com a Política de privacidade.

# O que é o {{produto}}
É um organizador financeiro para casais. Vocês contam os gastos e as entradas pelo WhatsApp ou pelo painel, e o sistema organiza, soma, lembra das contas, acompanha sonhos e mostra quanto ainda dá para gastar.

# O que ele não é
- Não é banco nem instituição de pagamento. Não guarda, não move e não empresta dinheiro.
- Não acessa a conta bancária de vocês e nunca pede senha de banco.
- Não faz recomendação de investimento e não substitui contador, advogado ou consultor.
- Não promete economia, ganho ou resultado. As decisões são sempre de vocês.

# Quem pode usar
O serviço é para maiores de 18 anos. Os dados do cadastro precisam ser verdadeiros, e o número de WhatsApp precisa ser seu.

# Uma conta para o casal
- Cada assinatura vale para duas pessoas, cada uma com o próprio acesso.
- Quem convida aceita compartilhar com a outra pessoa os lançamentos, as contas, os sonhos e os relatórios.
- O gasto marcado como particular aparece para a outra pessoa só com o valor, sem o detalhe.
- Qualquer um dos dois pode corrigir ou apagar informações compartilhadas.
- Cada um cuida do próprio acesso. Links e códigos de entrada não devem ser repassados.

# Os números dependem do que é informado
Os cálculos usam o que vocês anotam e o que o sistema entende de textos, áudios, fotos e arquivos. Pode haver erro de leitura. Confiram os valores, principalmente antes de uma decisão importante.
Previsões, simulações e projeções são estimativas.

# Plano e pagamento
- O preço, a forma de pagamento e o período contratado são os mostrados na página de compra antes da confirmação.
- O pagamento é processado por uma empresa de pagamentos. O {{produto}} não recebe nem guarda o número do cartão.
- Renovação: {{renovacao}}.
- Durante o período já pago, o preço não muda.

# Cancelamento
Vocês podem cancelar quando quiserem, em Ajustes, no painel, ou pelo atendimento. As regras estão em Cancelamento e reembolso.

# Mensagens
O serviço envia lembretes e avisos pelo WhatsApp. Cada pessoa escolhe o que quer receber e pode parar a qualquer momento respondendo *parar avisos*.
O WhatsApp é de outra empresa. Falhas ou mudanças nele podem afetar o envio de mensagens.

# Uso correto
Não é permitido usar o serviço para atividade ilegal, tentar acessar dados de outras pessoas, sobrecarregar o sistema, ofender ou ameaçar alguém, ou copiar e revender o serviço.
Quem descumprir pode ter o acesso suspenso, com aviso e chance de se explicar, salvo em caso de fraude ou risco à segurança.

# Disponibilidade
Trabalhamos para manter o serviço no ar, mas pode haver manutenção ou falha de fornecedores. Se o serviço não for prestado como prometido, valem os direitos do Código de Defesa do Consumidor.

# Responsabilidade
Não respondemos por decisões financeiras tomadas por vocês nem por informações anotadas de forma errada. Isso não reduz nenhum direito garantido por lei, nem a nossa responsabilidade por falha na prestação do serviço.

# Direitos sobre o conteúdo
A marca, os textos e o sistema pertencem a {{empresa}} ou a quem os licenciou. Os dados que vocês anotam são de vocês e podem ser baixados quando quiserem.

# Mudanças nestes termos
Quando houver mudança importante, avisamos antes e pedimos um novo aceite. O que já foi contratado segue as condições aceitas na compra até o fim do período.

# Lei e foro
Vale a lei brasileira. O foro é o da cidade onde mora o consumidor.`,
privacidade: `# Quem cuida dos seus dados
{{empresa}}, CNPJ {{cnpj}}, com endereço em {{endereco}}, {{cidade}}, é a controladora dos dados tratados no {{produto}}, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).
Encarregado de dados: {{encarregado}}, {{encarregado_email}}.

# Que dados usamos
- Cadastro: nome, número de WhatsApp e, se você informar, e-mail.
- Vida financeira do casal: gastos, entradas, contas, cartões (só o nome que você dá, o limite e os dias), sonhos, dívidas, saldos e combinados que vocês anotam. Não pedimos número de cartão, senha nem dados de acesso ao banco.
- Conversa com o assessor: o texto das mensagens. Fotos, áudios e documentos são lidos e não ficam guardados. Fica só o que foi entendido deles.
- Agenda: compromissos, dia, hora, local e lembretes que vocês marcam.
- Área do casal: recados, decisões do mês e respostas que você escolhe escrever. As respostas dos 7 dias são vistas só por quem escreveu. O que vocês conversam a partir das cartas não é registrado.
- Compra: a empresa de pagamentos nos informa o produto, a situação do pagamento, o e-mail e o telefone.
- Técnicos: registros de falhas do sistema e o cookie que mantém você conectado. Não usamos cookies de publicidade no painel.
- Página de venda: se você aceitar os cookies, medimos as visitas e os cliques nessa página para avaliar nossos anúncios. Se você preencher nome, e-mail e WhatsApp antes da compra, eles ficam guardados para falarmos com você sobre ela.

# Para que usamos e com que base
- Prestar o serviço contratado: execução de contrato.
- Atender pedidos, cumprir obrigações e guardar registros de compra e aceite: obrigação legal e exercício de direitos.
- Evitar abuso e corrigir falhas: legítimo interesse.
- Apresentar o serviço a quem nos procura pelo WhatsApp: resposta ao contato da própria pessoa.
- Passar o seu contato para uma conversa sobre patrimônio: só com o seu consentimento, pedido na hora.
- Medir anúncios na página de venda: só com o seu consentimento. Dá para mudar a escolha em Preferências de cookies, no rodapé da página.

# O que a outra pessoa do casal vê
Tudo o que é compartilhado: lançamentos, contas, cartões, sonhos e relatórios. Do gasto particular ela vê só o valor. Da agenda, ela vê o que é da família e o que for marcado para ela; o que é só seu, só você vê. Sua conversa com o assessor é só sua. Recados são vistos só por quem escreveu e por quem recebeu.

# Com quem compartilhamos
- Inteligência artificial (OpenAI, Estados Unidos): entende áudios, fotos, arquivos e frases difíceis. Os detalhes estão em Uso de inteligência artificial.
- WhatsApp (Meta): entrega as mensagens.
- Anúncios (Meta): com o seu consentimento, recebe as visitas e os cliques na página de venda, dados do navegador e, se você informou, nome, e-mail e telefone codificados. Gastos, conversas e tudo o que está no painel nunca são enviados.
- Pagamentos (Greenn): processa a compra.
- Hospedagem: {{hospedagem}}.
- Envio de e-mails: provedor usado para mandar avisos e convites.
- Autoridades, quando a lei obrigar.
Não vendemos dados e não os usamos para publicidade de terceiros.

# Dados fora do Brasil
Alguns desses fornecedores tratam dados em outros países. A transferência segue os artigos 33 a 36 da LGPD.

# Por quanto tempo guardamos
- Dados do casal: enquanto a conta existir.
- Texto da conversa com o assessor: 90 dias.
- Contatos de quem não virou cliente: 90 dias depois da última mensagem.
- Registros técnicos: 30 dias.
- Recados: até quem escreveu apagar, ou enquanto a conta existir.
- Avisos do sininho: 60 dias.
- Registros de compra: cerca de 13 meses no sistema, e o prazo legal nos documentos fiscais.
- Aceites destes documentos: enquanto a conta existir.
- Cópias de segurança: são trocadas a cada 7 cópias diárias. Um dado apagado pode ficar nelas até a troca.

# Seus direitos
Você pode pedir confirmação, acesso, correção, cópia, exclusão, informação sobre compartilhamento e a retirada de um consentimento.
- Para baixar tudo: Ajustes, *Baixar tudo*.
- Para apagar a conta: Ajustes, *Apagar conta*. A exclusão é imediata e vale para os dois.
- Para os outros pedidos: {{encarregado_email}}.
Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).

# Segurança
A conexão é criptografada, as chaves dos serviços ficam cifradas, a entrada é por link ou código de uso único e cada casal só acessa os próprios dados. Nenhum sistema é livre de falhas. Se houver um incidente relevante, avisamos vocês e a ANPD.

# Menores de idade
O serviço não é destinado a menores de 18 anos.

# Mudanças nesta política
Quando algo importante mudar, avisamos antes e registramos a nova versão com a data.`,
cancelamento: `# Desistir em até 7 dias
Pelo artigo 49 do Código de Defesa do Consumidor, você pode desistir da compra feita pela internet em até 7 dias, sem dizer o motivo. Devolvemos o valor inteiro, sem desconto de taxas.

# Como pedir
- No painel: Ajustes, *Assinatura*, *Fazer um pedido*. Você recebe um número de protocolo na hora.
- Pelo e-mail {{email}} ou pelo WhatsApp {{whatsapp}}.
Confirmamos o recebimento na hora e respondemos em até 5 dias.

# Cancelar depois de 7 dias
Você pode cancelar quando quiser, sem multa. O acesso continua até o fim do período já pago, e nenhuma nova renovação é cobrada.
Cancelar a renovação não cancela as parcelas de uma compra já feita: elas são a divisão de um valor único.

# Quando devolvemos fora do prazo de 7 dias
Se o serviço não for prestado como prometido, valem os direitos do Código de Defesa do Consumidor: cumprimento da oferta, devolução do valor ou abatimento no preço.
Se nós encerrarmos o serviço, devolvemos a parte do período que não foi usada.

# Como o dinheiro volta
A devolução é feita pelo mesmo meio do pagamento. Depois que pedimos o estorno, o prazo para aparecer na fatura ou na conta depende do cartão ou do banco.

# O que acontece com os dados
Cancelar a assinatura não apaga os dados: vocês podem baixar tudo antes. Para excluir, use Ajustes, *Apagar conta*.`,
ia: `# Quando ela é usada
Mensagens simples, como *mercado 85*, são entendidas por regras do próprio sistema, sem inteligência artificial. Ela entra quando chega um áudio, uma foto, um documento ou uma frase que as regras não entendem.

# O que ela recebe
- O áudio, a foto, o documento ou a frase que você mandou.
- O seu primeiro nome e, se houver, o da outra pessoa do casal.
- O necessário para entender o pedido: nomes e valores das contas fixas, nomes dos sonhos, categorias, os últimos lançamentos e as últimas mensagens da sua conversa.
Uma foto ou um documento vai inteiro. Se nele aparecer CPF, endereço ou outro dado pessoal, ele também é lido. Se preferir, cubra essas partes ou anote por texto.

# O que ela não recebe
- Senhas, números de cartão ou acesso ao banco, porque nós não pedimos isso.
- Os recados entre vocês dois escritos no painel e as respostas dos 7 dias.
- O detalhe do gasto particular da outra pessoa.

# Quem calcula
Somas, limites, simulações e projeções são feitos pelo sistema, nunca pela inteligência artificial. Quando há dúvida sobre um valor, o assessor pergunta antes de anotar.

# Limites
A inteligência artificial pode errar. As respostas são informativas, não são recomendação de investimento e não decidem nada por vocês.

# Quem fornece
O serviço usado é o da OpenAI, com processamento nos Estados Unidos, pelas condições contratadas com esse fornecedor. Não usamos os seus dados para treinar modelos nossos.

# Dúvidas
Fale com {{encarregado}}, em {{encarregado_email}}.`,
};
const tipoOk = (t) => { if (!DOCS[t]) throw new Erro('Documento não encontrado.', 404); return t; };
const rascunho = (t) => (um('SELECT texto FROM rascunhos WHERE tipo=?', tipoOk(t)) || { texto: MODELOS[t] }).texto;
const publicado = (t) => um('SELECT * FROM documentos WHERE tipo=? ORDER BY versao DESC LIMIT 1', tipoOk(t)) || null;
/* Troca {{campo}} pelo dado cadastrado; devolve também o que ainda falta */
function preencher(texto) { const falta = new Set(); const t = String(texto).replace(/\{\{\s*([\w]+)\s*\}\}/g, (tudo, k) => { const c = CAMPOS[k]; if (!c) { falta.add(`campo desconhecido: ${k}`); return tudo; } const v = String(c[1]() || '').trim(); if (!v) { falta.add(c[0]); return `[preencher: ${c[0]}]`; } return v; }); return { texto: t, falta: [...falta] }; }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Formatação simples: "# " título, "- " item, *negrito* */
function html(texto) {
  let n = 0; let ul = false; const r = []; const linha = (s) => esc(s).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/\[preencher: ([^\]]+)\]/g, '<mark>[preencher: $1]</mark>').replace(/(https?:\/\/[^\s<]+[^\s<.,;)])/g, '<a href="$1">$1</a>');
  for (const l of String(texto).split('\n')) { const s = l.trim(); const item = /^- /.test(s); if (ul && !item) { r.push('</ul>'); ul = false; } if (!s) continue; if (/^#{1,3} /.test(s)) { n += 1; r.push(`<h2 id="s${n}">${n}. ${linha(s.replace(/^#+ /, ''))}</h2>`); } else if (item) { if (!ul) { r.push('<ul>'); ul = true; } r.push(`<li>${linha(s.slice(2))}</li>`); } else r.push(`<p>${linha(s)}</p>`); } if (ul) r.push('</ul>'); return r.join('');
}
function salvar(t, texto) { tipoOk(t); const s = String(texto || '').replace(/\r/g, '').trim(); if (s.length < 40) throw new Erro('O texto está curto demais.'); if (s.length > 60000) throw new Erro('O texto passou do tamanho máximo.'); rodar("INSERT INTO rascunhos(tipo,texto) VALUES(?,?) ON CONFLICT(tipo) DO UPDATE SET texto=excluded.texto, salvo=datetime('now')", t, s); return preencher(s); }
const voltarModelo = (t) => rodar('DELETE FROM rascunhos WHERE tipo=?', tipoOk(t));
function publicar(t, { nota = '', aceite = true } = {}) {
  const p = preencher(rascunho(t)); if (p.falta.length) throw new Erro(`Antes de publicar, preencha: ${p.falta.join(', ')}.`); const v = publicado(t); if (v && v.texto === p.texto) throw new Erro('Nada mudou desde a última versão publicada.');
  // correção pequena não pede novo aceite; a primeira versão sempre pede
  rodar('INSERT INTO documentos(tipo,versao,texto,nota,aceite) VALUES(?,?,?,?,?)', t, v ? v.versao + 1 : 1, p.texto, String(nota || '').trim().slice(0, 300) || null, !v || aceite ? 1 : 0); return publicado(t);
}
function situacao() { return Object.entries(DOCS).map(([tipo, d]) => { const p = preencher(rascunho(tipo)); const v = publicado(tipo); return { tipo, ...d, texto: rascunho(tipo), falta: p.falta, publicado: v ? { versao: v.versao, em: v.publicado } : null, mudou: !!v && v.texto !== p.texto, versoes: todos('SELECT versao, publicado, nota, aceite FROM documentos WHERE tipo=? ORDER BY versao DESC LIMIT 20', tipo) }; }); }
/* Última versão que pede aceite, de cada documento já publicado */
const exigidas = () => ['termos', 'privacidade'].map((t) => um('SELECT tipo, MAX(versao) versao FROM documentos WHERE tipo=? AND aceite=1', t)).filter((x) => x && x.versao);
const faltaAceitar = (m) => exigidas().filter((x) => !um('SELECT 1 FROM aceites WHERE membro_id=? AND tipo=? AND versao>=?', m.id, x.tipo, x.versao)).map((x) => ({ tipo: x.tipo, titulo: DOCS[x.tipo].titulo, caminho: '/' + DOCS[x.tipo].caminho }));
function aceitar(m) { transacao(() => { for (const x of exigidas()) { const v = publicado(x.tipo); rodar('INSERT OR IGNORE INTO aceites(membro_id,tipo,versao) VALUES(?,?,?)', m.id, x.tipo, v.versao); } }); }
const noAr = () => Object.entries(DOCS).filter(([t]) => publicado(t)).map(([tipo, d]) => ({ tipo, titulo: d.titulo, caminho: '/' + d.caminho }));
const porCaminho = (c) => (Object.entries(DOCS).find(([, d]) => d.caminho === c) || [])[0] || null;
module.exports = { Erro, CAMPOS, DOCS, MODELOS, rascunho, publicado, preencher, html, esc, salvar, voltarModelo, publicar, situacao, faltaAceitar, aceitar, noAr, porCaminho };
