/* Frases que falam de algo JÁ anotado: corrigir, somar, tirar, trocar, apagar, dizer que é entrada, que foi outro dia, que foi o par.
   Devolve { tipo:'ajustar', ... } ou null. Nada aqui grava: quem aplica é assessor.js. */
const { semAcento, reconhecer, temTermo, nomeCurto } = require('./categorias');
const { lerNumero } = require('./dinheiro');

const N = String.raw`(?:r\$|us\$|\$)?\s*\d[\d.,]*(?:\s*mil\b|k\b)?(?:\s*(?:reais|real|conto|contos|pila|pilas|dolares|dolar|mangos|pau|paus))?`;
const so = (re) => new RegExp(`^(?:${re})$`);

/* "vinte e cinco reais" -> "25 reais" */
const UN = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900, mil: 1000 };
function porExtenso(texto) {
  const ps = String(texto).split(/(\s+)/); const r = []; const limpa = (p) => semAcento(p || '').replace(/[.,;!?]+$/, '');
  for (let i = 0; i < ps.length; i++) {
    if (!(limpa(ps[i]) in UN)) { r.push(ps[i]); continue; }
    const vals = [UN[limpa(ps[i])]]; let j = i; // junta "cento e vinte e cinco"; só emenda quando o próximo é menor
    while (!/[.,;!?]$/.test(ps[j])) {
      const e = limpa(ps[j + 2]) === 'e'; const k = e ? j + 4 : j + 2; const v = UN[limpa(ps[k])]; if (v === undefined) break; const u = vals[vals.length - 1];
      if (v === 1000 ? !e && !vals.includes(1000) : (e || u === 1000) && (u >= 20 && v < 10 || u >= 100 && v < 100 || u === 1000 && v < 1000)) { vals.push(v); j = k; } else break;
    }
    const m = vals.indexOf(1000); const soma = (xs) => xs.reduce((a, b) => a + b, 0); const total = m < 0 ? soma(vals) : (m ? soma(vals.slice(0, m)) : 1) * 1000 + soma(vals.slice(m + 1));
    const depois = limpa(ps[j + 2]); const antes = limpa(ps[i - 2]); const dinheiro = /^(reais|real|contos?|pilas?|dolares|dolar|mangos)$/.test(depois);
    // "um pix", "duas pizzas" e "2 mil" ficam como estão
    if ((total >= 11 || dinheiro) && !/^\d/.test(antes) && !(vals.length === 1 && total === 1000 && !dinheiro && !/^(de|em|no|na|com|pro|pra)$/.test(depois))) { r.push(String(total) + (ps[j].match(/[.,;!?]+$/) || [''])[0]); i = j; } else r.push(ps[i]);
  }
  return r.join('').replace(/(\d+)\s*(?:reais|real)\s+e\s+(\d{1,2})\s*(?:centavos?|cents?)\b/gi, (_, a, b) => `${a},${b.padStart(2, '0')}`).replace(/(?<![\d,.])(\d{1,2})\s*centavos?\b/gi, (_, b) => `0,${b.padStart(2, '0')}`);
}

const GENERICO = /^(isso|esse|essa|este|esta|aquele|aquela|ele|ela|valor|o valor|total|gasto|compra|lancamento|ultimo|ultima|certo|correto|o|a|essa compra|esse gasto|esse valor|esse ultimo|preco|conta|despesa|registro)$/;
const enxugar = (s) => { let x = String(s || '').replace(/[,.:;!]+/g, ' ').replace(/\s+/g, ' ').trim(); for (let i = 0; i < 4; i++) x = x.replace(/^(o|a|os|as|esse|essa|este|esta|aquele|aquela|isso|do|da|de|no|na|meu|minha|nosso|nossa|gasto|compra|lancamento|valor|ultimo|ultima|que|com|conta|entrada|registro|e)(\s+|$)/, ''); return x.trim(); };
/* Acha entre os recentes por nome ou categoria */
function porNome(nome, recentes) {
  const n = semAcento(nome); if (!n || n.length < 2) return []; const cat = reconhecer(n, 'despesa') || reconhecer(n, 'receita');
  const a = recentes.filter((r) => { const d = semAcento(r.descricao); return d === n || temTermo(n, d) || temTermo(d, n); }); if (a.length) return a;
  const ps = n.split(/\s+/).filter((p) => p.length > 3); const b = recentes.filter((r) => ps.some((p) => temTermo(semAcento(r.descricao), p))); if (b.length) return b;
  return recentes.filter((r) => temTermo(n, semAcento(r.categoria || '')) || (cat && cat.chave && r.chave === cat.chave && ['posto', 'gasolina', 'combustivel', 'lanche', 'comida'].includes(n)));
}

/* O que a frase diz sobre o lançamento: valor, tipo, dia, forma, quem, categoria */
function predicado(p, ctx, lerData, FORMAS) {
  const num = (x) => lerNumero(String(x).replace(/r\$|us\$|\$/g, ''), ctx.moeda || 'BRL'); let m; p = p.replace(/[.,;!\s]+$/, '').trim();
  if (!p) return null;
  if ((m = p.match(so(`(?:so |apenas |uns |na verdade |de )?(${N})(?: (?:certo|certinho|na verdade|no total|ao todo|so|mesmo))?`)))) return { op: 'valor', valor: num(m[1]) };
  if ((m = p.match(so(`(${N}),? (?:e )?(?:nao|em vez de|ao inves de|no lugar de) (?:e |era |foi |de )?(${N})`)))) return { op: 'valor', valor: num(m[1]), de: num(m[2]) };
  if ((m = p.match(so(`(${N}) (?:no |na |de |do |da |pro |para o |para a )(.+)`))) && !/\d/.test(m[2])) return { op: 'valor', valor: num(m[1]), nome: enxugar(m[2]) };
  if (so('(uma? |de |como )?(entrada|receita|ganho|renda|recebid[oa]|recebimento|dinheiro que (entrou|recebi|ganhei|recebemos)|recebimento|credito que recebi)( e nao (uma? )?(gasto|despesa|saida))?').test(p)) return { op: 'tipo', novo: 'receita' };
  if (so('(uma? |de |como )?(gasto|despesa|saida|pagamento)( mesmo)?( e nao (uma? )?(entrada|receita|ganho))?').test(p)) return { op: 'tipo', novo: 'despesa' };
  if (so('(engano|errado|repetid[oa]|duplicad[oa]|sem querer|um engano|um erro|lancad[oa] errad[oa])').test(p)) return { op: 'apagar' };
  if (so('(um )?(gasto )?(particular|pessoal|so meu|so minha|segredo|surpresa)').test(p)) return { op: 'particular', novo: true };
  if (so('(um )?(gasto )?(do casal|da casa|nosso|dos dois|de nos dois)').test(p)) return { op: 'particular', novo: false };
  if ((m = p.match(/^(?:em |parcelad[oa] em |dividid[oa] em )?(\d{1,2})\s*(?:x|vezes|parcelas)(?: sem juros)?$/)) && +m[1] >= 2 && +m[1] <= 60) return { op: 'parcelas', novo: +m[1] };
  if (so('(eu|eu que paguei|eu quem pagou|eu quem paguei|meu|por mim)').test(p)) return { op: 'quem', novo: 'eu' };
  { const q = p.replace(/^(o|a|pel[oa]|do|da)\s+/, '').replace(/\s+(que|quem)\s+(pagou|gastou|comprou|fez)$/, ''); const par = ctx.par ? semAcento(ctx.par) : null; if (ctx.par && (q === par || /^(ele|ela|meu marido|minha esposa|minha mulher|meu esposo|marido|esposa|mulher|meu par|meu bem)$/.test(q))) return { op: 'quem', novo: 'par' }; if (q === semAcento(ctx.membro && ctx.membro.nome || '')) return { op: 'quem', novo: 'eu' }; }
  if (!/\d+\s*(x|vezes)/.test(p)) { const d = lerData(p, ctx.hoje); if (d && d[0] <= ctx.hoje && !p.replace(d[1], ' ').replace(/\b(na|no|em|a|de|do|da|noite|manha|tarde|passad[ao]|feira|mesmo|que|compra|gasto)\b/g, ' ').trim()) return { op: 'data', data: d[0] }; }
  for (const f of ctx.formas || []) if (temTermo(p, semAcento(f)) && p.replace(semAcento(f), ' ').replace(/\b(no|na|com|o|a|cartao|conta|pelo|pela|do|da)\b/g, ' ').trim() === '') return { op: 'forma', novo: f };
  for (const [f, re] of FORMAS) if (re.test(p) && !p.replace(re, ' ').replace(/\b(no|na|do|da|de|pelo|com|o|a|em|via)\b/g, ' ').trim()) return { op: 'forma', novo: f };
  return null;
}

function lerAjuste(texto, ctx, ajudantes) {
  const { lerData, categoriaPorNome, FORMAS } = ajudantes; const recentes = ctx.recentes || []; const num = (x) => lerNumero(String(x).replace(/r\$|us\$|\$/g, ''), ctx.moeda || 'BRL');
  let t = semAcento(texto).replace(/\s+/g, ' ').trim(); if (!t || /\?$/.test(t) || t.length > 140) return null; t = t.replace(/[.!]+$/, '');
  const aj = (x) => ({ tipo: 'ajustar', ...x }); let m; let corr = false;
  // "não, na verdade...", "opa, errei:"
  for (let i = 0; i < 4; i++) { const x = t.replace(/^(nao|na verdade|na real|opa|ops|eita|errei|me enganei|corrige|corrigir|corrigindo|correcao|corrija|perdao|desculpa|desculpe|alias|quer dizer|quero dizer|pera|pera ai|espera|perai|mentira|digo|esta errado|ta errado|foi errado|lancei errado|coloquei errado|anotei errado|isso esta errado)\s*[,.:;]+\s*|^(na verdade|na real|errei|me enganei|corrige|corrigir|corrigindo|corrija|alias|quer dizer|opa|ops)\s+(?:que\s+|ai\s+|isso\s+)?/, ''); if (x === t) break; if (!x) return null; t = x.trim(); corr = true; }
  if (so('(nao |nao e isso |nao foi isso )?((isso |ficou |tava |estava |ta |esta |foi |o valor (ta|esta|tava) |o ultimo (ta|esta|tava) )*errad[oa]( (o valor|o ultimo|isso|ai))?|errei|lancei errado|coloquei errado|anotei errado|nao (e|foi|era) (isso|assim)|entendeu errado|voce entendeu errado|corrigir|corrige|corrige isso|quero corrigir|ta tudo errado)').test(t)) return { tipo: 'errado' };

  // repetido
  if (so('(isso |esse |esse gasto |essa compra )?(ja (tinha|havia|estava|tava) (anotad[oa]|lancad[oa]|registrad[oa]|colocado|falado|mandado|dito)( isso| esse| essa)?|ja (anotei|lancei|registrei|mandei|falei|coloquei)( isso| esse| essa| antes)?|(e|era|foi) (o |a )?mesm[oa]( (gasto|compra|valor|lancamento))?|(lancou|anotou|registrou|foi|entrou|contou|esta|ta|ficou|saiu|apareceu) (duas vezes|dobrado|em dobro|repetid[oa]|duplicad[oa])|repetid[oa]|duplicad[oa]|ta repetido|duplicou)').test(t)) return aj({ op: 'repetido' });
  if (so('(apaga|apagar|exclui|excluir|remove|tira|cancela) (um|uma|um deles|uma delas|um dos dois|o repetido|a repetida|o duplicado|a duplicada|um so)').test(t)) return aj({ op: 'repetido' });
  // apagar
  if ((m = t.match(/^(?:pode |favor |quero |por favor )?(?:apaga|apagar|apague|exclui|excluir|exclua|remove|remover|remova|deleta|deletar|cancela|cancelar|desconsidera|desconsiderar|desconsidere|ignora|tira|tirar|retira|retirar|esquece)\s+(.+)$/)) && !/\b(assinatura|conta|contas|lembrete|sonho|meta|limite|reuniao)\b/.test(m[1])) {
    let r = m[1].replace(/\b(por favor|ai|dai|que (eu )?(lancei|anotei|coloquei|mandei))\b/g, ' ').replace(/\s+/g, ' ').trim(); let k;
    if ((k = r.match(so(`(?:mais )?(${N})(?: (?:do|da|de|no|na|desse|dessa|disso|dele|dela)(?: (.+))?)?`))) && /^(?:pode |favor |quero |por favor )?(tira|tirar|retira|retirar|remove)/.test(t)) return aj({ op: 'subtrair', valor: num(k[1]), nome: enxugar(k[2]) || null });
    if (/^(tudo|todos|todas|todos os (gastos|lancamentos)|tudo isso)$/.test(r)) return aj({ op: 'apagar_tudo' });
    if ((k = r.match(/^(?:os |as )?(dois|duas|tres|2|3|4|5)(?: ultim[oa]s?)?(?: (?:gastos|lancamentos))?$|^(?:os |as )ultim[oa]s (dois|duas|tres|2|3|4|5)/))) return aj({ op: 'apagar', quantos: { dois: 2, duas: 2, tres: 3 }[k[1] || k[2]] || +(k[1] || k[2]) });
    if ((k = r.match(so(`(.*?)\\s*\\b(?:de )?(${N})`)))) return aj({ op: 'apagar', nome: enxugar(k[1]) || null, de: num(k[2]) });
    const nome = enxugar(r); if (!nome || GENERICO.test(nome)) return aj({ op: 'apagar' }); const itens = nome.split(/\s+e\s+/); if (itens.length > 1 && itens.every((x) => porNome(enxugar(x), recentes).length)) return aj({ op: 'apagar', nomes: itens.map(enxugar) }); return aj({ op: 'apagar', nome });
  }
  // somar
  if ((m = t.match(so(`(?:soma|somar|some|acrescenta|acrescentar|adiciona|adicionar|adicione|aumenta|aumentar|inclui|junta|coloca mais|poe mais|bota mais|mais|e mais|faltou|faltaram|faltou somar|faltou colocar|esqueci|esqueci de somar|esqueci de colocar|esqueci de anotar|esqueci mais)(?: mais| ai| ainda| tambem)? (${N})(?:,? (?:(no|na|ao|nesse|nessa|nisso|a esse|a isso|em cima|nele|nela|pro|ai|tambem)|(do|da|de|dos|das|com|para|pra))(?: (.+))?)?`)))) {
    const nome = enxugar(m[4]); const achou = nome && !GENERICO.test(nome) ? porNome(nome, recentes) : [];
    if (!nome || GENERICO.test(nome) || (achou.length && m[2])) return aj({ op: 'somar', valor: num(m[1]), nome: nome && !GENERICO.test(nome) ? nome : null });
    return { tipo: 'relancar', texto: `${m[1]} de ${nome}` }; // "esqueci 12 do pão": é outro item
  }
  if ((m = t.match(so(`(?:aumenta|soma|acrescenta|sobe) (.+?) (?:em|mais) (${N})`)))) return aj({ op: 'somar', valor: num(m[2]), nome: enxugar(m[1]) || null });
  if ((m = t.match(so(`(?:diminui|desconta|abate|subtrai|reduz|teve desconto de|tive desconto de|deu desconto de|com desconto de)(?: mais)?(?: (.+?) (?:em|de))? (${N})(?: (?:do|da|no|na|de) (.+))?`)))) { const nome = enxugar(m[1] || m[3]); return aj({ op: 'subtrair', valor: num(m[2]), nome: nome && !GENERICO.test(nome) && !/^desconto$/.test(nome) ? nome : null }); }
  if ((m = t.match(so(`(?:teve|tive|tivemos|deu|deram|ganhei|consegui)(?: um| uns)? (${N}) de desconto(?: (?:no|na) (.+))?`)))) return aj({ op: 'subtrair', valor: num(m[1]), nome: enxugar(m[2]) || null });
  // trocar 85 por 95 / substitui por gasolina 100
  if ((m = t.match(so(`(?:troca|trocar|substitui|substituir|substitua|muda|mudar|altera|alterar) (?:o |os |de )?(${N}) (?:por|para|pra) (${N})`)))) return aj({ op: 'valor', valor: num(m[2]), de: num(m[1]) });
  if ((m = t.match(so(`(?:troca|trocar|substitui|substituir|substitua)(?: (?:o |a )?(?:ultimo|esse|essa|isso|(.+?)))? (?:por|pelo|pela) (?:(.+?) (?:de |por )?(${N})|(${N}) (?:de |no |na |do |da )(.+))`)))) { const novo = enxugar(m[2] || m[5]); const nome = enxugar(m[1]); if (novo) return aj({ op: 'trocar', nome: nome && !GENERICO.test(nome) ? nome : null, novoNome: novo, valor: num(m[3] || m[4]) }); }
  // muda o mercado para 95 / muda para lazer / muda o nome para X
  if ((m = t.match(/^(?:muda|mudar|mude|altera|alterar|altere|troca|trocar|troque|corrige|corrigir|corrija|atualiza|atualizar|ajusta|ajustar|passa|passar|coloca|colocar|deixa|deixar|poe|bota|classifica|classificar|marca|marcar|categoria|move|mover|lanca|lancar|anota|anotar|registra)\s+(.*?)\s*\b(?:para|pra|pro|por|como|em|no|na|de|com|e|:)\s+(.+)$/)) || (corr && (m = t.match(so(`(.+?),? (?:para|pra|e|de|com|sao) (${N})`))))) {
    let nome = enxugar(m[1].replace(/^(a categoria|o nome|a descricao|o tipo|a data|o dia|o valor)\b/, '')); if (GENERICO.test(nome)) nome = ''; const campo = (m[1].match(/^(?:a |o )?(categoria|nome|descricao)/) || [])[1]; const alvo = { nome: nome || null }; const num1 = nome.match(so(N)) ? num(nome) : null; if (num1) { alvo.nome = null; alvo.de = num1; }
    if (campo === 'nome' || campo === 'descricao') return aj({ op: 'nome', novo: m[2], ...alvo });
    if (alvo.nome && !porNome(alvo.nome, recentes).length) { if (/^(coloca|colocar|poe|bota|passa|deixa|marca|lanca|lancar|anota|anotar|registra)/.test(t)) return null; const pr0 = predicado(m[2], ctx, lerData, FORMAS); return pr0 ? aj({ ...pr0, ...alvo }) : null; }
    const pr = predicado(m[2], ctx, lerData, FORMAS); if (pr) return aj({ ...pr, nome: alvo.nome || pr.nome || null, de: pr.de || alvo.de });
    const c = categoriaPorNome(m[2], ctx); if (c && !/\d/.test(m[2])) return aj({ op: 'categoria', novo: c, ...alvo });
  }
  // não foi X, foi Y
  if ((m = t.match(/^(.*?)\b(?:nao (?:foi|e|era|eram|sao)|nem foi)\s+(.+?)[,;.]?\s+(?:e |mas )?(?:sim |foi |e |era |sao |eram |na verdade (?:foi |e |era )?)+(.+)$/)) || (m = t.match(/^(.*?)\b(?:foi|e|era) (.+?)[,]? (?:e )?nao (?:foi |e |era )?(.+)$/)) && (m = [m[0], m[1], m[3], m[2]])) {
    const suj = enxugar(m[1]); const x = m[2].replace(/[,;]+$/, ''); const y = m[3]; const nome = suj && !GENERICO.test(suj) ? suj : null; const pr = predicado(y, ctx, lerData, FORMAS); const vx = x.match(so(N)) ? num(x) : null;
    if (nome && !porNome(nome, recentes).length) return null;
    if (pr) return aj({ ...pr, nome: nome || pr.nome || null, de: vx || pr.de });
    const xn = enxugar(x); if (!/\d/.test(y)) { const c = reconhecer(y, 'despesa', ctx) || reconhecer(y, 'receita', ctx); return aj({ op: 'trocar', nome: nome || (porNome(xn, recentes).length ? xn : null), novoNome: enxugar(y.replace(/^(no|na|em|com|de|do|da)\s+/, '')), categoria: c }); }
  }
  if ((m = t.match(so(`(${N}) nao,? (?:foi |e |era )?(${N})`)))) return aj({ op: 'valor', valor: num(m[2]), de: num(m[1]) });
  // isso não é gasto / eu recebi, não gastei
  if ((m = t.match(/^(.*?)\b(?:nao (?:e|foi|era|sao) (?:um |uma )?(?:gasto|despesa|saida|compra|pagamento))$/))) { const n = enxugar(m[1]); return { tipo: 'nao_e_gasto', nome: n && !GENERICO.test(n) ? n : null }; }
  if (/^(eu |nos |a gente )?(recebi|recebemos|ganhei|ganhamos) (isso|esse|esse dinheiro|esse valor)(,? (e )?nao (gastei|paguei|foi gasto|gastamos))?$/.test(t) && recentes.length) return aj({ op: 'tipo', novo: 'receita' });
  if (so('(isso |esse |esse valor |esse dinheiro |essa )?(eu |nos |a gente )?(recebi|recebemos|ganhei|entrou|caiu na conta)(,? (e )?nao (gastei|paguei|foi gasto|gastamos))?').test(t) && recentes.length && (/nao|isso|esse|essa/.test(t) || corr)) return aj({ op: 'tipo', novo: 'receita' });
  // quem pagou
  if ((m = t.match(/^(.*?)\s*\b(?:quem (?:pagou|gastou|comprou) (?:foi|fui)|foi pag[oa] (?:pelo|pela|por)|(?:foi|fui))\s+(.+?)(?:\s+(?:que|quem) (?:pagou|paguei|gastou|gastei|comprou|comprei))?$/))) { const pr = predicado(m[2], ctx, lerData, FORMAS); const n = enxugar(m[1]); if (pr && pr.op === 'quem' && (!n || GENERICO.test(n) || porNome(n, recentes).length)) return aj({ ...pr, nome: n && !GENERICO.test(n) ? n : null }); }
  // "paguei no cartão", "foi no pix", "parcelei em 3x"
  if ((m = t.match(/^(?:eu |a gente )?(?:paguei|pagamos|passei|parcelei|parcelamos|comprei|dividi|comprei isso|paguei isso)\s+(.+)$/)) && recentes.length) { const pr = predicado(m[1].replace(/^(isso|esse|essa)\s+/, ''), ctx, lerData, FORMAS); if (pr && ['forma', 'parcelas', 'data'].includes(pr.op)) return aj(pr); }
  // SUJEITO foi/era PREDICADO
  if ((m = t.match(/^(.*?)\s*\b(era pra ser|era para ser|tinha que ser|devia ser|ficou em|saiu por|foi|era|eram|foram|e|sao|deu|custou|ficou|saiu|seria)\s+(.+)$/)) || (m = t.match(so(`()()(${N}) (?:e o certo|e o correto|o certo|o correto)`)))) {
    const verbo = m[2]; const diz = lerData(m[1], ctx.hoje); if (diz) { const s0 = enxugar(m[1].replace(diz[1], ' ')); const k = porNome(s0, recentes).find((x) => x.data === diz[0]); const v0 = m[3].match(so(N)); return k && v0 ? aj({ op: 'valor', valor: num(v0[0]), id: k.id }) : null; }
    const vs = m[1].match(so(`(?:o |a |esse |essa |os )*(?:gasto |valor |compra )?(?:de )?(${N})`)); if (vs && recentes.some((x) => x.valor === num(vs[1]))) { const pr = predicado(m[3], ctx, lerData, FORMAS); if (pr) return aj({ ...pr, de: num(vs[1]) }); }
    const suj = enxugar(m[1].replace(/\b(na verdade|que|certo|correto|valor)\b/g, ' ')); const generico = !suj || GENERICO.test(suj); const apontou = /^(o|a|os|as|esse|essa|este|esta|aquele|aquela|isso)\s/.test(t) || !m[1].trim(); const achou = generico ? [] : porNome(suj, recentes);
    if (generico || achou.length) {
      const pr = predicado(m[3], ctx, lerData, FORMAS); const nome = generico ? null : suj; const forte = corr || /pra ser|para ser|seria|tinha que|devia/.test(verbo);
      if (pr && pr.op === 'valor') { if (pr.nome && !generico) return null; if (pr.nome) { return porNome(pr.nome, recentes).length ? aj({ ...pr, duvida: !forte }) : null; } if (generico ? ['foi', 'era', 'foram', 'eram', 'e', 'sao', 'seria', 'era pra ser', 'era para ser', 'tinha que ser', 'devia ser', 'deu', 'ficou'].includes(verbo) || forte || !m[1].trim() : apontou || forte) return aj({ ...pr, nome, duvida: !generico && !forte }); return null; }
      if (pr && (generico || apontou || forte)) return aj({ ...pr, nome });
      if (!pr && !/\d/.test(m[3]) && m[3].split(' ').length <= 4 && (generico || forte)) { const y = m[3].replace(/^(no|na|em|com|de|do|da|um|uma|o|a)\s+/, ''); const c = reconhecer(y, 'despesa', ctx) || reconhecer(y, 'receita', ctx); if (c && recentes.length) return aj({ op: 'trocar', nome, novoNome: enxugar(y), categoria: c }); }
    }
  }
  if (corr && (m = t.match(so(`(?:o |a )?(.+?),? (?:foi |era |deu |e )?(${N})`))) && porNome(enxugar(m[1]), recentes).length) return aj({ op: 'valor', valor: num(m[2]), nome: enxugar(m[1]) });
  if (corr) { const pr = predicado(t, ctx, lerData, FORMAS); if (pr) return aj(pr); if (!/\d/.test(t) && t.split(' ').length <= 3) { const c = reconhecer(t, 'despesa', ctx) || reconhecer(t, 'receita', ctx); if (c) return aj({ op: 'trocar', novoNome: enxugar(t), categoria: c }); } }
  return null;
}
module.exports = { lerAjuste, porExtenso, porNome, predicado };
