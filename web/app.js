const state = {
  staticMode: false,
  staticBundle: null,
  runId: null,
  runData: null,
  siteGeom: null,
  selectedSolId: null,
};

const $ = (id) => document.getElementById(id);

async function fetchJson(url, opts) {
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

async function detectRuntimeMode() {
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (data && data.status === "ok") {
        state.staticMode = false;
        return;
      }
    }
  } catch (_) {
    // Fallback to GitHub Pages static demo snapshot mode
  }
  state.staticMode = true;
  state.staticBundle = await fetchJson("./demo_data/demo_bundle.json");
}

function buildRevitPatchClientSide(bim, opt, solId) {
  const sol = opt.pareto_front.find((s) => s.solution_id === solId) || opt.pareto_front[0];
  const d = sol.design;
  const targetWwr = { south: d.wwr_south, north: d.wwr_north, east: d.wwr_east, west: d.wwr_west };
  const targetOh = { south: d.overhang_south_m, north: 0.0, east: 0.15, west: d.overhang_west_m };
  const patches = [];
  for (const elem of bim.element_mappings || []) {
    if (elem.ifc_class === "IfcWall" && targetWwr[elem.orientation] !== undefined) {
      const baseU = bim.facades[elem.orientation].u_wall_w_m2k;
      if (Math.abs(baseU - d.u_wall_w_m2k) >= 0.02) {
        patches.push({
          revit_element_id: elem.revit_element_id,
          global_id: elem.global_id,
          ifc_class: elem.ifc_class,
          element_name: elem.name,
          orientation: elem.orientation,
          action: "update_parameters",
          parameter_updates: {
            ThermalTransmittance: d.u_wall_w_m2k,
            Comments: `[CIMOpt Sol#${sol.solution_id}] Upgrade wall U: ${baseU.toFixed(2)} -> ${d.u_wall_w_m2k.toFixed(2)} W/m2K`,
          },
          reason: `Reduce envelope thermal loss (${baseU.toFixed(2)} -> ${d.u_wall_w_m2k.toFixed(2)} W/m2K)`,
        });
      }
    } else if (elem.ifc_class === "IfcWindow" && targetWwr[elem.orientation] !== undefined) {
      const o = elem.orientation;
      const baseF = bim.facades[o];
      const newWwr = targetWwr[o];
      const newOh = targetOh[o];
      patches.push({
        revit_element_id: elem.revit_element_id,
        global_id: elem.global_id,
        ifc_class: elem.ifc_class,
        element_name: elem.name,
        orientation: o,
        action: "update_parameters",
        parameter_updates: {
          Target_WWR: newWwr,
          ThermalTransmittance: d.u_window_w_m2k,
          SHGC: d.shgc_window,
          OverhangDepthM: newOh,
          Comments: `[CIMOpt Sol#${sol.solution_id}] WWR ${baseF.wwr.toFixed(2)}->${newWwr.toFixed(2)}, U=${d.u_window_w_m2k.toFixed(2)}, SHGC=${d.shgc_window.toFixed(2)}, OH=${newOh.toFixed(2)}m`,
        },
        reason: `Optimize ${o} glazing & shading for site obstruction and ${sol.energy_saving_pct.toFixed(1)}% EUI reduction`,
      });
    }
  }
  return {
    generated_at: new Date().toISOString().slice(0, 19),
    source_ifc: bim.ifc_path,
    recommended_solution_id: sol.solution_id,
    expected_energy_saving_pct: sol.energy_saving_pct,
    incremental_cost_cny_m2: sol.incremental_cost_cny_m2,
    patches,
  };
}

async function init() {
  await detectRuntimeMode();

  if (state.staticMode) {
    const sub = document.querySelector(".subtitle");
    if (sub) {
      sub.textContent = "GitHub Pages 在线交互演示模式（基于真实 IfcOpenShell + QGIS 4.4 + MATLAB R2025b 运行快照）";
    }
  }

  $("toggleNewRunBtn").addEventListener("click", () => {
    $("newRunDrawer").classList.toggle("hidden");
  });
  $("startRunBtn").addEventListener("click", startNewRun);
  $("runSelect").addEventListener("change", (e) => loadRun(e.target.value));
  $("downloadPatchBtn").addEventListener("click", downloadSelectedPatch);

  await Promise.all([loadRunList(), loadBenchmark()]);
}

async function loadRunList(selectId = null) {
  let runs = [];
  if (state.staticMode) {
    runs = state.staticBundle.runs_index;
  } else {
    const data = await fetchJson("/api/runs");
    runs = data.runs;
  }
  const sel = $("runSelect");
  sel.innerHTML = "";
  if (!runs.length) {
    sel.innerHTML = `<option value="">暂无运行记录</option>`;
    return;
  }
  for (const r of runs) {
    const opt = document.createElement("option");
    opt.value = r.run_id;
    opt.textContent = `${r.run_id} | ${r.city} | -${r.saving_pct.toFixed(1)}% EUI`;
    sel.appendChild(opt);
  }
  const target = selectId || runs[0].run_id;
  sel.value = target;
  await loadRun(target);
}

async function loadRun(runId) {
  if (!runId) return;
  let payload;
  if (state.staticMode) {
    payload = state.staticBundle.runs_detail[runId];
  } else {
    payload = await fetchJson(`/api/runs/${encodeURIComponent(runId)}`);
  }
  state.runId = runId;
  state.runData = payload.result;
  state.siteGeom = payload.site_geometry_utm;
  state.selectedSolId = payload.result.optimization.recommended_solution_id;

  renderAll();
}

function getSelectedSolution() {
  const list = state.runData.optimization.pareto_front;
  return list.find((s) => s.solution_id === state.selectedSolId) || list[0];
}

function renderAll() {
  const d = state.runData;
  const opt = d.optimization;
  const sol = getSelectedSolution();

  $("kpiEui").innerHTML = `${sol.annual_eui_kwh_m2.toFixed(2)} <span style="font-size:13px;color:var(--muted)">kWh/m²·a</span>`;
  $("kpiEuiMeta").innerHTML = `基准 ${opt.baseline_eui_kwh_m2.toFixed(2)} → <span class="text-green">节能 ${sol.energy_saving_pct.toFixed(2)}%</span>`;

  $("kpiCost").innerHTML = `${sol.incremental_cost_cny_m2.toFixed(1)} <span style="font-size:13px;color:var(--muted)">元/m²</span>`;
  $("kpiCostMeta").textContent = `预算上限 ${d.constraints.max_incremental_cost_cny_m2} 元/m² · 回收期 ${sol.payback_years.toFixed(1)} 年`;

  $("kpiMc").innerHTML = `P90 ${opt.robustness.p90_eui_kwh_m2.toFixed(2)} <span style="font-size:13px;color:var(--muted)">kWh/m²·a</span>`;
  $("kpiMcMeta").innerHTML = `均值 ${opt.robustness.mean_eui_kwh_m2.toFixed(2)} · <span class="text-blue">达标概率 ${opt.robustness.prob_meet_target_pct.toFixed(1)}%</span>`;

  const repairs = (d.bim.repairs_applied || []).length + (d.site.repairs_applied || []).length + (opt.relaxed_constraints || []).length;
  $("kpiGuard").innerHTML = d.grounded_check.passed
    ? `<span class="text-green">PASS (${Object.keys(d.grounded_check.checked_metrics).length}/7)</span>`
    : `<span style="color:var(--red)">FAIL</span>`;
  $("kpiGuardMeta").innerHTML = repairs > 0 ? `<span class="text-amber">触发并完成 ${repairs} 项工程自修复</span>` : "全部引擎一次通过无异常";

  renderSiteMap();
  renderParetoChart();
  renderEnergyBreakdown(sol);
  renderParamTable(sol);
  renderTraces();
  loadPatchPreview(sol.solution_id);

  if (state.staticMode) {
    const plotRel = state.staticBundle.runs_detail[state.runId]?.plot_rel_path || "./demo_data/pareto_robustness.png";
    $("matlabPlotImg").src = plotRel;
  } else {
    $("matlabPlotImg").src = `/api/runs/${encodeURIComponent(state.runId)}/pareto-plot?t=${Date.now()}`;
  }
}

function renderSiteMap() {
  const site = state.runData.site;
  $("siteCrsTag").textContent = `${site.city} · ${site.source_crs} → ${site.working_crs} · ${site.neighbor_count} 栋周边建筑`;
  $("setbackPill").textContent = `红线最小退距 ${site.min_parcel_setback_m ?? "--"}m (${site.setback_compliant ? "合规" : "超限"})`;
  $("setbackPill").className = `pill ${site.setback_compliant ? "pill-green" : "pill-amber"}`;

  const stage = $("siteMapStage");
  const bldgs = state.siteGeom?.buildings?.features || [];
  const parcel = state.siteGeom?.parcel?.features || [];

  const allCoords = [];
  for (const f of [...parcel, ...bldgs]) {
    const rings = f.geometry.type === "Polygon" ? [f.geometry.coordinates[0]] : f.geometry.coordinates.map((p) => p[0]);
    for (const r of rings) for (const pt of r) allCoords.push(pt);
  }
  if (!allCoords.length) {
    stage.innerHTML = `<div style="padding:24px;color:var(--muted)">暂无场地矢量几何数据</div>`;
    return;
  }

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of allCoords) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const pad = 16;
  const W = 560, H = 310;
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.min((W - 2 * pad) / spanX, (H - 2 * pad) / spanY);
  const offX = (W - spanX * scale) / 2;
  const offY = (H - spanY * scale) / 2;
  const toSvg = ([x, y]) => [offX + (x - minX) * scale, H - (offY + (y - minY) * scale)];

  const polyPath = (ring) => ring.map((p, i) => `${i === 0 ? "M" : "L"}${toSvg(p)[0].toFixed(1)},${toSvg(p)[1].toFixed(1)}`).join(" ") + " Z";

  let svg = `<svg viewBox="0 0 ${W} ${H}">`;
  for (const pf of parcel) {
    const ring = pf.geometry.coordinates[0];
    svg += `<path d="${polyPath(ring)}" fill="rgba(16,185,129,0.06)" stroke="#10b981" stroke-dasharray="6,4" stroke-width="1.6"/>`;
  }
  for (const bf of bldgs) {
    const isTarget = bf.properties.role === "target";
    const h = bf.properties.height_m || 18;
    const ring = bf.geometry.type === "Polygon" ? bf.geometry.coordinates[0] : bf.geometry.coordinates[0][0];
    const pts = ring.map(toSvg);
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const fill = isTarget ? "rgba(16,185,129,0.42)" : (h >= 35 ? "rgba(239,68,68,0.34)" : "rgba(56,189,248,0.24)");
    const stroke = isTarget ? "#34d399" : (h >= 35 ? "#f87171" : "#38bdf8");
    const shortLabel = isTarget ? "TARGET" : String(bf.properties.id || "").replace(/^NB_/, "");
    svg += `<g>
      <path d="${polyPath(ring)}" fill="${fill}" stroke="${stroke}" stroke-width="${isTarget ? 2.4 : 1.5}">
        <title>${bf.properties.name || bf.properties.id} | 高度 ${h}m</title>
      </path>
      <text x="${cx.toFixed(1)}" y="${(cy - 3).toFixed(1)}" text-anchor="middle" fill="#e6edf7" font-size="9.5" font-weight="${isTarget ? 700 : 500}">${shortLabel}</text>
      <text x="${cx.toFixed(1)}" y="${(cy + 9).toFixed(1)}" text-anchor="middle" fill="#9fb2cc" font-size="9.5">${h}m</text>
    </g>`;
  }
  svg += `<text x="${W - 26}" y="24" fill="#9fb2cc" font-size="12" font-weight="700">N ↑</text>`;
  svg += `</svg>`;
  stage.innerHTML = svg;

  const strip = $("obstructionStrip");
  strip.innerHTML = ["south", "west", "east", "north"].map((o) => {
    const ob = site.facade_obstructions[o];
    const warn = ob.max_obstruction_angle_deg >= 55 ? "text-amber" : "text-blue";
    return `<div class="obs-card">
      <span style="color:var(--muted)">${o.toUpperCase()} 遮挡</span>
      <strong class="${warn}">${ob.max_obstruction_angle_deg.toFixed(1)}°</strong>
      <span style="color:var(--muted)">得热系数 ${ob.solar_reduction_factor.toFixed(2)}</span>
    </div>`;
  }).join("");
}

function renderParetoChart() {
  const opt = state.runData.optimization;
  const sols = opt.pareto_front;
  const cap = state.runData.constraints.max_incremental_cost_cny_m2;
  const selected = getSelectedSolution();
  $("solverTag").textContent = `${opt.solver_used} · 共 ${sols.length} 个非支配解 · 耗时 ${opt.runtime_sec}s`;
  $("selectedSolPill").textContent = `Solution #${selected.solution_id}${selected.solution_id === opt.recommended_solution_id ? " (推荐)" : ""}`;

  const W = 560, H = 310, ml = 56, mr = 22, mt = 20, mb = 42;
  const maxCost = Math.max(cap * 1.12, ...sols.map((s) => s.incremental_cost_cny_m2)) * 1.04;
  const minEui = Math.min(...sols.map((s) => s.annual_eui_kwh_m2)) - 1.5;
  const maxEui = Math.max(opt.baseline_eui_kwh_m2, ...sols.map((s) => s.annual_eui_kwh_m2)) + 1.5;

  const sx = (c) => ml + (c / maxCost) * (W - ml - mr);
  const sy = (e) => H - mb - ((e - minEui) / (maxEui - minEui)) * (H - mt - mb);

  const ordered = [...sols].sort((a, b) => a.incremental_cost_cny_m2 - b.incremental_cost_cny_m2);
  const lineD = ordered.map((s, i) => `${i === 0 ? "M" : "L"}${sx(s.incremental_cost_cny_m2).toFixed(1)},${sy(s.annual_eui_kwh_m2).toFixed(1)}`).join(" ");

  let svg = `<svg viewBox="0 0 ${W} ${H}">`;
  for (let i = 0; i <= 4; i++) {
    const val = minEui + ((maxEui - minEui) * i) / 4;
    const y = sy(val);
    svg += `<line x1="${ml}" y1="${y}" x2="${W - mr}" y2="${y}" stroke="#1f2d42" stroke-width="1"/>`;
    svg += `<text x="${ml - 8}" y="${y + 4}" text-anchor="end" fill="#8ea1bc" font-size="10.5">${val.toFixed(1)}</text>`;
  }
  for (let i = 0; i <= 5; i++) {
    const val = (maxCost * i) / 5;
    const x = sx(val);
    svg += `<line x1="${x}" y1="${mt}" x2="${x}" y2="${H - mb}" stroke="#1f2d42" stroke-width="1"/>`;
    svg += `<text x="${x}" y="${H - mb + 16}" text-anchor="middle" fill="#8ea1bc" font-size="10.5">${val.toFixed(0)}</text>`;
  }
  svg += `<text x="${W / 2}" y="${H - 8}" text-anchor="middle" fill="#9fb2cc" font-size="11">增量改造成本 (CNY/m²)</text>`;
  svg += `<text x="15" y="${H / 2}" text-anchor="middle" fill="#9fb2cc" font-size="11" transform="rotate(-90 15 ${H / 2})">年综合能耗 EUI (kWh/m²·a)</text>`;

  const capX = sx(cap);
  svg += `<line x1="${capX}" y1="${mt}" x2="${capX}" y2="${H - mb}" stroke="#f59e0b" stroke-dasharray="5,4" stroke-width="1.5"/>`;
  svg += `<text x="${capX - 4}" y="${mt + 12}" text-anchor="end" fill="#f59e0b" font-size="10.5">预算上限 ${cap}</text>`;

  const bx = sx(0), by = sy(opt.baseline_eui_kwh_m2);
  svg += `<rect x="${bx - 5}" y="${by - 5}" width="10" height="10" fill="#ef4444" stroke="#fff" stroke-width="1"/>`;
  svg += `<text x="${bx + 10}" y="${by + 4}" fill="#fca5a5" font-size="10.5">Baseline (${opt.baseline_eui_kwh_m2})</text>`;

  svg += `<path d="${lineD}" fill="none" stroke="#38bdf8" stroke-width="2.2"/>`;

  for (const s of ordered) {
    const cx = sx(s.incremental_cost_cny_m2);
    const cy = sy(s.annual_eui_kwh_m2);
    const isSel = s.solution_id === state.selectedSolId;
    const isRec = s.solution_id === opt.recommended_solution_id;
    const r = isSel ? 8.5 : (isRec ? 6.5 : 5);
    const fill = isSel ? "#10b981" : (isRec ? "#f59e0b" : "#38bdf8");
    svg += `<circle class="pareto-dot" data-sol-id="${s.solution_id}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}"
      fill="${fill}" stroke="#0b111b" stroke-width="2" style="cursor:pointer">
      <title>Solution #${s.solution_id} | EUI: ${s.annual_eui_kwh_m2} (-${s.energy_saving_pct}%) | Cost: ${s.incremental_cost_cny_m2} CNY/m²</title>
    </circle>`;
  }
  svg += `</svg>`;
  const stage = $("paretoStage");
  stage.innerHTML = svg;

  stage.querySelectorAll(".pareto-dot").forEach((el) => {
    el.addEventListener("click", () => {
      state.selectedSolId = Number(el.getAttribute("data-sol-id"));
      renderAll();
    });
  });
}

function renderEnergyBreakdown(sol) {
  const plug = Math.max(0, sol.annual_eui_kwh_m2 - sol.heating_eui_kwh_m2 - sol.cooling_eui_kwh_m2 - sol.lighting_eui_kwh_m2);
  const tot = Math.max(1, sol.annual_eui_kwh_m2);
  const pH = (sol.heating_eui_kwh_m2 / tot) * 100;
  const pC = (sol.cooling_eui_kwh_m2 / tot) * 100;
  const pL = (sol.lighting_eui_kwh_m2 / tot) * 100;
  const pP = (plug / tot) * 100;

  $("energyBreakdown").innerHTML = `
    <div style="display:flex;justify-content:space-between">
      <span>Solution #${sol.solution_id} 分项能耗构成</span>
      <span class="text-green">合计 ${sol.annual_eui_kwh_m2.toFixed(2)} kWh/m²·a</span>
    </div>
    <div class="bar-track">
      <div class="bar-seg" style="width:${pH}%;background:#f97316" title="供暖"></div>
      <div class="bar-seg" style="width:${pC}%;background:#38bdf8" title="制冷"></div>
      <div class="bar-seg" style="width:${pL}%;background:#facc15" title="照明"></div>
      <div class="bar-seg" style="width:${pP}%;background:#64748b" title="设备插座"></div>
    </div>
    <div class="bar-legend">
      <span>🟠 供暖 ${sol.heating_eui_kwh_m2.toFixed(2)}</span>
      <span>🔵 制冷 ${sol.cooling_eui_kwh_m2.toFixed(2)}</span>
      <span>🟡 照明 ${sol.lighting_eui_kwh_m2.toFixed(2)}</span>
      <span>⚪ 设备 ${plug.toFixed(2)}</span>
    </div>
  `;
}

function renderParamTable(sol) {
  const f = state.runData.bim.facades;
  const d = sol.design;
  const rows = [
    ["南向窗墙比 (WWR)", f.south.wwr.toFixed(2), d.wwr_south.toFixed(3)],
    ["西向窗墙比 (WWR)", f.west.wwr.toFixed(2), d.wwr_west.toFixed(3)],
    ["东向窗墙比 (WWR)", f.east.wwr.toFixed(2), d.wwr_east.toFixed(3)],
    ["北向窗墙比 (WWR)", f.north.wwr.toFixed(2), d.wwr_north.toFixed(3)],
    ["外墙传热系数 U_wall (W/m²·K)", f.south.u_wall_w_m2k.toFixed(2), d.u_wall_w_m2k.toFixed(3)],
    ["外窗传热系数 U_window (W/m²·K)", f.south.u_window_w_m2k.toFixed(2), d.u_window_w_m2k.toFixed(3)],
    ["外窗太阳得热系数 SHGC", f.south.shgc.toFixed(2), d.shgc_window.toFixed(3)],
    ["南向 / 西向外遮阳挑出 (m)", `${f.south.overhang_depth_m.toFixed(2)} / ${f.west.overhang_depth_m.toFixed(2)}`, `${d.overhang_south_m.toFixed(2)} / ${d.overhang_west_m.toFixed(2)}`],
  ];
  $("paramCompareTable").innerHTML = `
    <table class="data-table">
      <thead><tr><th>围护结构参数</th><th>BIM 原始基准</th><th>Pareto #${sol.solution_id} 推荐值</th></tr></thead>
      <tbody>
        ${rows.map(([k, v0, v1]) => `<tr><td>${k}</td><td>${v0}</td><td class="delta-good">${v1}</td></tr>`).join("")}
      </tbody>
    </table>
  `;
}

async function loadPatchPreview(solId) {
  let bundle;
  if (state.staticMode) {
    bundle = buildRevitPatchClientSide(state.runData.bim, state.runData.optimization, solId);
  } else {
    bundle = await fetchJson(`/api/runs/${encodeURIComponent(state.runId)}/revit-patch?solution_id=${solId}`);
  }
  $("patchCountPill").textContent = `${bundle.patches.length} 条 Revit ElementId 补丁`;
  const preview = bundle.patches.slice(0, 4);
  $("patchPreview").textContent = JSON.stringify(preview, null, 2) + (bundle.patches.length > 4 ? `\n... (+${bundle.patches.length - 4} more elements)` : "");
}

function downloadSelectedPatch() {
  if (!state.runId || !state.selectedSolId) return;
  if (state.staticMode) {
    const bundle = buildRevitPatchClientSide(state.runData.bim, state.runData.optimization, state.selectedSolId);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `omnicim_revit_patch_${state.runId}_sol${state.selectedSolId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  window.location.href = `/api/runs/${encodeURIComponent(state.runId)}/revit-patch?solution_id=${state.selectedSolId}&download=true`;
}

function renderTraces() {
  const traces = state.runData.traces || [];
  $("traceList").innerHTML = traces.map((t) => {
    const cls = t.status === "ok" ? "pill-green" : (t.status === "repaired" ? "pill-amber" : "pill");
    const repairs = (t.repairs || []).map((r) => `<div class="trace-repair">⚡ Self-Heal: ${r}</div>`).join("");
    return `<div class="trace-item">
      <div class="trace-top">
        <span class="trace-name">${t.step_name}</span>
        <div><span class="pill ${cls}">${t.status}</span> <span style="color:var(--muted);margin-left:6px">${t.duration_sec.toFixed(2)}s</span></div>
      </div>
      <div style="color:#c9d6e8">${t.summary}</div>
      ${repairs}
    </div>`;
  }).join("");
}

async function loadBenchmark() {
  let resp;
  if (state.staticMode) {
    resp = { available: Boolean(state.staticBundle.benchmark), summary: state.staticBundle.benchmark };
  } else {
    resp = await fetchJson("/api/benchmark");
  }
  if (!resp.available || !resp.summary) {
    $("benchTag").textContent = "尚未运行评测";
    $("benchmarkContent").innerHTML = `<div style="color:var(--muted);font-size:13px">运行 <code>eval/run_benchmark.py --mode quick</code> 后，这里将自动展示 OmniCIM-Bench 对比实验数据。</div>`;
    return;
  }
  const s = resp.summary;
  $("benchTag").textContent = `${s.mode.toUpperCase()} · ${s.total_cases} 个评测任务`;
  $("benchMeta").textContent = `生成时间 ${s.generated_at} · 覆盖 ${s.climate_zones.join(", ")} · 含 4 类工程故障注入`;
  const groups = s.comparison;
  $("benchmarkContent").innerHTML = Object.entries(groups).map(([name, m]) => `
    <div class="bench-card">
      <h3>${name}</h3>
      <div class="bench-metric"><span>端到端成功率</span><strong class="text-green">${m.success_rate_pct.toFixed(1)}%</strong></div>
      <div class="bench-metric"><span>故障自愈率</span><strong class="text-blue">${m.fault_recovery_rate_pct.toFixed(1)}%</strong></div>
      <div class="bench-metric"><span>防幻觉通过率</span><strong>${m.grounded_pass_rate_pct.toFixed(1)}%</strong></div>
      <div class="bench-metric"><span>平均节能率</span><strong class="text-green">${m.avg_saving_pct.toFixed(2)}%</strong></div>
      <div class="bench-metric"><span>平均耗时</span><span>${m.avg_runtime_sec.toFixed(1)}s</span></div>
    </div>
  `).join("");
}

async function startNewRun() {
  const banner = $("jobStatusBanner");
  banner.classList.remove("hidden");
  if (state.staticMode) {
    banner.textContent = "当前为 GitHub Pages 静态在线演示版（展示真实三引擎运行快照）。如需实时调用本机 QGIS 4.4 与 MATLAB R2025b 重新计算，请克隆仓库并在本地运行 python -m cimopt.api.server。";
    return;
  }
  banner.textContent = "正在后台调度 IfcOpenShell → QGIS 4.4 → MATLAB R2025b，预计耗时 40~70 秒...";
  $("startRunBtn").disabled = true;

  try {
    const resp = await fetchJson("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: $("promptInput").value.trim(),
        fault_test: $("faultTestCheck").checked,
        provider: $("providerSelect").value,
      }),
    });

    const poll = setInterval(async () => {
      try {
        const job = await fetchJson(`/api/jobs/${resp.job_id}`);
        if (job.status === "completed") {
          clearInterval(poll);
          banner.textContent = `完成！已生成运行记录 ${job.run_id}`;
          $("startRunBtn").disabled = false;
          await loadRunList(job.run_id);
        } else if (job.status === "failed") {
          clearInterval(poll);
          banner.textContent = `执行失败：${job.error}`;
          $("startRunBtn").disabled = false;
        }
      } catch (err) {
        clearInterval(poll);
        banner.textContent = `轮询异常：${err.message}`;
        $("startRunBtn").disabled = false;
      }
    }, 2500);
  } catch (err) {
    banner.textContent = `提交失败：${err.message}`;
    $("startRunBtn").disabled = false;
  }
}

init();
