/* Nós dois: cartas para conversar, encontro do mês e recados. O que o casal responde às cartas nunca é guardado. */
const { um, todos, rodar } = require('./db');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');
const an = require('./analise');
const mt = require('./metodo');
const ct = require('./conteudo');
const sino = require('./sino');
const { Erro } = dom;

/* ---------- cartas ---------- */
const doCasal = (c) => ct.PERGUNTAS.map((texto, i) => ({ n: i + 1, texto, tema: ct.TEMAS.find(([ate]) => i < ate)[1] })).filter((p) => c.fe || !ct.DE_FE.has(p.n - 1)).map((p) => ({ ...p, tema: c.fe ? p.tema : p.tema.replace(' fé e', '') }));
function cartas(casalId) { const c = dom.casal(casalId); const vistas = new Set(todos('SELECT n FROM cartas WHERE casal_id=?', casalId).map((x) => x.n)); const ps = doCasal(c).map((p) => ({ ...p, vista: vistas.has(p.n) })); return { total: ps.length, vistas: ps.filter((p) => p.vista).length, temas: [...new Set(ps.map((p) => p.tema))], itens: ps }; }
function marcar(casalId, n, sim) { if (!doCasal(dom.casal(casalId)).some((p) => p.n === n)) throw new Erro('Carta não encontrada.', 404); if (sim) rodar('INSERT OR IGNORE INTO cartas(casal_id,n) VALUES(?,?)', casalId, n); else rodar('DELETE FROM cartas WHERE casal_id=? AND n=?', casalId, n); }
function sortear(casalId, sorte = Math.random) { const r = cartas(casalId); const xs = r.itens.filter((p) => !p.vista); const de = xs.length ? xs : r.itens; return de[Math.floor(sorte() * de.length)]; }

/* ---------- encontro do mês ---------- */
/* Até o dia 20 olha o mês que passou; depois, o que está terminando */
const mesDoEncontro = (hoje) => (+hoje.slice(8) <= 20 ? D.somarMeses(hoje.slice(0, 7), -1) : hoje.slice(0, 7));
function encontro(casalId, mes = null) {
  const c = dom.casal(casalId); const hoje = D.hoje(c.fuso); const m = mes || mesDoEncontro(hoje); const f = (v) => fmt(v, c.moeda); const r = an.mes(casalId, m); const ant = an.mes(casalId, D.somarMeses(m, -1)); const g = um('SELECT * FROM encontros WHERE casal_id=? AND mes=?', casalId, m) || { celebrar: null, feito: null };
  const boas = []; const olhar = [];
  if (r.guardado > 0) boas.push(`Vocês guardaram ${f(r.guardado)}.`); const no = r.limites.filter((l) => l.gasto <= l.limite); if (no.length) boas.push(`${no.length === 1 ? `${no[0].nome} ficou` : `${no.length} categorias ficaram`} dentro do limite.`); if (ant.gasto && r.gasto < ant.gasto && m < hoje.slice(0, 7)) boas.push(`Saíram ${f(ant.gasto - r.gasto)} a menos do que em ${ant.nome}.`);
  for (const x of dom.metas(casalId)) if (x.alvo && x.guardado >= x.alvo) boas.push(`O valor de ${x.nome} está completo.`); const comb = todos('SELECT cumprido FROM combinados WHERE casal_id=? AND semana LIKE ?', casalId, m + '%').filter((x) => x.cumprido === 1).length; if (comb) boas.push(`${comb === 1 ? 'Um combinado da semana foi cumprido' : `${comb} combinados da semana foram cumpridos`}.`); const reun = um('SELECT COUNT(*) n FROM semanas WHERE casal_id=? AND feita IS NOT NULL AND semana LIKE ?', casalId, m + '%').n; if (reun) boas.push(`Vocês fizeram ${reun} ${reun === 1 ? 'reunião' : 'reuniões'}.`);
  for (const l of r.limites) if (l.gasto > l.limite) olhar.push(`${l.nome} passou ${f(l.gasto - l.limite)} do limite. O que aconteceu?`); if (m < hoje.slice(0, 7) && r.tem_renda && r.recebido < r.gasto) olhar.push(`Saiu mais do que entrou: ${f(r.gasto - r.recebido)}. O que dá para mudar?`);
  const sub = r.categorias.map((k) => ({ ...k, dif: k.total - ((ant.categorias.find((y) => y.nome === k.nome) || {}).total || 0) })).filter((k) => ant.gasto && k.dif >= 5000 && k.chave !== 'particular' && !r.limites.some((l) => l.id === k.id && l.gasto > l.limite)).sort((x, y) => y.dif - x.dif)[0]; if (sub) olhar.push(`${sub.nome} subiu ${f(sub.dif)} em relação a ${ant.nome}. Foi escolha ou descuido?`);
  if (!olhar.length) olhar.push('O que mais pesou no mês para cada um de vocês?'); const [ano, x] = m.split('-').map(Number); const ps = doCasal(c); const pergunta = ps[(ano * 12 + x) * 7 % ps.length];
  return { mes: m, nome: D.nomeMes(m), entrou: r.recebido, saiu: r.gasto, guardado: r.guardado, boas: boas.slice(0, 5), olhar: olhar.slice(0, 4), pergunta, celebrar: g.celebrar, feito: g.feito, decisoes: todos('SELECT * FROM decisoes WHERE casal_id=? AND mes=? ORDER BY id', casalId, m), acompanhar: todos('SELECT * FROM decisoes WHERE casal_id=? AND mes=? ORDER BY id', casalId, D.somarMeses(m, -1)), historico: todos('SELECT mes, celebrar, feito FROM encontros WHERE casal_id=? AND feito IS NOT NULL ORDER BY mes DESC LIMIT 12', casalId).map((e) => ({ ...e, nome: D.nomeMes(e.mes), decisoes: um('SELECT COUNT(*) n FROM decisoes WHERE casal_id=? AND mes=?', casalId, e.mes).n })) };
}
const mesOk = (mes) => { if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(mes || '')) throw new Erro('Mês inválido.'); return mes; };
function salvarEncontro(casalId, mes, { celebrar, feito }) { mesOk(mes); rodar('INSERT OR IGNORE INTO encontros(casal_id,mes) VALUES(?,?)', casalId, mes); if (celebrar !== undefined) rodar('UPDATE encontros SET celebrar=? WHERE casal_id=? AND mes=?', String(celebrar || '').trim().slice(0, 500) || null, casalId, mes); if (feito) rodar('UPDATE encontros SET feito=COALESCE(feito,?) WHERE casal_id=? AND mes=?', D.hoje(dom.casal(casalId).fuso), casalId, mes); }
function decidir(casalId, mes, texto) { mesOk(mes); const t = String(texto || '').replace(/\s+/g, ' ').trim().slice(0, 200); if (!t) throw new Erro('Escreva o que vocês decidiram.'); if (um('SELECT COUNT(*) n FROM decisoes WHERE casal_id=? AND mes=?', casalId, mes).n >= 5) throw new Erro('Cinco decisões por mês já é bastante. Escolham as mais importantes.'); rodar('INSERT INTO decisoes(casal_id,mes,texto) VALUES(?,?,?)', casalId, mes, t); }
function decisao(casalId, id, { feita, apagar = false }) { const ok = apagar ? rodar('DELETE FROM decisoes WHERE id=? AND casal_id=?', id, casalId) : rodar('UPDATE decisoes SET feita=? WHERE id=? AND casal_id=?', feita === null ? null : feita ? 1 : 0, id, casalId); if (!ok.changes) throw new Erro('Decisão não encontrada.', 404); }
function textoEncontro(m) { const e = encontro(m.casal_id); return `🥂 *Encontro de ${e.nome}*\n\n*Celebrar*\n${e.boas.length ? e.boas.map((x) => `• ${x}`).join('\n') : '• Vocês pararam para conversar. Já é uma vitória.'}\n\n*Conversar*\n${e.olhar.map((x) => `• ${x}`).join('\n')}\n💬 _${e.pergunta.texto}_\n\n*Decidir*\nEscolham até três coisas para o próximo mês.${e.acompanhar.length ? `\n\n*Acompanhar*\n${e.acompanhar.map((x) => `• ${x.texto}${x.feita === 1 ? ' ✅' : ''}`).join('\n')}` : ''}\n\nPara anotar as decisões, abra *Nós dois* no *painel*.`; }

/* ---------- recados: só quem escreveu e quem recebeu leem ---------- */
const TIPOS = { carinho: '💛', obrigado: '🙏', lembrar: '📌', conversa: '☕' };
const agora = () => D.relogio.agora().toISOString().slice(0, 19).replace('T', ' ');
function recados(m) { const p = dom.parceiro(m); return { par: p ? p.nome : null, itens: todos('SELECT id, de_id, tipo, texto, lido, criado FROM recados WHERE de_id=? OR para_id=? ORDER BY id DESC LIMIT 60', m.id, m.id).map((r) => ({ id: r.id, meu: r.de_id === m.id, tipo: r.tipo, texto: r.texto, lido: !!r.lido, criado: r.criado })) }; }
function mandar(m, texto, tipo = 'carinho') {
  const p = dom.parceiro(m); if (!p) throw new Erro('O recado precisa de alguém do outro lado. Convide o seu par primeiro.'); const t = String(texto || '').trim().slice(0, 500); if (!t) throw new Erro('Escreva o recado.'); if (um("SELECT COUNT(*) n FROM recados WHERE de_id=? AND criado>?", m.id, new Date(D.relogio.agora().getTime() - 864e5).toISOString().slice(0, 19).replace('T', ' ')).n >= 30) throw new Erro('Trinta recados em um dia! Os próximos ficam para amanhã.');
  const k = tipo in TIPOS ? tipo : 'carinho'; const id = Number(rodar('INSERT INTO recados(casal_id,de_id,para_id,tipo,texto,criado) VALUES(?,?,?,?,?,?)', m.casal_id, m.id, p.id, k, t, agora()).lastInsertRowid);
  sino.por(p, { chave: `recado:${id}`, tipo: 'recado', titulo: `${m.nome} deixou um recado`, texto: 'Toque para ler.', tela: 'nos', icone: 'coracao' }); return { id, para: p.nome };
}
const lidos = (m) => rodar('UPDATE recados SET lido=1 WHERE para_id=? AND lido=0', m.id).changes;
function apagarRecado(m, id) { if (!rodar('DELETE FROM recados WHERE id=? AND de_id=?', id, m.id).changes) throw new Erro('Só quem escreveu apaga o recado.', 404); rodar('DELETE FROM notificacoes WHERE casal_id=? AND chave=?', m.casal_id, `recado:${id}`); }
/* Leva ao WhatsApp o que ainda não foi lido, entre 8h e 22h, para quem aceita avisos */
function entregar(pode, enviar) {
  for (const r of todos("SELECT * FROM recados WHERE zap=0 ORDER BY id LIMIT 50")) {
    const m = dom.membro(r.para_id); const c = dom.casal(r.casal_id); if (r.lido || !m.telefone || m.silenciado || m.etapa === 'inicio' || !dom.acessoAtivo(c) || !pode(m)) { rodar('UPDATE recados SET zap=2 WHERE id=?', r.id); continue; }
    const h = D.partes(c.fuso).h; if (h < 8 || h >= 22) continue; rodar('UPDATE recados SET zap=1 WHERE id=?', r.id); enviar(m, `${TIPOS[r.tipo] || '💛'} *Recado de ${dom.membro(r.de_id).nome}*\n\n${r.texto}\n\nPara responder: _recado: sua mensagem_.`);
  }
}
module.exports = { cartas, marcar, sortear, encontro, mesDoEncontro, salvarEncontro, decidir, decisao, textoEncontro, recados, mandar, lidos, apagarRecado, entregar, TIPOS };
