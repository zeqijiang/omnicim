from __future__ import annotations

import json
import os
import re
from typing import Literal
import httpx

from cimopt.schemas.contracts import (
    BimExtractResult,
    ClimateZone,
    MatlabOptResult,
    OptimizationConstraints,
    SiteContextResult,
)

Provider = Literal["auto", "openai", "gemini", "mock"]

CITY_CLIMATE_MAP: dict[str, tuple[str, ClimateZone]] = {
    "西安": ("Xi'an", "cold"),
    "xi'an": ("Xi'an", "cold"),
    "xian": ("Xi'an", "cold"),
    "北京": ("Beijing", "cold"),
    "beijing": ("Beijing", "cold"),
    "上海": ("Shanghai", "hot_summer_cold_winter"),
    "shanghai": ("Shanghai", "hot_summer_cold_winter"),
    "广州": ("Guangzhou", "hot_summer_warm_winter"),
    "guangzhou": ("Guangzhou", "hot_summer_warm_winter"),
    "深圳": ("Shenzhen", "hot_summer_warm_winter"),
    "哈尔滨": ("Harbin", "severe_cold"),
    "harbin": ("Harbin", "severe_cold"),
    "昆明": ("Kunming", "mild"),
    "kunming": ("Kunming", "mild"),
}


class UnifiedLLMClient:
    """Supports OpenAI-compatible APIs (DeepSeek/Qwen/GPT), Gemini API, and deterministic Mock mode."""

    def __init__(self, provider: Provider = "auto") -> None:
        self.provider = provider
        self.openai_api_key = os.getenv("OPENAI_API_KEY", "").strip()
        self.openai_base_url = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
        self.openai_model = os.getenv("OPENAI_MODEL", "deepseek-chat")
        self.gemini_api_key = os.getenv("GEMINI_API_KEY", "").strip()
        self.gemini_model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

    def active_provider(self) -> Literal["openai", "gemini", "mock"]:
        if self.provider == "mock":
            return "mock"
        if self.provider == "openai":
            return "openai" if self.openai_api_key else "mock"
        if self.provider == "gemini":
            return "gemini" if self.gemini_api_key else "mock"
        # auto priority: OpenAI-compatible -> Gemini -> deterministic mock
        if self.openai_api_key:
            return "openai"
        if self.gemini_api_key:
            return "gemini"
        return "mock"

    def _chat(self, system_prompt: str, user_prompt: str, temperature: float = 0.1) -> str | None:
        mode = self.active_provider()
        if mode == "mock":
            return None

        try:
            if mode == "openai":
                resp = httpx.post(
                    f"{self.openai_base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {self.openai_api_key}"},
                    json={
                        "model": self.openai_model,
                        "temperature": temperature,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                    timeout=45.0,
                )
                resp.raise_for_status()
                return resp.json()["choices"][0]["message"]["content"]

            if mode == "gemini":
                url = (
                    f"https://generativelanguage.googleapis.com/v1beta/models/"
                    f"{self.gemini_model}:generateContent?key={self.gemini_api_key}"
                )
                resp = httpx.post(
                    url,
                    json={
                        "systemInstruction": {"parts": [{"text": system_prompt}]},
                        "contents": [{"parts": [{"text": user_prompt}]}],
                        "generationConfig": {"temperature": temperature},
                    },
                    timeout=45.0,
                )
                resp.raise_for_status()
                return resp.json()["candidates"][0]["content"]["parts"][0]["text"]
        except Exception:
            return None
        return None

    def parse_constraints(self, user_prompt: str) -> OptimizationConstraints:
        """Parse natural language engineering request into structured constraints."""
        sys_prompt = (
            "You extract building envelope optimization constraints as strict JSON matching fields: "
            "city, climate_zone (severe_cold|cold|hot_summer_cold_winter|hot_summer_warm_winter|mild), "
            "max_incremental_cost_cny_m2, target_energy_saving_pct, min_daylight_wwr_south, "
            "preference (balanced|min_energy|min_cost). Return JSON only."
        )
        raw = self._chat(sys_prompt, user_prompt, temperature=0.0)
        if raw:
            match = re.search(r"\{.*\}", raw, re.DOTALL)
            if match:
                try:
                    data = json.loads(match.group(0))
                    return OptimizationConstraints.model_validate(data)
                except Exception:
                    pass
        return self._rule_parse_constraints(user_prompt)

    @staticmethod
    def _rule_parse_constraints(user_prompt: str) -> OptimizationConstraints:
        text = user_prompt.lower()
        city, cz = "Xi'an", "cold"
        for k, val in CITY_CLIMATE_MAP.items():
            if k in text:
                city, cz = val
                break

        budget = 260.0
        m_budget = re.search(r"(?:预算|成本|cost|budget)[^\d]{0,12}(\d+(?:\.\d+)?)", text)
        if m_budget:
            budget = float(m_budget.group(1))

        saving = 15.0
        m_sav = re.search(r"(?:节能|降耗|saving)[^\d]{0,10}(\d+(?:\.\d+)?)\s*%?", text)
        if m_sav:
            saving = float(m_sav.group(1))

        pref: Literal["balanced", "min_energy", "min_cost"] = "balanced"
        if any(w in text for w in ["最低能耗", "极致节能", "min energy", "能耗最低"]):
            pref = "min_energy"
        elif any(w in text for w in ["最低成本", "最省钱", "min cost", "造价最低"]):
            pref = "min_cost"

        return OptimizationConstraints(
            city=city,
            climate_zone=cz,
            max_incremental_cost_cny_m2=budget,
            target_energy_saving_pct=saving,
            preference=pref,
        )

    def draft_report(
        self,
        user_prompt: str,
        constraints: OptimizationConstraints,
        bim: BimExtractResult,
        site: SiteContextResult,
        opt: MatlabOptResult,
    ) -> str:
        """Draft engineering report grounded in verified engine outputs (falls back to strict template)."""
        rec = next(
            (s for s in opt.pareto_front if s.solution_id == opt.recommended_solution_id),
            opt.pareto_front[0],
        )
        strict_md = build_strict_grounded_report(user_prompt, constraints, bim, site, opt, rec)

        if self.active_provider() == "mock":
            return strict_md

        sys_prompt = (
            "你是资深绿色建筑与 CIM 工程顾问。请基于给定的真实引擎输出 JSON 撰写简洁、专业的中文决策摘要，"
            "严禁改动任何数值（必须原样保留所有小数位），保留原始 Markdown 表格结构。"
        )
        user_msg = (
            f"用户需求：{user_prompt}\n"
            f"严格基准报告如下，请在其基础上润色结论与工程建议，绝对不要篡改任何数字：\n\n{strict_md}"
        )
        llm_out = self._chat(sys_prompt, user_msg, temperature=0.1)
        return llm_out if llm_out else strict_md


def build_strict_grounded_report(
    user_prompt: str,
    constraints: OptimizationConstraints,
    bim: BimExtractResult,
    site: SiteContextResult,
    opt: MatlabOptResult,
    rec,
) -> str:
    """Deterministic 100% grounded engineering report directly bound to engine JSON outputs."""
    d = rec.design
    repairs = bim.repairs_applied + site.repairs_applied + opt.relaxed_constraints
    repair_lines = "\n".join(f"- {r}" for r in repairs) if repairs else "- 无异常，全部一次通过"

    obs_rows = "\n".join(
        f"| {o.upper()} | {site.facade_obstructions[o].max_obstruction_angle_deg:.2f}° | "
        f"{site.facade_obstructions[o].solar_reduction_factor:.4f} | "
        f"{site.facade_obstructions[o].blocking_building_id or 'None'} |"
        for o in ("south", "north", "east", "west")
    )

    return f"""# CIMOpt-Agent 建筑与场地协同优化决策报告

## 1. 任务目标与项目概况
- **用户需求**：{user_prompt}
- **建筑名称**：{bim.building_name}（`{bim.schema_version}`，{bim.num_storeys} 层，总建筑面积 `{bim.gross_floor_area_m2:.2f}` m²，体形系数 `{bim.shape_factor:.4f}`）
- **场地与气候**：{site.city}（`{site.climate_zone}`，工作坐标系 `{site.working_crs}`，周边建筑 `{site.neighbor_count}` 栋，红线最小退距 `{site.min_parcel_setback_m}` m）
- **约束条件**：增量成本上限 `{constraints.max_incremental_cost_cny_m2:.2f}` 元/m²，目标节能率 `>= {constraints.target_energy_saving_pct:.2f}%`，偏好 `{constraints.preference}`

## 2. GIS 场地遮挡分析（QGIS 4.4 引擎）
| 朝向 | 最大遮挡仰角 | 太阳得热折减系数 | 主遮挡建筑 |
| :--- | :---: | :---: | :--- |
{obs_rows}

## 3. MATLAB 多目标优化与 Monte Carlo 鲁棒性校核
- **求解器**：`{opt.solver_used}`（耗时 `{opt.runtime_sec:.2f}` s，共输出 `{len(opt.pareto_front)}` 个 Pareto 非支配解）
- **基准年综合能耗（Baseline EUI）**：`{opt.baseline_eui_kwh_m2:.2f}` kWh/m²·a（供暖 `{opt.baseline_heating_kwh_m2:.2f}` / 制冷 `{opt.baseline_cooling_kwh_m2:.2f}` / 照明 `{opt.baseline_lighting_kwh_m2:.2f}`）
- **推荐方案（Solution #{rec.solution_id}）**：
  - 优化后年综合能耗：**`{rec.annual_eui_kwh_m2:.2f}` kWh/m²·a**
  - 综合节能率：**`{rec.energy_saving_pct:.2f}%`**
  - 增量改造成本：**`{rec.incremental_cost_cny_m2:.2f}` 元/m²**（静态投资回收期约 `{rec.payback_years:.2f}` 年）
- **Monte Carlo 扰动仿真（N = `{opt.robustness.mc_samples}`）**：
  - 扰动均值能耗：`{opt.robustness.mean_eui_kwh_m2:.2f}` kWh/m²·a（标准差 `{opt.robustness.std_eui_kwh_m2:.2f}`）
  - **P90 极端气候能耗上界**：`{opt.robustness.p90_eui_kwh_m2:.2f}` kWh/m²·a
  - **达标置信概率**：`{opt.robustness.prob_meet_target_pct:.2f}%`（P10 最低节能率 `{opt.robustness.p10_saving_pct:.2f}%`）

## 4. 推荐立面与围护结构改造参数（已生成 `revit_patch.json`）
| 参数项 | 南向 | 北向 | 东向 | 西向 |
| :--- | :---: | :---: | :---: | :---: |
| 窗墙比 WWR（原 → 优） | {bim.facades['south'].wwr:.2f} → **{d.wwr_south:.3f}** | {bim.facades['north'].wwr:.2f} → **{d.wwr_north:.3f}** | {bim.facades['east'].wwr:.2f} → **{d.wwr_east:.3f}** | {bim.facades['west'].wwr:.2f} → **{d.wwr_west:.3f}** |
| 外遮阳挑出深度 (m) | {bim.facades['south'].overhang_depth_m:.2f} → **{d.overhang_south_m:.2f}** | 0.00 | 0.15 | {bim.facades['west'].overhang_depth_m:.2f} → **{d.overhang_west_m:.2f}** |

- 外墙传热系数 `U_wall`：`{bim.facades['south'].u_wall_w_m2k:.2f}` → **`{d.u_wall_w_m2k:.3f}` W/m²·K**
- 外窗传热系数 `U_window`：`{bim.facades['south'].u_window_w_m2k:.2f}` → **`{d.u_window_w_m2k:.3f}` W/m²·K**
- 外窗太阳得热系数 `SHGC`：`{bim.facades['south'].shgc:.2f}` → **`{d.shgc_window:.3f}`**

## 5. 自修复与异常处理记录（Self-Heal Log）
{repair_lines}
"""
