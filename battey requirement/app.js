(() => {
  "use strict";

  /**
   * Battery cell catalog.
   * Add new cell objects to this array to expose additional cell types in the UI.
   */
  const CELL_TYPES = [
    {
      id: "lfp-3.2-15",
      name: "LiFePO4 3.2V 15A",
      voltage: 3.2,
      amps: 15,
    },
  ];

  const state = {
    selectedCellId: CELL_TYPES[0].id,
    targetVoltage: 12.8,
    targetAmps: 60,
  };

  const el = {
    cellSelect: document.getElementById("cell-select"),
    heroCellSpecText: document.getElementById("hero-cell-spec-text"),

    minVoltageHint: document.getElementById("min-voltage-hint"),
    minAmpsHint: document.getElementById("min-amps-hint"),
    voltageFrame: document.getElementById("voltage-frame"),
    ampsFrame: document.getElementById("amps-frame"),
    targetVoltage: document.getElementById("target-voltage"),
    targetAmps: document.getElementById("target-amps"),
    voltageError: document.getElementById("voltage-error"),
    ampsError: document.getElementById("amps-error"),
    btnVMinus: document.getElementById("btn-v-minus"),
    btnAMinus: document.getElementById("btn-a-minus"),

    resSeries: document.getElementById("res-series"),
    resSeriesSub: document.getElementById("res-series-sub"),
    resParallel: document.getElementById("res-parallel"),
    resParallelSub: document.getElementById("res-parallel-sub"),
    resTotal: document.getElementById("res-total"),
    resConfigCode: document.getElementById("res-config-code"),
    resTotalSub: document.getElementById("res-total-sub"),

    exactBadge: document.getElementById("exact-badge"),
    outVoltage: document.getElementById("out-voltage"),
    outAmps: document.getElementById("out-amps"),
    outPower: document.getElementById("out-power"),
    roundingBanner: document.getElementById("rounding-banner"),

    diagramCaption: document.getElementById("diagram-caption"),
    packDiagram: document.getElementById("pack-diagram"),
  };

  function getSelectedCell() {
    return CELL_TYPES.find((c) => c.id === state.selectedCellId) || CELL_TYPES[0];
  }

  function formatNum(value, maxDecimals = 2) {
    if (!Number.isFinite(value)) return "0";
    return Number(value.toFixed(maxDecimals)).toString();
  }

  /**
   * Ceiling division with IEEE-754 floating-point tolerance so exact
   * multiples like 9.6 / 3.2 or 12.8 / 3.2 never round up erroneously.
   */
  function ceilWithTolerance(numerator, denominator) {
    const raw = numerator / denominator;
    const nearestInt = Math.round(raw);
    if (Math.abs(raw - nearestInt) < 1e-9) {
      return { count: Math.max(1, nearestInt), raw, wasRounded: false };
    }
    const ceiled = Math.max(1, Math.ceil(raw));
    return { count: ceiled, raw, wasRounded: ceiled !== raw };
  }

  function calculatePack(cell, targetV, targetA) {
    const safeV = Math.max(cell.voltage, targetV);
    const safeA = Math.max(cell.amps, targetA);

    const series = ceilWithTolerance(safeV, cell.voltage);
    const parallel = ceilWithTolerance(safeA, cell.amps);

    const S = series.count;
    const P = parallel.count;
    const total = S * P;

    const achievedV = S * cell.voltage;
    const achievedA = P * cell.amps;
    const achievedW = achievedV * achievedA;

    return {
      S,
      P,
      total,
      voltageRounded: series.wasRounded,
      ampsRounded: parallel.wasRounded,
      achievedV,
      achievedA,
      achievedW,
      targetV: safeV,
      targetA: safeA,
    };
  }

  function renderCellMeta() {
    const cell = getSelectedCell();

    el.cellSelect.innerHTML = "";
    CELL_TYPES.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name;
      opt.selected = c.id === cell.id;
      el.cellSelect.appendChild(opt);
    });
    el.cellSelect.disabled = CELL_TYPES.length <= 1;

    if (el.heroCellSpecText) {
      el.heroCellSpecText.textContent = `${formatNum(cell.voltage)}V · ${formatNum(cell.amps)}A`;
    }

    el.targetVoltage.min = String(cell.voltage);
    el.targetAmps.min = String(cell.amps);
    el.minVoltageHint.textContent = `≥ ${formatNum(cell.voltage)} V`;
    el.minAmpsHint.textContent = `≥ ${formatNum(cell.amps)} A`;
  }

  function validateField(kind, commitClamp = false) {
    const cell = getSelectedCell();
    const isVoltage = kind === "voltage";
    const input = isVoltage ? el.targetVoltage : el.targetAmps;
    const frame = isVoltage ? el.voltageFrame : el.ampsFrame;
    const errEl = isVoltage ? el.voltageError : el.ampsError;
    const minVal = isVoltage ? cell.voltage : cell.amps;
    const unit = isVoltage ? "V" : "A";

    const parsed = parseFloat(input.value);
    const isInvalid = !Number.isFinite(parsed) || parsed < minVal;

    if (isInvalid) {
      if (commitClamp) {
        input.value = String(minVal);
        if (isVoltage) state.targetVoltage = minVal;
        else state.targetAmps = minVal;
        frame.classList.remove("invalid");
        errEl.classList.add("hidden");
        errEl.textContent = "";
      } else {
        frame.classList.add("invalid");
        errEl.classList.remove("hidden");
        errEl.textContent = `Min ${formatNum(minVal)} ${unit}`;
        if (isVoltage) state.targetVoltage = minVal;
        else state.targetAmps = minVal;
      }
    } else {
      frame.classList.remove("invalid");
      errEl.classList.add("hidden");
      errEl.textContent = "";
      if (isVoltage) state.targetVoltage = parsed;
      else state.targetAmps = parsed;
    }

    el.btnVMinus.disabled = (parseFloat(el.targetVoltage.value) || cell.voltage) <= cell.voltage;
    el.btnAMinus.disabled = (parseFloat(el.targetAmps.value) || cell.amps) <= cell.amps;
  }

  function createCellSvg() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 40 20");
    svg.setAttribute("aria-hidden", "true");

    const body = document.createElementNS(ns, "rect");
    body.setAttribute("x", "3");
    body.setAttribute("y", "3");
    body.setAttribute("width", "31");
    body.setAttribute("height", "14");
    body.setAttribute("rx", "3");
    body.setAttribute("fill", "#0284c7");
    body.setAttribute("stroke", "#38bdf8");
    body.setAttribute("stroke-opacity", "0.65");
    body.setAttribute("stroke-width", "1");

    const sheen = document.createElementNS(ns, "rect");
    sheen.setAttribute("x", "5");
    sheen.setAttribute("y", "5");
    sheen.setAttribute("width", "27");
    sheen.setAttribute("height", "3");
    sheen.setAttribute("rx", "1.5");
    sheen.setAttribute("fill", "rgba(255,255,255,0.28)");

    const negBand = document.createElementNS(ns, "rect");
    negBand.setAttribute("x", "3");
    negBand.setAttribute("y", "3");
    negBand.setAttribute("width", "5");
    negBand.setAttribute("height", "14");
    negBand.setAttribute("rx", "2");
    negBand.setAttribute("fill", "rgba(15, 23, 42, 0.45)");

    const posCap = document.createElementNS(ns, "rect");
    posCap.setAttribute("x", "34");
    posCap.setAttribute("y", "6.5");
    posCap.setAttribute("width", "3.5");
    posCap.setAttribute("height", "7");
    posCap.setAttribute("rx", "1.2");
    posCap.setAttribute("fill", "#cbd5e1");

    svg.appendChild(body);
    svg.appendChild(sheen);
    svg.appendChild(negBand);
    svg.appendChild(posCap);
    return svg;
  }

  function createCellTile(label) {
    const tile = document.createElement("div");
    tile.className = "cell-visual";
    tile.appendChild(createCellSvg());
    const text = document.createElement("span");
    text.className = "cell-visual-label";
    text.textContent = label;
    tile.appendChild(text);
    return tile;
  }

  function createEllipsisCell() {
    const tile = document.createElement("div");
    tile.className = "cell-visual ellipsis-cell";
    tile.setAttribute("aria-label", "Additional cells omitted");
    const dots = document.createElement("span");
    dots.className = "ellipsis-dots";
    dots.textContent = "···";
    tile.appendChild(dots);
    return tile;
  }

  function buildAxisTokens(totalCount, maxVisible) {
    if (totalCount <= maxVisible) {
      return Array.from({ length: totalCount }, (_, i) => i + 1);
    }
    return [1, 2, "...", totalCount];
  }

  function renderDiagram(cell, calc) {
    el.packDiagram.innerHTML = "";
    el.diagramCaption.textContent = `${calc.S} parallel group${calc.S > 1 ? "s" : ""} in series · ${calc.P} cell${calc.P > 1 ? "s" : ""} per group`;

    const shell = document.createElement("div");
    shell.className = "schematic-shell";

    // Left vertical dimension line: Parallel
    const dimLeft = document.createElement("div");
    dimLeft.className = "dim-left";
    const vLine = document.createElement("div");
    vLine.className = "dim-line-vertical";

    const vStemTop = document.createElement("div");
    vStemTop.className = "dim-stem-v";

    const vBadge = document.createElement("span");
    vBadge.className = "dim-badge dim-badge-parallel";
    vBadge.textContent = `${calc.P} Parallel`;

    const vStemBot = document.createElement("div");
    vStemBot.className = "dim-stem-v";

    vLine.appendChild(vStemTop);
    vLine.appendChild(vBadge);
    vLine.appendChild(vStemBot);
    dimLeft.appendChild(vLine);
    shell.appendChild(dimLeft);

    // Center matrix area: PACK - [Series Chain] PACK +
    const matrixArea = document.createElement("div");
    matrixArea.className = "matrix-area";

    const negTerm = document.createElement("div");
    negTerm.className = "terminal-node neg";
    negTerm.textContent = "PACK −";

    const negLead = document.createElement("div");
    negLead.className = "terminal-lead";

    const seriesChain = document.createElement("div");
    seriesChain.className = "series-chain";

    const sTokens = buildAxisTokens(calc.S, 7);
    const pTokens = buildAxisTokens(calc.P, 4);

    sTokens.forEach((sTok, sPos) => {
      if (sPos > 0) {
        const link = document.createElement("div");
        link.className = "series-link";
        link.innerHTML =
          '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="10" x2="17" y2="10"/><polyline points="12 5 17 10 12 15"/></svg>';
        seriesChain.appendChild(link);
      }

      if (sTok === "...") {
        const gapCol = document.createElement("div");
        gapCol.className = "series-ellipsis-col";
        const tag = document.createElement("span");
        tag.className = "group-tag";
        tag.style.color = "#38bdf8";
        tag.textContent = "···";
        gapCol.appendChild(tag);

        pTokens.forEach(() => {
          gapCol.appendChild(createEllipsisCell());
        });

        seriesChain.appendChild(gapCol);
        return;
      }

      const groupCol = document.createElement("div");
      groupCol.className = "parallel-group-col";

      const groupTag = document.createElement("span");
      groupTag.className = "group-tag";
      groupTag.textContent = `S${sTok}`;
      groupCol.appendChild(groupTag);

      pTokens.forEach((pTok) => {
        if (pTok === "...") {
          groupCol.appendChild(createEllipsisCell());
        } else {
          groupCol.appendChild(createCellTile(`P${pTok}`));
        }
      });

      seriesChain.appendChild(groupCol);
    });

    const posLead = document.createElement("div");
    posLead.className = "terminal-lead";

    const posTerm = document.createElement("div");
    posTerm.className = "terminal-node pos";
    posTerm.textContent = "PACK +";

    matrixArea.appendChild(negTerm);
    matrixArea.appendChild(negLead);
    matrixArea.appendChild(seriesChain);
    matrixArea.appendChild(posLead);
    matrixArea.appendChild(posTerm);
    shell.appendChild(matrixArea);

    // Bottom horizontal dimension line: Series
    const dimBottom = document.createElement("div");
    dimBottom.className = "dim-bottom";
    const hLine = document.createElement("div");
    hLine.className = "dim-line-horizontal";

    const hStemLeft = document.createElement("div");
    hStemLeft.className = "dim-stem-h";

    const hBadge = document.createElement("span");
    hBadge.className = "dim-badge dim-badge-series";
    hBadge.textContent = `${calc.S} Series`;

    const hStemRight = document.createElement("div");
    hStemRight.className = "dim-stem-h";

    hLine.appendChild(hStemLeft);
    hLine.appendChild(hBadge);
    hLine.appendChild(hStemRight);
    dimBottom.appendChild(hLine);
    shell.appendChild(dimBottom);

    el.packDiagram.appendChild(shell);
  }

  function renderResults() {
    const cell = getSelectedCell();
    const calc = calculatePack(cell, state.targetVoltage, state.targetAmps);

    el.resSeries.textContent = String(calc.S);
    el.resSeriesSub.textContent = `${calc.S} × ${formatNum(cell.voltage)} V = ${formatNum(calc.achievedV)} V`;

    el.resParallel.textContent = String(calc.P);
    el.resParallelSub.textContent = `${calc.P} × ${formatNum(cell.amps)} A = ${formatNum(calc.achievedA)} A`;

    el.resTotal.textContent = String(calc.total);
    el.resConfigCode.textContent = `${calc.S}S${calc.P}P`;
    el.resTotalSub.textContent = `${calc.S} series × ${calc.P} parallel`;

    el.outVoltage.textContent = `${formatNum(calc.achievedV)} V`;
    el.outAmps.textContent = `${formatNum(calc.achievedA)} A`;
    el.outPower.textContent =
      calc.achievedW >= 1000
        ? `${formatNum(calc.achievedW / 1000, 2)} kW`
        : `${formatNum(calc.achievedW)} W`;

    if (calc.voltageRounded || calc.ampsRounded) {
      el.exactBadge.textContent = "Rounded Up";
      el.exactBadge.className = "status-pill rounded";
      el.roundingBanner.className = "metric-sub is-rounded";
      const parts = [];
      if (calc.voltageRounded) parts.push(`${formatNum(calc.targetV)} V → ${formatNum(calc.achievedV)} V`);
      if (calc.ampsRounded) parts.push(`${formatNum(calc.targetA)} A → ${formatNum(calc.achievedA)} A`);
      el.roundingBanner.textContent = `Adjusted to whole cells: ${parts.join(" · ")}`;
    } else {
      el.exactBadge.textContent = "Exact";
      el.exactBadge.className = "status-pill exact";
      el.roundingBanner.className = "metric-sub";
      el.roundingBanner.textContent = `Matches ${formatNum(calc.targetV)} V · ${formatNum(calc.targetA)} A target`;
    }

    renderDiagram(cell, calc);
  }

  // Event Bindings
  el.cellSelect.addEventListener("change", (e) => {
    state.selectedCellId = e.target.value;
    renderCellMeta();
    validateField("voltage", true);
    validateField("amps", true);
    renderResults();
  });

  el.targetVoltage.addEventListener("input", () => {
    validateField("voltage", false);
    renderResults();
  });

  el.targetVoltage.addEventListener("change", () => {
    validateField("voltage", true);
    renderResults();
  });

  el.targetAmps.addEventListener("input", () => {
    validateField("amps", false);
    renderResults();
  });

  el.targetAmps.addEventListener("change", () => {
    validateField("amps", true);
    renderResults();
  });

  document.querySelectorAll(".step-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cell = getSelectedCell();
      const isVoltage = btn.dataset.target === "target-voltage";
      const input = isVoltage ? el.targetVoltage : el.targetAmps;
      const minVal = isVoltage ? cell.voltage : cell.amps;
      const delta = parseFloat(btn.dataset.delta);
      const current = parseFloat(input.value) || minVal;
      const next = Math.max(minVal, Number((current + delta).toFixed(2)));
      input.value = String(next);
      validateField(isVoltage ? "voltage" : "amps", true);
      renderResults();
    });
  });

  // Initial Render
  renderCellMeta();
  validateField("voltage", true);
  validateField("amps", true);
  renderResults();
})();
