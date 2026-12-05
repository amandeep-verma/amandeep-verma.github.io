(() => {
  "use strict";

  /**
   * Battery cell catalog.
   * Add new cell objects to this array to support additional cell types across the entire app.
   * Example: { id: "nmc-3.7-5", name: "NMC 21700 3.7V 5A", voltage: 3.7, amps: 5 }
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
    targetVoltage: null,
    targetAmps: null,
    lastCalc: null,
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
    bpCellIcon: document.getElementById("bp-cell-icon"),
    bpBaseCell: document.getElementById("bp-base-cell"),
    bpTopologySummary: document.getElementById("bp-topology-summary"),
    btnDownloadLayout: document.getElementById("btn-download-layout"),
  };

  function getSelectedCell() {
    return CELL_TYPES.find((c) => c.id === state.selectedCellId) || CELL_TYPES[0];
  }

  function formatNum(value, maxDecimals = 2) {
    if (!Number.isFinite(value)) return "0";
    return Number(value.toFixed(maxDecimals)).toString();
  }

  function formatPower(watts) {
    return watts >= 1000 ? `${formatNum(watts / 1000, 2)} kW` : `${formatNum(watts)} W`;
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
      el.heroCellSpecText.textContent = `${formatNum(cell.voltage)}V · ${formatNum(cell.amps)}A`;
    }

    el.targetVoltage.min = String(cell.voltage);
    el.targetAmps.min = String(cell.amps);
    el.minVoltageHint.textContent = `≥ ${formatNum(cell.voltage)} V`;
    el.minAmpsHint.textContent = `≥ ${formatNum(cell.amps)} A`;
    el.bpBaseCell.textContent = `${formatNum(cell.voltage)} V · ${formatNum(cell.amps)} A`;
  }

  function validateField(kind, commitClamp = false) {
    const cell = getSelectedCell();
    const isVoltage = kind === "voltage";
    const input = isVoltage ? el.targetVoltage : el.targetAmps;
    const frame = isVoltage ? el.voltageFrame : el.ampsFrame;
    const errEl = isVoltage ? el.voltageError : el.ampsError;
    const minusBtn = isVoltage ? el.btnVMinus : el.btnAMinus;
    const minVal = isVoltage ? cell.voltage : cell.amps;
    const unit = isVoltage ? "V" : "A";

    const rawText = input.value.trim();

    if (rawText === "") {
      frame.classList.remove("invalid");
      errEl.classList.add("hidden");
      errEl.textContent = "";
      if (isVoltage) state.targetVoltage = null;
      else state.targetAmps = null;
      minusBtn.disabled = true;
      return;
    }

    const parsed = parseFloat(rawText);
    const isInvalid = !Number.isFinite(parsed) || parsed < minVal;

    if (isInvalid) {
      if (commitClamp) {
        input.value = String(minVal);
        if (isVoltage) state.targetVoltage = minVal;
        else state.targetAmps = minVal;
        frame.classList.remove("invalid");
        errEl.classList.add("hidden");
        errEl.textContent = "";
        minusBtn.disabled = true;
      } else {
        frame.classList.add("invalid");
        errEl.classList.remove("hidden");
        errEl.textContent = `Min ${formatNum(minVal)} ${unit}`;
        if (isVoltage) state.targetVoltage = null;
        else state.targetAmps = null;
        minusBtn.disabled = true;
      }
      return;
    }

    frame.classList.remove("invalid");
    errEl.classList.add("hidden");
    errEl.textContent = "";
    if (isVoltage) state.targetVoltage = parsed;
    else state.targetAmps = parsed;
    minusBtn.disabled = parsed <= minVal;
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
    el.diagramCaption.textContent = "Enter target voltage and current above";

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

    // Center matrix area (terminals sit on top of the battery enclosure)
    const matrixArea = document.createElement("div");
    matrixArea.className = "matrix-area";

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
    const hasV = state.targetVoltage !== null;
    const hasA = state.targetAmps !== null;

    const series = hasV ? ceilWithTolerance(state.targetVoltage, cell.voltage) : null;
    const parallel = hasA ? ceilWithTolerance(state.targetAmps, cell.amps) : null;

    el.bpBaseCell.textContent = `${formatNum(cell.voltage)} V · ${formatNum(cell.amps)} A`;

    if (series) {
      const achievedV = series.count * cell.voltage;
      el.resSeries.textContent = String(series.count);
      el.resSeriesSub.textContent = `${series.count} × ${formatNum(cell.voltage)} V = ${formatNum(achievedV)} V`;
      el.outVoltage.textContent = `${formatNum(achievedV)} V`;
    } else {
      el.resSeries.textContent = "—";
      el.resSeriesSub.textContent = "Enter target voltage";
      el.outVoltage.textContent = "— V";
    }

    if (parallel) {
      const achievedA = parallel.count * cell.amps;
      el.resParallel.textContent = String(parallel.count);
      el.resParallelSub.textContent = `${parallel.count} × ${formatNum(cell.amps)} A = ${formatNum(achievedA)} A`;
      el.outAmps.textContent = `${formatNum(achievedA)} A`;
    } else {
      el.resParallel.textContent = "—";
      el.resParallelSub.textContent = "Enter target current";
      el.outAmps.textContent = "— A";
    }

    if (series && parallel) {
      const S = series.count;
      const P = parallel.count;
      const total = S * P;
      const achievedV = S * cell.voltage;
      const achievedA = P * cell.amps;
      const achievedW = achievedV * achievedA;
      const powerText = formatPower(achievedW);

      el.resTotal.textContent = String(total);
      el.resConfigCode.textContent = `${S}S ${P}P`;
      el.resTotalSub.textContent = `${S} series × ${P} parallel`;
      el.outPower.textContent = powerText;
      el.bpTopologySummary.textContent = `${S}S ${P}P · ${total} cells`;

      state.lastCalc = { cell, S, P, total, achievedV, achievedA, achievedW, powerText };
      el.btnDownloadLayout.disabled = false;

      if (series.wasRounded || parallel.wasRounded) {
        el.exactBadge.textContent = "Rounded Up";
        el.exactBadge.className = "status-pill rounded";
        el.roundingBanner.className = "top-output-note is-rounded";
        const parts = [];
        if (series.wasRounded) {
          parts.push(`${formatNum(state.targetVoltage)} V → ${formatNum(achievedV)} V`);
        }
        if (parallel.wasRounded) {
          parts.push(`${formatNum(state.targetAmps)} A → ${formatNum(achievedA)} A`);
        }
        el.roundingBanner.textContent = `Adjusted to whole cells: ${parts.join(" · ")}`;
      } else {
        el.exactBadge.textContent = "Exact";
        el.exactBadge.className = "status-pill exact";
        el.roundingBanner.className = "top-output-note";
        el.roundingBanner.textContent = `Matches ${formatNum(state.targetVoltage)} V · ${formatNum(state.targetAmps)} A target`;
      }

      renderDiagram({ S, P });
    } else {
      state.lastCalc = null;
      el.btnDownloadLayout.disabled = true;
      el.bpTopologySummary.textContent = "Awaiting target";

      el.resTotal.textContent = "—";
      el.resConfigCode.textContent = "—";
      el.resTotalSub.textContent = "Awaiting voltage & current";
      el.outPower.textContent = "— W";
      el.exactBadge.textContent = "Waiting";
      el.exactBadge.className = "status-pill waiting";
      el.roundingBanner.className = "top-output-note";

      if (!hasV && !hasA) {
        el.roundingBanner.textContent = "Enter desired voltage and current";
        renderEmptyDiagram("Enter your target voltage and current above to calculate cell counts and pack layout.");
      } else if (!hasV) {
        el.roundingBanner.textContent = "Enter desired voltage to complete pack";
        renderEmptyDiagram("Enter your target voltage above to generate the pack wiring layout.");
      } else {
        el.roundingBanner.textContent = "Enter desired current to complete pack";
        renderEmptyDiagram("Enter your target current above to generate the pack wiring layout.");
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
    const { cell, S, P, total, achievedV, achievedA, powerText } = state.lastCalc;

    const sTokens = buildAxisTokens(S, 7);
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
    const leftDimAreaW = 112;
    const padX = 48;

    const topLidH = 86;
    const casingTopPad = 28;
    const bottomDimH = 54;
    const footerH = 52;

    const canvasW = Math.max(700, padX * 2 + leftDimAreaW + 16 + chainW);
    const casingX = 24;
    const casingY = topLidH;
    const casingW = canvasW - 48;
    const casingH = casingTopPad + colH + bottomDimH + footerH;
    const canvasH = casingY + casingH + 22;

    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = canvasW * scale;
    canvas.height = canvasH * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);

    // Outer Paraform #1a1a1a Showcase Background
    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Top-Left Negative Terminal Post
    const negX = casingX + 26;
    drawRoundRect(ctx, negX + 18, casingY - 34, 24, 12, 3);
    ctx.fillStyle = "#737373";
    ctx.fill();
    drawRoundRect(ctx, negX, casingY - 24, 60, 26, 7);
    ctx.fillStyle = "#242625";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#e5e5e5";
    ctx.font = "600 11px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("− NEG", negX + 30, casingY - 11);

    // Top-Right Positive Terminal Post
    const posX = casingX + casingW - 86;
    drawRoundRect(ctx, posX + 18, casingY - 34, 24, 12, 3);
    ctx.fillStyle = "#ef4444";
    ctx.fill();
    drawRoundRect(ctx, posX, casingY - 24, 60, 26, 7);
    ctx.fillStyle = "rgba(127, 29, 29, 0.45)";
    ctx.fill();
    ctx.strokeStyle = "rgba(248, 113, 113, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#fecaca";
    ctx.fillText("+ POS", posX + 30, casingY - 11);

    // Top Center Total Output Header mounted on Casing Lid
    const outputText = `${formatNum(achievedV)} V  ·  ${formatNum(achievedA)} A  ·  ${powerText}`;
    ctx.font = "600 16px 'IBM Plex Mono', ui-monospace, monospace";
    const outBoxW = Math.max(290, ctx.measureText(outputText).width + 56);
    const outBoxX = (canvasW - outBoxW) / 2;
    const outBoxY = 18;
    const outBoxH = casingY - outBoxY + 2;

    drawRoundRect(ctx, outBoxX, outBoxY, outBoxW, outBoxH, 12);
    ctx.fillStyle = "#111312";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
    ctx.font = "400 12px 'Newsreader', Georgia, serif";
    ctx.fillText("Total Output", canvasW / 2, outBoxY + 17);

    ctx.fillStyle = "#4ade80";
    ctx.font = "600 16px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.fillText(outputText, canvasW / 2, outBoxY + 41);

    // Battery Casing Interior
    drawRoundRect(ctx, casingX, casingY, casingW, casingH, 14);
    ctx.fillStyle = "#0c0e0d";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Clip CAD grid inside battery casing
    ctx.save();
    drawRoundRect(ctx, casingX, casingY, casingW, casingH, 14);
    ctx.clip();
    ctx.strokeStyle = "rgba(145, 190, 235, 0.05)";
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

    // Center schematic inside casing
    const schematicW = leftDimAreaW + 16 + chainW;
    const originX = (canvasW - schematicW) / 2;
    const chainStartX = originX + leftDimAreaW + 16;
    const matrixTopY = casingY + casingTopPad;
    const midY = matrixTopY + colH / 2;

    // Left vertical Parallel dimension line
    const vLineX = originX + leftDimAreaW / 2;
    ctx.strokeStyle = "rgba(74, 222, 128, 0.65)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(vLineX - 6, matrixTopY);
    ctx.lineTo(vLineX + 6, matrixTopY);
    ctx.moveTo(vLineX, matrixTopY);
    ctx.lineTo(vLineX, matrixTopY + colH);
    ctx.moveTo(vLineX - 6, matrixTopY + colH);
    ctx.lineTo(vLineX + 6, matrixTopY + colH);
    ctx.stroke();

    drawCanvasPill(
      ctx,
      vLineX,
      midY,
      `${P} Parallel`,
      "#0b2618",
      "rgba(74, 222, 128, 0.55)",
      "#86efac"
    );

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

    // Bottom horizontal Series dimension line
    const hLineY = matrixTopY + colH + 26;
    ctx.strokeStyle = "rgba(145, 190, 235, 0.65)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(chainStartX, hLineY - 6);
    ctx.lineTo(chainStartX, hLineY + 6);
    ctx.moveTo(chainStartX, hLineY);
    ctx.lineTo(chainStartX + chainW, hLineY);
    ctx.moveTo(chainStartX + chainW, hLineY - 6);
    ctx.lineTo(chainStartX + chainW, hLineY + 6);
    ctx.stroke();

    drawCanvasPill(
      ctx,
      chainStartX + chainW / 2,
      hLineY,
      `${S} Series`,
      "#182430",
      "rgba(145, 190, 235, 0.5)",
      "#c7e0f7"
    );

    // Bottom Casing Spec Footer (Cell Icon + Base Cell | Topology Summary)
    const footerTopY = casingY + casingH - footerH;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(casingX + 20, footerTopY);
    ctx.lineTo(casingX + casingW - 20, footerTopY);
    ctx.stroke();

    const textY = footerTopY + 26;
    ctx.textBaseline = "middle";

    // Left: Mini Cell Icon + BASE CELL
    drawCanvasCellIcon(ctx, casingX + 42, textY - 7);
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
    ctx.font = "600 10.5px 'DM Sans', -apple-system, sans-serif";
    ctx.fillText("BASE CELL", casingX + 68, textY);
    const labelW = ctx.measureText("BASE CELL").width;
    ctx.fillStyle = "#ffffff";
    ctx.font = "500 12.5px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.fillText(`${formatNum(cell.voltage)} V · ${formatNum(cell.amps)} A`, casingX + 68 + labelW + 10, textY);

    // Right: TOPOLOGY summary
    const topoText = `${S}S ${P}P · ${total} cells`;
    ctx.textAlign = "right";
    ctx.fillStyle = "#ffffff";
    ctx.font = "500 12.5px 'IBM Plex Mono', ui-monospace, monospace";
    ctx.fillText(topoText, casingX + casingW - 24, textY);
    const topoW = ctx.measureText(topoText).width;
    ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
    ctx.font = "600 10.5px 'DM Sans', -apple-system, sans-serif";
    ctx.fillText("TOPOLOGY", casingX + casingW - 24 - topoW - 10, textY);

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

  document.querySelectorAll(".step-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cell = getSelectedCell();
      const isVoltage = btn.dataset.target === "target-voltage";
      const input = isVoltage ? el.targetVoltage : el.targetAmps;
      const minVal = isVoltage ? cell.voltage : cell.amps;
      const delta = parseFloat(btn.dataset.delta);

      if (input.value.trim() === "") {
        input.value = String(minVal);
      } else {
        const current = parseFloat(input.value) || minVal;
        const next = Math.max(minVal, Number((current + delta).toFixed(2)));
        input.value = String(next);
      }

      validateField(isVoltage ? "voltage" : "amps", true);
      renderResults();
    });
  });

  el.btnDownloadLayout.addEventListener("click", exportLayoutPng);

  // Initial Render (starts blank)
  el.bpCellIcon.appendChild(createCellSvg());
  renderCellMeta();
  validateField("voltage", false);
  validateField("amps", false);
  renderResults();
})();
