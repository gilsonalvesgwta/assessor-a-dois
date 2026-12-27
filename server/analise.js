/* Todos os números saem daqui, calculados do banco. A IA nunca faz conta. */
const { um, todos } = require('./db');
const { fmt } = require('./dinheiro');
const D = require('./datas');
const dom = require('./dominio');

const lancs = (casalId, de, ate) => todos('SELECT l.*, c.nome categoria, c.icone, c.chave, c.essencial, c.variavel, m.nome membro, m.lugar FROM lancamentos l LEFT JOIN categorias c ON c.id=l.categoria_id LEFT JOIN membros m ON m.id=l.membro_id WHERE l.casal_id=? AND l.fora=0 AND l.data BETWEEN ? AND ? ORDER BY l.data DESC, l.id DESC', casalId, de, ate);
const maius = (s) => s[0].toUpperCase() + s.slice(1);
const soma = (xs, f = (x) => x.valor) => xs.reduce((a, x) => a + f(x), 0);

/* Agrupa por categoria. Particular vira um grupo só, igual para os dois. */
/* Sonho que pede mais de um quarto do que entra: o valor pode ter sido anotado errado */
const metaPesada = (x, entradas) => !!(x && x.por_mes && x.falta && entradas > 0 && x.por_mes > entradas * 0.25);
function porCategoria(xs) {
  const g = new Map();
  for (const l of xs) {
    if (l.tipo !== 'despesa') continue;
    const k = l.particular ? 'p' : l.categoria_id || 0;
    const a = g.get(k) || { id: l.particular ? null : l.categoria_id, chave: l.particular ? 'particular' : l.chave, nome: l.particular ? 'Particular' : l.categoria || 'Outros', icone: l.particular ? 'cadeado' : l.icone || 'outros', essencial: l.particular ? 0 : l.essencial, total: 0, qtd: 0 };
    a.total += l.valor; a.qtd++; g.set(k, a);
  }
  return [...g.values()].sort((a, b) => b.total - a.total);
}

function mes(casalId, competencia = null) {
  const c = dom.casal(casalId); const hoje = D.hoje(c.fuso); const m = competencia || hoje.slice(0, 7);
  const de = m + '-01'; const ate = D.diaDoMes(m, 31); const atual = m === hoje.slice(0, 7);
  const xs = lancs(casalId, de, ate); const desp = xs.filter((l) => l.tipo === 'despesa');
  const recebido = soma(xs.filter((l) => l.tipo === 'receita'));
  const oc = dom.ocorrencias(casalId, de, ate);
  const a_receber = soma(oc.filter((o) => o.tipo === 'receita' && !o.paga));
  const pendentes = oc.filter((o) => o.tipo === 'despesa' && !o.paga); const a_pagar = soma(pendentes);
  const gasto = soma(desp.filter((l) => l.data <= hoje)); const programado = soma(desp.filter((l) => l.data > hoje));
  const guardado = um('SELECT COALESCE(SUM(valor),0) t FROM aportes WHERE casal_id=? AND data BETWEEN ? AND ?', casalId, de, ate).t;
  const reservar = Math.max(0, c.guardar - guardado); const entradas = recebido + a_receber;
  // dízimo é a primeira linha: o que ainda falta entregar não conta como dinheiro livre
  const doar = new Set(dom.categorias(casalId).filter((k) => k.chave === 'doacoes').map((k) => k.id)); const doado = soma(desp.filter((l) => doar.has(l.categoria_id) && !/ofert|prim[ií]ci|doa[cç]/i.test(l.descricao))); const dizimo = c.dizimo ? { pct: c.dizimo, total: Math.round((entradas * c.dizimo) / 100), doado, falta: Math.max(0, Math.round((entradas * c.dizimo) / 100) - doado - soma(pendentes.filter((o) => doar.has(o.categoria_id)))) } : null;
  const livre = entradas - (dizimo ? dizimo.falta : 0) - gasto - programado - a_pagar - guardado - reservar;
  const dias = atual ? D.diferenca(hoje, ate) + 1 : 0;
  const ms = dom.membros(casalId);
  const pessoas = ms.map((p) => {
    const meu = desp.filter((l) => l.membro_id === p.id && l.data <= hoje);
    return { id: p.id, nome: p.nome, lugar: p.lugar, particular: soma(meu.filter((l) => l.particular)), casal: soma(meu.filter((l) => !l.particular)), renda: soma(xs.filter((l) => l.tipo === 'receita' && l.membro_id === p.id)) + soma(oc.filter((o) => o.tipo === 'receita' && !o.paga && o.membro_id === p.id)) };
  });
  const cats = porCategoria(desp.filter((l) => l.data <= hoje));
  const limites = dom.categorias(casalId).filter((k) => k.limite).map((k) => { const g = desp.filter((l) => l.categoria_id === k.id && !l.particular); const t = soma(g); return { id: k.id, nome: k.nome, icone: k.icone, limite: k.limite, gasto: t, pct: Math.round((t / k.limite) * 100) }; }).sort((a, b) => b.pct - a.pct);
  return { dizimo, mes: m, nome: D.nomeMes(m), hoje, atual, tem_renda: entradas > 0, recebido, a_receber, entradas, gasto, programado, a_pagar, pendentes, guardado, reservar, livre, dias, por_dia: dias && livre > 0 ? Math.floor(livre / dias) : 0, pessoas, categorias: cats, limites, acerto: acerto(c, pessoas), total_lancamentos: xs.length };
}

/* Quanto um deve ao outro nos gastos do casal, pela regra que eles escolheram */
function acerto(c, pessoas) {
  if (c.divisao === 'juntos' || pessoas.length < 2) return null;
  const [a, b] = pessoas; const total = a.casal + b.casal; if (!total) return null;
  const renda = a.renda + b.renda; const parteA = c.divisao === 'renda' && renda > 0 ? a.renda / renda : 0.5;
  const justoA = Math.round(total * parteA); const dif = a.casal - justoA;
  return { regra: c.divisao === 'renda' && renda > 0 ? 'renda' : 'metade', pct_a: Math.round(parteA * 100), pct_b: 100 - Math.round(parteA * 100), valor: Math.abs(dif), de: dif > 0 ? b.nome : a.nome, para: dif > 0 ? a.nome : b.nome };
}

/* Gasto acumulado por dia: este mês até hoje e o mês passado inteiro */
function ritmo(casalId) {
  const hoje = D.hoje(dom.casal(casalId).fuso); const m = hoje.slice(0, 7); const ant = D.somarMeses(m, -1);
  const acumula = (x, ate) => { const p = new Map(todos("SELECT data, SUM(valor) t FROM lancamentos WHERE casal_id=? AND tipo='despesa' AND data BETWEEN ? AND ? GROUP BY data", casalId, x + '-01', ate).map((r) => [+r.data.slice(8), r.t])); let s = 0; return Array.from({ length: +ate.slice(8) }, (_, i) => (s += p.get(i + 1) || 0)); };
  const anterior = acumula(ant, D.diaDoMes(ant, 31)); return { atual: acumula(m, hoje), atual_dias: D.diasNoMes(m), anterior, tem_anterior: anterior[anterior.length - 1] > 0 };
}
function historico(casalId, n = 6) {
  const c = dom.casal(casalId); const atual = D.hoje(c.fuso).slice(0, 7); const r = [];
  for (let i = n - 1; i >= 0; i--) {
    const m = D.somarMeses(atual, -i); const s = um("SELECT COALESCE(SUM(CASE WHEN tipo='receita' THEN valor END),0) e, COALESCE(SUM(CASE WHEN tipo='despesa' THEN valor END),0) s, COUNT(*) n FROM lancamentos WHERE casal_id=? AND fora=0 AND data BETWEEN ? AND ?", casalId, m + '-01', i === 0 ? D.hoje(c.fuso) : D.diaDoMes(m, 31));
    r.push({ mes: m, nome: D.nomeMes(m), entradas: s.e, saidas: s.s, saldo: s.e - s.s, n: s.n });
  }
  return r;
}
const parcelas = (casalId, hoje) => todos("SELECT grupo, membro_id, particular, descricao, SUM(CASE WHEN data>=? THEN valor ELSE 0 END) falta, SUM(CASE WHEN data>=? THEN 1 ELSE 0 END) restantes, parcelas, MAX(data) fim, MIN(CASE WHEN data>=? THEN valor END) valor FROM lancamentos WHERE casal_id=? AND grupo IS NOT NULL GROUP BY grupo HAVING restantes>0 ORDER BY fim", hoje, hoje, hoje, casalId);

/* Sugestões concretas, com número e o que fazer. Só aparecem com dado suficiente. */
function dicas(casalId) {
  const c = dom.casal(casalId); const f = (v) => fmt(v, c.moeda); const m = mes(casalId); const hoje = m.hoje; const r = [];
  const add = (chave, peso, titulo, texto, icone) => r.push({ chave, peso, titulo, texto, icone });
  const seg = D.segundaDaSemana(hoje); const semanas = lancs(casalId, D.somarDias(seg, -28), hoje).filter((l) => l.tipo === 'despesa' && !l.particular && !l.conta_id && !l.grupo);
  const antigas = um('SELECT MIN(data) d FROM lancamentos WHERE casal_id=?', casalId).d;
  if (m.tem_renda && m.livre < 0) {
    const cortes = m.categorias.filter((k) => !k.essencial && k.chave !== 'particular').slice(0, 2);
    add('vermelho', 100, `Faltam ${f(-m.livre)} para fechar ${m.nome}`, `O que já saiu e o que ainda vence passam do que entra.${cortes.length ? ` Dá para segurar primeiro em ${cortes.map((k) => k.nome.toLowerCase()).join(' e ')}, que somam ${f(soma(cortes, (k) => k.total))} no mês.` : ' Vejam juntos o que pode esperar o mês que vem.'}`, 'alerta');
  }
  const jaDita = new Set();
  for (const l of m.limites) {
    if (l.pct >= 100) jaDita.add(l.id) && add('lim' + l.id, 90, `${l.nome} passou do limite`, `Foram ${f(l.gasto)} de ${f(l.limite)}. ${m.dias > 1 ? `Faltam ${m.dias} dias: combinem de onde sai a diferença.` : ''}`.trim(), l.icone);
    else if (l.pct >= 80) add('lim' + l.id, 70, `${l.nome} está perto do limite`, `Restam ${f(l.limite - l.gasto)} para ${m.dias} ${m.dias === 1 ? 'dia' : 'dias'}.`, l.icone);
  }
  if (antigas && D.diferenca(antigas, seg) >= 21) {
    const ultimos = lancs(casalId, D.somarDias(hoje, -6), hoje).filter((l) => l.tipo === 'despesa' && !l.particular && !l.conta_id && !l.grupo);
    const base = semanas.filter((l) => l.data <= D.somarDias(hoje, -7) && l.data > D.somarDias(hoje, -28));
    for (const k of porCategoria(ultimos)) {
      if (k.essencial) continue;
      const media = Math.round(soma(base.filter((l) => l.categoria_id === k.id)) / 3);
      if (media > 0 && k.total > media * 1.25 && k.total - media >= 3000) { const alvo = Math.round(media / 500) * 500 || media; const lim = r.findIndex((x) => x.chave === 'lim' + k.id && x.peso < 85); if (lim >= 0) r.splice(lim, 1); const rest = m.limites.find((x) => x.id === k.id && x.pct >= 80 && x.pct < 100); if (!jaDita.has(k.id)) add('alta' + k.id, 80 + Math.min(9, (k.total - media) / 10000), `${k.nome} subiu nesta semana`, `Foram ${f(k.total)} em 7 dias; o normal de vocês é ${f(media)}. Voltando para ${f(alvo)} na próxima, sobram ${f(k.total - alvo)}.${rest ? ` Do limite do mês restam ${f(rest.limite - rest.gasto)}.` : ''}`, k.icone); }
    }
  }
  const miudos = lancs(casalId, m.mes + '-01', hoje).filter((l) => l.tipo === 'despesa' && !l.particular && !l.essencial && !l.conta_id && l.valor <= 3000);
  if (miudos.length >= 8) add('miudos', 45, 'Os pequenos gastos somaram', `Foram ${miudos.length} compras de até ${f(3000)} neste mês, no total de ${f(soma(miudos))}.`, 'moedas');
  const ass = todos("SELECT k.* FROM contas k JOIN categorias c ON c.id=k.categoria_id WHERE k.casal_id=? AND k.ativa=1 AND c.chave='assinaturas' AND k.frequencia='mensal'", casalId);
  if (ass.length >= 2) add('assinaturas', 40, `${ass.length} assinaturas ativas`, `${ass.map((a) => a.nome).slice(0, 4).join(', ')}: ${f(soma(ass))} por mês, ${f(soma(ass) * 12)} por ano. Vocês usam todas?`, 'assinatura');
  const fontes = um("SELECT COUNT(*) n FROM contas WHERE casal_id=? AND ativa=1 AND tipo='receita' AND frequencia<>'unica'", casalId).n;
  if (m.tem_renda && fontes === 1 && (m.livre < 0 || m.livre < m.entradas * 0.05) && !um("SELECT 1 FROM lancamentos l JOIN categorias k ON k.id=l.categoria_id WHERE l.casal_id=? AND k.chave='extra' AND l.data>=? LIMIT 1", casalId, D.somarDias(hoje, -60))) add('gerar', 55, 'Gerir tem limite, gerar não tem', 'Vocês têm uma fonte de entrada e várias de saída. Uma renda extra, mesmo pequena, uma vez por semana, já muda o mês. O que cada um sabe fazer que alguém pagaria?', 'extra');
  const h = historico(casalId, 5).slice(0, 4).filter((x) => x.n >= 5 && x.entradas > 0);
  if (h.length >= 3 && h.some((x) => x.saldo > 0) && h.some((x) => x.saldo < 0)) {
    const ent = h.map((x) => x.entradas); const varia = Math.max(...ent) > Math.min(...ent) * 1.15; const ruins = h.filter((x) => x.saldo < 0);
    add('montanha', 60, 'Um mês sobra, no outro falta', varia ? `Nos últimos ${h.length} meses, o menor valor que entrou foi ${f(Math.min(...ent))}. Planejar as contas por esse valor evita o aperto; o que vier a mais vira reserva.` : `${maius(ruins[ruins.length - 1].nome)} passou ${f(-ruins[ruins.length - 1].saldo)} do que entrou. Guardar um pouco nos meses que sobram cobre os que apertam.`, 'onda');
  }
  const ms = dom.metas(casalId);
  for (const x of ms) if (x.por_mes && x.falta) { const g = um('SELECT COALESCE(SUM(valor),0) t FROM aportes WHERE meta_id=? AND data>=?', x.id, m.mes + '-01').t; if (g < x.por_mes) add('meta' + x.id, 50, metaPesada(x, m.entradas) ? `Confiram o valor: ${x.nome} está com ${f(x.alvo)}` : `${x.nome}: ${f(x.guardado)} de ${f(x.alvo)}`, metaPesada(x, m.entradas) ? `Com esse valor seriam ${f(x.por_mes)} por mês até ${D.nomeMes(x.prazo.slice(0, 7))} de ${x.prazo.slice(0, 4)}, mais de um quarto do que entra. Se estiver errado, corrijam em Sonhos ou me digam: a ${x.nome.split(' ')[0].toLowerCase()} custa 5 mil.` : `Faltam ${f(x.falta)} e ${x.meses === 1 ? 'só este mês' : `${x.meses} meses`} até ${D.nomeMes(x.prazo.slice(0, 7))} de ${x.prazo.slice(0, 4)}: ${f(x.por_mes)} por mês. ${g ? `Neste mês foram ${f(g)}.` : 'Neste mês ainda não guardaram.'}`, 'metas'); }
  if (!ms.length && m.total_lancamentos >= 5) { const fixas = soma(todos("SELECT valor FROM contas WHERE casal_id=? AND ativa=1 AND tipo='despesa' AND frequencia='mensal'", casalId)); if (fixas) add('reserva', 35, 'Comecem pela reserva', `As contas fixas de vocês somam ${f(fixas)} por mês. Uma reserva de 3 meses seria ${f(fixas * 3)}; dá para começar com pouco.`, 'metas'); }
  const bons = historico(casalId, 4).slice(0, 3).filter((x) => x.n >= 5);
  if (bons.length >= 2 && bons.slice(-2).every((x) => x.saldo > 0)) { const med = Math.round(soma(bons.slice(-2), (x) => x.saldo) / 2); add('sobra', 38, `Sobraram em média ${f(med)} por mês`, 'Vocês fecharam os dois últimos meses no azul. Já é hora de decidir juntos para onde esse dinheiro vai.', 'patrimonio'); }
  return r.sort((a, b) => b.peso - a.peso);
}

/* Pauta curta para o casal falar de dinheiro sem briga: um fato bom, um ponto, uma decisão. */
function pauta(casalId) {
  const c = dom.casal(casalId); const f = (v) => fmt(v, c.moeda); const hoje = D.hoje(c.fuso); const seg = D.segundaDaSemana(hoje);
  const sem = lancs(casalId, seg, hoje).filter((l) => l.tipo === 'despesa'); const ant = lancs(casalId, D.somarDias(seg, -7), D.somarDias(hoje, -7)).filter((l) => l.tipo === 'despesa');
  const m = mes(casalId); const ds = dicas(casalId); const ms = dom.metas(casalId); const ap = um('SELECT COALESCE(SUM(valor),0) t FROM aportes WHERE casal_id=? AND data>=?', casalId, seg).t;
  const antes = um('SELECT * FROM combinados WHERE casal_id=? AND semana<? ORDER BY id DESC LIMIT 1', casalId, seg);
  let bom;
  if (ap) bom = `Vocês guardaram ${f(ap)} nesta semana.`;
  else if (ant.length && soma(sem) < soma(ant)) bom = `Vocês gastaram ${f(soma(ant) - soma(sem))} a menos do que na semana passada até este mesmo dia.`;
  else if (m.tem_renda && m.livre > 0) bom = `As contas de ${m.nome} cabem no que entra, e ainda sobram ${f(m.livre)}.`;
  else if (sem.length) bom = `Vocês registraram ${sem.length} ${sem.length === 1 ? 'gasto' : 'gastos'} nesta semana. Saber para onde o dinheiro vai já é o primeiro passo.`;
  else bom = 'Vocês separaram um tempo para falar de dinheiro juntos. Muito casal nunca fez isso.';
  const d = ds.find((x) => x.chave !== 'sobra'); const venc = dom.ocorrencias(casalId, hoje, D.somarDias(hoje, 7), 'despesa').filter((o) => !o.paga);
  const pergunta = d && /^(alta|lim|vermelho|miudos)/.test(d.chave) ? 'O que cada um topa segurar na próxima semana?' : ms.length ? `Quanto dá para guardar para ${ms[0].nome} na próxima semana?` : 'Qual é o primeiro sonho que vocês querem pagar à vista?';
  return { semana: seg, feita: !!um('SELECT 1 FROM conversas_casal WHERE casal_id=? AND semana=?', casalId, seg), anterior: antes || null, bom, atencao: d ? { titulo: d.titulo, texto: d.texto } : { titulo: 'Nada fora do normal', texto: 'Sem ponto de atenção nesta semana.' }, proximas: venc.slice(0, 5), pergunta, combinados: todos('SELECT * FROM combinados WHERE casal_id=? AND semana=? ORDER BY id', casalId, seg) };
}
/* Dois meses lado a lado. Com "ate", conta só até aquele dia do mês, para comparar de forma justa com o mês em andamento */
function comparar(casalId, a, b, ate = 31) {
  const hoje = D.hoje(dom.casal(casalId).fuso); const lado = (mes) => { const xs = lancs(casalId, mes + '-01', D.diaDoMes(mes, ate)).filter((l) => l.data <= hoje); const g = xs.filter((l) => l.tipo === 'despesa'); const e = xs.filter((l) => l.tipo === 'receita'); const ini = mes + '-01'; const guardado = um('SELECT COALESCE(SUM(valor),0) t FROM aportes WHERE casal_id=? AND data BETWEEN ? AND ?', casalId, ini, D.diaDoMes(mes, ate)).t; return { mes, nome: D.nomeMes(mes), entrou: soma(e), saiu: soma(g), saldo: soma(e) - soma(g), guardado, n: xs.length, cats: porCategoria(g), fontes: porCategoria(e) }; };
  const x = lado(a); const y = lado(b); const junta = (k) => { const m = new Map(); for (const [i, l] of [x, y].entries()) for (const c of l[k]) { if (!m.has(c.nome)) m.set(c.nome, { nome: c.nome, icone: c.icone, a: 0, b: 0 }); m.get(c.nome)[i ? 'b' : 'a'] = c.total; } return [...m.values()].map((c) => ({ ...c, dif: c.b - c.a })).sort((p, q) => Math.max(q.a, q.b) - Math.max(p.a, p.b)); };
  const categorias = junta('cats'); const fontes = junta('fontes'); delete x.cats; delete y.cats; delete x.fontes; delete y.fontes; return { a: x, b: y, categorias, fontes };
}
module.exports = { metaPesada, comparar, ritmo, lancs, soma, porCategoria, mes, historico, parcelas, dicas, pauta, acerto };
