/* Assinatura, pedidos com protocolo, convite por e-mail e revisão de extrato pelo painel */
const { um, todos, rodar, cfg, agoraSql, registrar } = require('./db');
const { semAcento } = require('./categorias');
const { token, hash, numerico } = require('./cripto');
const { canonico, bonito } = require('./telefone');
const D = require('./datas');
const dom = require('./dominio');
const imp = require('./importar');
const ent = require('./entradas');
const email = require('./email');
const canais = require('./canais');
const { Erro } = dom;
const base = () => process.env.PUBLIC_URL || 'http://localhost:3000';

/* ---------- pedidos ---------- */
const PEDIDOS = { renovacao: 'Não renovar, e usar até o fim do período', desistir: 'Desistir da compra e receber o valor de volta', cancelar: 'Cancelar por outro motivo', dados: 'Pedido sobre os meus dados', duvida: 'Dúvida sobre a assinatura' };
function pedir(m, tipo, motivo) {
  if (!PEDIDOS[tipo]) throw new Erro('Escolha o que você precisa.'); if (um("SELECT COUNT(*) n FROM pedidos WHERE casal_id=? AND criado>=datetime('now','-1 day')", m.casal_id).n >= 5) throw new Erro('Já recebemos os seus pedidos de hoje.');
  const dia = D.hoje('America/Sao_Paulo').replace(/-/g, ''); let protocolo; do protocolo = `${dia}-${numerico()}`; while (um('SELECT 1 FROM pedidos WHERE protocolo=?', protocolo));
  rodar('INSERT INTO pedidos(protocolo,casal_id,nome,contato,tipo,motivo) VALUES(?,?,?,?,?,?)', protocolo, m.casal_id, m.nome, [bonito(m.telefone), m.email].filter(Boolean).join(' · ') || null, tipo, String(motivo || '').trim().slice(0, 1000) || null);
  const texto = `Oi, ${m.nome}! Recebemos o seu pedido.\n\nProtocolo: *${protocolo}*\nPedido: ${PEDIDOS[tipo]}\n\nGuarde este número. A resposta vem por este contato.`; if (email.pronto()) { if (m.email) email.enviar(m.email, `Pedido recebido: ${protocolo}`, texto).catch((e) => registrar('erro', 'e-mail', e.message)); const eq = cfg('emp_email'); if (eq) email.enviar(eq, `Novo pedido: ${protocolo}`, `${m.nome} pediu: ${PEDIDOS[tipo]}.\n\nResponda pela administração, em Pedidos.`).catch((e) => registrar('erro', 'e-mail', e.message)); }
  return { protocolo };
}
const pedidos = (casalId) => todos('SELECT protocolo, tipo, motivo, situacao, criado FROM pedidos WHERE casal_id=? ORDER BY id DESC LIMIT 20', casalId).map((p) => ({ ...p, nome: PEDIDOS[p.tipo] || p.tipo }));

/* ---------- convite por e-mail ---------- */
async function convidar(m, para) {
  const e = String(para || '').trim().toLowerCase(); if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e)) throw new Erro('Confira o e-mail.'); if (!email.pronto()) throw new Erro('O convite por e-mail ainda não está ligado. Use o WhatsApp.'); if (dom.parceiro(m)) throw new Erro('A conta de vocês já está completa.');
  const t = token(24); rodar('DELETE FROM convites_email WHERE casal_id=? OR expira<?', m.casal_id, agoraSql()); rodar('INSERT INTO convites_email(hash,casal_id,de_id,email,expira) VALUES(?,?,?,?,?)', hash(t), m.casal_id, m.id, e, agoraSql(7 * 86400));
  try { await email.enviar(e, `${m.nome} convidou você para cuidar do dinheiro a dois`, `Oi!\n\n${m.nome} usa o ${cfg('produto_nome')} para organizar o dinheiro da casa e quer dividir isso com você.\n\nVocês veem os mesmos números, cada um com o próprio acesso. Não há custo a mais para você.\n\nPara aceitar, abra:\n${base()}/convite/${t}\n\nO convite vale por 7 dias. Se você não conhece ${m.nome}, ignore este e-mail.`); } catch (x) { rodar('DELETE FROM convites_email WHERE hash=?', hash(t)); registrar('erro', 'e-mail', x.message); throw new Erro('Não consegui enviar o e-mail agora. Confira o endereço ou use o WhatsApp.'); }
  return { texto: `Convite enviado para ${e}. Vale por 7 dias.` };
}
const doConvite = (t) => { const x = um('SELECT v.*, m.nome quem FROM convites_email v JOIN membros m ON m.id=v.de_id WHERE v.hash=? AND v.expira>?', hash(t || ''), agoraSql()); if (!x || dom.membros(x.casal_id).length > 1) throw new Erro('Este convite já foi usado ou venceu. Peça outro.', 410); return x; };
const verConvite = (t) => { const x = doConvite(t); return { quem: x.quem }; };
function iniciarConvite(t, nome, telefone) {
  const x = doConvite(t); const n = String(nome || '').replace(/\s+/g, ' ').trim().slice(0, 30); const tel = canonico(telefone); if (!n) throw new Erro('Informe o seu nome.'); if (!tel) throw new Erro('Confira o número, com DDD.'); if (um('SELECT 1 FROM membros WHERE telefone=?', tel)) throw new Erro('Esse número já participa de uma conta.');
  const cod = numerico(); rodar('UPDATE convites_email SET nome=?, telefone=?, codigo=?, tentativas=0, codigo_ate=? WHERE hash=?', n, tel, hash(`${x.hash}:${cod}`), agoraSql(600), x.hash); canais.enfileirar(null, `Seu código para entrar na conta com ${x.quem}: *${cod}*\nVale por 10 minutos. Se não foi você que pediu, ignore.`, tel); return { ok: true };
}
function concluirConvite(t, codigo) {
  const x = doConvite(t); if (!x.codigo || x.codigo_ate < agoraSql() || x.tentativas >= 5) throw new Erro('Código vencido. Peça outro.'); if (x.codigo !== hash(`${x.hash}:${String(codigo || '').trim()}`)) { rodar('UPDATE convites_email SET tentativas=tentativas+1 WHERE hash=?', x.hash); throw new Erro('Código incorreto. Confira e tente de novo.'); }
  const m = dom.entrarNoCasal(dom.casal(x.casal_id).convite, x.telefone, x.nome); if (!m.email) rodar('UPDATE membros SET email=? WHERE id=?', x.email, m.id); rodar('DELETE FROM convites_email WHERE casal_id=?', x.casal_id); const as = require('./assessor'); canais.enfileirar(dom.membro(m.id), as.comecar(dom.membro(m.id))); const p = dom.parceiro(m); if (p && p.telefone) canais.enfileirar(p, `🎉 ${m.nome} aceitou o convite. Agora vocês cuidam do dinheiro juntos.`); return dom.membro(m.id);
}

/* ---------- revisar o extrato antes de salvar ---------- */
const CARTAO = /\b(fatura|pagamento (de |do )?cartao|pgto cartao)\b/; const APLICA = /\b(aplicacao|aplic|cdb|rdb|tesouro direto|poupanca|investimento)\b/;
function lerExtrato(m, buffer, nome) {
  const n = String(nome || '').toLowerCase(); const txt = buffer.toString('utf8'); const ctx = dom.contexto(m); const ofx = /\.ofx$/.test(n) || /<OFX>|OFXHEADER/i.test(txt.slice(0, 400)); if (!ofx && !/\.(csv|txt)$/.test(n)) throw new Erro('Escolha um arquivo OFX ou CSV. PDF e foto você manda na conversa com o assessor.');
  const cabe = buffer.subarray(0, 400).toString('latin1'); const itens = ofx ? imp.lerOFX(/UTF-?8/i.test(cabe) ? txt : buffer.toString('latin1'), ctx) : imp.lerCSV(txt.includes('\ufffd') ? buffer.toString('latin1') : txt, ctx); if (!itens.length) throw new Erro('Não achei movimentações nesse arquivo.'); if (itens.length > 1500) throw new Erro('São mais de 1.500 linhas. Baixe um período menor.');
  const usados = new Map(); const outros = dom.resolverCategoria(m.casal_id, null, 'despesa').id;
  return { itens: itens.map((l, i) => {
    const k = `${l.data}|${l.valor}|${l.tipo}`; const ja = um('SELECT COUNT(*) n FROM lancamentos WHERE casal_id=? AND data=? AND valor=? AND tipo=?', m.casal_id, l.data, l.valor, l.tipo).n; const q = usados.get(k) || 0; usados.set(k, q + 1); const s = semAcento(l.descricao); const cat = dom.resolverCategoria(m.casal_id, l.categoria, l.tipo).id;
    const motivo = q < ja ? 'ja' : l.tipo === 'despesa' && CARTAO.test(s) ? 'fatura' : l.tipo === 'despesa' && APLICA.test(s) ? 'aplicacao' : ent.entreOsDois(m.casal_id, l) ? 'entre' : l.tipo === 'receita' ? 'entrada' : cat === outros ? 'revisar' : null;
    return { i, data: l.data, tipo: l.tipo, valor: l.valor, descricao: l.descricao, categoria_id: cat, motivo, marcar: !motivo || motivo === 'revisar' };
  }) };
}
function gravarExtrato(m, itens, forma = null) {
  if (!Array.isArray(itens) || !itens.length) throw new Erro('Escolha pelo menos uma linha.'); if (itens.length > 1500) throw new Erro('Linhas demais de uma vez.');
  const xs = itens.map((l) => { if (!D.valida(l.data) || !Number.isInteger(l.valor) || l.valor <= 0) throw new Erro('Há uma linha com data ou valor inválido.'); const tipo = l.tipo === 'receita' ? 'receita' : 'despesa'; return { tipo, valor: l.valor, descricao: String(l.descricao || '').replace(/\s+/g, ' ').trim().slice(0, 60), categoria_id: +l.categoria_id || null, data: l.data, parcelas: 1, particular: false, forma: tipo === 'despesa' && forma ? String(forma).slice(0, 40) : null }; });
  const r = ent.importar(m, xs); return { novos: r.novos, ligados: r.ligados };
}
module.exports = { PEDIDOS, pedir, pedidos, convidar, verConvite, iniciarConvite, concluirConvite, lerExtrato, gravarExtrato };
