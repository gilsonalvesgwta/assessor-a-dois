/* Dinheiro sempre em centavos (inteiros), para nunca errar no arredondamento. */
const MOEDAS = { BRL: 'pt-BR', USD: 'pt-BR', EUR: 'pt-BR' };

function fmt(centavos, moeda = 'BRL') {
  const v = (centavos || 0) / 100;
  const s = new Intl.NumberFormat(MOEDAS[moeda] || 'pt-BR', {
    style: 'currency', currency: moeda, minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2,
  }).format(v);
  return s.replace(/\u00a0/g, ' ').replace('US$', 'US$');
}

/* "1.234,56", "1234.56", "1,5 mil", "50" -> centavos. Devolve null se não for número. */
function lerNumero(txt, moeda = 'BRL') {
  let s = String(txt).trim().toLowerCase();
  let mult = 1;
  if (/mil$/.test(s)) { mult = 1000; s = s.replace(/\s*mil$/, ''); if (s === '') s = '1'; }
  else if (/\dk$/.test(s)) { mult = 1000; s = s.slice(0, -1); }
  s = s.replace(/[^\d.,]/g, '').replace(/[.,]+$/, '');
  if (!s || !/\d/.test(s)) return null;
  const p = s.lastIndexOf('.'); const v = s.lastIndexOf(',');
  if (p >= 0 && v >= 0) {
    s = p > v ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
  } else if (v >= 0) {
    // "1,200" em dólar é milhar; em real é decimal incomum: decide pelo tamanho
    const casas = s.length - v - 1;
    s = casas === 3 && (moeda === 'USD' || s.split(',').length > 2) ? s.replace(/,/g, '') : s.replace(/,(?=.*,)/g, '').replace(',', '.');
  } else if (p >= 0) {
    const casas = s.length - p - 1;
    if (casas === 3 || s.split('.').length > 2) s = s.replace(/\./g, '');
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  const c = Math.round(n * mult * 100);
  return c > 0 && c < 1e12 ? c : null;
}

/* Divide um total em parcelas sem perder centavos: a primeira leva a diferença. */
function parcelar(total, n) {
  const base = Math.floor(total / n);
  const arr = Array(n).fill(base);
  arr[0] += total - base * n;
  return arr;
}

module.exports = { fmt, lerNumero, parcelar };
