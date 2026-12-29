/* O relatório em PDF: quanto entrou, quanto saiu, a parte de cada um e todos os gastos, um por um. */
const { cfg } = require('./db'); const { fmt } = require('./dinheiro'); const D = require('./datas'); const dom = require('./dominio'); const an = require('./analise'); const gs = require('./gastos'); const pdf = require('./pdf');
const C = { escuro: '#0E3432', creme: '#F6F1E6', papel: '#FBF8F1', ouro: '#E3C08A', verde: '#5FA39B', areia: '#D8AE6B', tinta: '#1B2B29', fraco: '#5E6B66', linha: '#DDD8CB', trilho: '#EAE6DB', alerta: '#A8361D' };
const PESSOA = ['#1F6FA3', '#C08A2E']; const FORMA = { credito: 'Crédito', debito: 'Débito', pix: 'Pix', dinheiro: 'Dinheiro', boleto: 'Boleto' };
const M = 48; const FIM = 780; const maius = (s) => s[0].toUpperCase() + s.slice(1);
const porExtenso = (d, ano) => `${+d.slice(8)} de ${D.nomeMes(d.slice(0, 7))}${ano ? ` de ${d.slice(0, 4)}` : ''}`;
function titulos(c, p, so, hoje) {
  const ate = p.ate > hoje ? hoje : p.ate; const cheio = gs.mesCheio(p); const mes = `${D.nomeMes(p.de.slice(0, 7))} de ${p.de.slice(0, 4)}`; const inter = p.de === ate ? porExtenso(p.de, true) : p.de.slice(0, 7) === ate.slice(0, 7) ? `${+p.de.slice(8)} a ${porExtenso(ate, true)}` : `${porExtenso(p.de)} a ${porExtenso(ate, true)}`;
  const nome = cheio ? mes : inter; return { titulo: so ? `Gastos de ${so.nome}` : cheio ? maius(mes) : 'Relatório dos gastos', periodo: `${cheio ? 'De ' : ''}${inter}${p.ate > hoje && cheio ? ', mês em andamento' : ''}`, nome, arquivo: `Relatorio ${so ? so.nome + ' ' : ''}${cheio ? mes : `${D.curta(p.de)} a ${D.curta(ate)}`.replace(/\//g, '-')}`.normalize('NFD').replace(/[^\w .-]/g, '') + '.pdf' };
}
function marca(d, x, y, e) { d.bola(x + 22 * e, y + 20 * e, 17 * e, C.verde).bola(x + 42 * e, y + 20 * e, 17 * e, C.areia); d.forma([['M', 32, 6.3], ['C', 41.5, 13, 41.5, 27, 32, 33.7], ['C', 22.5, 27, 22.5, 13, 32, 6.3]], x, y, e, C.creme); }

/* { periodo, quem: 'eu' | 'par' | null }. Devolve null quando não há nada no período */
function montar(m, { periodo = null, quem = null } = {}) {
  const c = dom.casal(m.casal_id); const hoje = D.hoje(c.fuso); const f = (v) => fmt(v, c.moeda).replace(/^(-?\D+[\d.]+)$/, '$1,00'); const p = periodo || gs.doMes(c.id); const x = gs.partes(c.id, p); const dois = x.pessoas.length > 1; const alvo = dois ? gs.membroDe(m, quem) : null; const so = alvo && x.pessoas.find((q) => q.id === alvo.id);
  const itens = so ? x.itens.filter((l) => l.membro_id === so.id) : x.itens; const entra = so ? x.entradas.filter((l) => l.membro_id === so.id) : x.entradas; if (!itens.length && !entra.length) return null;
  const gasto = an.soma(itens); const entrada = an.soma(entra); const T = titulos(c, p, so, hoje); const produto = cfg('produto_nome'); const corDe = new Map(x.pessoas.map((q, i) => [q.id, PESSOA[i] || PESSOA[0]])); const nomes = x.pessoas.map((q) => q.nome).join(' e ');
  const d = pdf.novo({ titulo: `${T.titulo}, ${nomes}`, autor: produto }); const dir = d.L - M; let y = 0;
  const nova = () => { d.pagina(); d.texto(T.titulo + (so || gs.mesCheio(p) ? '' : `, ${T.nome}`), M, 40, { tam: 9, c: C.fraco }).texto(so ? `Só ${so.nome}` : nomes, dir, 40, { tam: 9, c: C.fraco, al: 'dir' }).linha(M, 50, dir); y = 80; }; const falta = (h) => { if (y + h > FIM) { nova(); return true; } return false; };
  const secao = (t, h = 60, sub = '') => { falta(h + 40); d.texto(t, M, y, { tam: 17, f: 'titulo', c: C.escuro }); y += sub ? 16 : 22; if (sub) { y = d.corrido(sub, M, y, dir - M, { tam: 9.5, c: C.fraco }) + 10; } };
  /* capa */
  d.pagina(); d.caixa(0, 0, d.L, 196, C.escuro); marca(d, M - 5, 34, 0.62); d.texto(produto, M + 42, 51, { tam: 13, f: 'forte', c: C.creme }).texto(`Feito em ${D.curta(hoje)}/${hoje.slice(0, 4)}, às ${D.partes(c.fuso).hora}`, dir, 51, { tam: 9, c: '#B9CBC5', al: 'dir' });
  d.texto(d.cabe(T.titulo, dir - M, 36, 'titulo'), M, 126, { tam: 36, f: 'titulo', c: C.creme }).texto(so ? 'Só o que essa pessoa anotou e recebeu' : nomes, M, 150, { tam: 12, f: 'forte', c: C.ouro }).texto(T.periodo, M, 168, { tam: 10.5, c: '#D5E0DA' }); y = 232;
  /* números */
  const res = entrada - gasto; const prev = an.soma(entra.filter((l) => l.situacao === 'previsto')); const cols = [['Entradas', f(entrada), prev ? `${f(prev)} ainda previsto` : `${entra.length} ${entra.length === 1 ? 'entrada' : 'entradas'}`, C.escuro], ['Gastos', f(gasto), `${itens.length} ${itens.length === 1 ? 'gasto' : 'gastos'}`, C.escuro], [res >= 0 ? 'Entrou a mais' : 'Saiu a mais', f(Math.abs(res)), 'Entradas menos gastos', res < 0 ? C.alerta : C.escuro]];
  const lc = (dir - M) / 3; cols.forEach(([t, v, s, k], i) => { const x0 = M + i * lc + (i ? 16 : 0); d.texto(t, x0, y, { tam: 10, c: C.fraco }).texto(v, x0, y + 27, { tam: d.largura(v, 23, 'titulo') > lc - 20 ? 18 : 23, f: 'titulo', c: k }).texto(s, x0, y + 44, { tam: 9, c: C.fraco }); if (i) d.caixa(M + i * lc, y - 8, 0.7, 56, C.linha); }); y += 82;
  if (so) { const o = x.pessoas.find((q) => q.id !== so.id); d.caixa(M, y - 8, dir - M, x.entrada ? 68 : 54, '#FBF0D8', 8); d.texto(`Este relatório mostra só ${so.nome}. Não é o total dos dois.`, M + 16, y + 12, { tam: 11, f: 'forte', c: C.tinta }).texto(d.cabe(`Juntos, ${nomes} gastaram ${f(x.gasto)}: ${so.nome} fez ${so.pg} e ${o.nome}, ${o.pg}.`, dir - M - 32, 10), M + 16, y + 30, { tam: 10, c: C.tinta }); if (x.entrada) { d.texto(d.cabe(`Das entradas, que somam ${f(x.entrada)}, ${so.nome} trouxe ${so.pe}.`, dir - M - 32, 10), M + 16, y + 45, { tam: 10, c: C.tinta }); y += 14; } y += 78; }
  /* a parte de cada um */
  if (dois && !so) {
    secao('A parte de cada um'); y += 2;
    for (const [t, k, pk, total] of [['Entradas', 'entrada', 'pe', x.entrada], ['Gastos', 'gasto', 'pg', x.gasto]]) {
      if (!total) continue; d.texto(t, M, y, { tam: 11, f: 'forte' }).texto(f(total), dir, y, { tam: 11, f: 'forte', al: 'dir' }); y += 9; const partes = [...x.pessoas.map((q) => ({ nome: q.nome, v: q[k], pc: q[pk], c: corDe.get(q.id) })), ...(k === 'entrada' && x.comum ? [{ nome: 'Dos dois', v: x.comum, pc: gs.pct(x.comum, total), c: '#8A948F' }] : [])]; const vis = partes.filter((q) => q.v > 0); let x0 = M; const w = dir - M - (vis.length - 1) * 2; vis.forEach((q) => { const l = Math.max(3, (q.v / total) * w); d.caixa(x0, y, Math.min(l, dir - x0), 13, q.c, 2); x0 += l + 2; }); y += 30; const lp = (dir - M) / partes.length;
      partes.forEach((q, i) => { const xp = M + i * lp; d.bola(xp + 4, y - 3.5, 4, q.c).texto(q.nome, xp + 14, y, { tam: 10.5 }); const xn = xp + 14 + d.largura(q.nome, 10.5) + 8; d.texto(q.pc, xn, y, { tam: 10.5, f: 'forte' }).texto(f(q.v), xn + d.largura(q.pc, 10.5, 'forte') + 8, y, { tam: 10.5, c: C.fraco }); }); y += 28;
    } y += 8;
  }
  /* categorias */
  const cats = an.porCategoria(itens); const duas = dois && !so;
  if (cats.length) {
    secao('Para onde foi o dinheiro', 80); const cx = duas ? [dir - 212, dir - 126, dir - 42, dir] : [null, null, dir - 42, dir]; const bx = M + 142; const bw = (duas ? cx[0] - 66 : dir - 120) - bx; const topo = cats[0].total; const cab = () => { if (duas) x.pessoas.forEach((q, i) => { const w = d.largura(d.cabe(q.nome, 66, 9), 9); d.texto(d.cabe(q.nome, 66, 9), cx[i], y, { tam: 9, c: C.fraco, al: 'dir' }).bola(cx[i] - w - 7, y - 3, 3, corDe.get(q.id)); }); d.texto('Total', cx[2], y, { tam: 9, c: C.fraco, al: 'dir' }).texto('%', cx[3], y, { tam: 9, c: C.fraco, al: 'dir' }); y += 7; d.linha(M, y, dir); y += 15; }; cab();
    for (const k of cats) { if (falta(20)) cab(); const xs = itens.filter((l) => (k.id === null ? l.particular : !l.particular && l.categoria_id === k.id)); d.texto(d.cabe(k.nome, 134, 10), M, y, { tam: 10 }); let b = bx; const cheio = (k.total / topo) * bw; (duas ? x.pessoas : [so || x.pessoas[0]]).forEach((q) => { const v = an.soma(xs.filter((l) => l.membro_id === q.id)); if (v) { const w = Math.max(1.5, (v / k.total) * cheio); d.caixa(b, y - 7.5, w, 8, corDe.get(q.id), 1.5); b += w + 1.2; } }); if (duas) x.pessoas.forEach((q, i) => { const v = an.soma(xs.filter((l) => l.membro_id === q.id)); d.texto(v ? f(v) : '–', cx[i], y, { tam: 9.5, c: C.fraco, al: 'dir' }); }); d.texto(f(k.total), cx[2], y, { tam: 10, f: 'forte', al: 'dir' }).texto(gs.pct(k.total, gasto).replace('menos de 1%', '< 1%').replace('mais de 99%', '> 99%'), cx[3], y, { tam: 9.5, c: C.fraco, al: 'dir' }); y += 20; }
    y += 18;
  }
  /* um por um */
  if (itens.length) {
    nova(); const temPart = itens.some((l) => l.particular); secao(so ? `Todos os gastos de ${so.nome}, um por um` : 'Todos os gastos, um por um', 80, `Agrupados por categoria, da maior para a menor.${duas ? ' Ao lado de cada gasto, quem fez.' : ''}${temPart ? ' Os gastos particulares aparecem só com o valor.' : ''}`); const cq = M + 262; const cf = M + 352;
    const cab = () => { d.texto('Dia', M, y, { tam: 8.5, c: C.fraco }).texto('O que foi', M + 42, y, { tam: 8.5, c: C.fraco }); if (duas) d.texto('Quem', cq, y, { tam: 8.5, c: C.fraco }); d.texto('Pagamento', cf, y, { tam: 8.5, c: C.fraco }).texto('Valor', dir - 8, y, { tam: 8.5, c: C.fraco, al: 'dir' }); y += 14; }; cab(); y += 6;
    for (const k of cats) {
      if (falta(56)) { cab(); y += 6; } const xs = itens.filter((l) => (k.id === null ? l.particular : !l.particular && l.categoria_id === k.id)); const topo = (cont) => { d.caixa(M, y - 13, dir - M, 21, '#EDF3EF', 4); d.texto(k.nome + (cont ? ' (continuação)' : ''), M + 8, y + 1, { tam: 10.5, f: 'forte', c: C.escuro }); if (!cont) { const w = d.largura(k.nome, 10.5, 'forte'); d.texto(`${xs.length} ${xs.length === 1 ? 'gasto' : 'gastos'}`, M + 16 + w, y + 1, { tam: 9, c: C.fraco }).texto(f(k.total), dir - 8, y + 1, { tam: 10.5, f: 'forte', c: C.escuro, al: 'dir' }); } y += 24; }; topo(false);
      for (const l of xs) { if (falta(18)) { cab(); y += 6; topo(true); } const nome = l.particular ? 'Gasto particular' : `${l.descricao}${l.parcela ? ` ${l.parcela}/${l.parcelas}` : ''}`; d.texto(D.curta(l.data), M, y, { tam: 9.5, c: C.fraco }).texto(d.cabe(nome, (duas ? 212 : 300), 10), M + 42, y, { tam: 10 }); if (duas) d.bola(cq + 3, y - 3.3, 3, corDe.get(l.membro_id) || C.fraco).texto(d.cabe(l.membro || '', 70, 9.5), cq + 11, y, { tam: 9.5 }); d.texto(l.particular ? '' : d.cabe(FORMA[l.forma] || l.forma || '', 80, 9.5), cf, y, { tam: 9.5, c: C.fraco }).texto(f(l.valor), dir - 8, y, { tam: 10, al: 'dir' }); y += 7; d.linha(M, y, dir, '#EEEADF', 0.5); y += 12; }
      y += 14;
    }
    falta(40); y += 2; d.linha(M, y - 12, dir, C.escuro, 1).texto(so ? `Total de ${so.nome}` : 'Total dos gastos', M, y + 4, { tam: 11.5, f: 'forte', c: C.escuro }).texto(f(gasto), dir - 8, y + 4, { tam: 11.5, f: 'forte', c: C.escuro, al: 'dir' }); y += 44;
  }
  if (entra.length) {
    secao(so ? `Entradas de ${so.nome}` : 'Entradas', 70); const cq = M + 262; const cs = M + 352; for (const l of entra) { falta(18); d.texto(D.curta(l.data), M, y, { tam: 9.5, c: C.fraco }).texto(d.cabe(l.nome, duas ? 212 : 300, 10), M + 42, y, { tam: 10 }); if (duas) d.bola(cq + 3, y - 3.3, 3, corDe.get(l.membro_id) || '#8A948F').texto(d.cabe(l.pessoa || 'Dos dois', 70, 9.5), cq + 11, y, { tam: 9.5 }); d.texto(l.situacao === 'previsto' ? 'Prevista' : 'Recebida', cs, y, { tam: 9.5, c: C.fraco }).texto(f(l.valor), dir - 8, y, { tam: 10, al: 'dir' }); y += 7; d.linha(M, y, dir, '#EEEADF', 0.5); y += 12; }
    falta(30); y += 6; d.linha(M, y - 12, dir, C.escuro, 1).texto('Total das entradas', M, y + 4, { tam: 11.5, f: 'forte', c: C.escuro }).texto(f(entrada), dir - 8, y + 4, { tam: 11.5, f: 'forte', c: C.escuro, al: 'dir' });
  }
  const tot = d.total(); for (let i = 0; i < tot; i++) d.ir(i).texto(`Feito pelo ${produto} com o que ${dois ? 'vocês anotaram' : 'você anotou'}.`, M, 812, { tam: 8.5, c: C.fraco }).texto(`Página ${i + 1} de ${tot}`, dir, 812, { tam: 8.5, c: C.fraco, al: 'dir' });
  return { buffer: d.fechar(), nome: T.arquivo, mime: 'application/pdf', titulo: so ? `Gastos de ${so.nome}, ${T.nome}` : `Relatório de ${T.nome}`, gasto, entrada, itens: itens.length, paginas: tot };
}
module.exports = { montar };
