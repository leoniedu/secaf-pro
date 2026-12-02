// Engine tests for secaf_helper.js. Run with `bun test`.
//
// The extension script is loaded as-is: its trailing secaf() call sees no
// SECAF logo in the stub document and returns, leaving the pure functions.
// Scenarios simulate a month (calendar, holidays, vacation, hours worked,
// what the user types in the form, the current date) and compare what the
// engine says with an independent model of the rules below.

import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import { readFileSync } from "node:fs";

const fonte = readFileSync(new URL("../secaf_helper.js", import.meta.url), "utf8");
const motor = new Function("document", "console", `${fonte}
  return { calcularHoras, renderizarResultado, parsearDiasDoMes, parsearDiasDeFeriados,
    formatarDiasDoMes, formatarDiasDeFeriados, formatarHorasMinutos, ehDescricaoMeioPeriodo };`
)({ querySelector: () => null }, { log() {} });

afterEach(() => setSystemTime());

// --- Calendar, computed without Date so it can't share the engine's bugs ---

function diaDaSemana(ano, mes, dia) { // 0 = domingo (Sakamoto)
  const t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  const a = mes < 3 ? ano - 1 : ano;
  return (a + Math.floor(a / 4) - Math.floor(a / 100) + Math.floor(a / 400) + t[mes - 1] + dia) % 7;
}

function diasNoMes(ano, mes) {
  if (mes === 2) return (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(mes) ? 30 : 31;
}

const ehUtil = (ano, mes, dia) => diaDaSemana(ano, mes, dia) >= 1 && diaDaSemana(ano, mes, dia) <= 5;
const intervalo = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// --- The rules: what the panel should say ---------------------------------
//
// - Hours owed: required hours scaled by the share of calendar days not on
//   vacation, minus 8h per full holiday and 4h per half-day ponto
//   facultativo that falls on a weekday outside vacation.
// - Worked: every row of the table, except today's when "Incluir as horas
//   de hoje" is unchecked.
// - Each weekday outside vacation is worth 1 workday, a half-day ponto
//   facultativo 0.5, a full holiday 0.
// - Remaining days: from today on in the current month, today included,
//   all of a future month, none of a past one.
// - Daily average: what was left at the start of today (hours owed minus
//   hours worked before today) over the remaining workdays, per full day.
// - Today: the daily average times today's weight, minus today's hours.
// - Pace: hours owed spread evenly over the month's workdays; expected
//   before today vs. worked before today.

function modelo(c) {
  const util = (d) => ehUtil(c.ano, c.mes, d);
  const peso = (d) => {
    if (!util(d) || c.ferias.has(d)) return 0;
    const tipo = c.feriados.get(d);
    return tipo === "inteiro" ? 0 : tipo === "meio" ? 0.5 : 1;
  };

  let desconto = 0;
  for (const [d, tipo] of c.feriados) {
    if (util(d) && !c.ferias.has(d)) desconto += tipo === "meio" ? 4 : 8;
  }
  const devidas = Math.max(0, c.horasObrigatorias * (1 - c.ferias.size / c.n) - desconto);

  const ehHoje = (d) => c.relacao === "atual" && d === c.diaHoje;
  let minutosAntes = 0;
  let minutosHoje = 0;
  for (const [d, m] of c.minutosPorDia) {
    if (!ehHoje(d)) minutosAntes += m;
    else if (c.incluirHoje) minutosHoje += m;
  }
  const antesDeHoje = minutosAntes / 60;
  const trabalhadas = (minutosAntes + minutosHoje) / 60;
  const saldo = devidas - trabalhadas;

  const resta = (d) => c.relacao === "futuro" || (c.relacao === "atual" && d >= c.diaHoje);
  const restantes = intervalo(1, c.n).filter((d) => resta(d) && peso(d) > 0);
  const jornadasRestantes = restantes.reduce((s, d) => s + peso(d), 0);
  const jornadasTotais = intervalo(1, c.n).reduce((s, d) => s + peso(d), 0);
  const mediaDia = devidas - antesDeHoje > 0 && jornadasRestantes > 0 ? (devidas - antesDeHoje) / jornadasRestantes : 0;
  const pesoHoje = c.relacao === "atual" ? peso(c.diaHoje) : 0;
  const esperadoAteOntem = jornadasTotais > 0 ? devidas * (jornadasTotais - jornadasRestantes) / jornadasTotais : 0;

  return {
    peso,
    devidas,
    trabalhadas,
    saldo,
    diasUteisRestantes: restantes.length,
    diasMeioPeriodoRestantes: restantes.filter((d) => peso(d) === 0.5).length,
    mediaDia,
    pesoHoje,
    metaHoje: mediaDia * pesoHoje,
    faltaHoje: mediaDia * pesoHoje - minutosHoje / 60,
    temRitmo: jornadasTotais - jornadasRestantes > 0,
    esperadoAteOntem,
    ritmo: antesDeHoje - esperadoAteOntem,
    mesEncerrado: c.relacao === "passado",
  };
}

// Hours as the panel should print them: 39h50, 48h, 45min
function horas(h) {
  const m = Math.round(h * 60);
  if (m < 60) return `${m}min`;
  return m % 60 === 0 ? `${m / 60}h` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
}

// --- Simulated months --------------------------------------------------------

function gerador(semente) { // mulberry32
  let s = semente >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (a, b) => a + Math.floor(rand() * (b - a + 1));
  return { int, chance: (p) => rand() < p, pick: (xs) => xs[int(0, xs.length - 1)] };
}

function embaralhar(g, xs) {
  const ys = [...xs];
  for (let i = ys.length - 1; i > 0; i--) {
    const j = g.int(0, i);
    [ys[i], ys[j]] = [ys[j], ys[i]];
  }
  return ys;
}

// A month as the user lives it: the truth both the engine and the model see
function gerarMes(g) {
  const ano = g.int(2024, 2028);
  const mes = g.int(1, 12);
  const n = diasNoMes(ano, mes);
  const ferias = new Set();
  if (g.chance(0.3)) {
    const inicio = g.int(1, n);
    intervalo(inicio, Math.min(n, inicio + g.int(0, 20))).forEach((d) => ferias.add(d));
  }
  const feriados = new Map(); // dia -> "inteiro" | "meio"; may fall on weekends, like the user may type
  for (let d = 1; d <= n; d++) {
    if (g.chance(0.08)) feriados.set(d, g.chance(0.4) ? "meio" : "inteiro");
  }
  const horasObrigatorias = g.pick([64, 64, 64, 48, 32, g.int(0, 160), g.int(0, 1600) / 10]);
  return { ano, mes, n, ferias, feriados, horasObrigatorias };
}

function gerarCenario(g) {
  const c = gerarMes(g);
  c.relacao = g.pick(["passado", "atual", "atual", "atual", "futuro"]);
  c.diaHoje = c.relacao === "atual" ? g.int(1, c.n) : null;
  c.incluirHoje = g.chance(0.7);
  c.temLinhaHoje = c.relacao === "atual" && g.chance(0.9);
  const ultimoComLinha = c.relacao === "passado" ? c.n
    : c.relacao === "atual" ? (c.temLinhaHoje ? c.diaHoje : c.diaHoje - 1) : 0;
  c.minutosPorDia = new Map();
  for (let d = 1; d <= ultimoComLinha; d++) {
    if (ehUtil(c.ano, c.mes, d) && g.chance(0.7)) c.minutosPorDia.set(d, g.int(0, 9 * 60));
  }
  c.agora = c.relacao === "atual" ? new Date(c.ano, c.mes - 1, c.diaHoje, g.int(7, 21))
    : c.relacao === "passado" ? new Date(c.ano, c.mes, g.int(1, 90), 10)
    : new Date(c.ano, c.mes - 1, 1 - g.int(1, 90), 10);
  return c;
}

// Vacation and holidays as the user might type them: the prefilled text,
// or days in any order with stray spaces, duplicates and ranges
function digitarFerias(g, c) {
  const dias = [...c.ferias];
  if (dias.length === 0) return g.pick(["", " "]);
  if (g.chance(0.5)) return motor.formatarDiasDoMes(dias);
  const inicio = Math.min(...dias);
  const fim = Math.max(...dias);
  if (g.chance(0.5)) return g.chance(0.5) ? `${inicio}-${fim}` : ` ${fim} - ${inicio} `;
  return embaralhar(g, [...dias, ...(g.chance(0.3) ? [dias[0]] : [])]).join(g.pick([",", ", ", " , "]));
}

function digitarFeriados(g, c) {
  if (c.feriados.size === 0) return g.pick(["", " "]);
  if (g.chance(0.4)) {
    const parciais = new Set([...c.feriados].filter(([, t]) => t === "meio").map(([d]) => d));
    return motor.formatarDiasDeFeriados([...c.feriados.keys()].sort((a, b) => a - b), parciais);
  }
  const partes = [...c.feriados].map(([d, t]) => (t === "meio" ? `${d}${g.pick(["p", "P", " p"])}` : `${d}`));
  return embaralhar(g, partes).join(g.pick([",", ", "]));
}

function linha(minutos) {
  const texto = `${String(Math.floor(minutos / 60)).padStart(2, "0")}h${String(minutos % 60).padStart(2, "0")}m`;
  return { querySelectorAll: () => [{ textContent: texto }] };
}
const linhaSemHorario = { querySelectorAll: () => [] };

// Feed the engine the way the extension does: table rows, then the form's
// text fields parsed as the submit handler parses them
function rodarMotor(c, textoFerias, textoFeriados) {
  const linhas = [linhaSemHorario]; // header row
  let linhaHoje = null;
  const ultimoComLinha = c.relacao === "passado" ? c.n
    : c.relacao === "atual" ? (c.temLinhaHoje ? c.diaHoje : c.diaHoje - 1) : 0;
  for (let d = 1; d <= c.n; d++) {
    const l = d <= ultimoComLinha ? linha(c.minutosPorDia.get(d) ?? 0) : linhaSemHorario;
    if (d === c.diaHoje && c.temLinhaHoje) linhaHoje = l;
    linhas.push(l);
  }

  const diasDeFerias = textoFerias.trim() === "" ? [] : motor.parsearDiasDoMes(textoFerias, c.n);
  const resultadoFeriados = textoFeriados.trim() === ""
    ? { dias: [], diasParciais: new Set() }
    : motor.parsearDiasDeFeriados(textoFeriados, c.n);
  if (diasDeFerias === null || resultadoFeriados === null) throw new Error("valid input rejected");
  // The form drops weekend holidays: they don't free up a workday
  const diasDeTodosFeriados = resultadoFeriados.dias.filter((d) => ehUtil(c.ano, c.mes, d));

  const dados = {
    anoMes: `${c.ano}${String(c.mes).padStart(2, "0")}`,
    ano: c.ano,
    mes: c.mes,
    ultimoDiaMes: c.n,
    diasSegundaASexta: intervalo(1, c.n).filter((d) => ehUtil(c.ano, c.mes, d)).length,
    linhas,
    linhaHoje,
  };
  setSystemTime(c.agora);
  const resultado = motor.calcularHoras(dados, {
    horasPresencial: c.horasObrigatorias,
    diasDeFerias,
    diasDeTodosFeriados,
    diasFeriadosParciais: resultadoFeriados.diasParciais,
    incluirHoje: c.incluirHoje,
  });
  const texto = motor.renderizarResultado(dados, resultado).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  return { resultado, texto };
}

function descrever(c) {
  return JSON.stringify({
    ano: c.ano, mes: c.mes, relacao: c.relacao, diaHoje: c.diaHoje, agora: c.agora?.toString(),
    horasObrigatorias: c.horasObrigatorias, incluirHoje: c.incluirHoje, temLinhaHoje: c.temLinhaHoje,
    ferias: [...c.ferias], feriados: [...c.feriados], minutosPorDia: [...(c.minutosPorDia ?? [])],
  });
}

// Compare engine and model on one scenario; returns the mismatches
function conferir(c, textoFerias, textoFeriados) {
  const { resultado: r, texto } = rodarMotor(c, textoFerias, textoFeriados);
  const m = modelo(c);
  const erros = [];
  const perto = (nome, a, b) => { if (Math.abs(a - b) > 1e-9) erros.push(`${nome}: engine ${a}, model ${b}`); };
  const igual = (nome, a, b) => { if (a !== b) erros.push(`${nome}: engine ${a}, model ${b}`); };
  const contem = (trecho) => { if (!texto.includes(trecho)) erros.push(`panel lacks "${trecho}": ${texto}`); };
  // At an exact half-minute tie float noise decides the rounding, so the
  // printed value is only checked away from ties
  const empate = (h) => Math.abs(h * 60 - Math.floor(h * 60) - 0.5) < 1e-6;
  const contemHoras = (antes, h, depois = "") => { if (!empate(h)) contem(`${antes}${horas(h)}${depois}`); };
  const naoContem = (trecho) => { if (texto.includes(trecho)) erros.push(`panel shows "${trecho}": ${texto}`); };

  perto("devidas", r.horasDevidasMes, m.devidas);
  perto("trabalhadas", r.horasTrabalhadasMes, m.trabalhadas);
  perto("saldo", r.saldoHoras, m.saldo);
  perto("média por dia", r.saldoHorasDia, m.mediaDia);
  perto("meta de hoje", r.metaHoje, m.metaHoje);
  perto("falta hoje", r.faltaHoje, m.faltaHoje);
  perto("esperado até ontem", r.esperadoAteOntem, m.esperadoAteOntem);
  perto("ritmo", r.ritmoDelta, m.ritmo);
  igual("dias úteis restantes", r.diasUteisRestantes, m.diasUteisRestantes);
  igual("dias de meio período restantes", r.diasMeioPeriodoRestantes, m.diasMeioPeriodoRestantes);
  igual("mês encerrado", r.mesEncerrado, m.mesEncerrado);

  const limiar = 1 / 60;
  if (m.saldo <= limiar) {
    contem("Meta cumprida");
  } else if (m.mesEncerrado) {
    contemHoras("Faltaram ", m.saldo);
  } else {
    contemHoras("Faltam ", m.saldo);
    if (m.diasUteisRestantes > 0) {
      contemHoras("", m.mediaDia, " por dia");
      contem(`· ${m.diasUteisRestantes} dia`);
      if (m.diasMeioPeriodoRestantes > 0) contemHoras("(", m.mediaDia / 2, " n");
    } else {
      contem("Nenhum dia útil restante no mês");
    }
    if (m.pesoHoje === 0) {
      naoContem("Hoje:");
    } else if (m.faltaHoje > limiar) {
      if (!empate(m.faltaHoje) && !empate(m.metaHoje)) contem(`Hoje: faltam ${horas(m.faltaHoje)} de ${horas(m.metaHoje)}`);
    } else {
      contem("Hoje: meta do dia cumprida");
    }
    if (!m.temRitmo) {
      naoContem("ritmo (");
      naoContem("No ritmo");
    } else {
      if (m.ritmo < -limiar) contemHoras("", -m.ritmo, " atrás do ritmo");
      else if (m.ritmo > limiar) contemHoras("", m.ritmo, " à frente do ritmo");
      else contem("No ritmo");
      contemHoras("esperado até ontem: ", m.esperadoAteOntem);
    }
  }
  contemHoras("Devidas no mês ", m.devidas);
  contemHoras("Trabalhadas ", m.trabalhadas);
  return erros;
}

// --- Tests ---------------------------------------------------------------

describe("simulated months", () => {
  test("engine matches the model on random months, dates and form inputs", () => {
    for (let semente = 1; semente <= 3000; semente++) {
      const g = gerador(semente);
      const c = gerarCenario(g);
      const erros = conferir(c, digitarFerias(g, c), digitarFeriados(g, c));
      if (erros.length > 0) throw new Error(`seed ${semente}\n${descrever(c)}\n${erros.join("\n")}`);
    }
  });

  test("doing what \"Hoje\" asks every day finishes the month on target", () => {
    for (let semente = 1; semente <= 300; semente++) {
      const g = gerador(semente);
      const c = gerarMes(g);
      const feriasTexto = motor.formatarDiasDoMes([...c.ferias]);
      const parciais = new Set([...c.feriados].filter(([, t]) => t === "meio").map(([d]) => d));
      const feriadosTexto = motor.formatarDiasDeFeriados([...c.feriados.keys()].sort((a, b) => a - b), parciais);
      const { peso, devidas } = modelo({ ...c, relacao: "futuro", minutosPorDia: new Map() });
      if (intervalo(1, c.n).every((d) => peso(d) === 0)) continue; // no workday to spread hours over
      Object.assign(c, { relacao: "atual", minutosPorDia: new Map(), temLinhaHoje: true });
      const falhar = (msg) => { throw new Error(`seed ${semente}, day ${c.diaHoje}: ${msg}\n${descrever(c)}`); };

      for (let dia = 1; dia <= c.n; dia++) {
        c.diaHoje = dia;
        // Morning, before clocking in: today's row is still empty
        c.minutosPorDia.set(dia, 0);
        Object.assign(c, { incluirHoje: true, agora: new Date(c.ano, c.mes - 1, dia, 7) });
        const manha = rodarMotor(c, feriasTexto, feriadosTexto).resultado;
        const meta = manha.metaHoje;
        if (Math.abs(manha.faltaHoje - meta) > 1e-9) falhar(`morning: faltaHoje ${manha.faltaHoje}, meta ${meta}`);

        // Mid-day, box checked or not: today's share holds steady, and only
        // what's left of it changes
        const parcial = g.int(0, Math.round(meta * 60));
        c.minutosPorDia.set(dia, parcial);
        for (const incluirHoje of [true, false]) {
          Object.assign(c, { incluirHoje, agora: new Date(c.ano, c.mes - 1, dia, 13) });
          const r = rodarMotor(c, feriasTexto, feriadosTexto).resultado;
          const falta = incluirHoje ? meta - parcial / 60 : meta;
          if (Math.abs(r.metaHoje - meta) > 1e-9) falhar(`mid-day meta ${r.metaHoje}, morning ${meta}`);
          if (Math.abs(r.faltaHoje - falta) > 1e-9) falhar(`mid-day faltaHoje ${r.faltaHoje}, expected ${falta}`);
        }

        // Evening: today's share done, to the minute
        c.minutosPorDia.set(dia, Math.round(meta * 60));
      }

      Object.assign(c, { relacao: "passado", diaHoje: null, agora: new Date(c.ano, c.mes, 5, 10) });
      const { resultado, texto } = rodarMotor(c, feriasTexto, feriadosTexto);
      if (devidas > 0 && Math.abs(resultado.saldoHoras) > 1 / 60) falhar(`month ended ${horas(resultado.saldoHoras)} off`);
      expect(texto).toContain("Meta cumprida");
    }
  });
});

describe("December 2026, as in the screenshot", () => {
  const c = {
    ano: 2026, mes: 12, n: 31, relacao: "atual", diaHoje: 1, agora: new Date(2026, 11, 1, 11),
    horasObrigatorias: 64, ferias: new Set(),
    feriados: new Map([[8, "inteiro"], [24, "meio"], [25, "inteiro"], [31, "meio"]]),
    minutosPorDia: new Map([[1, 82]]), temLinhaHoje: true, incluirHoje: true,
  };

  test("first workday, today included", () => {
    const { texto } = rodarMotor(c, "", "8,25,24p,31p");
    expect(texto).toContain("Faltam 38h38");
    expect(texto).toContain("2h por dia (1h nos 2 dias de meio período) · 21 dias úteis restantes");
    expect(texto).toContain("Hoje: faltam 38min de 2h");
    expect(texto).not.toContain("do ritmo");
    expect(texto).toContain("4 (8,24p,25,31p) 2 de meio período (desconto de 4h)");
  });

  test("first workday, today left out", () => {
    const { texto } = rodarMotor({ ...c, incluirHoje: false }, "", "8,25,24p,31p");
    expect(texto).toContain("Faltam 40h");
    expect(texto).toContain("2h por dia (1h nos 2 dias de meio período) · 21 dias úteis restantes");
    expect(texto).toContain("Hoje: faltam 2h de 2h");
  });

  test("mid-month, behind", () => {
    const meio = {
      ...c, diaHoje: 10, agora: new Date(2026, 11, 10, 11),
      minutosPorDia: new Map([[2, 120], [3, 120], [4, 120], [7, 120], [9, 120], [10, 60]]),
    };
    const { texto } = rodarMotor(meio, "", "8,25,24p,31p");
    expect(texto).toContain("Faltam 29h");
    expect(texto).toContain("2h09 por dia (1h04 nos 2 dias de meio período) · 15 dias úteis restantes");
    expect(texto).toContain("Hoje: faltam 1h09 de 2h09");
    expect(texto).toContain("2h atrás do ritmo");
    expect(texto).toContain("esperado até ontem: 12h");
  });

  test("last workday, a half day", () => {
    const ultimo = {
      ...c, diaHoje: 31, agora: new Date(2026, 11, 31, 11),
      minutosPorDia: new Map([[30, 38 * 60], [31, 60]]),
    };
    const { resultado, texto } = rodarMotor(ultimo, "", "8,25,24p,31p");
    expect(resultado.mesEncerrado).toBe(false);
    expect(texto).toContain("4h por dia (2h no dia de meio período) · 1 dia útil restante");
    expect(texto).toContain("Hoje: faltam 1h de 2h");
  });
});

describe("form input", () => {
  test("day specs: valid forms", () => {
    expect(motor.parsearDiasDoMes("5,10-12", 31)).toEqual([5, 10, 11, 12]);
    expect(motor.parsearDiasDoMes(" 12 - 10 , 5,5 ", 31)).toEqual([5, 10, 11, 12]);
    expect(motor.parsearDiasDoMes("29-30", 30)).toEqual([29, 30]);
  });

  test("day specs: typos and days outside the month are rejected", () => {
    for (const texto of ["10-20x", "abc", "0", "31", "30-31", "5;6", ",,", "5,abc", "5,31", "1-3,24x"]) {
      expect(motor.parsearDiasDoMes(texto, 30)).toBeNull();
    }
  });

  test("holidays: p marks single days only", () => {
    const r = motor.parsearDiasDeFeriados("8, 24p,25,31 P", 31);
    expect(r.dias).toEqual([8, 24, 25, 31]);
    expect([...r.diasParciais].sort((a, b) => a - b)).toEqual([24, 31]);
    for (const texto of ["30-31p", "5p-9", "p", "24pp", "24x", "32p"]) {
      expect(motor.parsearDiasDeFeriados(texto, 31)).toBeNull();
    }
  });

  test("holidays are written back in day order", () => {
    expect(motor.formatarDiasDeFeriados([25, 8, 31, 24], new Set([24, 31]))).toBe("8,24p,25,31p");
    expect(motor.formatarDiasDeFeriados([1, 2, 3, 4, 5, 6, 7], new Set([4]))).toBe("1-3,4p,5-7");
    expect(motor.formatarDiasDeFeriados([9, 10], new Set())).toBe("9-10");
  });

  test("prefilled text parses back to the same days", () => {
    for (let semente = 1; semente <= 500; semente++) {
      const g = gerador(semente);
      const n = g.pick([28, 29, 30, 31]);
      const dias = intervalo(1, n).filter(() => g.chance(0.3));
      if (dias.length === 0) continue;
      const parciais = new Set(dias.filter(() => g.chance(0.3)));
      expect(motor.parsearDiasDoMes(motor.formatarDiasDoMes(embaralhar(g, dias)), n)).toEqual(dias);
      const r = motor.parsearDiasDeFeriados(motor.formatarDiasDeFeriados(dias, parciais), n);
      expect(r.dias).toEqual(dias);
      expect([...r.diasParciais].sort((a, b) => a - b)).toEqual([...parciais].sort((a, b) => a - b));
    }
  });
});

describe("half-day holiday descriptions", () => {
  test.each([
    "Véspera do Natal (Ponto facultativo após as 13h)",
    "Ponto facultativo após as 13 horas",
    "ponto facultativo após às 14 horas",
    "APÓS ÀS 13H",
    "após 14h",
    "após as 14:00",
    "a partir das 14 horas",
    "Quarta-feira de Cinzas (ponto facultativo até as 14 horas)",
  ])("half day: %s", (texto) => expect(motor.ehDescricaoMeioPeriodo(texto)).toBe(true));

  test.each([
    "Natal (feriado nacional)",
    "Nossa Senhora da Conceição",
    "Ponto facultativo",
    "Dia do Servidor Público",
    "Recesso até 6 de janeiro",
  ])("full day: %s", (texto) => expect(motor.ehDescricaoMeioPeriodo(texto)).toBe(false));
});

test("hours format", () => {
  const casos = [[39 + 50 / 60, "39h50"], [48, "48h"], [0.75, "45min"], [0, "0min"], [1 / 60, "1min"], [1, "1h"], [1 + 5 / 60, "1h05"], [59.999 / 60, "1h"]];
  for (const [h, esperado] of casos) expect(motor.formatarHorasMinutos(h)).toBe(esperado);
});
