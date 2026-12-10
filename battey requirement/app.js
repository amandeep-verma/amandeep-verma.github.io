(() => {
  "use strict";

  /**
   * Battery cell catalog.
   * Add new cell objects to this array to support additional cell types across the entire app.
   * Example: { id: "nmc-21700-3.7-5", name: "NMC 21700 (3.7V 5Ah)", voltage: 3.7, amps: 5 }
   */
  const CELL_TYPES = [
    {
      id: "lfp-3.2-15",
      name: "LiFePO4 3.2V 15Ah",
      voltage: 3.2,
      amps: 15,
    },
    {
      id: "lfp-3.2-6",
      name: "LiFePO4 3.2V 6Ah",
      voltage: 3.2,
      amps: 6,
    },
    {
      id: "nmc-21700-3.7-5",
      name: "NMC 21700 (3.7V 5Ah)",
      voltage: 3.7,
      amps: 5,
    },
  ];

  /**
   * Watermark configuration for the Pack Wiring Layout section & PNG export.
   * Set `enabled: false` to disable the diagonal watermark completely.
   */
  const WATERMARK_CONFIG = {
    enabled: true,
    text: "Lojitech Enterprises",
    opacity: 0.105,
  };

  const state = {
    selectedCellId: CELL_TYPES[0].id,
    targetVoltage: null,
    targetAmps: null,
    costPerCell: null,
    lastCalc: null,
  };

  const el = {
    cellSelect: document.getElementById("cell-select"),
    heroCellSpecText: document.getElementById("hero-cell-spec-text"),

    minVoltageHint: document.getElementById("min-voltage-hint"),
    minAmpsHint: document.getElementById("min-amps-hint"),
    voltageFrame: document.getElementById("voltage-frame"),
    ampsFrame: document.getElementById("amps-frame"),
    costFrame: document.getElementById("cost-frame"),
    targetVoltage: document.getElementById("target-voltage"),
    targetAmps: document.getElementById("target-amps"),
    costPerCell: document.getElementById("cost-per-cell"),
    voltageError: document.getElementById("voltage-error"),
    ampsError: document.getElementById("amps-error"),
    costError: document.getElementById("cost-error"),

    resSeries: document.getElementById("res-series"),
    resSeriesSub: document.getElementById("res-series-sub"),
    resParallel: document.getElementById("res-parallel"),
    resParallelSub: document.getElementById("res-parallel-sub"),
    resTotal: document.getElementById("res-total"),
    resPriceColon: document.getElementById("res-price-colon"),
    resTotalPrice: document.getElementById("res-total-price"),
    resConfigCode: document.getElementById("res-config-code"),
    resTotalSub: document.getElementById("res-total-sub"),

    outVoltage: document.getElementById("out-voltage"),
    outAmps: document.getElementById("out-amps"),
    outPower: document.getElementById("out-power"),

    packDiagram: document.getElementById("pack-diagram"),
    layoutWatermark: document.getElementById("layout-watermark"),
    dimLeftOuter: document.getElementById("dim-left-outer"),
    dimBottomOuter: document.getElementById("dim-bottom-outer"),
    dimParallelCount: document.getElementById("dim-parallel-count"),
    dimSeriesText: document.getElementById("dim-series-text"),
    bpCellIcon: document.getElementById("bp-cell-icon"),
    bpBaseCell: document.getElementById("bp-base-cell"),
    bpTopologySummary: document.getElementById("bp-topology-summary"),
    btnDownloadLayout: document.getElementById("btn-download-layout"),
  };

  function renderWatermark() {
    if (!el.layoutWatermark) return;
    el.layoutWatermark.innerHTML = "";
    if (!WATERMARK_CONFIG.enabled || !WATERMARK_CONFIG.text) {
      el.layoutWatermark.classList.add("hidden");
      return;
    }
    el.layoutWatermark.classList.remove("hidden");

    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "100%");

    const defs = document.createElementNS(ns, "defs");
    const pattern = document.createElementNS(ns, "pattern");
    pattern.setAttribute("id", "lojitech-wm-pattern");
    pattern.setAttribute("patternUnits", "userSpaceOnUse");
    pattern.setAttribute("width", "280");
    pattern.setAttribute("height", "120");
    pattern.setAttribute("patternTransform", "rotate(-26)");

    const makeText = (x, y) => {
      const t = document.createElementNS(ns, "text");
      t.setAttribute("x", String(x));
      t.setAttribute("y", String(y));
      t.setAttribute("fill", `rgba(255, 255, 255, ${WATERMARK_CONFIG.opacity})`);
      t.setAttribute("font-family", "IBM Plex Mono, ui-monospace, monospace");
      t.setAttribute("font-size", "13");
      t.setAttribute("font-weight", "600");
      t.setAttribute("letter-spacing", "0.06em");
      t.textContent = WATERMARK_CONFIG.text;
      return t;
    };

    pattern.appendChild(makeText(12, 38));
    pattern.appendChild(makeText(152, 98));
    defs.appendChild(pattern);

    const rect = document.createElementNS(ns, "rect");
    rect.setAttribute("width", "100%");
    rect.setAttribute("height", "100%");
    rect.setAttribute("fill", "url(#lojitech-wm-pattern)");

    svg.appendChild(defs);
    svg.appendChild(rect);
    el.layoutWatermark.appendChild(svg);
  }

  function getSelectedCell() {
    return CELL_TYPES.find((c) => c.id === state.selectedCellId) || CELL_TYPES[0];
  }

  function formatNum(value, maxDecimals = 2) {
    if (!Number.isFinite(value)) return "0";
    return Number(value.toFixed(maxDecimals)).toString();
  }

  function formatRupees(value) {
    if (!Number.isFinite(value)) return "₹0";
    const rounded = Number(value.toFixed(2));
    return `₹${rounded.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  }

  function formatEnergy(wattHours) {
    return wattHours >= 1000 ? `${formatNum(wattHours / 1000, 2)} kWh` : `${formatNum(wattHours)} Wh`;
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
      el.heroCellSpecText.textContent = `${formatNum(cell.voltage)}V · ${formatNum(cell.amps)}Ah`;
    }

    el.targetVoltage.min = String(cell.voltage);
    el.targetAmps.min = String(cell.amps);
    el.minVoltageHint.textContent = `≥ ${formatNum(cell.voltage)} V`;
    el.minAmpsHint.textContent = `≥ ${formatNum(cell.amps)} Ah`;
    el.bpBaseCell.textContent = `${formatNum(cell.voltage)} V · ${formatNum(cell.amps)} Ah`;
  }

  function validateField(kind, commitClamp = false) {
    const cell = getSelectedCell();
    const fieldConfigs = {
      voltage: {
        input: el.targetVoltage,
        frame: el.voltageFrame,
        errEl: el.voltageError,
        minVal: cell.voltage,
        unit: "V",
        stateKey: "targetVoltage",
      },
      amps: {
        input: el.targetAmps,
        frame: el.ampsFrame,
        errEl: el.ampsError,
        minVal: cell.amps,
        unit: "Ah",
        stateKey: "targetAmps",
      },
      cost: {
        input: el.costPerCell,
        frame: el.costFrame,
        errEl: el.costError,
        minVal: 0,
        unit: "",
        prefix: "₹",
        stateKey: "costPerCell",
      },
    };
    const cfg = fieldConfigs[kind];
    if (!cfg || !cfg.input) return;

    const { input, frame, errEl, minVal, unit, prefix = "", stateKey } = cfg;
    const rawText = input.value.trim();

    if (rawText === "") {
      frame.classList.remove("invalid");
      errEl.classList.add("hidden");
      errEl.textContent = "";
      state[stateKey] = null;
      return;
    }

    const parsed = parseFloat(rawText);
    const isInvalid = !Number.isFinite(parsed) || parsed < minVal;

    if (isInvalid) {
      if (commitClamp) {
        input.value = String(minVal);
        state[stateKey] = minVal;
        frame.classList.remove("invalid");
        errEl.classList.add("hidden");
        errEl.textContent = "";
      } else {
        frame.classList.add("invalid");
        errEl.classList.remove("hidden");
        errEl.textContent = unit ? `Min ${prefix}${formatNum(minVal)} ${unit}` : `Min ${prefix}${formatNum(minVal)}`;
        state[stateKey] = null;
      }
      return;
    }

    frame.classList.remove("invalid");
    errEl.classList.add("hidden");
    errEl.textContent = "";
    state[stateKey] = parsed;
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
    body.setAttribute("fill", "#16a34a");
    body.setAttribute("stroke", "#4ade80");
    body.setAttribute("stroke-opacity", "0.75");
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

  function renderEmptyDiagram(message) {
    el.packDiagram.innerHTML = "";

    const empty = document.createElement("div");
    empty.className = "blueprint-empty";

    const icon = document.createElement("div");
    icon.className = "blueprint-empty-icon";
    icon.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="18" height="10" rx="2"/><line x1="22" y1="10.5" x2="22" y2="13.5"/><line x1="7" y1="10" x2="7" y2="14"/><line x1="11" y1="10" x2="11" y2="14"/><line x1="15" y1="10" x2="15" y2="14"/></svg>';

    const text = document.createElement("p");
    text.textContent = message;

    empty.appendChild(icon);
    empty.appendChild(text);
    el.packDiagram.appendChild(empty);
  }

  function renderDiagram(calc) {
    el.packDiagram.innerHTML = "";

    const matrixArea = document.createElement("div");
    matrixArea.className = "matrix-area";

    const seriesChain = document.createElement("div");
    seriesChain.className = "series-chain";

    const sTokens = buildAxisTokens(calc.S, 4);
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
        tag.style.color = "#91beeb";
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

    matrixArea.appendChild(seriesChain);
    el.packDiagram.appendChild(matrixArea);
  }

  function renderResults() {
    const cell = getSelectedCell();
    const hasV = state.targetVoltage !== null;
    const hasA = state.targetAmps !== null;

    const series = hasV ? ceilWithTolerance(state.targetVoltage, cell.voltage) : null;
    const parallel = hasA ? ceilWithTolerance(state.targetAmps, cell.amps) : null;

    el.bpBaseCell.textContent = `${formatNum(cell.voltage)} V · ${formatNum(cell.amps)} Ah`;

    if (series) {
      const achievedV = series.count * cell.voltage;
      el.resSeries.textContent = String(series.count);
      el.resSeriesSub.textContent = `${series.count} × ${formatNum(cell.voltage)} V = ${formatNum(achievedV)} V`;
      el.outVoltage.textContent = `${formatNum(achievedV)} V`;
      el.dimSeriesText.textContent = `${series.count} Series`;
    } else {
      el.resSeries.textContent = "—";
      el.resSeriesSub.textContent = "Enter target voltage";
      el.outVoltage.textContent = "— V";
      el.dimSeriesText.textContent = "— Series";
    }

    if (parallel) {
      const achievedA = parallel.count * cell.amps;
      el.resParallel.textContent = String(parallel.count);
      el.resParallelSub.textContent = `${parallel.count} × ${formatNum(cell.amps)} Ah = ${formatNum(achievedA)} Ah`;
      el.outAmps.textContent = `${formatNum(achievedA)} Ah`;
      el.dimParallelCount.textContent = String(parallel.count);
    } else {
      el.resParallel.textContent = "—";
      el.resParallelSub.textContent = "Enter target capacity";
      el.outAmps.textContent = "— Ah";
      el.dimParallelCount.textContent = "—";
    }

    if (series && parallel) {
      const S = series.count;
      const P = parallel.count;
      const total = S * P;
      const achievedV = S * cell.voltage;
      const achievedA = P * cell.amps;
      const achievedWh = achievedV * achievedA;
      const energyText = formatEnergy(achievedWh);

      el.resTotal.textContent = String(total);
      el.resConfigCode.textContent = `${S}S ${P}P`;
      if (state.costPerCell !== null) {
        const totalPrice = state.costPerCell * total;
        el.resPriceColon.classList.remove("hidden");
        el.resTotalPrice.classList.remove("hidden");
        el.resTotalPrice.textContent = formatRupees(totalPrice);
        el.resTotalSub.textContent = `${S} series × ${P} parallel · ${total} × ${formatRupees(state.costPerCell)}`;
      } else {
        el.resPriceColon.classList.add("hidden");
        el.resTotalPrice.classList.add("hidden");
        el.resTotalPrice.textContent = "";
        el.resTotalSub.textContent = `${S} series × ${P} parallel`;
      }
      el.outPower.textContent = energyText;
      el.bpTopologySummary.textContent = `${S}S * ${P}P = ${total} cells`;

      state.lastCalc = { cell, S, P, total, achievedV, achievedA, energyText };
      el.btnDownloadLayout.disabled = false;

      renderDiagram({ S, P });
    } else {
      state.lastCalc = null;
      el.btnDownloadLayout.disabled = true;
      el.bpTopologySummary.textContent = "Awaiting target";

      el.resTotal.textContent = "—";
      el.resPriceColon.classList.add("hidden");
      el.resTotalPrice.classList.add("hidden");
      el.resTotalPrice.textContent = "";
      el.resConfigCode.textContent = "—";
      el.resTotalSub.textContent = "Awaiting voltage & capacity";
      el.outPower.textContent = "— Wh";

      if (!hasV && !hasA) {
        renderEmptyDiagram("Enter your target voltage and capacity above to calculate cell counts and pack layout.");
      } else if (!hasV) {
        renderEmptyDiagram("Enter your target voltage above to generate the pack wiring layout.");
      } else {
        renderEmptyDiagram("Enter your target capacity above to generate the pack wiring layout.");
      }
    }
  }

  /* =========================================================
   * High-DPI PNG Battery Pack Export
   * ========================================================= */
  function drawRoundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawCanvasPill(ctx, cx, cy, text, bg, border, textColor) {
    ctx.font = "600 12px 'IBM Plex Mono', ui-monospace, monospace";
    const metrics = ctx.measureText(text);
    const pw = metrics.width + 22;
    const ph = 24;
    const px = cx - pw / 2;
    const py = cy - ph / 2;

    drawRoundRect(ctx, px, py, pw, ph, ph / 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cx, cy + 0.5);
  }

  function drawCanvasCellIcon(ctx, cx, topY) {
    const x = cx - 18;
    const y = topY;
    drawRoundRect(ctx, x, y, 31, 14, 3);
    ctx.fillStyle = "#16a34a";
    ctx.fill();
    ctx.strokeStyle = "rgba(74, 222, 128, 0.85)";
    ctx.lineWidth = 1;
    ctx.stroke();

    drawRoundRect(ctx, x + 2, y + 2, 27, 3, 1.5);
    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    ctx.fill();

    drawRoundRect(ctx, x, y, 5, 14, 2);
    ctx.fillStyle = "rgba(15, 23, 42, 0.45)";
    ctx.fill();

    drawRoundRect(ctx, x + 31, y + 3.5, 3.5, 7, 1.2);
    ctx.fillStyle = "#cbd5e1";
    ctx.fill();
  }

  function exportLayoutPng() {
    if (!state.lastCalc) return;
    const { cell, S, P, total, achievedV, achievedA, energyText } = state.lastCalc;

    const sTokens = buildAxisTokens(S, 4);
    const pTokens = buildAxisTokens(P, 4);

    const colW = 86;
    const arrowW = 26;
    const cellW = 68;
    const cellH = 44;
    const cellGap = 7;
    const colPadTop = 28;
    const colPadBottom = 10;

    const colH = colPadTop + pTokens.length * cellH + (pTokens.length - 1) * cellGap + colPadBottom;
    const chainW = sTokens.length * colW + (sTokens.length - 1) * arrowW;
    const leftDimAreaW = 110;
    const outerPadX = 24;
    const casingInnerPadX = 36;

    const topLidH = 74;
    const lidCapH = 14;
    const casingTopPad = 28;
    const casingBotPad = 24;
    const footerH = 54;
    const bottomDimH = 42;
    const belowBarH = 40;

    const casingW = Math.max(580, chainW + casingInnerPadX * 2);
    const casingX = outerPadX + leftDimAreaW + 14;
    const lidY = topLidH;
    const casingY = lidY + lidCapH;
    const casingH = casingTopPad + colH + casingBotPad + footerH;

    const canvasW = casingX + casingW + outerPadX;
    const canvasH = casingY + casingH + bottomDimH + belowBarH + 8;

    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = canvasW * scale;
    canvas.height = canvasH * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);

    // Outer Paraform #1a1a1a Showcase Background
    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Optional diagonal watermark across exported PNG
    if (WATERMARK_CONFIG.enabled && WATERMARK_CONFIG.text) {
      ctx.save();
      ctx.translate(canvasW / 2, canvasH / 2);
      ctx.rotate((-26 * Math.PI) / 180);
      ctx.fillStyle = `rgba(255, 255, 255, ${WATERMARK_CONFIG.opacity})`;
      ctx.font = "600 13px 'IBM Plex Mono', ui-monospace, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const span = Math.hypot(canvasW, canvasH);
      for (let wy = -span, row = 0; wy <= span; wy += 60, row++) {
        const offsetX = row % 2 === 0 ? 0 : 140;
        for (let wx = -span + offsetX; wx <= span; wx += 280) {
          ctx.fillText(WATERMARK_CONFIG.text, wx, wy);
        }
      }
      ctx.restore();
    }

    // Top-Left Negative Terminal Stud + Hex Nut + Collar (mounted on lidY)
    const negX = casingX + 24;
    drawRoundRect(ctx, negX + 21, lidY - 40, 18, 12, 3);
    ctx.fillStyle = "#6b7280";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 1;
    ctx.stroke();

    drawRoundRect(ctx, negX + 16, lidY - 30, 28, 7, 2);
    ctx.fillStyle = "#4b5563";
    ctx.fill();
    ctx.stroke();

    drawRoundRect(ctx, negX, lidY - 24, 60, 25, 7);
    ctx.fillStyle = "#080909";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#d4d4d4";
    ctx.font = "700 11px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("− NEG", negX + 30, lidY - 11);

    // Top-Right Positive Terminal Stud + Hex Nut + Collar (mounted on lidY)
    const posX = casingX + casingW - 84;
    drawRoundRect(ctx, posX + 21, lidY - 40, 18, 12, 3);
    ctx.fillStyle = "#f59e0b";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 1;
    ctx.stroke();

    drawRoundRect(ctx, posX + 16, lidY - 30, 28, 7, 2);
    ctx.fillStyle = "#dc2626";
    ctx.fill();
    ctx.stroke();

    drawRoundRect(ctx, posX, lidY - 24, 60, 25, 7);
    ctx.fillStyle = "rgba(127, 29, 29, 0.5)";
    ctx.fill();
    ctx.strokeStyle = "rgba(248, 113, 113, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#fecaca";
    ctx.fillText("+ POS", posX + 30, lidY - 11);

    // Top Center Standalone Topology Pill (separate from lid cap)
    const topoLabel = "TOPOLOGY";
    const topoValue = `${S}S * ${P}P = ${total} cells`;
    ctx.font = "600 10.5px 'DM Sans', -apple-system, sans-serif";
    const tLabelW = ctx.measureText(topoLabel).width;
    ctx.font = "600 13px 'IBM Plex Mono', ui-monospace, monospace";
    const tValW = ctx.measureText(topoValue).width;

    const pillW = tLabelW + 10 + tValW + 32;
    const pillH = 30;
    const pillX = casingX + (casingW - pillW) / 2;
    const pillY = lidY - pillH - 14;

    drawRoundRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fillStyle = "#111312";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255, 255, 255, 0.52)";
    ctx.font = "600 10.5px 'DM Sans', -apple-system, sans-serif";
    ctx.fillText(topoLabel, pillX + 16, pillY + pillH / 2 + 0.5);

    ctx.fillStyle = "#ffffff";
    ctx.font = "600 13px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.fillText(topoValue, pillX + 16 + tLabelW + 10, pillY + pillH / 2 + 0.5);

    // Molded Side Casing Ribs
    const ribTop = casingY + casingH * 0.25;
    const ribH = casingH * 0.5;
    drawRoundRect(ctx, casingX - 6, ribTop, 6, ribH, [4, 0, 0, 4]);
    ctx.fillStyle = "#2b312e";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();

    drawRoundRect(ctx, casingX + casingW, ribTop, 6, ribH, [0, 4, 4, 0]);
    ctx.fillStyle = "#2b312e";
    ctx.fill();
    ctx.stroke();

    // Battery Casing Interior (cutaway body)
    drawRoundRect(ctx, casingX, casingY - 2, casingW, casingH + 2, [0, 0, 14, 14]);
    ctx.fillStyle = "rgba(12, 14, 13, 0.76)";
    ctx.fill();
    ctx.strokeStyle = "#2b312e";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Molded Battery Lid Cap overhanging the casing body
    drawRoundRect(ctx, casingX - 5, lidY, casingW + 10, lidCapH, [8, 8, 3, 3]);
    const lidGrad = ctx.createLinearGradient(0, lidY, 0, lidY + lidCapH);
    lidGrad.addColorStop(0, "#323935");
    lidGrad.addColorStop(0.65, "#202522");
    lidGrad.addColorStop(1, "#161918");
    ctx.fillStyle = lidGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Lid recessed handle grip notch
    drawRoundRect(ctx, casingX + casingW / 2 - 42, lidY + 4.5, 84, 5, 2.5);
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fill();

    // Clip CAD grid inside battery casing
    ctx.save();
    drawRoundRect(ctx, casingX, casingY, casingW, casingH, [0, 0, 14, 14]);
    ctx.clip();
    ctx.strokeStyle = "rgba(145, 190, 235, 0.04)";
    ctx.lineWidth = 1;
    for (let gx = casingX; gx <= casingX + casingW; gx += 24) {
      ctx.beginPath();
      ctx.moveTo(gx, casingY);
      ctx.lineTo(gx, casingY + casingH);
      ctx.stroke();
    }
    for (let gy = casingY; gy <= casingY + casingH; gy += 24) {
      ctx.beginPath();
      ctx.moveTo(casingX, gy);
      ctx.lineTo(casingX + casingW, gy);
      ctx.stroke();
    }
    ctx.restore();

    // 4 Corner Hex Bolts + Internal Busbar Polarity Leads
    [
      [casingX + 14, casingY + 14],
      [casingX + casingW - 14, casingY + 14],
      [casingX + 14, casingY + casingH - 14],
      [casingX + casingW - 14, casingY + casingH - 14],
    ].forEach(([bx, by]) => {
      ctx.beginPath();
      ctx.arc(bx, by, 4, 0, Math.PI * 2);
      ctx.fillStyle = "#64748b";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    ctx.font = "700 11px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    drawRoundRect(ctx, casingX + 34, casingY + 8, 20, 18, 4);
    ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
    ctx.fill();
    ctx.fillStyle = "rgba(212, 212, 212, 0.7)";
    ctx.fillText("−", casingX + 44, casingY + 17);

    drawRoundRect(ctx, casingX + casingW - 54, casingY + 8, 20, 18, 4);
    ctx.fillStyle = "rgba(220, 38, 38, 0.14)";
    ctx.fill();
    ctx.fillStyle = "rgba(252, 165, 165, 0.85)";
    ctx.fillText("+", casingX + casingW - 44, casingY + 17);

    // Outside Left: Parallel dimension line spanning the full battery housing height (lid + body)
    const vLineX = outerPadX + leftDimAreaW / 2;
    ctx.strokeStyle = "rgba(74, 222, 128, 0.65)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(vLineX - 6, lidY);
    ctx.lineTo(vLineX + 6, lidY);
    ctx.moveTo(vLineX, lidY);
    ctx.lineTo(vLineX, casingY + casingH);
    ctx.moveTo(vLineX - 6, casingY + casingH);
    ctx.lineTo(vLineX + 6, casingY + casingH);
    ctx.stroke();

    const pCountStr = String(P);
    const pLabelStr = "Parallel";
    ctx.font = "600 12px 'IBM Plex Mono', ui-monospace, monospace";
    const pW = Math.max(ctx.measureText(pLabelStr).width + 22, 74);
    const pH = 38;
    const pMidY = (lidY + casingY + casingH) / 2;
    drawRoundRect(ctx, vLineX - pW / 2, pMidY - pH / 2, pW, pH, 12);
    ctx.fillStyle = "#0b2618";
    ctx.fill();
    ctx.strokeStyle = "rgba(74, 222, 128, 0.55)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#86efac";
    ctx.font = "600 12px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.fillText(pCountStr, vLineX, pMidY - 7);
    ctx.fillText(pLabelStr, vLineX, pMidY + 8);

    // Center cell matrix inside casing
    const chainStartX = casingX + (casingW - chainW) / 2;
    const matrixTopY = casingY + casingTopPad;
    const midY = matrixTopY + colH / 2;

    // Series columns
    let cursorX = chainStartX;
    sTokens.forEach((sTok, sPos) => {
      if (sPos > 0) {
        const ax1 = cursorX + 4;
        const ax2 = cursorX + arrowW - 4;
        ctx.strokeStyle = "#91beeb";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ax1, midY);
        ctx.lineTo(ax2, midY);
        ctx.moveTo(ax2 - 5, midY - 4.5);
        ctx.lineTo(ax2, midY);
        ctx.lineTo(ax2 - 5, midY + 4.5);
        ctx.stroke();
        cursorX += arrowW;
      }

      const isGapCol = sTok === "...";
      drawRoundRect(ctx, cursorX, matrixTopY, colW, colH, 10);
      if (isGapCol) {
        ctx.fillStyle = "rgba(145, 190, 235, 0.04)";
        ctx.fill();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = "rgba(145, 190, 235, 0.45)";
      } else {
        ctx.fillStyle = "rgba(26, 26, 26, 0.85)";
        ctx.fill();
        ctx.setLineDash([]);
        ctx.strokeStyle = "rgba(74, 222, 128, 0.42)";
      }
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = isGapCol ? "#91beeb" : "#4ade80";
      ctx.font = "600 11px 'IBM Plex Mono', ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(isGapCol ? "···" : `S${sTok}`, cursorX + colW / 2, matrixTopY + 14);

      pTokens.forEach((pTok, pIdx) => {
        const cellX = cursorX + (colW - cellW) / 2;
        const cellY = matrixTopY + colPadTop + pIdx * (cellH + cellGap);
        const isEllipsis = isGapCol || pTok === "...";

        drawRoundRect(ctx, cellX, cellY, cellW, cellH, 8);
        if (isEllipsis) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.02)";
          ctx.fill();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
          ctx.font = "700 16px 'DM Sans', -apple-system, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("···", cellX + cellW / 2, cellY + cellH / 2);
        } else {
          ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
          ctx.fill();
          ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
          ctx.lineWidth = 1;
          ctx.stroke();

          drawCanvasCellIcon(ctx, cellX + cellW / 2, cellY + 7);
          ctx.fillStyle = "#e5e5e5";
          ctx.font = "600 10.5px 'IBM Plex Mono', ui-monospace, monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(`P${pTok}`, cellX + cellW / 2, cellY + 33);
        }
      });

      cursorX += colW;
    });

    // Engraved Battery Spec Nameplate: TOTAL OUTPUT inside the battery casing
    const npX = casingX + 24;
    const npW = casingW - 48;
    const npY = casingY + casingH - footerH + 8;
    const npH = 34;
    drawRoundRect(ctx, npX, npY, npW, npH, 7);
    ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 1;
    ctx.stroke();

    const textY = npY + npH / 2;
    ctx.textBaseline = "middle";

    // Single-line centered TOTAL OUTPUT inside nameplate
    const outSummary = `${formatNum(achievedV)} V · ${formatNum(achievedA)} Ah · ${energyText}`;
    ctx.font = "600 10.5px 'DM Sans', -apple-system, sans-serif";
    const outLblW = ctx.measureText("TOTAL OUTPUT").width;
    ctx.font = "600 13.5px 'IBM Plex Mono', ui-monospace, monospace";
    const outValW = ctx.measureText(outSummary).width;
    const totalLineW = outLblW + 12 + outValW;
    const lineStartX = casingX + (casingW - totalLineW) / 2;

    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
    ctx.font = "600 10.5px 'DM Sans', -apple-system, sans-serif";
    ctx.fillText("TOTAL OUTPUT", lineStartX, textY);
    ctx.fillStyle = "#4ade80";
    ctx.font = "600 13.5px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.fillText(outSummary, lineStartX + outLblW + 12, textY);

    // Outside Bottom: Series dimension line spanning the battery casing width
    const hLineY = casingY + casingH + 22;
    ctx.strokeStyle = "rgba(145, 190, 235, 0.65)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(casingX, hLineY - 6);
    ctx.lineTo(casingX, hLineY + 6);
    ctx.moveTo(casingX, hLineY);
    ctx.lineTo(casingX + casingW, hLineY);
    ctx.moveTo(casingX + casingW, hLineY - 6);
    ctx.lineTo(casingX + casingW, hLineY + 6);
    ctx.stroke();

    drawCanvasPill(
      ctx,
      casingX + casingW / 2,
      hLineY,
      `${S} Series`,
      "#182430",
      "rgba(145, 190, 235, 0.5)",
      "#c7e0f7"
    );

    // Below Series Line: Mini Green Cell Icon + BASE CELL
    const belowY = casingY + casingH + bottomDimH + 18;
    drawCanvasCellIcon(ctx, casingX + 22, belowY - 7);
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
    ctx.font = "600 10.5px 'DM Sans', -apple-system, sans-serif";
    ctx.fillText("BASE CELL", casingX + 48, belowY);
    const labelW = ctx.measureText("BASE CELL").width;
    ctx.fillStyle = "#ffffff";
    ctx.font = "500 12.5px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.fillText(`${formatNum(cell.voltage)} V · ${formatNum(cell.amps)} Ah`, casingX + 48 + labelW + 10, belowY);

    const filename = `battery-pack-${S}S-${P}P.png`;
    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, "image/png");
    } else {
      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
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

  el.costPerCell.addEventListener("input", () => {
    validateField("cost", false);
    renderResults();
  });

  el.costPerCell.addEventListener("change", () => {
    validateField("cost", true);
    renderResults();
  });

  el.btnDownloadLayout.addEventListener("click", exportLayoutPng);

  // Initial Render (starts blank)
  renderWatermark();
  el.bpCellIcon.appendChild(createCellSvg());
  renderCellMeta();
  validateField("voltage", false);
  validateField("amps", false);
  renderResults();
})();
