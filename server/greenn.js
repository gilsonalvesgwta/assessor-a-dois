/* Vendas da Greenn: pagou, entra; cancelou, fica até o fim do período; reembolsou, sai. */
const { um, rodar, cfg, transacao } = require('./db');
const { canonico } = require('./telefone');
const D = require('./datas');
const dom = require('./dominio');
const canais = require('./canais');
const as = require('./assessor');
const email = require('./email');
const { registrar } = require('./db');
const ids = (s) => String(s || '').split(/[\s,;]+/).filter(Boolean);

function tratar(b) {
  const tipo = b && b.type; if (!['sale', 'contract'].includes(tipo)) return { resultado: 'ignorado: não é venda' };
  const st = String(b.currentStatus || ''); const prod = b.product || {}; const venda = b.sale || b.currentSale || {}; const contrato = b.contract || {}; const cli = b.client || {}; const pid = String(prod.id || '');
  const aceitos = ids(cfg('greenn_produtos')); const chave = `${tipo}:${tipo === 'sale' ? venda.id : contrato.id}:${st}:${contrato.current_period_end || ''}`;
  if (um('SELECT 1 FROM vendas WHERE chave=?', chave)) return { resultado: 'repetido' };
  const mail = String(cli.email || '').trim().toLowerCase(); const tel = canonico(cli.cellphone); let resultado; let novo = null;
  const fim = /^\d{4}-\d{2}-\d{2}/.test(contrato.current_period_end || '') ? contrato.current_period_end.slice(0, 10) : null; const assinatura = String(prod.type || '').toUpperCase() === 'SUBSCRIPTION';
  transacao(() => {
    if (!aceitos.length) resultado = 'ignorado: cadastre o ID do produto da Greenn';
    else if (!aceitos.includes(pid)) resultado = `ignorado: produto ${pid} não é deste sistema`;
    else {
      const m = (tel && um('SELECT * FROM membros WHERE telefone=?', tel)) || (mail && um('SELECT * FROM membros WHERE email=? ORDER BY id LIMIT 1', mail)) || null;
      const libera = (tipo === 'sale' && st === 'paid' && !assinatura) || (tipo === 'contract' && ['paid', 'trialing'].includes(st));
      if (libera) {
        const ate = tipo === 'contract' ? D.somarDias(fim || D.somarDias(D.hoje('America/Sao_Paulo'), 31), 3) : null; // 3 dias de folga para a renovação
        if (m) { rodar("UPDATE casais SET status='ativo', acesso_ate=?, origem='greenn' WHERE id=?", ate, m.casal_id); if (!m.email && mail) rodar('UPDATE membros SET email=? WHERE id=?', mail, m.id); resultado = 'acesso renovado'; }
        else if (!tel) resultado = 'sem WhatsApp válido: crie o casal à mão';
        else { const usd = ids(cfg('greenn_moeda_usd')).includes(pid); const c = dom.criarCasal({ nome: cli.name, telefone: cli.cellphone, email: mail, origem: 'greenn', acesso_ate: ate, moeda: usd ? 'USD' : 'BRL', fuso: usd ? 'America/New_York' : 'America/Sao_Paulo' }); novo = dom.membros(c.id)[0]; resultado = 'casal criado'; }
      } else if (['refunded', 'chargedback'].includes(st)) { if (m) { rodar("UPDATE casais SET status='bloqueado' WHERE id=?", m.casal_id); resultado = 'acesso encerrado'; } else resultado = 'reembolso sem cadastro'; }
      else if (tipo === 'contract' && ['unpaid', 'canceled'].includes(st)) { if (m) { const ate = fim || D.hoje('America/Sao_Paulo'); rodar('UPDATE casais SET acesso_ate=? WHERE id=?', ate, m.casal_id); resultado = `acesso até ${ate}`; } else resultado = 'cancelamento sem cadastro'; }
      else resultado = `sem ação (${st || 'sem status'})`;
    }
    rodar('INSERT INTO vendas(chave,tipo,status,email,telefone,resultado,corpo) VALUES(?,?,?,?,?,?,?)', chave, tipo, st, mail, tel, resultado, JSON.stringify({ produto: pid, venda: venda.id, contrato: contrato.id, fim }));
  });
  if (novo) { const t = as.comecar(novo); rodar("UPDATE leads SET situacao='cliente' WHERE telefone=?", novo.telefone); canais.enfileirar(novo, t); if (novo.email && email.pronto()) { const n = canonico(cfg('whatsapp_numero')); email.enviar(novo.email, `Seu acesso ao ${cfg('produto_nome')}`, `Oi, ${novo.nome}!\n\nSeu acesso está liberado. ${n ? `Para começar, abra a conversa e diga oi:\nhttps://wa.me/${n}?text=Oi` : 'A primeira mensagem chega no seu WhatsApp.'}`).catch((e) => registrar('erro', 'e-mail', e.message)); } }
  return { resultado };
}
module.exports = { tratar };
