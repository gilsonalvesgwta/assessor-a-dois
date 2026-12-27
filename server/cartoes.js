/* Cartões e faturas. A compra já conta no mês em que foi feita; a fatura só mostra quando ela sai da conta. Pagar a fatura não lança gasto de novo. */
const { um, todos, rodar, transacao } = require('./db');
const { semAcento } = require('./categorias');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');
const { Erro } = dom;

const lista = (casalId) => todos('SELECT k.*, m.nome dono, m.lugar FROM cartoes k LEFT JOIN membros m ON m.id=k.membro_id WHERE k.casal_id=? AND k.ativo=1 ORDER BY k.id', casalId);
/* A fatura é identificada pelo mês em que vence. Compra no dia do fechamento já cai na próxima */
function ciclo(k, mes) {
  const mf = k.vence > k.fecha ? mes : D.somarMeses(mes, -1); const fecha = D.diaDoMes(mf, k.fecha);
  return { mes, de: D.diaDoMes(D.somarMeses(mf, -1), k.fecha), ate: D.somarDias(fecha, -1), fecha, vence: D.diaDoMes(mes, k.vence) };
}
function mesDaCompra(k, data) { let x = data.slice(0, 7); for (let i = 0; i < 4; i++, x = D.somarMeses(x, 1)) { const c = ciclo(k, x); if (data >= c.de && data <= c.ate) return x; } return x; }
/* Compras do cartão: pela forma de pagamento. Com um cartão só, "crédito" é ele */
function comprasDe(casalId, k, todosOsCartoes, de, ate) {
  const nome = semAcento(k.nome); const unico = todosOsCartoes.length === 1;
  return todos("SELECT l.*, c.nome categoria, c.icone, m.nome membro, m.lugar FROM lancamentos l LEFT JOIN categorias c ON c.id=l.categoria_id LEFT JOIN membros m ON m.id=l.membro_id WHERE l.casal_id=? AND l.tipo='despesa' AND l.fora=0 AND l.forma IS NOT NULL AND l.data BETWEEN ? AND ? ORDER BY l.data DESC, l.id DESC", casalId, de, ate).filter((l) => semAcento(l.forma) === nome || (unico && l.forma === 'credito'));
}
const soma = (xs) => xs.reduce((t, x) => t + x.valor, 0);
function fatura(casalId, k, mes, ks = lista(casalId)) {
  const c = ciclo(k, mes); const itens = comprasDe(casalId, k, ks, c.de, c.ate); const paga = um('SELECT f.*, m.nome quem FROM faturas f LEFT JOIN membros m ON m.id=f.membro_id WHERE f.cartao_id=? AND f.mes=?', k.id, mes);
  const hoje = D.hoje(dom.casal(casalId).fuso); return { ...c, total: soma(itens), itens, paga: paga ? { valor: paga.valor, em: paga.pago_em, quem: paga.quem } : null, situacao: paga ? 'paga' : hoje < c.fecha ? 'aberta' : hoje > c.vence ? 'vencida' : 'fechada' };
}
/* Faturas com valor, ainda não pagas, a partir do cadastro do cartão (as antigas não viram cobrança) */
function emAberto(casalId, ateMes = null) {
  const hoje = D.hoje(dom.casal(casalId).fuso); const fim = ateMes || D.somarMeses(hoje.slice(0, 7), 1); const ks = lista(casalId); const r = [];
  for (const k of ks) for (let m = [k.desde.slice(0, 7), D.somarMeses(hoje.slice(0, 7), -2)].sort()[1]; m <= fim; m = D.somarMeses(m, 1)) { const f = fatura(casalId, k, m, ks); if (!f.paga && f.total > 0 && f.vence >= k.desde) r.push({ cartao: k, ...f }); }
  return r.sort((a, b) => (a.vence < b.vence ? -1 : 1));
}
function resumo(m) {
  const c = dom.casal(m.casal_id); const hoje = D.hoje(c.fuso); const ks = lista(c.id);
  const itens = ks.map((k) => {
    const agora = mesDaCompra(k, hoje); const pagas = new Set(todos('SELECT mes FROM faturas WHERE cartao_id=?', k.id).map((x) => x.mes)); const futuro = comprasDe(c.id, k, ks, ciclo(k, D.somarMeses(hoje.slice(0, 7), -2)).de, D.somarMeses(hoje.slice(0, 7), 60) + '-28');
    const porMes = new Map(); let usado = 0; for (const l of futuro) { const x = mesDaCompra(k, l.data); if (pagas.has(x) || ciclo(k, x).vence < k.desde) continue; usado += l.valor; porMes.set(x, (porMes.get(x) || 0) + l.valor); }
    return { id: k.id, nome: k.nome, limite: k.limite, fecha: k.fecha, vence: k.vence, membro_id: k.membro_id, dono: k.dono, lugar: k.lugar, atual: agora, usado, disponivel: k.limite ? k.limite - usado : null, melhor_dia: k.fecha, proximas: Array.from({ length: 6 }, (_, i) => D.somarMeses(agora, i)).map((x) => ({ mes: x, total: porMes.get(x) || 0 })) };
  });
  const nomes = new Set(ks.map((k) => semAcento(k.nome))); const soltas = ks.length === 1 ? [] : todos("SELECT id, descricao, valor, data, particular, membro_id, forma FROM lancamentos WHERE casal_id=? AND tipo='despesa' AND forma='credito' AND data BETWEEN ? AND ? ORDER BY data DESC LIMIT 40", c.id, D.somarDias(hoje, -45), hoje).filter((l) => !nomes.has(semAcento(l.forma))).map((l) => dom.mascarar(l, m.id));
  return { itens, abertas: emAberto(c.id).map((f) => ({ cartao_id: f.cartao.id, nome: f.cartao.nome, mes: f.mes, vence: f.vence, total: f.total, situacao: f.situacao })), soltas };
}
const ver = (m, id, mes) => { const k = achar(m, id); const f = fatura(m.casal_id, k, mes || mesDaCompra(k, D.hoje(dom.casal(m.casal_id).fuso))); return { ...f, cartao: k, itens: f.itens.map((l) => dom.mascarar(l, m.id)) }; };
function achar(m, id) { const k = um('SELECT * FROM cartoes WHERE id=? AND casal_id=? AND ativo=1', id, m.casal_id); if (!k) throw new Erro('Cartão não encontrado.', 404); return k; }
function salvar(m, { id = null, nome, limite = null, fecha, vence, membro_id = null }) {
  const n = String(nome || '').replace(/\s+/g, ' ').trim().slice(0, 30); const dia = (d) => Number.isInteger(d) && d >= 1 && d <= 31;
  if (!n) throw new Erro('Dê um nome para o cartão.'); if (!dia(fecha) || !dia(vence)) throw new Erro('Informe o dia do fechamento e o do vencimento.'); if (fecha === vence) throw new Erro('O fechamento e o vencimento são em dias diferentes.');
  if (limite !== null && (!Number.isInteger(limite) || limite <= 0 || limite > 1e11)) throw new Erro('Confira o limite.'); if (/^(credito|debito|pix|dinheiro|boleto)$/.test(semAcento(n))) throw new Erro('Use o nome do cartão, como Nubank ou Cartão da Ana.');
  if (membro_id && !um('SELECT 1 FROM membros WHERE id=? AND casal_id=?', membro_id, m.casal_id)) throw new Erro('Pessoa inválida.');
  const ks = lista(m.casal_id); if (ks.some((k) => k.id !== id && semAcento(k.nome) === semAcento(n))) throw new Erro('Já existe um cartão com esse nome.'); if (!id && ks.length >= 15) throw new Erro('Limite de 15 cartões.');
  return transacao(() => {
    if (id) { const k = achar(m, id); if (k.nome !== n) rodar('UPDATE lancamentos SET forma=? WHERE casal_id=? AND lower(forma)=lower(?)', n, m.casal_id, k.nome); rodar('UPDATE cartoes SET nome=?, limite=?, fecha=?, vence=?, membro_id=? WHERE id=?', n, limite, fecha, vence, membro_id, id); return achar(m, id); }
    return achar(m, Number(rodar('INSERT INTO cartoes(casal_id,membro_id,nome,limite,fecha,vence,desde) VALUES(?,?,?,?,?,?,?)', m.casal_id, membro_id, n, limite, fecha, vence, D.hoje(dom.casal(m.casal_id).fuso)).lastInsertRowid));
  });
}
function apagar(m, id) { achar(m, id); rodar('UPDATE cartoes SET ativo=0 WHERE id=?', id); }
function pagar(m, id, mes, valor = null) {
  const k = achar(m, id); if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(mes || '')) throw new Erro('Fatura inválida.'); const f = fatura(m.casal_id, k, mes); if (f.paga) throw new Erro('Essa fatura já está paga.'); const v = valor || f.total; if (!v) throw new Erro('Essa fatura não tem compras.');
  rodar('INSERT INTO faturas(casal_id,cartao_id,mes,valor,pago_em,membro_id) VALUES(?,?,?,?,?,?)', m.casal_id, id, mes, v, D.hoje(dom.casal(m.casal_id).fuso), m.id); return { cartao: k, valor: v, mes };
}
const desmarcar = (m, id, mes) => { achar(m, id); rodar('DELETE FROM faturas WHERE cartao_id=? AND mes=?', id, mes); };
/* "no crédito" sem dizer qual: escolhe depois */
function definir(m, lancId, id) { const k = achar(m, id); const l = um("SELECT * FROM lancamentos WHERE id=? AND casal_id=? AND tipo='despesa'", lancId, m.casal_id); if (!l || (l.particular && l.membro_id !== m.id)) throw new Erro('Compra não encontrada.', 404); if (l.grupo) rodar('UPDATE lancamentos SET forma=? WHERE casal_id=? AND grupo=?', k.nome, m.casal_id, l.grupo); else rodar('UPDATE lancamentos SET forma=? WHERE id=?', k.nome, l.id); }
/* ---------- WhatsApp ---------- */
const porNome = (ks, nome) => { const n = semAcento(nome || '').replace(/^(o |a |do |da |cartao )+/, '').trim(); return !n ? null : ks.find((k) => semAcento(k.nome) === n) || ks.find((k) => semAcento(k.nome).includes(n) || n.includes(semAcento(k.nome))) || null; };
function texto(m, nome = '') {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const r = resumo(m); if (!r.itens.length) return 'Vocês ainda não cadastraram um cartão. Me diga assim: _cartão Nubank fecha dia 3 vence dia 10 limite 5000_. Depois é só anotar: _mercado 85 no Nubank_.';
  const um1 = porNome(lista(c.id), nome); const ks = um1 ? r.itens.filter((k) => k.id === um1.id) : r.itens;
  return `💳 *${ks.length === 1 ? `Cartão ${ks[0].nome}`.replace('Cartão Cartão', 'Cartão') : 'Cartões de vocês'}*\n\n${ks.map((k) => { const fa = fatura(c.id, lista(c.id).find((x) => x.id === k.id), k.atual); const pend = r.abertas.filter((a) => a.cartao_id === k.id && a.mes !== k.atual && a.mes < k.atual); return `${ks.length > 1 ? `*${k.nome}*\n` : ''}${pend.map((a) => `⚠️ Fatura fechada: *${f(a.total)}*, ${a.situacao === 'vencida' ? 'venceu' : 'vence'} em ${D.curta(a.vence)}\n`).join('')}Fatura atual: *${f(fa.total)}*, fecha em ${D.curta(fa.fecha)} e vence em ${D.curta(fa.vence)}${k.limite ? `\nLimite livre: ${f(Math.max(0, k.disponivel))} de ${f(k.limite)}` : ''}`; }).join('\n\n')}\n\nQuando pagar, me diga: _paguei a fatura do ${ks[0].nome}_. As compras já contam no mês, então a fatura não soma de novo.`;
}
function pagarTexto(m, { nome, valor }) {
  const c = dom.casal(m.casal_id); const f = (v) => fmt(v, c.moeda); const ks = lista(c.id); const ab = emAberto(c.id); const k = porNome(ks, nome) || (ks.length === 1 ? ks[0] : null);
  if (!k) { const de = [...new Set(ab.map((x) => x.cartao.nome))]; if (de.length !== 1) return `De qual cartão? ${ks.map((x) => `_paguei a fatura do ${x.nome}_`).join(' ou ')}.`; }
  const x = ab.find((y) => (!k || y.cartao.id === k.id)); if (!x) return `Não há fatura em aberto${k ? ` no ${k.nome}` : ''}.`;
  if (x.situacao === 'aberta') return `Não há fatura fechada para baixar${k ? ` no ${k.nome}` : ''}. A atual soma ${f(x.total)} e fecha em ${D.curta(x.fecha)}. Se pagou antes de fechar, marque no *painel*, em Cartões.`;
  const r = pagar(m, x.cartao.id, x.mes, valor || null); return `✅ Fatura do *${r.cartao.nome}* paga: ${f(r.valor)}.${valor && valor < x.total ? `\n⚠️ A fatura soma ${f(x.total)}. O que ficou (${f(x.total - valor)}) costuma cobrar juros altos: vale quitar primeiro.` : ''}\nAs compras já estavam anotadas, então o gasto do mês não mudou.`;
}
module.exports = { lista, ciclo, mesDaCompra, fatura, emAberto, resumo, ver, salvar, apagar, pagar, desmarcar, definir, texto, pagarTexto, porNome };
