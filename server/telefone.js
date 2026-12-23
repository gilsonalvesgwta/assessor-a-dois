/* Telefone guardado só com dígitos e DDI. Celular do Brasil sempre com o nono dígito,
   porque a Meta e a Evolution às vezes devolvem sem ele. */
function canonico(bruto) {
  let d = String(bruto || '').split('@')[0].split(':')[0].replace(/\D/g, '').replace(/^00/, '');
  if (!d) return null;
  if (!String(bruto).trim().startsWith('+') && (d.length === 10 || d.length === 11) && !d.startsWith('0')) d = '55' + d;
  if (d.startsWith('55') && d.length === 12 && /[6-9]/.test(d[4])) d = d.slice(0, 4) + '9' + d.slice(4);
  return d.length >= 10 && d.length <= 15 ? d : null;
}
function bonito(d) {
  if (!d) return '';
  if (d.startsWith('55') && d.length === 13) return `(${d.slice(2, 4)}) ${d.slice(4, 9)}-${d.slice(9)}`;
  if (d.startsWith('1') && d.length === 11) return `+1 (${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
  return '+' + d;
}
module.exports = { canonico, bonito };
