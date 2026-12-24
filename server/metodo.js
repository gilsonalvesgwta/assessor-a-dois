/* O método do Riqueza a Dois, com as mesmas contas da planilha. */
const { um, todos, rodar, transacao, cfg } = require('./db');
const D = require('./datas'); const dom = require('./dominio'); const an = require('./analise'); const ct = require('./conteudo');
const { Erro } = dom;

/* Semana da reunião: de quinta a domingo olha-se a que está terminando; de segunda a quarta, a que passou. */
function semanas(hoje) { const seg = D.segundaDaSemana(hoje); const ds = D.diaSemana(hoje); return ds === 0 || ds >= 4 ? { tras: seg, frente: D.somarDias(seg, 7) } : { tras: D.somarDias(seg, -7), frente: seg }; }
const segundasNoMes = (mes) => { let n = 0; const fim = D.diasNoMes(mes); for (let d = 1; d <= fim; d++) if (D.diaSemana(D.diaDoMes(mes, d)) === 1) n++; return n; };

/* Renda prevista: o que é fixo; se não houver, o pior dos últimos meses ("sempre na pior média"). */
function renda(casalId) {
  const mensal = (k) => (k.frequencia === 'semanal' ? Math.round((k.valor * 52) / 12) : k.frequencia === 'anual' ? Math.round(k.valor / 12) : k.valor);
  const ks = todos("SELECT k.*, c.chave FROM contas k LEFT JOIN categorias c ON c.id=k.categoria_id WHERE k.casal_id=? AND k.ativa=1 AND k.frequencia<>'unica'", casalId);
  const fixa = an.soma(ks.filter((k) => k.tipo === 'receita'), mensal); const c = dom.casal(casalId);
  const fixas = an.soma(ks.filter((k) => k.tipo === 'despesa' && !(c.dizimo && k.chave === 'doacoes')), mensal);
  if (fixa) return { valor: fixa, base: 'fixa', fixas };
  const h = an.historico(casalId, 7).slice(0, 6).filter((x) => x.entradas > 0); if (h.length) return { valor: Math.min(...h.slice(-3).map((x) => x.entradas)), base: 'pior mês', fixas };
  const agora = an.mes(casalId).entradas; if (agora) return { valor: agora, base: 'este mês', fixas };
  return { valor: 0, base: null, fixas };
}
/* (renda × (1 − dízimo) − contas fixas) ÷ segundas do mês − o que as metas pedem por semana */
function limiteSugerido(casalId, semana) {
  const c = dom.casal(casalId); const mes = semana.slice(0, 7); const r = renda(casalId);
  const inicio = um('SELECT MIN(data) d FROM lancamentos WHERE casal_id=? AND origem<>?', casalId, 'arquivo').d;
  if (!r.valor) return { valor: null, motivo: 'renda' };
  const parcelas = um("SELECT COALESCE(SUM(valor),0) t FROM lancamentos WHERE casal_id=? AND tipo='despesa' AND grupo IS NOT NULL AND data LIKE ?", casalId, mes + '%').t;
  const metas = an.soma(dom.metas(casalId), (x) => x.por_semana || 0); const semMetas = Math.floor((r.valor * (1 - c.dizimo / 100) - r.fixas - parcelas) / segundasNoMes(mes)); const valor = semMetas - metas;
  return { valor: Math.max(0, valor), sem_metas: semMetas, metas, renda: r.valor, base: r.base, motivo: semMetas < 0 ? 'fixas' : valor < 0 ? 'metas' : null, comeco: !inicio || D.diferenca(D.segundaDaSemana(inicio), semana) < 14 };
}
const plano = (casalId, semana) => um('SELECT s.*, m.nome projeto FROM semanas s LEFT JOIN metas m ON m.id=s.meta_id WHERE s.casal_id=? AND s.semana=?', casalId, semana) || { semana, meta_id: null, guardar: null, limite: null, projeto: null, deu_certo: null, escapou: null, feita: null };
const eVariavel = (l) => l.tipo === 'despesa' && !l.grupo && !l.conta_id && (l.particular || l.variavel !== 0);
function semana(casalId, seg) {
  const fim = D.somarDias(seg, 6); const hoje = D.hoje(dom.casal(casalId).fuso); const xs = an.lancs(casalId, seg, fim).filter((l) => l.data <= hoje); const p = plano(casalId, seg);
  const entrou = an.soma(xs.filter((l) => l.tipo === 'receita')); const saiu = an.soma(xs.filter((l) => l.tipo === 'despesa')); const vs = xs.filter(eVariavel); const variaveis = an.soma(vs);
  const guardado = um('SELECT COALESCE(SUM(valor),0) t FROM aportes WHERE casal_id=? AND data BETWEEN ? AND ?', casalId, seg, fim).t; const notas = todos('SELECT p.nota, m.nome, m.lugar, m.id membro_id FROM paz p JOIN membros m ON m.id=p.membro_id WHERE p.casal_id=? AND p.semana=? ORDER BY m.lugar', casalId, seg);
  return { ...p, semana: seg, fim, entrou, saiu, sobrou: entrou - saiu, variaveis, onde: an.porCategoria(vs).slice(0, 4), guardado, dentro: p.limite ? variaveis <= p.limite : null, pct: p.limite ? Math.round((variaveis / p.limite) * 100) : null, notas, paz: notas.length ? Math.round((an.soma(notas, (n) => n.nota) / notas.length) * 10) / 10 : null, combinados: todos('SELECT * FROM combinados WHERE casal_id=? AND semana=? ORDER BY id', casalId, seg), feita: !!p.feita };
}
function salvarPlano(casalId, seg, d) {
  if (!D.valida(seg) || D.diaSemana(seg) !== 1) throw new Erro('Semana inválida.');
  rodar('INSERT OR IGNORE INTO semanas(casal_id,semana) VALUES(?,?)', casalId, seg); const dinheiro = (v) => v === null || (Number.isInteger(v) && v >= 0 && v < 1e11);
  if (d.meta_id !== undefined) { if (d.meta_id !== null && !um('SELECT 1 FROM metas WHERE id=? AND casal_id=?', d.meta_id, casalId)) throw new Erro('Projeto não encontrado.', 404); rodar('UPDATE semanas SET meta_id=? WHERE casal_id=? AND semana=?', d.meta_id, casalId, seg); }
  for (const k of ['guardar', 'limite']) if (d[k] !== undefined) { if (!dinheiro(d[k])) throw new Erro('Confira o valor.'); rodar(`UPDATE semanas SET ${k}=? WHERE casal_id=? AND semana=?`, d[k] || null, casalId, seg); }
  for (const k of ['deu_certo', 'escapou']) if (d[k] !== undefined) rodar(`UPDATE semanas SET ${k}=? WHERE casal_id=? AND semana=?`, String(d[k] || '').trim().slice(0, 400) || null, casalId, seg);
  if (d.feita) { rodar("UPDATE semanas SET feita=COALESCE(feita,datetime('now')) WHERE casal_id=? AND semana=?", casalId, seg); rodar('INSERT OR IGNORE INTO conversas_casal(casal_id,semana) VALUES(?,?)', casalId, seg); }
}
function darNota(m, nota, seg = null) {
  if (typeof nota !== 'number' || nota < 0 || nota > 10 || Number.isNaN(nota)) throw new Erro('A nota de paz vai de 0 a 10.'); const s = seg || semanas(D.hoje(dom.casal(m.casal_id).fuso)).tras;
  rodar('INSERT INTO paz(casal_id,membro_id,semana,nota) VALUES(?,?,?,?) ON CONFLICT(membro_id,semana) DO UPDATE SET nota=excluded.nota', m.casal_id, m.id, s, Math.round(nota)); return Math.round(nota);
}
/* Tudo o que a reunião de 30 minutos precisa, já calculado */
function reuniao(m) {
  const c = dom.casal(m.casal_id); const hoje = D.hoje(c.fuso); const s = semanas(hoje); const n = um('SELECT COUNT(*) n FROM semanas WHERE casal_id=? AND feita IS NOT NULL AND semana<?', c.id, s.tras).n; const tras = semana(c.id, s.tras);
  return { hoje, tras, frente: { ...semana(c.id, s.frente), sugestao: limiteSugerido(c.id, s.frente) }, metas: dom.metas(c.id), pauta: an.pauta(c.id), primeira: !um('SELECT 1 FROM lancamentos WHERE casal_id=? AND data<? LIMIT 1', c.id, D.somarDias(s.tras, 7)), pergunta: ct.perguntaDaSemana(c, n), feitas: n, oracao: c.fe ? ct.ORACAO : null, combinados: todos('SELECT * FROM combinados WHERE casal_id=? ORDER BY id DESC LIMIT 10', c.id), dia: c.reuniao_dia, hora: c.reuniao_hora };
}

/* Nosso Ano: a semana pertence ao mês em que começa, como na planilha */
function ano(casalId, a) {
  const hoje = D.hoje(dom.casal(casalId).fuso); const de = `${a}-01-01`; const ate = `${a}-12-31`; const som = (sql, fim = ate) => new Map(todos(sql, casalId, de, fim).map((x) => [x.k, x]));
  const flux = som("SELECT substr(data,1,7) k, SUM(CASE WHEN tipo='receita' THEN valor ELSE 0 END) e, SUM(CASE WHEN tipo='despesa' THEN valor ELSE 0 END) s FROM lancamentos WHERE casal_id=? AND data BETWEEN ? AND ? GROUP BY k", ate < hoje ? ate : hoje); const guard = som('SELECT substr(data,1,7) k, SUM(valor) t FROM aportes WHERE casal_id=? AND data BETWEEN ? AND ? GROUP BY k'); const paz = som('SELECT substr(semana,1,7) k, AVG(nota) t FROM paz WHERE casal_id=? AND semana BETWEEN ? AND ? GROUP BY k');
  const meses = Array.from({ length: 12 }, (_, i) => { const k = `${a}-${String(i + 1).padStart(2, '0')}`; const f = flux.get(k) || { e: 0, s: 0 }; const p = paz.get(k); return { mes: k, nome: D.MESES[i], guardado: (guard.get(k) || { t: 0 }).t, paz: p ? Math.round(p.t * 10) / 10 : null, entrou: f.e, saiu: f.s, sobrou: f.e - f.s, futuro: k > hoje.slice(0, 7) }; });
  const ss = todos('SELECT s.semana, m.nome projeto FROM semanas s LEFT JOIN metas m ON m.id=s.meta_id WHERE s.casal_id=? AND s.semana BETWEEN ? AND ? UNION SELECT semana, NULL FROM paz WHERE casal_id=? AND semana BETWEEN ? AND ? AND semana NOT IN (SELECT semana FROM semanas WHERE casal_id=?) ORDER BY 1 DESC', casalId, de, ate, casalId, de, ate, casalId).filter((x) => x.semana <= hoje).map((x) => { const w = semana(casalId, x.semana); return { semana: x.semana, projeto: x.projeto, guardado: w.guardado, paz: w.paz, dentro: w.dentro, combinado: w.combinados[0] ? w.combinados[0].texto : null }; });
  const vivos = meses.filter((x) => x.entrou || x.saiu || x.guardado || x.paz !== null); const comPaz = vivos.filter((x) => x.paz !== null); const tot = (k) => an.soma(meses, (x) => x[k]); const maior = (xs, k) => xs.reduce((p, x) => (!p || x[k] > p[k] ? x : p), null); const menor = (xs, k) => xs.reduce((p, x) => (!p || x[k] < p[k] ? x : p), null); const padroes = [];
  const fechados = vivos.filter((x) => x.mes < hoje.slice(0, 7));
  if (fechados.length >= 2) { const g = maior(fechados, 'guardado'); const gm = menor(fechados, 'guardado'); if (g.guardado > gm.guardado) padroes.push({ titulo: `${g.nome[0].toUpperCase() + g.nome.slice(1)} foi o mês em que vocês mais guardaram`, texto: `O que vocês fizeram em ${g.nome} que podem repetir? Em ${gm.nome} foi quando guardaram menos.` }); const v = fechados.filter((x) => x.sobrou < 0); if (v.length) padroes.push({ titulo: v.length === 1 ? `${v[0].nome[0].toUpperCase() + v[0].nome.slice(1)} fechou no vermelho` : `${v.length} meses fecharam no vermelho`, texto: `${v.map((x) => x.nome).join(', ')}. Preparem esses meses antes de chegarem.` }); }
  if (comPaz.length >= 2) { const p = maior(comPaz, 'paz'); const q = menor(comPaz, 'paz'); if (p.paz - q.paz >= 1) padroes.push({ titulo: `Mais paz em ${p.nome}, menos em ${q.nome}`, texto: `Nota ${String(p.paz).replace('.', ',')} contra ${String(q.paz).replace('.', ',')}. O que estava diferente em casa?` }); }
  return { ano: a, meses, semanas: ss, padroes, total: { guardado: tot('guardado'), entrou: tot('entrou'), saiu: tot('saiu'), sobrou: tot('sobrou'), paz: comPaz.length ? Math.round((an.soma(comPaz, (x) => x.paz) / comPaz.length) * 10) / 10 : null } };
}

/* Desafio dos 100 depósitos: mesma proporção das folhas (17×1, 16×2, 17×4, 17×5, 16×8, 17×10), soma exata */
function criarDesafio(casalId, metaId) {
  const meta = dom.metas(casalId).find((x) => x.id === metaId); if (!meta) throw new Erro('Sonho não encontrado.', 404); if (um('SELECT 1 FROM quadros WHERE meta_id=?', metaId)) return;
  const total = meta.falta; if (total < 10000) throw new Erro('O desafio precisa de pelo menos 100 reais faltando.');
  const pesos = [...Array(17).fill(1), ...Array(16).fill(2), ...Array(17).fill(4), ...Array(17).fill(5), ...Array(16).fill(8), ...Array(17).fill(10)]; const passo = total >= 500000 ? 1000 : total >= 100000 ? 500 : 100;
  const vs = pesos.map((p) => Math.max(passo, Math.round((total * p) / 500 / passo) * passo)); let dif = total - vs.reduce((x, y) => x + y, 0);
  for (let i = 99; dif !== 0; i = i ? i - 1 : 99) { const d = Math.abs(dif) >= passo ? Math.sign(dif) * passo : dif; if (vs[i] + d > 0) { vs[i] += d; dif -= d; } }
  let s = metaId * 7919 + 17; for (let i = 99; i > 0; i--) { s = (s * 48271) % 2147483647; const j = s % (i + 1); [vs[i], vs[j]] = [vs[j], vs[i]]; }
  transacao(() => vs.forEach((v, i) => rodar('INSERT INTO quadros(meta_id,casal_id,n,valor) VALUES(?,?,?,?)', metaId, casalId, i + 1, v)));
}
/* "Guardei 150": risca um quadradinho de 150 ou a combinação que soma exatamente isso */
function riscar(metaId, valor, aporteId) {
  const qs = todos('SELECT id, valor FROM quadros WHERE meta_id=? AND aporte_id IS NULL ORDER BY valor DESC', metaId); if (!qs.length || valor <= 0) return 0;
  let usar = qs.filter((q) => q.valor === valor).slice(0, 1);
  if (!usar.length) { const u = 100; if (valor % u || valor / u > 20000) return 0; const alvo = valor / u; const de = new Array(alvo + 1); de[0] = []; for (const q of qs) { const v = q.valor / u; if (!Number.isInteger(v)) continue; for (let k = alvo; k >= v; k--) if (!de[k] && de[k - v]) de[k] = [...de[k - v], q]; if (de[alvo]) break; } usar = de[alvo] || []; }
  for (const q of usar) rodar('UPDATE quadros SET aporte_id=? WHERE id=?', aporteId, q.id); return usar.length;
}
const desafio = (metaId) => { const qs = todos('SELECT id,n,valor,aporte_id IS NOT NULL feito FROM quadros WHERE meta_id=? ORDER BY n', metaId); return qs.length ? { quadros: qs, feitos: qs.filter((q) => q.feito).length } : null; };

/* Fase financeira do Dia 4: reserva, construir patrimônio, multiplicar */
function fase(casalId) {
  const dv = todos('SELECT * FROM dividas WHERE casal_id=? AND quitada=0', casalId); const r = renda(casalId); const reserva = dom.metas(casalId).find((x) => /reserva|emerg/i.test(x.nome)); const alvo = r.fixas * 3; const tem = reserva ? reserva.guardado : 0;
  const n = dv.length || !alvo || tem < alvo ? 1 : 2; return { n, nome: ['Reserva', 'Construir patrimônio', 'Multiplicar'][n - 1], dividas: an.soma(dv, (x) => x.saldo), reserva: tem, alvo, texto: dv.length ? 'Primeiro as dívidas que cobram juros e uma pequena reserva.' : n === 1 ? 'Primeiro a reserva: três meses das contas fixas guardados.' : 'A reserva está de pé. Agora é decidir juntos onde construir.' };
}
function primicia(casalId) { const c = dom.casal(casalId); const r = renda(casalId); if (r.base === 'fixa') return { valor: Math.round(r.valor / 30), como: 'a renda do mês dividida por 30' }; if (r.base === 'este mês') return { valor: Math.round(r.valor / 30), como: 'o que entrou neste mês dividido por 30' }; const h = an.historico(c.id, 4).slice(0, 3).filter((x) => x.entradas > 0); return h.length ? { valor: Math.round(an.soma(h, (x) => x.entradas) / h.length / 30), como: 'a média dos últimos meses dividida por 30' } : { valor: 0, como: null }; }

/* Jornada de 7 dias */
function jornada(m) { const c = dom.casal(m.casal_id); const j = todos('SELECT * FROM jornada WHERE membro_id=? ORDER BY dia', m.id); const hoje = D.hoje(c.fuso); const liberado = c.jornada_inicio ? Math.min(7, Math.max(1, D.diferenca(c.jornada_inicio, hoje) + 1)) : 0; return { inicio: c.jornada_inicio, liberado, feitos: j.filter((x) => x.feito).map((x) => x.dia), respostas: Object.fromEntries(j.map((x) => [x.dia, JSON.parse(x.respostas)])) }; }
function comecarJornada(casalId) { const c = dom.casal(casalId); if (!c.jornada_inicio) rodar('UPDATE casais SET jornada_inicio=? WHERE id=?', D.hoje(c.fuso), casalId); }
function salvarDia(m, dia, respostas, feito) { const d = ct.DIAS[dia - 1]; if (!d) throw new Erro('Dia inválido.'); const j = jornada(m); if (dia > j.liberado) throw new Erro(`O dia ${dia} ainda não abriu.`); const r = { ...(j.respostas[dia] || {}) }; for (const [k] of d.campos) if (respostas && respostas[k] !== undefined) r[k] = String(respostas[k]).trim().slice(0, 500); if (d.paz && respostas && respostas.nota_paz !== undefined && respostas.nota_paz !== '') { const n = +respostas.nota_paz; if (!(n >= 0 && n <= 10)) throw new Erro('A nota de paz vai de 0 a 10.'); r.nota_paz = Math.round(n); } rodar('INSERT INTO jornada(casal_id,membro_id,dia,respostas,feito) VALUES(?,?,?,?,?) ON CONFLICT(membro_id,dia) DO UPDATE SET respostas=excluded.respostas, feito=MAX(feito,excluded.feito)', m.casal_id, m.id, dia, JSON.stringify(r), feito ? 1 : 0); }
const convites = () => ({ consultoria: cfg('link_consultoria') || null, aula: cfg('link_aula') || null, principios: cfg('link_principios') || null });
module.exports = { eVariavel, semanas, segundasNoMes, renda, limiteSugerido, plano, semana, salvarPlano, darNota, reuniao, ano, criarDesafio, riscar, desafio, fase, primicia, jornada, comecarJornada, salvarDia, convites };
