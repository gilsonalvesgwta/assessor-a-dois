/* Relatório, feedback e conselho da semana, e o convite de patrimônio quando sobra. Números sempre do banco, nunca da IA. */
const { um, todos, rodar, cfg } = require('./db');
const { fmt } = require('./dinheiro');
const D = require('./datas'); const dom = require('./dominio'); const an = require('./analise'); const mt = require('./metodo');
const { canonico } = require('./telefone');
const maius = (s) => s[0].toUpperCase() + s.slice(1);
const redondo = (v) => (v >= 20000 ? Math.round(v / 1000) * 1000 : Math.round(v / 500) * 500);
const variaveis = (casalId, de, ate) => an.lancs(casalId, de, ate).filter(mt.eVariavel);

/* Coisas que se repetem nas últimas quatro semanas */
function padroes(casalId, seg, ate) {
  const f = (v) => fmt(v, dom.casal(casalId).moeda); const r = []; const xs = variaveis(casalId, D.somarDias(seg, -21), ate).filter((l) => !l.particular); const total = an.soma(xs); const sem = (l) => D.segundaDaSemana(l.data);
  if (new Set(xs.map(sem)).size >= 3 && total >= 20000) {
    const dias = [0, 1, 2, 3, 4, 5, 6].map((d) => { const ls = xs.filter((l) => D.diaSemana(l.data) === d); return { d, t: an.soma(ls), s: new Set(ls.map(sem)).size }; }).sort((x, y) => y.t - x.t)[0];
    if (dias.t / total >= 0.33 && dias.s >= 3) r.push({ chave: 'dia', texto: `De cada ${f(10000)} que variam, ${f(Math.round((dias.t / total) * 100) * 100)} saem ${[0, 6].includes(dias.d) ? 'no' : 'na'} ${D.DIAS[dias.d]}.` });
  }
  for (const k of an.porCategoria(xs.filter((l) => l.data >= seg)).filter((x) => x.id)) {
    const t = [-14, -7, 0].map((n) => an.soma(xs.filter((l) => l.categoria_id === k.id && sem(l) === D.somarDias(seg, n)))); if (t[0] >= 3000 && t[1] >= t[0] * 1.1 && t[2] >= t[1] * 1.1) { r.push({ chave: 'sobe' + k.id, texto: `${k.nome} sobe há três semanas: ${t.map(f).join(', ')}.` }); break; }
  }
  const nomes = new Map(); for (const l of xs.filter((x) => x.data >= seg)) { const n = nomes.get(l.descricao) || { q: 0, t: 0 }; n.q++; n.t += l.valor; nomes.set(l.descricao, n); } const rep = [...nomes].sort((x, y) => y[1].q - x[1].q)[0];
  if (rep && rep[1].q >= 4) r.push({ chave: 'repete', texto: `${rep[0]} apareceu ${rep[1].q} vezes na semana: ${f(rep[1].t)}.` });
  return r.slice(0, 2);
}
/* Metas de gasto aceitas ("Delivery até R$ 170"): quanto já foi e, com a semana encerrada, se cumpriu */
function tetos(casalId, seg) {
  const hoje = D.hoje(dom.casal(casalId).fuso); const fim = D.somarDias(seg, 6);
  return todos('SELECT k.*, c.nome categoria FROM combinados k JOIN categorias c ON c.id=k.categoria_id WHERE k.casal_id=? AND k.semana=? AND k.teto IS NOT NULL', casalId, seg).map((k) => { const gasto = an.soma(variaveis(casalId, seg, fim).filter((l) => l.categoria_id === k.categoria_id && !l.particular && l.data <= hoje)); const ok = gasto <= k.teto; if (hoje >= fim && k.cumprido !== (ok ? 1 : 0)) rodar('UPDATE combinados SET cumprido=? WHERE id=?', ok ? 1 : 0, k.id); return { id: k.id, categoria_id: k.categoria_id, nome: k.categoria, teto: k.teto, gasto, ok }; });
}
function feedback(casalId) {
  const c = dom.casal(casalId); const f = (v) => fmt(v, c.moeda); const hoje = D.hoje(c.fuso); const s = mt.semanas(hoje); const w = mt.semana(casalId, s.tras); const ate = hoje < w.fim ? hoje : w.fim; const parcial = hoje < w.fim;
  const agora = variaveis(casalId, s.tras, ate); const ant = variaveis(casalId, D.somarDias(s.tras, -7), D.somarDias(ate, -7)); const tA = an.soma(agora); const tB = an.soma(ant); const primeira = um('SELECT MIN(data) d FROM lancamentos WHERE casal_id=? AND origem<>?', casalId, 'arquivo').d; const temAntes = ant.length >= 2 && primeira && primeira <= D.somarDias(s.tras, -5);
  const cb = new Map(an.porCategoria(ant).map((k) => [k.nome, k.total])); const cats = an.porCategoria(agora).map((k) => ({ ...k, antes: cb.get(k.nome) || 0 }));
  const plano = w.guardar || 0; const metas = dom.metas(casalId).filter((x) => x.falta && !x.realizada); const cumpridos = tetos(casalId, s.tras); const dif = tA - tB;
  // feedback: primeiro o que deu certo, depois o que saiu do planejado
  const bom = []; const ruim = [];
  if (w.guardado > 0) { if (plano && w.guardado >= plano) bom.push(`Vocês guardaram ${f(w.guardado)} e cumpriram a meta de ${f(plano)}.`); else if (plano) ruim.push(`Guardaram ${f(w.guardado)} dos ${f(plano)} combinados.`); else bom.push(`Vocês guardaram ${f(w.guardado)}.`); } else if (plano && !parcial) ruim.push(`Os ${f(plano)} que iam guardar ficaram para depois.`);
  if (w.limite) { if (w.dentro) bom.push(`Os gastos variáveis ficaram dentro do limite${parcial ? ' até aqui' : ''}: ${f(w.variaveis)} de ${f(w.limite)}.`); else ruim.push(`Os gastos variáveis passaram ${f(w.variaveis - w.limite)} do limite de ${f(w.limite)}.`); } else if (temAntes && dif <= -2000) bom.push(`Vocês gastaram ${f(-dif)} a menos do que na semana anterior.`); else if (temAntes && dif >= 5000 && dif > tB * 0.15) ruim.push(`Saíram ${f(dif)} a mais do que na semana anterior.`);
  for (const k of cumpridos) (k.ok ? bom : ruim).push(k.ok ? `${k.nome} ficou em ${f(k.gasto)}, dentro dos ${f(k.teto)} que vocês toparam.` : `${k.nome} foi a ${f(k.gasto)}; o combinado era até ${f(k.teto)}.`);
  const nota = !agora.length && !w.guardado ? 'sem' : ruim.length && !bom.length ? 'atencao' : ruim.length ? 'misto' : 'bom';
  return { de: s.tras, ate, fim: w.fim, parcial, semana: w, total: tA, antes: temAntes ? tB : null, dif, categorias: cats, padroes: padroes(casalId, s.tras, ate), bom, ruim, nota, tetos: cumpridos, conselho: conselho(casalId, { s, w, cats, agora, temAntes, metas, ate }) };
}
/* Um conselho só, com número, motivo e o que muda se der certo */
function conselho(casalId, { s, w, cats, temAntes, metas, ate }) {
  const c = dom.casal(casalId); const f = (v) => fmt(v, c.moeda); const semanaAlvo = s.frente; const jaTem = um('SELECT k.*, c.nome categoria FROM combinados k JOIN categorias c ON c.id=k.categoria_id WHERE k.casal_id=? AND k.semana=? AND k.teto IS NOT NULL', casalId, semanaAlvo); const meta = metas.find((x) => x.id === w.meta_id) || metas[0];
  const ganho = (v) => (meta ? ` Esses ${f(v)} em *${meta.nome}* ${meta.falta <= v ? 'completam o que falta' : meta.por_semana && meta.falta > v * 8 ? (v >= meta.por_semana ? `pagam a semana inteira (${f(meta.por_semana)})` : `cobrem ${Math.round((v / meta.por_semana) * 100)}% do que ele pede por semana`) : `deixam faltando ${f(meta.falta - v)}`}.` : ` São ${f(v)} que podem virar reserva.`);
  if (jaTem) return { tipo: 'aceito', titulo: `${jaTem.categoria} até ${f(jaTem.teto)}`, texto: 'É a meta de vocês para a semana. Eu aviso a cada gasto quanto ainda resta.', aceito: true, semana: semanaAlvo };
  const divida = um('SELECT * FROM dividas WHERE casal_id=? AND quitada=0 AND juros>0 ORDER BY juros DESC LIMIT 1', casalId);
  if (temAntes) {
    const base = variaveis(casalId, D.somarDias(s.tras, -21), D.somarDias(s.tras, -1)).filter((l) => !l.particular); const n = Math.max(1, new Set(base.map((l) => D.segundaDaSemana(l.data))).size);
    const xs = cats.filter((k) => k.id).map((k) => { const normal = Math.round(an.soma(base.filter((l) => l.categoria_id === k.id)) / n); return { ...k, normal, passa: k.total - normal }; }).filter((k) => k.passa >= 3000 && k.normal >= 2000 && k.total >= k.normal * 1.2).sort((x, y) => x.essencial - y.essencial || y.passa - x.passa);
    if (xs[0]) { const k = xs[0]; const alvo = Math.max(500, redondo(k.normal)); const v = k.total - alvo; return { tipo: 'teto', categoria_id: k.id, teto: alvo, semana: semanaAlvo, titulo: `Trabalhem em ${k.nome} ${semanaAlvo > D.hoje(c.fuso) ? 'na próxima semana' : 'nesta semana'}`, texto: `Foram ${f(k.total)}; o normal de vocês é ${f(k.normal)}. A meta é ficar em até *${f(alvo)}*.${ganho(v)}`, economia: v }; }
  }
  if (w.limite && !w.dentro) { const k = cats.filter((x) => x.id && !x.essencial)[0] || cats.find((x) => x.id); if (k && k.total >= 4000) { const alvo = redondo(k.total * 0.8); return { tipo: 'teto', categoria_id: k.id, teto: alvo, semana: semanaAlvo, titulo: `Segurem ${k.nome} um pouco`, texto: `Foi onde mais saiu dinheiro: ${f(k.total)}. A meta é ficar em até *${f(alvo)}*, 20% a menos.${ganho(k.total - alvo)}`, economia: k.total - alvo }; } }
  if (w.limite && w.dentro && D.hoje(c.fuso) >= w.fim && w.limite - w.variaveis >= 2000) { const v = w.limite - w.variaveis; if (divida) return { tipo: 'texto', titulo: `Usem a sobra em ${divida.nome}`, texto: `Restaram ${f(v)} do limite. Essa dívida cobra ${String(divida.juros).replace('.', ',')}% ao mês: adiantar parte dela rende mais do que deixar parado.` }; return { tipo: 'texto', titulo: 'Guardem o que restou do limite', texto: `Restaram ${f(v)}. Se separarem hoje, esse dinheiro não some na semana que vem.${ganho(v)}` }; }
  if (!w.limite) { const l = mt.limiteSugerido(casalId, semanaAlvo); if (l.valor && !l.motivo && !l.comeco) { const v = Math.floor(l.valor / 100) * 100; return { tipo: 'limite', limite: v, semana: semanaAlvo, titulo: 'Definam um limite para a semana', texto: `Até *${f(v)}* em mercado, delivery, lazer e o que mais varia. É o que sobra depois das contas${metas.length ? ' e dos sonhos' : ''}.` }; } }
  if (!metas.length) return { tipo: 'texto', titulo: 'Escolham o primeiro sonho', texto: 'Cortar sem motivo cansa. Com um sonho no papel, cada real que sobra tem para onde ir. Me digam: _juntar 5 mil para viajar até dezembro_.' };
  if (cats.length < 2) return { tipo: 'texto', titulo: 'Anotem tudo por uma semana', texto: 'Sem cortar nada. Só anotando, já dá para ver onde o dinheiro escapa, e o próximo conselho vem com número.' };
  if (an.metaPesada(meta, an.mes(casalId).entradas)) return { tipo: 'texto', titulo: `Confiram o valor de ${meta.nome}`, texto: `Está anotado *${f(meta.alvo)}*, que pede ${f(meta.por_mes)} por mês. Se o valor certo for outro, me digam: _a ${meta.nome.split(' ')[0].toLowerCase()} custa 5 mil_.` };
  return { tipo: 'texto', titulo: 'Repitam a semana', texto: `Não há nada fora do normal.${meta && meta.por_semana ? ` Guardem ${f(meta.por_semana)} para *${meta.nome}* e sigam no ritmo.` : ''}` };
}
function aceitar(casalId) {
  const c = dom.casal(casalId); const f = (v) => fmt(v, c.moeda); const k = feedback(casalId).conselho; if (k.aceito) return { ja: true, titulo: k.titulo };
  if (k.tipo === 'teto') { const nome = um('SELECT nome FROM categorias WHERE id=?', k.categoria_id).nome; rodar('INSERT INTO combinados(casal_id,semana,texto,categoria_id,teto) VALUES(?,?,?,?,?)', casalId, k.semana, `${nome} até ${f(k.teto)}`, k.categoria_id, k.teto); return { titulo: `${nome} até ${f(k.teto)}`, semana: k.semana }; }
  if (k.tipo === 'limite') { mt.salvarPlano(casalId, k.semana, { limite: k.limite }); return { titulo: `Limite da semana: ${f(k.limite)}`, semana: k.semana }; }
  return null;
}

/* ---------- convite de patrimônio ----------
   Só para quem fechou o mês com sobra, não está no vermelho e não tem dívida com juros. Quem disser não, não recebe de novo. */
const destino = () => (cfg('oferta_ligada') !== '0' && (canonico(cfg('oferta_whatsapp')) || cfg('link_consultoria'))) || null;
function sobra(casalId, mes) { const h = D.hoje(dom.casal(casalId).fuso); const m = mes || D.somarMeses(h.slice(0, 7), -1); const x = an.comparar(casalId, m, m).a; return { mes: m, nome: x.nome, valor: x.saldo - x.guardado, saldo: x.saldo, n: x.n, entrou: x.entrou }; }
function oferta(casalId, mes) {
  const c = dom.casal(casalId); const hoje = D.hoje(c.fuso); if (!destino() || c.oferta_pausa && c.oferta_pausa > hoje) return null; if (um("SELECT 1 FROM interesses WHERE casal_id=? AND criado>=datetime('now','-120 days')", casalId)) return null;
  const s = sobra(casalId, mes); const minimo = (+String(cfg('oferta_minimo')).replace(',', '.') || 200) * 100; if (s.n < 5 || !s.entrou || s.valor < minimo) return null; const antes = sobra(casalId, D.somarMeses(s.mes, -1)); if (antes.n >= 5 && antes.saldo < 0) return null;
  if (um('SELECT 1 FROM dividas WHERE casal_id=? AND quitada=0 AND juros>0', casalId)) return null; const r = mt.renda(casalId); if (r.valor && r.fixas > r.valor) return null;
  return { ...s, quem: cfg('oferta_nome'), sobre: cfg('oferta_descricao'), link: cfg('link_consultoria') || null };
}
const textoOferta = (o, f) => `🏡 *${maius(o.nome)} fechou com ${f(o.valor)} de sobra.* Parabéns, isso não acontece por acaso.\n\nSe vocês acham que conseguem fazer sobrar esse valor todo mês, dá para montar uma estratégia de patrimônio com ele, numa conversa com ${o.quem}, ${o.sobre}. É um convite, sem compromisso.\n\nQuer saber mais? Responda *tenho interesse*. Se não quiser receber esse convite, responda *sem convites*.`;
function registrarInteresse(m, valor) {
  const c = dom.casal(m.casal_id); if (um("SELECT 1 FROM interesses WHERE casal_id=? AND criado>=datetime('now','-30 days')", c.id)) return false; rodar('INSERT INTO interesses(casal_id,membro_id,nome,telefone,valor) VALUES(?,?,?,?,?)', c.id, m.id, m.nome, m.telefone, valor || null);
  const t = canonico(cfg('oferta_whatsapp')); if (t) require('./canais').enfileirar(null, `🏡 *Novo interessado em patrimônio*\n${m.nome} (${c.nome})\nWhatsApp: https://wa.me/${m.telefone}\n${valor ? `Sobra por mês: ${fmt(valor, c.moeda)}\n` : ''}\nEla ou ele autorizou o contato pelo ${cfg('produto_nome')}.`, t); return true;
}
const pausarOferta = (casalId, dias) => rodar('UPDATE casais SET oferta_pausa=? WHERE id=?', D.somarDias(D.hoje(dom.casal(casalId).fuso), dias), casalId);
module.exports = { feedback, aceitar, tetos, oferta, textoOferta, sobra, registrarInteresse, pausarOferta, destino };
