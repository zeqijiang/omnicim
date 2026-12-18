function run_pareto_opt(inputJsonPath, outputJsonPath, plotPngPath)
% RUN_PARETO_OPT Multi-objective building envelope optimization + Monte Carlo robustness check.
% Uses MATLAB Global Optimization Toolbox (gamultiobj) on coupled BIM (IFC) + GIS (QGIS) parameters.

    tStart = tic;
    rng(42, 'twister');

    rawText = fileread(inputJsonPath);
    cfg = jsondecode(rawText);

    % Extract BIM & Site data
    gfa = cfg.bim.gross_floor_area_m2;
    roofArea = cfg.bim.roof_area_m2;
    uRoof = cfg.bim.u_roof_w_m2k;

    wallA = [ ...
        cfg.bim.facades.south.gross_wall_area_m2, ...
        cfg.bim.facades.north.gross_wall_area_m2, ...
        cfg.bim.facades.east.gross_wall_area_m2, ...
        cfg.bim.facades.west.gross_wall_area_m2 ...
    ];

    baseX = [ ...
        cfg.bim.facades.south.wwr, ...
        cfg.bim.facades.north.wwr, ...
        cfg.bim.facades.east.wwr, ...
        cfg.bim.facades.west.wwr, ...
        mean([cfg.bim.facades.south.u_wall_w_m2k, cfg.bim.facades.north.u_wall_w_m2k, ...
              cfg.bim.facades.east.u_wall_w_m2k, cfg.bim.facades.west.u_wall_w_m2k]), ...
        mean([cfg.bim.facades.south.u_window_w_m2k, cfg.bim.facades.north.u_window_w_m2k, ...
              cfg.bim.facades.east.u_window_w_m2k, cfg.bim.facades.west.u_window_w_m2k]), ...
        mean([cfg.bim.facades.south.shgc, cfg.bim.facades.north.shgc, ...
              cfg.bim.facades.east.shgc, cfg.bim.facades.west.shgc]), ...
        cfg.bim.facades.south.overhang_depth_m, ...
        cfg.bim.facades.west.overhang_depth_m ...
    ];

    solarRed = [ ...
        cfg.site.facade_obstructions.south.solar_reduction_factor, ...
        cfg.site.facade_obstructions.north.solar_reduction_factor, ...
        cfg.site.facade_obstructions.east.solar_reduction_factor, ...
        cfg.site.facade_obstructions.west.solar_reduction_factor ...
    ];

    solarRad = [ ...
        cfg.site.annual_solar_kwh_m2.south, ...
        cfg.site.annual_solar_kwh_m2.north, ...
        cfg.site.annual_solar_kwh_m2.east, ...
        cfg.site.annual_solar_kwh_m2.west ...
    ];

    hdd18 = cfg.site.hdd18;
    cdd26 = cfg.site.cdd26;

    % Compute baseline building performance
    [baseEui, baseHeat, baseCool, baseLight] = eval_building_energy( ...
        baseX, wallA, roofArea, uRoof, gfa, hdd18, cdd26, solarRad, solarRed, 1.0, 1.0, 1.0, 1.0);

    % Decision variable bounds:
    % [wwr_s, wwr_n, wwr_e, wwr_w, u_wall, u_win, shgc, oh_s, oh_w]
    lb = [ ...
        max(0.18, cfg.constraints.min_daylight_wwr_south), ...
        0.15, ...
        0.15, ...
        0.12, ...
        0.22, ...
        1.10, ...
        0.28, ...
        0.00, ...
        0.00 ...
    ];
    ub = [ ...
        min(0.65, cfg.constraints.max_wwr_by_orientation.south), ...
        min(0.50, cfg.constraints.max_wwr_by_orientation.north), ...
        min(0.55, cfg.constraints.max_wwr_by_orientation.east), ...
        min(0.50, cfg.constraints.max_wwr_by_orientation.west), ...
        min(0.65, cfg.constraints.max_u_wall_w_m2k), ...
        min(2.60, cfg.constraints.max_u_window_w_m2k), ...
        0.65, ...
        1.40, ...
        1.20 ...
    ];

    % Ensure lb <= ub defensively
    lb = min(lb, ub - 1e-4);

    maxBudget = cfg.constraints.max_incremental_cost_cny_m2;
    targetSavingPct = cfg.constraints.target_energy_saving_pct;

    objFun = @(x) objective_vec(x, baseX, wallA, roofArea, uRoof, gfa, hdd18, cdd26, solarRad, solarRed);
    nonlcon = @(x) constraint_fun(x, baseX, baseEui, maxBudget, wallA, roofArea, uRoof, gfa, hdd18, cdd26, solarRad, solarRed);

    solverName = 'gamultiobj (Global Optimization Toolbox)';
    opts = optimoptions('gamultiobj', ...
        'PopulationSize', 64, ...
        'MaxGenerations', 60, ...
        'ParetoFraction', 0.40, ...
        'FunctionTolerance', 1e-4, ...
        'Display', 'off');

    [xPareto, fPareto] = gamultiobj(objFun, 9, [], [], [], [], lb, ub, nonlcon, opts);

    % Filter strictly budget-feasible solutions
    feasibleMask = fPareto(:, 2) <= maxBudget + 1e-3;
    if any(feasibleMask)
        xCand = xPareto(feasibleMask, :);
        fCand = fPareto(feasibleMask, :);
    else
        xCand = xPareto;
        fCand = fPareto;
    end

    % Sort Pareto front by annual EUI ascending
    [~, sortIdx] = sort(fCand(:, 1), 'ascend');
    xCand = xCand(sortIdx, :);
    fCand = fCand(sortIdx, :);

    % Deduplicate close points and keep up to 15 clean Pareto points
    keepIdx = 1;
    for k = 2:size(fCand, 1)
        if abs(fCand(k, 1) - fCand(keepIdx(end), 1)) > 0.15 || abs(fCand(k, 2) - fCand(keepIdx(end), 2)) > 2.0
            keepIdx(end + 1) = k; %#ok<AGROW>
        end
    end
    if numel(keepIdx) > 15
        pick = round(linspace(1, numel(keepIdx), 15));
        keepIdx = keepIdx(pick);
    end
    xCand = xCand(keepIdx, :);
    fCand = fCand(keepIdx, :);

    savingsPct = (baseEui - fCand(:, 1)) / baseEui * 100.0;
    meetBoth = (fCand(:, 2) <= maxBudget + 1e-3) & (savingsPct >= targetSavingPct - 1e-3);
    isFeasible = any(meetBoth);

    % Select recommended solution according to user preference
    pref = string(cfg.constraints.preference);
    if isFeasible
        validIdx = find(meetBoth);
    else
        validIdx = (1:size(fCand, 1))';
    end

    subF = fCand(validIdx, :);
    if pref == "min_energy"
        [~, relBest] = min(subF(:, 1));
    elseif pref == "min_cost"
        [~, relBest] = min(subF(:, 2));
    else
        % Normalized TOPSIS distance to utopia point
        f1Min = min(subF(:, 1)); f1Span = max(max(subF(:, 1)) - f1Min, 1e-6);
        f2Min = min(subF(:, 2)); f2Span = max(max(subF(:, 2)) - f2Min, 1e-6);
        d = sqrt(((subF(:, 1) - f1Min) / f1Span).^2 + ((subF(:, 2) - f2Min) / f2Span).^2);
        [~, relBest] = min(d);
    end
    recIdx = validIdx(relBest);
    recX = xCand(recIdx, :);

    % Build Pareto struct array
    nSol = size(xCand, 1);
    paretoList = repmat(struct(), nSol, 1);
    elecPrice = 0.82; % CNY / kWh commercial/campus benchmark
    for k = 1:nSol
        xk = xCand(k, :);
        [euiK, heatK, coolK, lightK] = eval_building_energy( ...
            xk, wallA, roofArea, uRoof, gfa, hdd18, cdd26, solarRad, solarRed, 1.0, 1.0, 1.0, 1.0);
        costK = fCand(k, 2);
        savPctK = (baseEui - euiK) / baseEui * 100.0;
        annualMoneySaved = max(0.01, (baseEui - euiK) * elecPrice);
        paybackK = costK / annualMoneySaved;

        paretoList(k).solution_id = k;
        paretoList(k).annual_eui_kwh_m2 = round(euiK, 2);
        paretoList(k).heating_eui_kwh_m2 = round(heatK, 2);
        paretoList(k).cooling_eui_kwh_m2 = round(coolK, 2);
        paretoList(k).lighting_eui_kwh_m2 = round(lightK, 2);
        paretoList(k).incremental_cost_cny_m2 = round(costK, 2);
        paretoList(k).energy_saving_pct = round(savPctK, 2);
        paretoList(k).payback_years = round(paybackK, 2);
        paretoList(k).is_recommended = (k == recIdx);
        paretoList(k).design = struct( ...
            'wwr_south', round(xk(1), 3), ...
            'wwr_north', round(xk(2), 3), ...
            'wwr_east', round(xk(3), 3), ...
            'wwr_west', round(xk(4), 3), ...
            'u_wall_w_m2k', round(xk(5), 3), ...
            'u_window_w_m2k', round(xk(6), 3), ...
            'shgc_window', round(xk(7), 3), ...
            'overhang_south_m', round(xk(8), 2), ...
            'overhang_west_m', round(xk(9), 2) ...
        );
    end

    % Monte Carlo Robustness Simulation on Recommended Solution
    nMc = max(100, round(cfg.constraints.mc_samples));
    mcEui = zeros(nMc, 1);
    mcSav = zeros(nMc, 1);
    for m = 1:nMc
        hddScale = max(0.75, 1.0 + 0.08 * randn());
        cddScale = max(0.70, 1.0 + 0.12 * randn());
        solScale = max(0.80, 1.0 + 0.07 * randn());
        intScale = max(0.80, 1.0 + 0.08 * randn());

        [bSample, ~, ~, ~] = eval_building_energy( ...
            baseX, wallA, roofArea, uRoof, gfa, hdd18, cdd26, solarRad, solarRed, hddScale, cddScale, solScale, intScale);
        [rSample, ~, ~, ~] = eval_building_energy( ...
            recX, wallA, roofArea, uRoof, gfa, hdd18, cdd26, solarRad, solarRed, hddScale, cddScale, solScale, intScale);
        mcEui(m) = rSample;
        mcSav(m) = (bSample - rSample) / bSample * 100.0;
    end

    robustness = struct( ...
        'mc_samples', nMc, ...
        'mean_eui_kwh_m2', round(mean(mcEui), 2), ...
        'std_eui_kwh_m2', round(std(mcEui), 2), ...
        'p90_eui_kwh_m2', round(prctile(mcEui, 90), 2), ...
        'p10_saving_pct', round(prctile(mcSav, 10), 2), ...
        'prob_meet_target_pct', round(mean(mcSav >= targetSavingPct) * 100.0, 2) ...
    );

    % Headless visualization PNG (Pareto Front + Monte Carlo Histogram)
    if ~isempty(plotPngPath)
        fig = figure('Visible', 'off', 'Position', [100, 100, 1120, 440], 'Color', 'w');
        subplot(1, 2, 1);
        hold on; grid on; box on;
        plot(fCand(:, 2), fCand(:, 1), '-o', 'LineWidth', 1.8, 'MarkerSize', 6, 'Color', [0.11, 0.46, 0.72], 'DisplayName', 'Pareto Front (gamultiobj)');
        scatter(0, baseEui, 95, 's', 'filled', 'MarkerFaceColor', [0.85, 0.25, 0.20], 'DisplayName', sprintf('Baseline (%.1f kWh/m^2)', baseEui));
        scatter(fCand(recIdx, 2), fCand(recIdx, 1), 120, 'p', 'filled', 'MarkerFaceColor', [0.10, 0.65, 0.35], 'DisplayName', sprintf('Recommended #%.0f', recIdx));
        xline(maxBudget, '--', 'Color', [0.6, 0.2, 0.2], 'LineWidth', 1.2, 'DisplayName', sprintf('Budget Cap (%.0f CNY/m^2)', maxBudget));
        xlabel('Incremental Retrofit Cost (CNY/m^2)');
        ylabel('Annual Energy Use Intensity (kWh/m^2\cdot a)');
        title('CIMOpt-Agent: Energy vs. Cost Pareto Front');
        legend('Location', 'northeast');

        subplot(1, 2, 2);
        hold on; grid on; box on;
        histogram(mcEui, 24, 'FaceColor', [0.22, 0.56, 0.78], 'EdgeColor', 'w', 'FaceAlpha', 0.85);
        xline(robustness.mean_eui_kwh_m2, '-', 'Color', [0.1, 0.55, 0.25], 'LineWidth', 2.0, 'Label', sprintf('Mean %.1f', robustness.mean_eui_kwh_m2));
        xline(robustness.p90_eui_kwh_m2, '--', 'Color', [0.85, 0.20, 0.15], 'LineWidth', 1.8, 'Label', sprintf('P90 %.1f', robustness.p90_eui_kwh_m2));
        xlabel('Simulated Annual EUI under Perturbation (kWh/m^2\cdot a)');
        ylabel('Frequency');
        title(sprintf('Monte Carlo Robustness (N=%d, P(Target)=%.1f%%)', nMc, robustness.prob_meet_target_pct));

        exportgraphics(fig, plotPngPath, 'Resolution', 180);
        close(fig);
    end

    out = struct( ...
        'solver_used', solverName, ...
        'feasible', isFeasible, ...
        'relaxed_constraints', {{}}, ...
        'baseline_eui_kwh_m2', round(baseEui, 2), ...
        'baseline_heating_kwh_m2', round(baseHeat, 2), ...
        'baseline_cooling_kwh_m2', round(baseCool, 2), ...
        'baseline_lighting_kwh_m2', round(baseLight, 2), ...
        'recommended_solution_id', recIdx, ...
        'pareto_front', paretoList, ...
        'robustness', robustness, ...
        'pareto_plot_path', plotPngPath, ...
        'runtime_sec', round(toc(tStart), 2) ...
    );

    fid = fopen(outputJsonPath, 'w', 'n', 'UTF-8');
    fwrite(fid, jsonencode(out, 'PrettyPrint', true), 'char');
    fclose(fid);
end


function f = objective_vec(x, baseX, wallA, roofArea, uRoof, gfa, hdd18, cdd26, solarRad, solarRed)
    [eui, ~, ~, ~] = eval_building_energy(x, wallA, roofArea, uRoof, gfa, hdd18, cdd26, solarRad, solarRed, 1.0, 1.0, 1.0, 1.0);
    cost = eval_incremental_cost(x, baseX, wallA, gfa);
    f = [eui, cost];
end


function [c, ceq] = constraint_fun(x, baseX, ~, maxBudget, wallA, ~, ~, gfa, ~, ~, ~, ~)
    cost = eval_incremental_cost(x, baseX, wallA, gfa);
    % Keep search anchored near budget cap (+25% slack so infeasible diagnostics remain visible)
    c = cost - maxBudget * 1.25;
    ceq = [];
end


function [eui, heatEui, coolEui, lightEui] = eval_building_energy( ...
    x, wallA, roofArea, uRoof, gfa, hdd18, cdd26, solarRad, solarRed, hddScale, cddScale, solScale, intScale)

    wwr = x(1:4);
    uWall = x(5);
    uWin = x(6);
    shgc = x(7);
    oh = [x(8), 0.0, 0.15, x(9)]; % [south, north, east, west]

    winA = wallA .* wwr;
    opqA = wallA .* (1.0 - wwr);

    % Total envelope transmission coefficient UA (W/K)
    uaWall = sum(opqA) * uWall;
    uaWin = sum(winA) * uWin;
    uaRoof = roofArea * uRoof;
    uaInf = 0.28 * gfa; % Equivalent infiltration/ventilation conductance
    uaTotal = uaWall + uaWin + uaRoof + uaInf;

    % Exterior overhang shading factor (stronger in summer high sun than winter low sun)
    summerShade = max(0.38, 1.0 - 0.42 * (oh ./ (oh + 0.55)));
    winterShade = max(0.76, 1.0 - 0.16 * (oh ./ (oh + 0.85)));

    % Effective seasonal solar gains (kWh/yr)
    % Winter heating season captures ~38% of annual facade solar, summer cooling ~46%
    winterSolar = sum(winA .* (solarRad * 0.38) .* solarRed .* winterShade) * shgc * solScale;
    summerSolar = sum(winA .* (solarRad * 0.46) .* solarRed .* summerShade) * shgc * solScale;

    % Heating demand (kWh/m2/yr)
    hddEff = hdd18 * hddScale;
    heatLossKwh = uaTotal * hddEff * 24.0 / 1000.0;
    intGainWinterKwh = 14.0 * gfa * intScale;
    heatNet = max(0.0, heatLossKwh - 0.65 * winterSolar - intGainWinterKwh);
    copHeat = 2.6;
    heatEui = (heatNet / copHeat) / gfa;

    % Cooling demand (kWh/m2/yr)
    cddEff = cdd26 * cddScale;
    coolCondKwh = uaTotal * cddEff * 24.0 / 1000.0 * 0.60;
    intGainSummerKwh = 24.0 * gfa * intScale;
    coolNet = max(0.0, coolCondKwh + 0.82 * summerSolar + intGainSummerKwh);
    copCool = 3.2;
    coolEui = (coolNet / copCool) / gfa;

    % Daylight-linked artificial lighting demand (kWh/m2/yr)
    % Higher effective unobstructed glazing lowers lighting load up to saturation
    effGlazingRatio = sum(winA .* solarRed .* (1.0 - 0.12 * oh)) / gfa;
    daylightFactor = min(0.68, max(0.08, effGlazingRatio / 0.22));
    lightEui = (26.5 - 12.0 * daylightFactor) * intScale;

    % Base plug/equipment loads (kWh/m2/yr)
    plugEui = 16.0 * intScale;

    eui = heatEui + coolEui + lightEui + plugEui;
end


function costPerM2 = eval_incremental_cost(x, baseX, wallA, gfa)
    wwr = x(1:4);
    uWall = x(5);
    uWin = x(6);
    shgc = x(7);
    oh = [x(8), 0.0, 0.15, x(9)];

    winA = wallA .* wwr;
    opqA = wallA .* (1.0 - wwr);
    baseWinA = wallA .* baseX(1:4);

    % Insulation upgrade cost (nonlinear rise as U_wall approaches passive house level)
    duWall = max(0.0, baseX(5) - uWall);
    insulCost = sum(opqA) * (165.0 * duWall + 340.0 * duWall^2);

    % High-performance Low-E / triple glazing cost
    duWin = max(0.0, baseX(6) - uWin);
    dShgc = max(0.0, baseX(7) - shgc);
    glazingUnit = 260.0 * duWin + 180.0 * duWin^1.6 + 220.0 * dShgc;
    winUpgradeCost = sum(winA) * glazingUnit;

    % Facade opening modification cost (changing WWR away from baseline)
    wwrModifyCost = sum(abs(winA - baseWinA)) * 310.0;

    % Exterior shading louvre / overhang installation (CNY per m2 of shading projection)
    baseOh = [baseX(8), 0.0, 0.15, baseX(9)];
    ohDelta = max(0.0, oh - baseOh);
    approxFacadeLen = wallA / 19.5;
    shadingCost = sum(approxFacadeLen .* ohDelta * 5.0) * 420.0;

    totalCost = insulCost + winUpgradeCost + wwrModifyCost + shadingCost;
    costPerM2 = totalCost / gfa;
end
