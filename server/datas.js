/* Datas como texto AAAA-MM-DD no fuso do casal. As contas usam UTC só como calculadora. */
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const relogio = { agora: () => new Date() }; // trocável nos testes

function partes(fuso, quando = relogio.agora()) {
  const p = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(quando).forEach((x) => { p[x.type] = x.value; });
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}`, h: +p.hour, m: +p.minute };
}
const hoje = (fuso) => partes(fuso).data;
const utc = (d) => new Date(d + 'T12:00:00Z');
const iso = (dt) => dt.toISOString().slice(0, 10);
function somarDias(d, n) { const x = utc(d); x.setUTCDate(x.getUTCDate() + n); return iso(x); }
function diasNoMes(mes) { const [a, m] = mes.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).getUTCDate(); }
function somarMeses(mes, n) { const [a, m] = mes.split('-').map(Number); const x = new Date(Date.UTC(a, m - 1 + n, 1)); return iso(x).slice(0, 7); }
const diaDoMes = (mes, dia) => `${mes}-${String(Math.min(dia, diasNoMes(mes))).padStart(2, '0')}`;
function somarMesesData(d, n) { return diaDoMes(somarMeses(d.slice(0, 7), n), +d.slice(8)); }
const diaSemana = (d) => utc(d).getUTCDay();
const diferenca = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
const segundaDaSemana = (d) => somarDias(d, -((diaSemana(d) + 6) % 7));
const nomeMes = (mes) => MESES[+mes.slice(5, 7) - 1];
const curta = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;
function valida(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(+utc(d)) && iso(utc(d)) === d; }
function amigavel(d, h) {
  const n = diferenca(h, d);
  if (n === 0) return 'hoje'; if (n === 1) return 'amanhã'; if (n === -1) return 'ontem';
  return `dia ${curta(d)}`;
}
/* Data e hora locais -> instante UTC (corrige o fuso em duas passadas, cobre horário de verão) */
function instante(data, hora, fuso) {
  let t = Date.parse(`${data}T${hora}:00Z`);
  for (let i = 0; i < 2; i++) {
    const p = partes(fuso, new Date(t));
    t += Date.parse(`${data}T${hora}:00Z`) - Date.parse(`${p.data}T${p.hora}:00Z`);
  }
  return new Date(t).toISOString();
}
module.exports = { MESES, DIAS, relogio, partes, hoje, somarDias, diasNoMes, somarMeses, somarMesesData, diaDoMes, diaSemana, diferenca, segundaDaSemana, nomeMes, curta, valida, amigavel, instante };
