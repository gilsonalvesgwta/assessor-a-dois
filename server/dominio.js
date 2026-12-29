/* Regras do casal: quem pode ver o quê, lançamentos, contas fixas, metas. */
const { um, todos, rodar, transacao, cfg, agoraSql } = require('./db');
const { CATEGORIAS, semAcento } = require('./categorias');
const { parcelar } = require('./dinheiro');
const { token, codigo } = require('./cripto');
const { canonico } = require('./telefone');
const D = require('./datas');

class Erro extends Error { constructor(m, status = 422) { super(m); this.status = status; } }

const arrumarNome = (n) => (n.length > 1 && n === n.toUpperCase() ? n[0] + n.slice(1).toLowerCase() : n);
function criarCasal({ nome, telefone, email, moeda = 'BRL', fuso = 'America/Sao_Paulo', origem = 'manual', acesso_ate = null }) {
  const tel = telefone ? canonico(telefone) : null;
  if (telefone && !tel) throw new Erro('WhatsApp inválido. Use DDD e número, ou +1 para os Estados Unidos.');
  if (tel && um('SELECT 1 FROM membros WHERE telefone=?', tel)) throw new Erro('Esse WhatsApp já está em uso por outro casal.');
  return transacao(() => {
    const primeiro = arrumarNome((nome || 'Você').trim().split(/\s+/)[0]);
    const id = Number(rodar('INSERT INTO casais(nome,moeda,fuso,origem,acesso_ate,convite) VALUES(?,?,?,?,?,?)', primeiro, moeda, fuso, origem, acesso_ate, codigo(8)).lastInsertRowid);
    if (cfg('fe_padrao') === '0') rodar('UPDATE casais SET fe=0 WHERE id=?', id);
    for (const c of CATEGORIAS) rodar('INSERT INTO categorias(casal_id,chave,nome,icone,tipo,essencial,variavel) VALUES(?,?,?,?,?,?,?)', id, c.chave, c.nome, c.icone, c.tipo, c.essencial, c.variavel);
    rodar('INSERT INTO membros(casal_id,lugar,nome,telefone,email,etapa) VALUES(?,?,?,?,?,?)', id, 1, primeiro, tel, email ? email.trim().toLowerCase() : null, 'inicio');
    return casal(id);
  });
}
const casal = (id) => { const c = um('SELECT * FROM casais WHERE id=?', id); if (c) { c.avisos = { diario: true, hora_diario: 19, manha: true, ...JSON.parse(c.avisos) }; c.formas = [...new Set([...JSON.parse(c.formas), ...todos('SELECT nome FROM cartoes WHERE casal_id=? AND ativo=1 ORDER BY id', id).map((k) => k.nome)])]; c.acordos = JSON.parse(c.acordos); } return c; };
const membros = (casalId) => todos('SELECT * FROM membros WHERE casal_id=? ORDER BY lugar', casalId);
const membro = (id) => um('SELECT * FROM membros WHERE id=?', id);
const parceiro = (m) => um('SELECT * FROM membros WHERE casal_id=? AND id<>?', m.casal_id, m.id);
function acessoAtivo(c) { return c.status === 'ativo' && (!c.acesso_ate || c.acesso_ate >= D.hoje(c.fuso)); }
function atualizarNomeCasal(id) { rodar('UPDATE casais SET nome=? WHERE id=?', membros(id).map((m) => m.nome).join(' e '), id); }

function entrarNoCasal(convite, telefone, nome) {
  const c = um('SELECT * FROM casais WHERE convite=?', String(convite).toUpperCase());
  if (!c) throw new Erro('Convite não encontrado. Peça um novo ao seu par.');
  if (membros(c.id).length >= 2) throw new Erro('Esse casal já está completo.');
  const tel = canonico(telefone);
  if (um('SELECT 1 FROM membros WHERE telefone=?', tel)) throw new Erro('Esse número já participa de um casal.');
  const id = Number(rodar('INSERT INTO membros(casal_id,lugar,nome,telefone) VALUES(?,?,?,?)', c.id, 2, arrumarNome((nome || 'Seu par').split(/\s+/)[0].slice(0, 30)), tel).lastInsertRowid);
  rodar('UPDATE casais SET convite=? WHERE id=?', codigo(8), c.id); // convite vale uma vez
  atualizarNomeCasal(c.id);
  return membro(id);
}

const categorias = (casalId) => todos('SELECT * FROM categorias WHERE casal_id=? ORDER BY tipo, id', casalId);
function resolverCategoria(casalId, ref, tipo = 'despesa') {
  let c = null;
  if (ref && ref.id) c = um('SELECT * FROM categorias WHERE id=? AND casal_id=?', ref.id, casalId);
  else if (ref && ref.chave) c = um('SELECT * FROM categorias WHERE casal_id=? AND chave=?', casalId, ref.chave);
  if (c && c.tipo === tipo) return c;
  return um('SELECT * FROM categorias WHERE casal_id=? AND chave=?', casalId, tipo === 'receita' ? 'outras_receitas' : 'outros');
}
function contexto(m) {
  const c = casal(m.casal_id);
  return {
    casal: c, membro: m, hoje: D.hoje(c.fuso), moeda: c.moeda, formas: c.formas, cartoes: todos('SELECT id, nome FROM cartoes WHERE casal_id=? AND ativo=1', c.id),
    contas: todos('SELECT * FROM contas WHERE casal_id=? AND ativa=1', c.id).filter((k) => k.frequencia !== 'unica' || !contaPaga(k.id)), metas: todos('SELECT * FROM metas WHERE casal_id=? AND ativa=1', c.id),
    agenda: require('./agenda').proximos(m), ultima: require('./gastos').ultima(m), outros: todos("SELECT DISTINCT l.descricao d FROM lancamentos l JOIN categorias k ON k.id=l.categoria_id WHERE l.casal_id=? AND k.chave='outros' AND (l.particular=0 OR l.membro_id=?) ORDER BY l.id DESC LIMIT 400", c.id, m.id).map((x) => x.d),
    recentes: recentes(m), par: (parceiro(m) || {}).nome || null, proprias: categorias(c.id), aprendizado: todos('SELECT * FROM aprendizado WHERE casal_id=?', c.id),
  };
}

/* O que foi anotado há pouco, do mais novo para o mais antigo. Parcelas viram um item só com o total. */
function recentes(m, lim = 25) {
  const hoje = D.hoje(casal(m.casal_id).fuso);
  return todos("SELECT MIN(l.id) id, MAX(l.id) ult, l.descricao, SUM(l.valor) valor, l.tipo, MIN(l.data) data, l.particular, l.grupo, COUNT(*) n, l.membro_id, l.forma, l.conta_id, MIN(l.lote) lote, MIN(l.criado) criado, k.nome categoria, k.chave, p.nome membro, CAST((julianday('now')-julianday(MIN(l.criado)))*1440 AS INTEGER) minutos FROM lancamentos l LEFT JOIN categorias k ON k.id=l.categoria_id LEFT JOIN membros p ON p.id=l.membro_id WHERE l.casal_id=? AND (l.membro_id=? OR l.particular=0) AND (l.criado>=datetime('now','-3 days') OR l.data>=?) GROUP BY COALESCE(l.grupo, l.id) ORDER BY (l.criado>=datetime('now','-3 days')) DESC, ult DESC LIMIT ?", m.casal_id, m.id, D.somarDias(hoje, -20), lim).map((x) => ({ ...x, meu: x.membro_id === m.id }));
}
const linhasDe = (m, id) => { const l = um('SELECT * FROM lancamentos WHERE id=? AND casal_id=?', id, m.casal_id); if (!l || (l.particular && l.membro_id !== m.id)) throw new Erro('Não achei esse lançamento.', 404); return l.grupo ? todos('SELECT * FROM lancamentos WHERE casal_id=? AND grupo=? ORDER BY parcela', m.casal_id, l.grupo) : [l]; };
/* Muda um lançamento (todas as parcelas juntas) e devolve como estava, para o "desfazer" */
function alterar(m, id, x) {
  const ls = linhasDe(m, id); const antes = ls.map((l) => ({ ...l })); const l0 = ls[0]; const tipo = x.tipo || l0.tipo;
  transacao(() => {
    if (x.valor) parcelar(x.valor, ls.length).forEach((v, i) => rodar('UPDATE lancamentos SET valor=? WHERE id=?', v, ls[i].id));
    if (x.data) ls.forEach((l, i) => rodar('UPDATE lancamentos SET data=? WHERE id=?', D.somarMesesData(x.data, i), l.id));
    let cat = x.categoria ? resolverCategoria(m.casal_id, x.categoria, tipo) : x.tipo && x.tipo !== l0.tipo ? resolverCategoria(m.casal_id, x.categoriaNova, tipo) : null;
    for (const l of ls) {
      if (x.tipo) rodar('UPDATE lancamentos SET tipo=?, particular=CASE WHEN ?=\'receita\' THEN 0 ELSE particular END, conta_id=CASE WHEN tipo<>? THEN NULL ELSE conta_id END WHERE id=?', tipo, tipo, tipo, l.id);
      if (cat) rodar('UPDATE lancamentos SET categoria_id=? WHERE id=?', cat.id, l.id); if (x.descricao) rodar('UPDATE lancamentos SET descricao=? WHERE id=?', String(x.descricao).slice(0, 80), l.id); if (x.forma) rodar('UPDATE lancamentos SET forma=? WHERE id=?', String(x.forma).slice(0, 40), l.id);
      if (typeof x.particular === 'boolean' && tipo === 'despesa' && l.membro_id === m.id) rodar('UPDATE lancamentos SET particular=? WHERE id=?', x.particular ? 1 : 0, l.id);
      if (x.membro_id && um('SELECT 1 FROM membros WHERE id=? AND casal_id=?', x.membro_id, m.casal_id)) rodar('UPDATE lancamentos SET membro_id=?, particular=CASE WHEN ?=membro_id THEN particular ELSE 0 END WHERE id=?', x.membro_id, x.membro_id, l.id);
    }
    if (x.categoria && !l0.particular && !x.descricao) aprender(m.casal_id, l0.descricao, cat.id);
  });
  return antes;
}
function apagarLanc(m, id) { const ls = linhasDe(m, id); for (const l of ls) rodar('DELETE FROM lancamentos WHERE id=?', l.id); return ls; }
/* Volta as linhas ao que eram; as que foram apagadas renascem */
function restaurar(m, linhas, remover = []) { transacao(() => { for (const id of remover) rodar('DELETE FROM lancamentos WHERE id=? AND casal_id=?', id, m.casal_id); for (const l of linhas || []) if (l.casal_id === m.casal_id) { const ks = Object.keys(l); if (um('SELECT 1 FROM lancamentos WHERE id=?', l.id)) rodar(`UPDATE lancamentos SET ${ks.map((k) => `${k}=?`).join(',')} WHERE id=?`, ...ks.map((k) => l[k]), l.id); else rodar(`INSERT INTO lancamentos(${ks.join(',')}) VALUES(${ks.map(() => '?').join(',')})`, ...ks.map((k) => l[k])); } }); }

/* Começar de novo. "lancamentos" mantém contas fixas, sonhos e ajustes; "tudo" deixa como no primeiro dia. */
function zerar(casalId, tudo) {
  transacao(() => {
    const some = (ts) => ts.forEach((t) => rodar(`DELETE FROM ${t} WHERE casal_id=?`, casalId)); some(['lancamentos', 'aportes', 'semanas', 'paz', 'combinados', 'conversas_casal', 'aprendizado', 'notificacoes', 'faturas', 'encontros', 'decisoes']);
    rodar("UPDATE contas SET ativa=0 WHERE casal_id=? AND frequencia='unica'", casalId); rodar('DELETE FROM pendencias WHERE membro_id IN (SELECT id FROM membros WHERE casal_id=?)', casalId);
    rodar("DELETE FROM avisos_enviados WHERE chave LIKE ?", `semgasto:${casalId}:%`);
    if (!tudo) return; some(['cartoes', 'cartas', 'recados', 'contas', 'metas', 'dividas', 'saldos', 'jornada', 'lembretes', 'agenda', 'mensagens']);
    rodar('UPDATE categorias SET limite=NULL WHERE casal_id=?', casalId); rodar('DELETE FROM categorias WHERE casal_id=? AND chave IS NULL', casalId); rodar("UPDATE casais SET formas='[]', reuniao_dia=0, reuniao_hora=18, guardar=0, dizimo=0, acordos='{}', jornada_inicio=NULL WHERE id=?", casalId); rodar("UPDATE membros SET etapa='renda' WHERE casal_id=?", casalId);
  });
}
const novoLote = () => token(9);
/* Guarda para contar ao outro: quem anotou e o quê. Particular não entra */
function contarAoPar(m, ids, origem) {
  if (origem === 'demo') return; const p = parceiro(m); if (!p) return; const zap = p.telefone && p.novidades; const h = D.relogio.agora().toISOString().slice(0, 19).replace('T', ' ');
  for (const id of ids) { const l = um('SELECT particular, parcela FROM lancamentos WHERE id=?', id); if (!l || l.parcela > 1) continue; rodar("INSERT INTO notificacoes(casal_id,membro_id,chave,tipo,lanc_id,autor_id,criado) VALUES(?,?,?,'par',?,?,?)", m.casal_id, p.id, `l:${id}`, id, m.id, h); if (zap && !l.particular) rodar('INSERT INTO novidades(para_id,autor_id,lanc_id,criado) VALUES(?,?,?,?)', p.id, m.id, id, h); }
}
function lancar(m, itens, origem = 'texto', lote = novoLote()) {
  if (!itens.length) throw new Erro('Nada para lançar.');
  const c = casal(m.casal_id); const ids = [];
  transacao(() => {
    for (const i of itens) {
      if (!Number.isInteger(i.valor) || i.valor <= 0 || i.valor > 1e11) throw new Erro('Informe um valor maior que zero.');
      const data = D.valida(i.data) ? i.data : D.hoje(c.fuso);
      const tipo = i.tipo === 'receita' ? 'receita' : 'despesa';
      const cat = i.categoria_id ? resolverCategoria(c.id, { id: i.categoria_id }, tipo) : resolverCategoria(c.id, i.categoria, tipo);
      const n = Math.min(60, Math.max(1, i.parcelas || 1)); const grupo = n > 1 ? token(8) : null;
      const dono = i.membro_id && um('SELECT id FROM membros WHERE id=? AND casal_id=?', i.membro_id, c.id) ? i.membro_id : m.id;
      const particular = i.particular && dono === m.id && tipo === 'despesa' ? 1 : 0;
      parcelar(i.valor, n).forEach((v, k) => {
        ids.push(Number(rodar('INSERT INTO lancamentos(casal_id,membro_id,tipo,valor,descricao,categoria_id,data,forma,particular,grupo,parcela,parcelas,origem,lote,moeda_orig,valor_orig,taxa) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
          c.id, dono, tipo, v, String(i.descricao || cat.nome).trim().slice(0, 80) || cat.nome, cat.id, D.somarMesesData(data, k), i.forma ? String(i.forma).slice(0, 40) : null, particular, grupo, n > 1 ? k + 1 : null, n > 1 ? n : null, origem, lote, n === 1 && i.moeda_orig ? i.moeda_orig : null, n === 1 && i.moeda_orig ? i.valor_orig : null, n === 1 && i.moeda_orig ? i.taxa || null : null).lastInsertRowid));
      });
    }
    contarAoPar(m, ids, origem);
  });
  return { lote, ids };
}

/* Datas em que cada conta fixa cai dentro do período */
function datasDaConta(k, de, ate) {
  if (k.frequencia === 'unica') return k.inicio >= de && k.inicio <= ate ? [k.inicio] : [];
  const r = [];
  if (k.frequencia === 'semanal') {
    let d = D.somarDias(de, (k.dia - D.diaSemana(de) + 7) % 7);
    for (; d <= ate; d = D.somarDias(d, 7)) r.push(d);
  } else {
    for (let mes = de.slice(0, 7); mes <= ate.slice(0, 7); mes = D.somarMeses(mes, 1)) {
      if (k.frequencia === 'anual' && +mes.slice(5) !== k.mes) continue;
      const d = D.diaDoMes(mes, k.dia); if (d >= de && d <= ate) r.push(d);
    }
  }
  return r.filter((d) => d >= k.inicio && (!k.fim || d <= k.fim));
}
function ocorrencias(casalId, de, ate, tipo = null) {
  const pagas = new Map(todos('SELECT id,conta_id,competencia,valor,data FROM lancamentos WHERE casal_id=? AND conta_id IS NOT NULL AND competencia BETWEEN ? AND ?', casalId, de, ate).map((x) => [x.conta_id + '|' + x.competencia, x]));
  const r = [];
  for (const k of todos('SELECT * FROM contas WHERE casal_id=? AND ativa=1', casalId)) {
    if (tipo && k.tipo !== tipo) continue;
    for (const d of datasDaConta(k, de, ate)) { const p = pagas.get(k.id + '|' + d); r.push({ conta_id: k.id, nome: k.nome, tipo: k.tipo, valor: p ? p.valor : k.valor, data: d, paga: !!p, pago_em: p ? p.data : null, categoria_id: k.categoria_id, membro_id: k.membro_id, avisar: k.avisar }); }
  }
  return r.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.nome.localeCompare(b.nome)));
}
const contaPaga = (id) => !!um('SELECT 1 FROM lancamentos WHERE conta_id=? LIMIT 1', id);
function nomeLivre(casalId, tipo, nome, dono) { const usados = new Set(todos("SELECT nome, membro_id FROM contas WHERE casal_id=? AND ativa=1 AND tipo=? AND frequencia<>'unica'", casalId, tipo).filter((k) => tipo === 'despesa' || k.membro_id === dono).map((k) => semAcento(k.nome))); let n = nome; for (let i = 2; usados.has(semAcento(n)); i++) n = `${nome} ${i}`; return n; }
function criarConta(m, i) {
  const c = casal(m.casal_id); const f = ['mensal', 'semanal', 'anual', 'unica'].includes(i.frequencia) ? i.frequencia : 'mensal';
  const nome = String(i.nome || '').trim().slice(0, 60); const vence = f === 'unica' ? (D.valida(i.data) ? i.data : D.diaDoMes(D.hoje(c.fuso).slice(0, 7), 31)) : null; const dia = vence ? +vence.slice(8) : Number(i.dia);
  if (!nome) throw new Erro('Dê um nome para a conta.');
  if (!Number.isInteger(i.valor) || i.valor <= 0) throw new Erro('Informe o valor da conta.');
  if (!Number.isInteger(dia) || dia < (f === 'semanal' ? 0 : 1) || dia > (f === 'semanal' ? 6 : 31)) throw new Erro('Informe o dia da conta.');
  if (f === 'anual' && !(i.mes >= 1 && i.mes <= 12)) throw new Erro('Informe o mês da conta anual.');
  const tipo = i.tipo === 'receita' ? 'receita' : 'despesa'; const hoje = D.hoje(c.fuso);
  const cat = i.categoria_id ? resolverCategoria(c.id, { id: i.categoria_id }, tipo) : resolverCategoria(c.id, i.categoria || (tipo === 'receita' ? { chave: 'salario' } : null), tipo);
  // repetida igualzinha: não duplica. Valor ou dia diferente é OUTRA conta ou renda, e soma
  const igual = todos('SELECT * FROM contas WHERE casal_id=? AND ativa=1 AND tipo=? AND frequencia=?', c.id, tipo, f).filter((k) => f !== 'unica' || !contaPaga(k.id)).find((k) => semAcento(k.nome) === semAcento(nome) && k.valor === i.valor && (f === 'unica' ? !i.data || !k.inicio || k.inicio === vence || i.completa : k.dia === dia) && (tipo === 'despesa' || k.membro_id === (i.membro_id || m.id)));
  if (igual) { rodar("UPDATE contas SET valor=?, dia=?, mes=?, criado=datetime('now') WHERE id=?", i.valor, dia, i.mes || null, igual.id); if (vence && i.data) rodar('UPDATE contas SET inicio=? WHERE id=?', vence, igual.id); return { ...igual, valor: i.valor, dia, inicio: vence && i.data ? vence : igual.inicio, atualizada: true }; }
  const nomeFinal = f === 'unica' ? nome : nomeLivre(c.id, tipo, nome, i.membro_id === null ? null : i.membro_id || m.id);
  const inicio = vence || (f === 'mensal' ? hoje.slice(0, 7) + '-01' : hoje);
  const dono = i.membro_id === null ? null : (i.membro_id || (tipo === 'receita' ? m.id : null));
  const id = Number(rodar("INSERT INTO contas(casal_id,tipo,nome,valor,frequencia,dia,mes,categoria_id,membro_id,avisar,inicio,criado) VALUES(?,?,?,?,?,?,?,?,?,?,?,datetime('now'))", c.id, tipo, nomeFinal, i.valor, f, dia, f === 'anual' ? i.mes : null, cat.id, dono, Number.isInteger(i.avisar) ? i.avisar : 3, (f !== 'unica' && i.inicio) || inicio).lastInsertRowid);
  return um('SELECT * FROM contas WHERE id=?', id);
}
function pagarConta(m, contaId, { valor, competencia, origem = 'texto', data = null } = {}) {
  const k = um('SELECT * FROM contas WHERE id=? AND casal_id=?', contaId, m.casal_id); if (!k) throw new Erro('Conta não encontrada.', 404);
  const c = casal(m.casal_id); const hoje = D.hoje(c.fuso);
  const abertas = ocorrencias(c.id, k.frequencia === 'unica' && k.inicio < D.somarDias(hoje, -45) ? k.inicio : D.somarDias(hoje, -45), D.somarDias(hoje, k.frequencia === 'unica' ? 400 : 40)).filter((o) => o.conta_id === k.id);
  let alvo;
  if (competencia) alvo = abertas.find((o) => o.data === competencia) || (datasDaConta(k, competencia, competencia).length ? { data: competencia, paga: !!um('SELECT 1 FROM lancamentos WHERE conta_id=? AND competencia=?', k.id, competencia) } : null);
  else alvo = abertas.filter((o) => !o.paga && o.data <= hoje).pop() || abertas.find((o) => !o.paga && o.data > hoje);
  if (!alvo) throw new Erro(`${k.nome} já está em dia.`);
  if (alvo.paga) throw new Erro(`${k.nome} de ${D.curta(alvo.data)} já estava marcada.`);
  const lote = novoLote(); const v = valor || k.valor;
  const novo = rodar('INSERT INTO lancamentos(casal_id,membro_id,tipo,valor,descricao,categoria_id,data,conta_id,competencia,origem,lote) VALUES(?,?,?,?,?,?,?,?,?,?,?)', c.id, k.tipo === 'receita' && k.membro_id ? k.membro_id : m.id, k.tipo, v, k.nome, k.categoria_id, data || hoje, k.id, alvo.data, origem, lote); contarAoPar(m, [Number(novo.lastInsertRowid)], origem);
  return { conta: k, competencia: alvo.data, valor: v, lote };
}

function criarMeta(m, i) {
  const nome = String(i.nome || '').trim().slice(0, 60); if (!nome) throw new Erro('Dê um nome para a meta.');
  if (!Number.isInteger(i.valor) || i.valor <= 0) throw new Erro('Informe quanto vocês querem juntar.');
  if (i.prazo && !D.valida(i.prazo)) throw new Erro('Prazo inválido.');
  const id = Number(rodar('INSERT INTO metas(casal_id,nome,alvo,prazo) VALUES(?,?,?,?)', m.casal_id, nome, i.valor, i.prazo || null).lastInsertRowid);
  return metas(m.casal_id).find((x) => x.id === id);
}
function metas(casalId) {
  return todos('SELECT m.*, COALESCE((SELECT SUM(valor) FROM aportes a WHERE a.meta_id=m.id),0) guardado FROM metas m WHERE casal_id=? AND ativa=1 ORDER BY id', casalId).map((x) => {
    const hoje = D.hoje(casal(casalId).fuso); const falta = Math.max(0, x.alvo - x.guardado);
    const meses = x.prazo ? Math.max(1, (+x.prazo.slice(0, 4) - +hoje.slice(0, 4)) * 12 + (+x.prazo.slice(5, 7) - +hoje.slice(5, 7)) + (+hoje.slice(8) <= 20 ? 1 : 0)) : null;
    const sems = x.prazo ? Math.max(1, Math.ceil(D.diferenca(hoje, x.prazo) / 7)) : null;
    return { ...x, falta, meses, semanas: sems, por_semana: sems && falta && !x.realizada ? Math.ceil(falta / sems) : null, foto: (um('SELECT versao FROM fotos WHERE meta_id=?', x.id) || {}).versao || null, pct: Math.min(100, Math.floor((x.guardado / x.alvo) * 100)), por_mes: meses && falta && !x.realizada ? Math.ceil(falta / meses) : null };
  });
}
function guardar(m, metaId, valor, quadro = null) {
  const meta = metas(m.casal_id).find((x) => x.id === metaId); if (!meta) throw new Erro('Meta não encontrada.', 404);
  if (!Number.isInteger(valor) || valor === 0) throw new Erro('Informe o valor.');
  if (meta.guardado + valor < 0) throw new Erro('Não dá para retirar mais do que foi guardado.');
  const lote = novoLote(); const ap = rodar('INSERT INTO aportes(meta_id,casal_id,membro_id,valor,data,lote) VALUES(?,?,?,?,?,?)', metaId, m.casal_id, m.id, valor, D.hoje(casal(m.casal_id).fuso), lote);
  const riscados = quadro ? rodar('UPDATE quadros SET aporte_id=? WHERE id=? AND meta_id=? AND aporte_id IS NULL', ap.lastInsertRowid, quadro, metaId).changes : require('./metodo').riscar(metaId, valor, Number(ap.lastInsertRowid));
  return { riscados, meta: metas(m.casal_id).find((x) => x.id === metaId), lote };
}

/* Desfaz a última coisa registrada pela própria pessoa nas últimas 48 horas. */
function desfazer(m) {
  const l = um("SELECT 'l' t, lote, criado FROM lancamentos WHERE membro_id=? AND criado>=datetime('now','-2 days') ORDER BY id DESC LIMIT 1", m.id);
  const ultimaMsg = um("SELECT dados FROM pendencias WHERE membro_id=? AND tipo='ultimo'", m.id);
  const ref = ultimaMsg ? JSON.parse(ultimaMsg.dados) : null;
  if (ref && ref.aporte) { const a = um('SELECT * FROM aportes WHERE lote=? AND casal_id=?', ref.aporte, m.casal_id); if (a) { rodar('DELETE FROM aportes WHERE id=?', a.id); limparPendencia(m); return [{ descricao: 'Valor guardado', valor: a.valor }]; } }
  if (ref && ref.agenda) { require('./agenda').restaurar(m, ref.agenda); limparPendencia(m); return [{ agenda: true, texto: ref.texto }]; }
  if (ref && (ref.antes || ref.remover)) { restaurar(m, ref.antes, ref.remover); limparPendencia(m); return [{ voltou: true, texto: ref.texto }]; }
  if (ref && ref.conta) { const k = ref.conta; rodar('UPDATE contas SET valor=?, dia=?, ativa=1 WHERE id=? AND casal_id=?', k.valor, k.dia, k.id, m.casal_id); limparPendencia(m); return [{ voltou: true, texto: k.nome }]; }
  if (!l) return [];
  const itens = todos('SELECT descricao, SUM(valor) valor FROM lancamentos WHERE casal_id=? AND lote=? GROUP BY COALESCE(grupo, id)', m.casal_id, l.lote);
  rodar('DELETE FROM lancamentos WHERE casal_id=? AND lote=?', m.casal_id, l.lote); limparPendencia(m);
  return itens;
}
function corrigir(m, { valor, categoria, particular }) {
  const u = um("SELECT * FROM lancamentos WHERE membro_id=? AND criado>=datetime('now','-2 days') ORDER BY id DESC LIMIT 1", m.id);
  if (!u) return null;
  transacao(() => {
    const irmaos = u.grupo ? todos('SELECT * FROM lancamentos WHERE casal_id=? AND grupo=? ORDER BY parcela', m.casal_id, u.grupo) : [u];
    if (valor) parcelar(valor, irmaos.length).forEach((v, i) => rodar('UPDATE lancamentos SET valor=? WHERE id=?', v, irmaos[i].id));
    if (categoria) { const c = resolverCategoria(m.casal_id, categoria, u.tipo); for (const i of irmaos) rodar('UPDATE lancamentos SET categoria_id=? WHERE id=?', c.id, i.id); if (!u.particular) aprender(m.casal_id, u.descricao, c.id); }
    if (typeof particular === 'boolean' && u.tipo === 'despesa') for (const i of irmaos) rodar('UPDATE lancamentos SET particular=? WHERE id=?', particular ? 1 : 0, i.id);
  });
  const r = um('SELECT l.*, c.nome categoria FROM lancamentos l LEFT JOIN categorias c ON c.id=l.categoria_id WHERE l.id=?', u.id);
  if (u.grupo) r.valor = um('SELECT SUM(valor) t FROM lancamentos WHERE casal_id=? AND grupo=?', m.casal_id, u.grupo).t;
  return r;
}
function aprender(casalId, descricao, categoriaId) {
  const termo = semAcento(descricao).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (termo.length < 3 || termo.length > 40) return;
  rodar('INSERT INTO aprendizado(casal_id,termo,categoria_id) VALUES(?,?,?) ON CONFLICT(casal_id,termo) DO UPDATE SET categoria_id=excluded.categoria_id', casalId, termo, categoriaId);
}
function definirLimite(casalId, ref, valor) {
  const c = resolverCategoria(casalId, ref, 'despesa'); rodar('UPDATE categorias SET limite=? WHERE id=?', valor || null, c.id); return { ...c, limite: valor || null };
}

/* Gasto particular do outro aparece só como "Gasto particular": o valor entra na conta, o detalhe não. */
function mascarar(l, quemVe) {
  if (!l.particular || l.membro_id === quemVe) return l;
  return { ...l, descricao: 'Gasto particular', categoria: 'Particular', categoria_id: null, icone: 'cadeado', forma: null, origem: null, moeda_orig: null, valor_orig: null, taxa: null, oculto: true };
}

function pendencia(m) { const p = um('SELECT * FROM pendencias WHERE membro_id=?', m.id); return p ? { ...p, dados: JSON.parse(p.dados) } : null; }
function guardarPendencia(m, tipo, dados) { rodar("INSERT INTO pendencias(membro_id,tipo,dados,criado) VALUES(?,?,?,datetime('now')) ON CONFLICT(membro_id) DO UPDATE SET tipo=excluded.tipo,dados=excluded.dados,criado=excluded.criado", m.id, tipo, JSON.stringify(dados)); }
function limparPendencia(m) { rodar('DELETE FROM pendencias WHERE membro_id=?', m.id); }

function criarAcesso(m, tipo = 'link', segundos = 1800, valor = token(24)) {
  if (tipo === 'codigo') rodar("DELETE FROM acessos WHERE membro_id=? AND tipo='codigo'", m.id);
  rodar('INSERT INTO acessos(hash,membro_id,tipo,expira) VALUES(?,?,?,?)', require('./cripto').hash(tipo === 'codigo' ? `${m.id}:${valor}` : valor), m.id, tipo, agoraSql(segundos));
  return valor;
}
const linkPainel = (m) => `${process.env.PUBLIC_URL || 'http://localhost:3000'}/entrar/${criarAcesso(m)}`;
const linkConvite = (c) => { const n = canonico(cfg('whatsapp_numero')); const txt = `Entrar ${c.convite}`; return n ? `https://wa.me/${n}?text=${encodeURIComponent(txt)}` : null; };

for (const p of todos('SELECT id, casal_id, nome FROM membros')) if (arrumarNome(p.nome) !== p.nome) { rodar('UPDATE membros SET nome=? WHERE id=?', arrumarNome(p.nome), p.id); atualizarNomeCasal(p.casal_id); }

module.exports = { zerar, recentes, alterar, apagarLanc, restaurar, contaPaga, Erro, criarCasal, casal, membros, membro, parceiro, acessoAtivo, atualizarNomeCasal, entrarNoCasal, categorias, resolverCategoria, contexto, lancar, ocorrencias, datasDaConta, criarConta, pagarConta, criarMeta, metas, guardar, desfazer, corrigir, aprender, definirLimite, mascarar, pendencia, guardarPendencia, limparPendencia, criarAcesso, linkPainel, linkConvite };
