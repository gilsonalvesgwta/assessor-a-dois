/* De quem se fala: "meus gastos", "os da minha esposa", "nossos gastos", "gastos da Ana" */
const { semAcento, temTermo } = require('./categorias');
const PAR = /\b(?:(?:a |da |na |com a |pra |para )?(?:minha )?(?:esposa|mulher|noiva|namorada|companheira|parceira|conjuge)|(?:o |do |no |com o |pro |para )?(?:meu )?(?:marido|esposo|noivo|namorado|companheiro|parceiro|conjuge)|meu (?:par|amor)|dela|dele|nela|nele|ela|ele)\b/g;
const TODOS = /\b(nos|nosso|nossa|nossos|nossas|a gente|casal|gastamos|pagamos|compramos|recebemos|ganhamos|os dois|nos dois|dos dois|juntos|de todos|familia|voces)\b/;
const EU = /\b(eu|meu|minha|meus|minhas|mim|comigo|gastei|paguei|recebi|ganhei|comprei|anotei)\b/;
/* 'eu', 'par', 'todos', 'cada' (os dois, separados) ou null quando não foi dito */
function pessoaDita(txt, ctx) {
  let t = ` ${semAcento(txt)} `; const nome = semAcento(ctx.par || '').split(' ')[0]; const meu = semAcento((ctx.membro || {}).nome || '').split(' ')[0]; let par = false; let eu = false;
  if (nome.length >= 3 && nome !== meu && temTermo(t, nome)) { par = true; t = t.replace(new RegExp(`\\b${nome}\\b`, 'g'), ' '); }
  if (PAR.test(t)) { par = true; t = t.replace(PAR, ' '); } PAR.lastIndex = 0;
  if (meu.length >= 3 && temTermo(t, meu)) { eu = true; t = t.replace(new RegExp(`\\b${meu}\\b`, 'g'), ' '); }
  eu = eu || EU.test(t); if (par && eu) return 'cada'; if (par) return 'par'; if (TODOS.test(t)) return 'todos'; return eu ? 'eu' : null;
}
/* A frase só diz a pessoa? "e da minha esposa?", "e os meus gastos?" */
function soPessoa(txt, ctx) {
  const q = pessoaDita(txt, ctx); if (!q) return null; let t = ` ${semAcento(txt).replace(/[^a-z\s]/g, ' ')} `; for (const n of [ctx.par, (ctx.membro || {}).nome]) if (n) t = t.replace(new RegExp(`\\b${semAcento(n).split(' ')[0]}\\b`, 'g'), ' ');
  t = t.replace(PAR, ' ').replace(new RegExp(TODOS, 'g'), ' ').replace(new RegExp(EU, 'g'), ' ').replace(/\b(e|a|o|os|as|da|do|das|dos|de|gastos?|gastou|despesas?|so|somente|apenas|me|mostra|mostre|ver|quanto|qual|quais|foram|foi|sao|no|na|em|com|agora|tambem|entao|parte|quero|os|as|diga|fala)\b/g, ' ').trim(); return t ? null : q;
}
/* ---------- nome limpo do que veio do extrato ---------- */
const MIUDAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'em', 'a', 'o', 'para']);
const SUJO = /^\s*(\d{1,2}\/\d{1,2}(\/\d{2,4})?\s|\d{1,2}:\d{2}|\d{2}\.?\d{3}\.?\d{3}(\/?\d{4}-?\d{2})?\s|\*{2,}|\d{3}\.\d{3}\.\d{3}-\d{2})/;
function limparNome(txt) {
  const bruto = String(txt || '').replace(/\s+/g, ' ').trim(); let s = bruto; let antes;
  do { antes = s; s = s.replace(/^(\d{1,2}\/\d{1,2}(\/\d{2,4})?|\d{1,2}:\d{2}(:\d{2})?h?|\d{2}\.?\d{3}\.?\d{3}(\/?\d{4}-?\d{2})?|[*•\d]{3}\.\d{3}\.\d{3}-?[*•\d]{2}|\d{9,})(?=\s|$)[\s\-–|:]*/, ''); } while (s !== antes && s);
  s = s.replace(/^(compra|pagamento|pagto|pgto)\s+(no |com |de |em )?(cart[aã]o|d[eé]bito|cr[eé]dito)(\s+(de )?(d[eé]bito|cr[eé]dito))?\s*[-–:]?\s*(?=\p{L}{3})/iu, '').replace(/^(pix enviado|pix transf|pix qrs?|pix qr ?code|transfer[eê]ncia enviada( pelo)? pix|transf(er[eê]ncia)? pix|envio pix)\s*[-–:]?\s*(?=\p{L}{3})/iu, 'Pix ');
  s = s.replace(/\s+(ltda\.?|eireli|epp|mei|s\/a|s\.a\.?|- me|me)\.?$/i, '').replace(/\s+(e cia)$/i, '').replace(/\s+\d{1,2}\/\d{1,2}\s+\d{1,2}:\d{2}$/, '').replace(/[\s\-–:|*]+$/, '').trim(); if (!/\p{L}{2}/u.test(s)) return bruto;
  s = s.replace(/^PIX\b/, 'Pix'); if (s.length > 4 && s === s.toUpperCase().replace(/^PIX /, 'Pix ') || s.length > 8 && /^Pix \P{Ll}+$/u.test(s)) s = s.toLowerCase().split(' ').map((p, i) => (i && MIUDAS.has(p) ? p : p.replace(/^\P{L}*\p{L}/u, (x) => x.toUpperCase()))).join(' ');
  return s.slice(0, 60).trim();
}
module.exports = { pessoaDita, soPessoa, limparNome, SUJO };
