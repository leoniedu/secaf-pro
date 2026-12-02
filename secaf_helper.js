// SECAF Helper main script
// Converted from bookmarklet to Chrome extension format

function secaf() {
  // Check if we're on the SECAF system (background.js already probes for this;
  // kept as a silent safety net)
  if (!document.querySelector('img[alt="Logotipo SECAF"]')) {
    return;
  }

  // Get month information
  const elementoMes = document.querySelector("#SideNav > div:nth-child(1) > info-mes > div.d-flex.justify-content-between.align-items-center.mx-3.pb-3.text-center.dropdown.month-select > a");
  if (!elementoMes) {
    alert("SECAF-PRO: não foi possível ler o mês da apuração. Abra a apuração de um mês no SECAF e tente novamente.");
    return;
  }

  const partes = elementoMes.getAttribute("href").split("/").slice(-2);
  const anoMes = partes[0];
  const ano = parseInt(anoMes.substring(0, 4));
  const mes = parseInt(anoMes.substring(4, 6));
  const diasSegundaASexta = calcularDiasSegundaASexta(ano, mes);
  const ultimoDiaMes = new Date(ano, mes, 0).getDate();

  // Get work days
  const elementoDiasUteis = document.querySelector("#SideNav > div:nth-child(1) > info-mes > div.mx-3.pb-3.work-days > span.work-days__number");
  if (!elementoDiasUteis) {
    alert("SECAF-PRO: não foi possível ler o número de dias úteis do mês na página.");
    return;
  }
  const diasUteis = parseInt(elementoDiasUteis.textContent.trim());

  // Find the worked-hours table up front so vacation days can be autodetected
  const tabelaApuracao = document.querySelector("body > app-root > main-page > div > main > painel-apuracao > tabela-apuracao");
  if (!tabelaApuracao) {
    alert("SECAF-PRO: não foi possível encontrar a tabela de apuração de horas. Abra a apuração do mês no SECAF e tente novamente.");
    return;
  }
  const linhas = tabelaApuracao.querySelectorAll("tr");
  console.log(`Encontradas ${linhas.length} linhas na tabela`);

  // Read each row's date cell text once, reused below for vacation detection
  // and for finding today's row
  const diasCelulaData = Array.from(linhas, (linha) => {
    const celula = linha.querySelector("th");
    return celula ? celula.textContent.trim() : "";
  });

  // Autodetect vacation days reported in the table (e.g. "0221 Férias"),
  // keeping track of which day-of-month each vacation row falls on.
  // Deduplicated defensively in case a row is matched more than once.
  const diasDeFeriasDetectadosSet = new Set();
  linhas.forEach((linha, indice) => {
    if (linha.textContent.toLowerCase().includes("férias")) {
      const matchDia = diasCelulaData[indice].match(/^(\d{1,2})/);
      if (matchDia) diasDeFeriasDetectadosSet.add(parseInt(matchDia[1]));
    }
  });
  const diasDeFeriasDetectados = Array.from(diasDeFeriasDetectadosSet).sort((a, b) => a - b);
  console.log(`Dias de férias detectados na tabela: ${diasDeFeriasDetectados.join(", ") || "nenhum"}`);

  // Read the holiday list (day + description) from the sidebar, if present.
  // Weekend holidays/pontos facultativos are dropped: they don't free up a
  // workday, since diasSegundaASexta and the whole calculation only count
  // Mon-Fri. Some pontos facultativos are afternoon-only (e.g. "após as 13
  // horas"): SECAF's diasUteis still credits these as a full day off, but
  // only half the working day is actually free, so they're tracked
  // separately to deduct 4h instead of 8h.
  // Deduplicated with a Set: the page can render the holiday widget more
  // than once (e.g. a hidden template alongside the visible one), which
  // would otherwise double-count every scraped day.
  const diasFeriadosSet0 = new Set();
  const diasFeriadosParciaisDetectados = new Set();
  document.querySelectorAll(".holidays__number").forEach((elementoDia) => {
    const dia = parseInt(elementoDia.textContent.trim());
    if (isNaN(dia) || !ehDiaUtil(ano, mes, dia)) return;
    diasFeriadosSet0.add(dia);
    const textoDescricao = elementoDia.parentElement?.querySelector(".holidays__text")?.textContent || "";
    if (ehDescricaoMeioPeriodo(textoDescricao)) {
      diasFeriadosParciaisDetectados.add(dia);
    }
  });
  const diasFeriadosDetectados = Array.from(diasFeriadosSet0).sort((a, b) => a - b);
  console.log(`Feriados listados na página: ${diasFeriadosDetectados.join(", ") || "nenhum"}`);
  console.log(`Feriados parciais (meio período): ${Array.from(diasFeriadosParciaisDetectados).join(", ") || "nenhum"}`);

  // Find the row matching the current date, wherever it is in the table
  const dataAtual = new Date();
  const diaAtual = String(dataAtual.getDate()).padStart(2, '0');
  const mesAtual = dataAtual.getMonth() + 1;
  const mesesAbrev = {
    1: "JAN", 2: "FEV", 3: "MAR", 4: "ABR", 5: "MAI", 6: "JUN",
    7: "JUL", 8: "AGO", 9: "SET", 10: "OUT", 11: "NOV", 12: "DEZ"
  };
  const regexHoje = new RegExp(`${diaAtual}${mesesAbrev[mesAtual]}`, 'i');
  const indiceHoje = diasCelulaData.findIndex((texto) => regexHoje.test(texto));
  const linhaHoje = indiceHoje >= 0 ? linhas[indiceHoje] : null;

  mostrarFormulario({
    anoMes,
    ano,
    mes,
    ultimoDiaMes,
    diasSegundaASexta,
    diasUteis,
    linhas,
    linhaHoje,
    diasDeFeriasDetectados,
    diasFeriadosDetectados,
    diasFeriadosParciaisDetectados,
    // diasSegundaASexta - diasUteis is shown only as a sanity-check hint,
    // since diasUteis doesn't net out vacation days and is otherwise an
    // independent number from the page's holiday list.
    feriadosCalculados: diasSegundaASexta - diasUteis,
  });
}

// Build the single-modal form, prefilled with the detected values. The user
// can fix any field (including days SECAF hasn't registered yet, with the
// same "print pages" day-spec format) and recalculate as many times as
// needed; the result table renders below the form.
function mostrarFormulario(dados) {
  const modalAnterior = document.getElementById('secaf-helper-modal');
  if (modalAnterior) modalAnterior.remove();

  const estiloRotulo = 'display:block;font-weight:600;font-size:13px;margin:12px 0 3px;color:#444;';
  const estiloCampo = 'width:100%;box-sizing:border-box;padding:5px 8px;border:1px solid #ccc;border-radius:4px;font-size:13px;color:#333;';
  const estiloDica = 'font-size:11px;color:#888;margin:3px 0 0;';

  const modal = document.createElement('div');
  modal.id = 'secaf-helper-modal';
  modal.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background-color:rgba(0,0,0,0.5);z-index:9999;display:flex;justify-content:center;align-items:center;';

  const caixa = document.createElement('div');
  caixa.style.cssText = 'font-family:Arial,sans-serif;max-width:600px;width:90%;max-height:90vh;overflow-y:auto;padding:20px;border:1px solid #ccc;border-radius:5px;background-color:#f9f9f9;';
  caixa.innerHTML = `
    <div style="position:relative;">
      <h2 style="color:#333;text-align:center;margin-top:0;font-size:18px;">Horas Presenciais SECAF — ${formatarMes(dados.anoMes)}</h2>
      <button type="button" id="secaf-fechar" aria-label="Fechar" title="Fechar" style="position:absolute;top:-10px;right:-10px;background:none;border:none;font-size:24px;line-height:1;color:#888;cursor:pointer;padding:4px 8px;">×</button>
    </div>
    <form id="secaf-form">
      <details id="secaf-detalhes" open>
      <summary id="secaf-sumario" style="cursor:pointer;font-size:13px;font-weight:600;color:#555;">Parâmetros do cálculo</summary>
      <label style="${estiloRotulo}" for="secaf-horas">Horas presenciais obrigatórias no mês</label>
      <input id="secaf-horas" type="text" inputmode="decimal" value="64" style="${estiloCampo}">

      <label style="${estiloRotulo}" for="secaf-ferias">Dias de férias</label>
      <input id="secaf-ferias" type="text" value="${formatarDiasDoMes(dados.diasDeFeriasDetectados)}" style="${estiloCampo}">
      <p style="${estiloDica}">
        Números separados por vírgula; use "-" para intervalos (ex.: 10-20 ou 5,10-15). Deixe em branco se não houver.
        ${dados.diasDeFeriasDetectados.length > 0
          ? 'Preenchido com os dias encontrados na apuração — inclua férias ainda não registradas no SECAF, se houver.'
          : 'Nenhum dia de férias foi encontrado na apuração.'}
      </p>

      <label style="${estiloRotulo}" for="secaf-feriados">Feriados e pontos facultativos</label>
      <input id="secaf-feriados" type="text" value="${formatarDiasDeFeriados(dados.diasFeriadosDetectados, dados.diasFeriadosParciaisDetectados)}" style="${estiloCampo}">
      <p style="${estiloDica}">
        Acrescente "p" a cada dia de meio período, como ponto facultativo após as 13h (ex.: 24p) — descontam 4h em vez de 8h.
        Conferência: pelos dias úteis do SECAF, são esperados ${dados.feriadosCalculados} dia(s).
      </p>

      ${dados.linhaHoje ? `
      <label style="display:flex;align-items:center;gap:8px;margin:14px 0 0;font-weight:600;font-size:13px;color:#444;cursor:pointer;">
        <input id="secaf-hoje" type="checkbox" checked> Incluir as horas de hoje
      </label>
      <p style="${estiloDica}">Desmarque se você não está trabalhando mas o relógio do SECAF está contando.</p>` : ''}

      <p id="secaf-erro" style="color:#d32f2f;font-size:12px;margin:12px 0 0;display:none;"></p>

      <div style="display:flex;justify-content:center;margin-top:14px;">
        <button type="submit" style="padding:7px 22px;background-color:#1976d2;color:white;border:none;border-radius:4px;cursor:pointer;font-size:13px;">Calcular</button>
      </div>
      </details>
    </form>
    <div id="secaf-resultado"></div>
  `;

  modal.appendChild(caixa);
  document.body.appendChild(modal);

  caixa.querySelector('#secaf-fechar').onclick = () => modal.remove();
  modal.addEventListener('click', (evento) => {
    if (evento.target === modal) modal.remove();
  });

  const elementoErro = caixa.querySelector('#secaf-erro');
  const areaResultado = caixa.querySelector('#secaf-resultado');
  const mostrarErro = (mensagem) => {
    elementoErro.textContent = mensagem;
    elementoErro.style.display = 'block';
    areaResultado.innerHTML = '';
    caixa.querySelector('#secaf-detalhes').open = true;
  };

  caixa.querySelector('#secaf-form').addEventListener('submit', (evento) => {
    evento.preventDefault();
    elementoErro.style.display = 'none';

    const horasPresencial = parseFloat(caixa.querySelector('#secaf-horas').value.trim().replace(',', '.'));
    if (isNaN(horasPresencial) || horasPresencial < 0) {
      mostrarErro('Horas obrigatórias: informe um número maior ou igual a zero.');
      return;
    }

    const feriasTexto = caixa.querySelector('#secaf-ferias').value;
    let diasDeFerias = [];
    if (feriasTexto.trim() !== '') {
      diasDeFerias = parsearDiasDoMes(feriasTexto, dados.ultimoDiaMes);
      if (!diasDeFerias) {
        mostrarErro('Dias de férias: formato inválido. Use dias do mês separados por vírgula; use "-" para intervalos, ex.: 5,10-15.');
        return;
      }
    }

    const feriadosTexto = caixa.querySelector('#secaf-feriados').value;
    let diasDeTodosFeriados = [];
    let diasFeriadosParciais = new Set();
    if (feriadosTexto.trim() !== '') {
      const resultadoFeriados = parsearDiasDeFeriados(feriadosTexto, dados.ultimoDiaMes);
      if (!resultadoFeriados || resultadoFeriados.dias.length === 0) {
        mostrarErro('Feriados: formato inválido. Use dias do mês separados por vírgula, com "p" em cada dia de meio período, ex.: 8,24p,25,31p.');
        return;
      }
      diasDeTodosFeriados = resultadoFeriados.dias.filter((dia) => ehDiaUtil(dados.ano, dados.mes, dia));
      diasFeriadosParciais = resultadoFeriados.diasParciais;
    }

    const caixaHoje = caixa.querySelector('#secaf-hoje');
    const incluirHoje = caixaHoje ? caixaHoje.checked : true;

    const resultado = calcularHoras(dados, {
      horasPresencial,
      diasDeFerias,
      diasDeTodosFeriados,
      diasFeriadosParciais,
      incluirHoje,
    });
    areaResultado.innerHTML = renderizarResultado(dados, resultado);

    // Fold the form to emphasize the result; the summary line keeps the
    // chosen parameters visible and clicking it reopens the fields.
    const partesResumo = [`${horasPresencial}h obrigatórias`];
    if (diasDeFerias.length > 0) partesResumo.push(`férias ${formatarDiasDoMes(diasDeFerias)}`);
    if (diasDeTodosFeriados.length > 0) partesResumo.push(`feriados ${formatarDiasDeFeriados(diasDeTodosFeriados, diasFeriadosParciais)}`);
    if (caixaHoje) partesResumo.push(incluirHoje ? 'com hoje' : 'sem hoje');
    caixa.querySelector('#secaf-sumario').textContent = `${partesResumo.join(' · ')} — clique para editar`;
    caixa.querySelector('#secaf-detalhes').open = false;
    areaResultado.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  // The detected values are usually right, so show the result right away
  caixa.querySelector('#secaf-form').requestSubmit();
}

// Run the full calculation from the scraped page data plus the (possibly
// user-corrected) form inputs. Pure computation, no DOM writes.
function calcularHoras(dados, entradas) {
  const { horasPresencial, diasDeFerias, diasDeTodosFeriados, diasFeriadosParciais, incluirHoje } = entradas;

  // Split holidays into those inside vs. outside vacation. Only holidays
  // outside vacation reduce the hours owed for presence: a holiday inside
  // vacation lands on a day that (1 - diasFerias/ultimoDiaMes) already
  // excludes from the requirement, so counting it again would double-discount.
  const diasDeFeriasSet = new Set(diasDeFerias);
  const diasDeFeriadosForaFerias = diasDeTodosFeriados.filter((dia) => !diasDeFeriasSet.has(dia));

  // Afternoon-only pontos facultativos only free up half the working day,
  // even though SECAF's diasUteis credits them as a full day off.
  const feriadosParciaisForaFerias = diasDeFeriadosForaFerias.filter((dia) => diasFeriadosParciais.has(dia)).length;
  const feriadosIntegraisForaFerias = diasDeFeriadosForaFerias.length - feriadosParciaisForaFerias;

  const horasDevidasMes0 = horasPresencial * (1 - diasDeFerias.length / dados.ultimoDiaMes)
    - feriadosIntegraisForaFerias * 8 - feriadosParciaisForaFerias * 4;
  const horasDevidasMes = Math.max(horasDevidasMes0, 0);

  // Get worked hours from table, keeping today's apart: the daily plan is
  // based on the hours worked before today, and today's hours count
  // against today's share of it
  let horasAntesDeHoje = 0;
  let horasHoje = 0;
  dados.linhas.forEach((linha, indice) => {
    if (!incluirHoje && linha === dados.linhaHoje) {
      console.log("Pulando a linha da data atual.");
      return;
    }

    const elementosHorario = linha.querySelectorAll(".movimentacao__horario-tempo");
    if (elementosHorario.length === 0) return;

    const textoOriginal = elementosHorario[elementosHorario.length - 1].textContent.trim();
    const match = textoOriginal.match(/(\d+)[h:](\d+)/);
    if (match) {
      const horas = (parseInt(match[1]) || 0) + (parseInt(match[2]) || 0) / 60;
      if (linha === dados.linhaHoje) horasHoje += horas;
      else horasAntesDeHoje += horas;
    } else {
      console.log(`Linha ${indice}: não foi possível extrair horas de "${textoOriginal}"`);
    }
  });
  const horasTrabalhadasMes = horasAntesDeHoje + horasHoje;
  console.log(`Total de horas trabalhadas: ${horasTrabalhadasMes.toFixed(2)}`);

  const saldoHoras = horasDevidasMes - horasTrabalhadasMes;

  // Weight of a day in the workday counts below: 0 for weekends, full
  // holidays and vacation days, 0.5 for half-day pontos facultativos (only
  // half the day is off), 1 otherwise
  const diasFeriadosSet = new Set(diasDeTodosFeriados);
  const pesoDia = (diaDoMes) => {
    const diaSemana = new Date(dados.ano, dados.mes - 1, diaDoMes).getDay();
    if (diaSemana === 0 || diaSemana === 6 || diasDeFeriasSet.has(diaDoMes)) return 0;
    if (diasFeriadosSet.has(diaDoMes)) return diasFeriadosParciais.has(diaDoMes) ? 0.5 : 0;
    return 1;
  };

  // Calculate remaining workdays in the viewed month, today included:
  // diasUteisRestantes counts them (for display), jornadasRestantes counts
  // them in full-day equivalents (for the daily average)
  const hoje = new Date();
  const ehMesAtual = dados.ano === hoje.getFullYear() && dados.mes === hoje.getMonth() + 1;
  let primeiroDiaRestante;
  if (ehMesAtual) {
    primeiroDiaRestante = hoje.getDate();
  } else if (new Date(dados.ano, dados.mes - 1, 1) > hoje) {
    primeiroDiaRestante = 1; // future month: all weekdays remain
  } else {
    primeiroDiaRestante = dados.ultimoDiaMes + 1; // past month: none remain
  }

  let diasUteisRestantes = 0;
  let diasMeioPeriodoRestantes = 0;
  let jornadasRestantes = 0;
  for (let diaDoMes = primeiroDiaRestante; diaDoMes <= dados.ultimoDiaMes; diaDoMes++) {
    const peso = pesoDia(diaDoMes);
    if (peso === 0) continue;
    diasUteisRestantes++;
    jornadasRestantes += peso;
    if (peso < 1) diasMeioPeriodoRestantes++;
  }

  // Daily plan: what was left at the start of today, spread over the
  // remaining workdays, per full day (half days need half of it). It holds
  // steady during the day; today's hours count against today's share.
  const saldoAntesDeHoje = horasDevidasMes - horasAntesDeHoje;
  const saldoHorasDia = saldoAntesDeHoje > 0 && jornadasRestantes > 0 ? saldoAntesDeHoje / jornadasRestantes : 0;
  const pesoHoje = ehMesAtual ? pesoDia(hoje.getDate()) : 0;
  const metaHoje = saldoHorasDia * pesoHoje;
  const faltaHoje = metaHoje - horasHoje; // negative: worked beyond today's share

  // Pace check: spread the month's required hours evenly over the month's
  // workdays (same weights as above) and compare what should have been
  // worked before today with what actually was. Today is left out: it's
  // still in progress, and covered by today's share above.
  let jornadasTotais = 0;
  for (let diaDoMes = 1; diaDoMes <= dados.ultimoDiaMes; diaDoMes++) {
    jornadasTotais += pesoDia(diaDoMes);
  }
  const jornadasDecorridas = jornadasTotais - jornadasRestantes;
  const esperadoAteOntem = jornadasTotais > 0 ? horasDevidasMes * jornadasDecorridas / jornadasTotais : 0;
  const ritmoDelta = horasAntesDeHoje - esperadoAteOntem;
  const mesEncerrado = primeiroDiaRestante > dados.ultimoDiaMes;

  return {
    diasDeFerias,
    diasDeTodosFeriados,
    diasFeriadosParciais,
    diasDeFeriadosForaFerias,
    feriadosParciaisForaFerias,
    feriadosIntegraisForaFerias,
    horasDevidasMes,
    horasTrabalhadasMes,
    saldoHoras,
    diasUteisRestantes,
    diasMeioPeriodoRestantes,
    saldoHorasDia,
    pesoHoje,
    metaHoje,
    faltaHoje,
    jornadasDecorridas,
    esperadoAteOntem,
    ritmoDelta,
    mesEncerrado,
  };
}

// Render the result shown below the form: a hero with the hours still owed,
// the daily average needed, what's left of today's share and the pace as a
// secondary line; then the
// owed/worked totals; then the day counts folded away under "Detalhes".
function renderizarResultado(dados, resultado) {
  const {
    diasDeFerias, diasDeTodosFeriados, diasFeriadosParciais, diasDeFeriadosForaFerias,
    feriadosParciaisForaFerias,
    horasDevidasMes, horasTrabalhadasMes, saldoHoras, diasUteisRestantes, diasMeioPeriodoRestantes,
    saldoHorasDia, pesoHoje, metaHoje, faltaHoje, jornadasDecorridas, esperadoAteOntem, ritmoDelta,
    mesEncerrado,
  } = resultado;
  const feriadosEFacultativos = diasDeTodosFeriados.length;

  // Under a minute of difference counts as zero
  const limiar = 1 / 60;
  const verde = '#2e7d32';
  const vermelho = '#c62828';

  let titulo, tituloCor;
  let subtitulo = '';
  let textoHoje = '';
  let linhaRitmo = '';
  if (saldoHoras <= limiar) {
    titulo = `Meta cumprida${saldoHoras < -limiar ? ` (${formatarHorasMinutos(-saldoHoras)} acima)` : ''}`;
    tituloCor = verde;
    if (mesEncerrado) subtitulo = 'Mês encerrado';
  } else if (mesEncerrado) {
    titulo = `Faltaram ${formatarHorasMinutos(saldoHoras)}`;
    tituloCor = vermelho;
    subtitulo = 'Mês encerrado';
  } else {
    titulo = `Faltam ${formatarHorasMinutos(saldoHoras)}`;
    tituloCor = '#222';
    if (diasUteisRestantes > 0) {
      const notaMeioPeriodo = diasMeioPeriodoRestantes > 0
        ? ` (${formatarHorasMinutos(saldoHorasDia / 2)} ${diasMeioPeriodoRestantes === 1 ? 'no dia' : `nos ${diasMeioPeriodoRestantes} dias`} de meio período)`
        : '';
      subtitulo = `${formatarHorasMinutos(saldoHorasDia)} por dia${notaMeioPeriodo} · ${diasUteisRestantes} ${diasUteisRestantes === 1 ? 'dia útil restante' : 'dias úteis restantes'}`;
    } else {
      subtitulo = 'Nenhum dia útil restante no mês';
    }
    if (pesoHoje > 0) {
      textoHoje = faltaHoje > limiar
        ? `Hoje: faltam ${formatarHorasMinutos(faltaHoje)} de ${formatarHorasMinutos(metaHoje)}`
        : `<span style="color:${verde};">Hoje: meta do dia cumprida${faltaHoje < -limiar ? ` (+${formatarHorasMinutos(-faltaHoje)})` : ''}</span>`;
    }
    // Nothing to compare on the month's first workday
    if (jornadasDecorridas > 0) {
      let ritmoTexto, ritmoCor;
      if (ritmoDelta < -limiar) {
        ritmoTexto = `${formatarHorasMinutos(-ritmoDelta)} atrás do ritmo`;
        ritmoCor = vermelho;
      } else if (ritmoDelta > limiar) {
        ritmoTexto = `${formatarHorasMinutos(ritmoDelta)} à frente do ritmo`;
        ritmoCor = verde;
      } else {
        ritmoTexto = 'No ritmo';
        ritmoCor = verde;
      }
      linhaRitmo = `<span style="color:${ritmoCor};font-weight:600;">● ${ritmoTexto}</span>
        <span style="color:#777;">(esperado até ontem: ${formatarHorasMinutos(esperadoAteOntem)})</span>`;
    }
  }

  const estTotal = 'flex:1;padding:8px;border:1px solid #e5e5e5;border-radius:6px;background:#fff;text-align:center;';
  const estTotalRotulo = 'font-size:11px;color:#777;text-transform:uppercase;letter-spacing:0.03em;';
  const estTotalValor = 'font-size:17px;font-weight:600;color:#333;margin-top:2px;';
  const estCelDetalhe = 'padding:5px 8px;border:1px solid #e5e5e5;';

  return `
    <div style="margin-top:16px;padding:18px 12px;border-radius:6px;background:#fff;border:1px solid #ddd;text-align:center;">
      <div style="font-size:30px;font-weight:bold;color:${tituloCor};">${titulo}</div>
      ${subtitulo ? `<div style="font-size:15px;color:#444;margin-top:6px;">${subtitulo}</div>` : ''}
      ${textoHoje ? `<div style="font-size:15px;font-weight:600;color:#222;margin-top:8px;">${textoHoje}</div>` : ''}
      ${linhaRitmo ? `<div style="font-size:13px;margin-top:10px;">${linhaRitmo}</div>` : ''}
    </div>
    <div style="display:flex;gap:10px;margin-top:10px;">
      <div style="${estTotal}">
        <div style="${estTotalRotulo}">Devidas no mês</div>
        <div style="${estTotalValor}">${formatarHorasMinutos(horasDevidasMes)}</div>
      </div>
      <div style="${estTotal}">
        <div style="${estTotalRotulo}">Trabalhadas</div>
        <div style="${estTotalValor}">${formatarHorasMinutos(horasTrabalhadasMes)}</div>
      </div>
    </div>
    <details style="margin-top:12px;font-size:12px;color:#666;">
      <summary style="cursor:pointer;font-weight:600;color:#555;">Detalhes</summary>
      <table style="width:100%;border-collapse:collapse;margin-top:6px;">
        <tr>
          <td style="${estCelDetalhe}">Dias de segunda a sexta</td>
          <td style="${estCelDetalhe}">${dados.diasSegundaASexta}</td>
        </tr>
        <tr>
          <td style="${estCelDetalhe}">Feriados e pontos facultativos</td>
          <td style="${estCelDetalhe}">
            ${feriadosEFacultativos}${feriadosEFacultativos > 0 ? ` (${formatarDiasDeFeriados(diasDeTodosFeriados, diasFeriadosParciais)})` : ''}
            ${diasDeFeriadosForaFerias.length < feriadosEFacultativos ? `<br>${feriadosEFacultativos - diasDeFeriadosForaFerias.length} durante as férias (sem desconto extra)` : ''}
            ${feriadosParciaisForaFerias > 0 ? `<br>${feriadosParciaisForaFerias} de meio período (desconto de 4h)` : ''}
          </td>
        </tr>
        <tr>
          <td style="${estCelDetalhe}">Dias de férias</td>
          <td style="${estCelDetalhe}">${diasDeFerias.length}${diasDeFerias.length > 0 ? ` (${formatarDiasDoMes(diasDeFerias)})` : ''}</td>
        </tr>
      </table>
      <p style="margin:8px 0 0;font-size:11px;color:#888;">
        Dias úteis restantes excluem feriados, pontos facultativos e férias informados acima;
        dias de meio período contam como meio dia. A média por dia inclui hoje e é calculada a partir
        das horas trabalhadas até ontem; "Hoje" desconta o que já foi trabalhado hoje. Ritmo = horas devidas
        distribuídas igualmente pelos dias úteis do mês, comparadas com as trabalhadas até ontem.
      </p>
    </details>
    <p style="margin:14px 0 0;font-size:11px;color:#999;text-align:center;">
      SECAF-PRO — extensão não oficial para o Chrome · regras do PGD 2.0 do IBGE
    </p>
  `;
}

// Helper function to check whether a holiday description marks a half-day
// ponto facultativo, e.g. "Ponto facultativo após as 13h" or "até as 14 horas"
function ehDescricaoMeioPeriodo(texto) {
  return /(após|a\s+partir\s+d[ae]s|até)\s+(?:[aà]s\s+)?\d{1,2}\s*(?:h|horas|:\d{2})/i.test(texto);
}

// Helper function to check whether a given day-of-month is a weekday
// (Mon-Fri) in the given ano/mes.
function ehDiaUtil(ano, mes, dia) {
  const diaSemana = new Date(ano, mes - 1, dia).getDay();
  return diaSemana >= 1 && diaSemana <= 5;
}

// Helper function to parse a "print pages" style day spec, e.g. "1,3,5-9",
// into a sorted array of unique day numbers. Returns null if nothing was
// found or any entry is invalid (garbage, or a day outside the month), so
// typos aren't silently dropped.
function parsearDiasDoMes(texto, ultimoDiaMes) {
  const dias = new Set();
  const ehDiaDoMes = (dia) => dia >= 1 && dia <= ultimoDiaMes;
  for (const parteBruta of texto.split(",")) {
    const parte = parteBruta.trim();
    if (parte === "") continue;
    const matchIntervalo = parte.match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
    if (matchIntervalo) {
      const inicio = parseInt(matchIntervalo[1]);
      const fim = parseInt(matchIntervalo[2]);
      if (!ehDiaDoMes(inicio) || !ehDiaDoMes(fim)) return null;
      for (let dia = Math.min(inicio, fim); dia <= Math.max(inicio, fim); dia++) dias.add(dia);
      continue;
    }
    const matchDia = parte.match(/^(\d{1,2})$/);
    if (!matchDia || !ehDiaDoMes(parseInt(matchDia[1]))) return null;
    dias.add(parseInt(matchDia[1]));
  }
  return dias.size > 0 ? Array.from(dias).sort((a, b) => a - b) : null;
}

// Helper function to parse a holiday day spec that also allows marking a
// single day as a half-day ponto facultativo with a trailing "p", e.g.
// "8,24p,25,31p". Only single days can carry the marker: "30-31p" is
// invalid. Returns { dias, diasParciais } where dias is the full sorted day
// list and diasParciais the subset marked "p", or null if any entry is
// invalid (parsearDiasDoMes semantics).
function parsearDiasDeFeriados(texto, ultimoDiaMes) {
  const dias = new Set();
  const diasParciais = new Set();
  for (const parteBruta of texto.split(",")) {
    const parte = parteBruta.trim();
    if (parte === "") continue;
    const matchParcial = parte.match(/^(\d{1,2})\s*p$/i);
    const diasParte = parsearDiasDoMes(matchParcial ? matchParcial[1] : parte, ultimoDiaMes);
    if (!diasParte) return null;
    for (const dia of diasParte) {
      dias.add(dia);
      if (matchParcial) diasParciais.add(dia);
    }
  }
  return { dias: Array.from(dias).sort((a, b) => a - b), diasParciais };
}

// Helper function to render an array of day numbers back into "print
// pages" style text (e.g. [1,2,3,5] -> "1-3,5"), for prefilling a form
// field that parsearDiasDoMes will read back. Sorts and dedupes
// defensively, since callers may pass an unsorted, DOM-scraped array.
function formatarDiasDoMes(diasEntrada) {
  const dias = Array.from(new Set(diasEntrada)).sort((a, b) => a - b);
  if (dias.length === 0) return "";
  const partes = [];
  let inicio = dias[0];
  let anterior = dias[0];
  for (let i = 1; i <= dias.length; i++) {
    const atual = dias[i];
    if (atual === anterior + 1) {
      anterior = atual;
      continue;
    }
    partes.push(inicio === anterior ? `${inicio}` : `${inicio}-${anterior}`);
    inicio = atual;
    anterior = atual;
  }
  return partes.join(",");
}

// Helper function to render days back into the parsearDiasDeFeriados format,
// in day order: runs of full days collapsed into ranges, partial days listed
// individually with a trailing "p" (e.g. "1-3,4p,5").
function formatarDiasDeFeriados(dias, diasParciais) {
  const partes = [];
  let integrais = [];
  for (const dia of Array.from(new Set(dias)).sort((a, b) => a - b)) {
    if (!diasParciais.has(dia)) {
      integrais.push(dia);
      continue;
    }
    if (integrais.length > 0) partes.push(formatarDiasDoMes(integrais));
    integrais = [];
    partes.push(`${dia}p`);
  }
  if (integrais.length > 0) partes.push(formatarDiasDoMes(integrais));
  return partes.join(",");
}

// Helper function to calculate weekdays in month
function calcularDiasSegundaASexta(ano, mes) {
  const primeiroDia = new Date(ano, mes - 1, 1);
  const ultimoDia = new Date(ano, mes, 0);
  let contador = 0;

  for (let dia = new Date(primeiroDia); dia <= ultimoDia; dia.setDate(dia.getDate() + 1)) {
    const diaSemana = dia.getDay();
    if (diaSemana >= 1 && diaSemana <= 5) {
      contador++;
    }
  }

  return contador;
}

// Helper function to format year/month
function formatarMes(anoMes) {
  const ano = anoMes.substring(0, 4);
  const mes = anoMes.substring(4, 6);
  const meses = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  return `${meses[parseInt(mes) - 1]} de ${ano}`;
}

// Helper function to format decimal hours the Brazilian way: "39h50",
// "48h" for whole hours, "45min" under one hour
function formatarHorasMinutos(horasDecimais) {
  const totalMinutos = Math.round(horasDecimais * 60);
  const horas = Math.floor(totalMinutos / 60);
  const minutos = totalMinutos % 60;
  if (horas === 0) return `${minutos}min`;
  if (minutos === 0) return `${horas}h`;
  return `${horas}h${minutos.toString().padStart(2, '0')}`;
}

// Execute the main function
secaf();
