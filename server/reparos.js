/* Consertos feitos uma única vez, quando a versão nova sobe. Só mexe se achar exatamente o registro esperado. */
const { um, todos, rodar, registrar, agoraSql, transacao } = require('./db');
const { fmt } = require('./dinheiro');
const D = require('./datas'); const dom = require('./dominio'); const cambio = require('./cambio');
const CHAVE = 'reparo:dolar-2712'; let ocupado = false;
const fim = (texto) => { rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', CHAVE); registrar('info', 'reparo', texto); return false; };

const recado = (nome, total, x, livre) => `Oi, ${nome}! Preciso corrigir um erro meu. 🙏

Você me disse que gastou *${fmt(x.valor, x.moeda)}* no mercado, em *dólar*, e eu anotei como se fossem reais. Desculpe por isso.

Já corrigi:
✅ *Mercado*: ${fmt(x.valor, x.moeda)} = *${fmt(total)}*, com o dólar a R$ ${x.taxa.toFixed(2).replace('.', ',')} (Banco Central, ${D.curta(x.data)}).

${livre}

Entendi que os cerca de US$ 15 do churrasco *já estão dentro* desses ${fmt(x.valor, x.moeda)}. Se foram à parte, me mande _churrasco 15 dólares_ e eu somo. Se o cartão cobrou outro valor em reais, me diga: _corrige mercado para 240_.

Daqui para frente, quando você falar em dólar, eu anoto em dólar. E, se eu ficar em dúvida, pergunto antes de anotar.`;

/* 27/12/2026: gasto dito em dólar foi anotado em reais (43,01). Corrige pela cotação e avisa a pessoa. */
async function dolar(enviar) {
  if (ocupado || um('SELECT 1 FROM avisos_enviados WHERE chave=?', CHAVE)) return false; ocupado = true;
  try {
    const xs = todos("SELECT l.* FROM lancamentos l JOIN membros p ON p.id=l.membro_id JOIN casais c ON c.id=l.casal_id WHERE l.valor=4301 AND l.tipo='despesa' AND l.moeda_orig IS NULL AND l.grupo IS NULL AND l.data BETWEEN '2026-12-26' AND '2026-12-28' AND c.moeda='BRL' AND p.nome LIKE 'Rhus%'");
    if (xs.length !== 1) return fim(`Gasto de 43,01 dito em dólar: ${xs.length ? `achei ${xs.length} iguais` : 'não achei em reais (pode já ter sido corrigido ou apagado)'}. Não mudei nada e não mandei mensagem.`);
    const l = xs[0]; const m = dom.membro(l.membro_id); const h = D.partes(dom.casal(l.casal_id).fuso).h; if (!m.telefone || h < 8 || h >= 22) return false;
    if (um('SELECT 1 FROM avisos_enviados WHERE chave=? AND criado>?', `${CHAVE}:tentei`, agoraSql(-600))) return false; const g = await cambio.taxa('USD');
    if (!g) { rodar("INSERT INTO avisos_enviados(chave,criado) VALUES(?,datetime('now')) ON CONFLICT(chave) DO UPDATE SET criado=excluded.criado", `${CHAVE}:tentei`); return false; }
    const v = Math.round(l.valor * g.reais); let feito = false;
    transacao(() => { const y = um('SELECT * FROM lancamentos WHERE id=? AND valor=4301 AND moeda_orig IS NULL', l.id); if (!y) return; cambio.mudarMoeda(y, 'USD', g); rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', CHAVE); feito = true; });
    if (!feito) return false; enviar(m, recado(m.nome.split(' ')[0], v, { moeda: 'USD', valor: 4301, taxa: g.reais, data: g.data }, require('./assessor').fraseLivre(l.casal_id)));
    registrar('info', 'reparo', `Gasto de US$ 43,01 corrigido de R$ 43,01 para ${fmt(v)}. Mensagem para ${m.nome.split(' ')[0]} na fila do WhatsApp.`); return true;
  } catch (e) { registrar('erro', 'reparo', e.message); return false; } finally { ocupado = false; }
}
/* 29/12/2026: nomes de gastos importados que vieram com data, hora e CNPJ */
function nomes() {
  const k = 'reparo:nomes-2912'; if (um('SELECT 1 FROM avisos_enviados WHERE chave=?', k)) return false; let r;
  transacao(() => { r = require('./gastos').limparAntigos(); rodar('INSERT OR IGNORE INTO avisos_enviados(chave) VALUES(?)', k); }); if (r.nomes || r.cats) registrar('info', 'reparo', `Extratos: ${r.nomes} nomes limpos e ${r.cats} gastos tirados de Outros.`); return true;
}
module.exports = { dolar, nomes };
