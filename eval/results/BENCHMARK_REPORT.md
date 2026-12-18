# OmniCIM-Bench 自动化评测报告 (QUICK, N=6)

- **生成时间**：2026-12-18 20:36:58
- **覆盖气候区**：cold, hot_summer_cold_winter, hot_summer_warm_winter, mild, severe_cold
- **完整评测库规模**：已定义 36 项跨气候区与 4 类故障注入任务

## 1. 三组系统核心指标对比

| 系统方案 | 端到端成功率 | 故障自愈率 | 防幻觉门禁通过率 | 平均综合节能率 | 平均耗时 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Single-Pass Heuristic (Baseline-1)** | 33.3% | 0.0% | 0.0% | 8.71% | 1.8s |
| **No-Repair Pipeline (Baseline-2)** | 16.7% | 0.0% | 16.7% | 17.03% | 49.1s |
| **OmniCIM Full (Self-Heal + Gate)** | 100.0% | 100.0% | 100.0% | 12.87% | 49.1s |

## 2. 逐题真实运行明细

| Case ID | 气候区 | 场景说明 | 基准→优化 EUI | 节能率 | 成本(元/m²) | No-Repair | OmniCIM | 触发自修复数 |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `CIM-01-XI'-clean_bal` | `cold` | Clean IFC + WGS84 site, balanced Pareto | 66.2 → **54.9** | **17.03%** | 217.8 | PASS | PASS | 1 |
| `CIM-03-XI'-miss_pset` | `cold` | Fault: IFC missing thermal Psets | 66.2 → **54.8** | **17.16%** | 212.5 | FAIL | PASS | 4 |
| `CIM-10-HAR-bad_geom` | `severe_cold` | Fault: Self-intersecting neighbor polygon | 93.2 → **72.7** | **22.00%** | 150.4 | FAIL | PASS | 2 |
| `CIM-17-SHA-infeas_bud` | `hot_summer_cold_winter` | Fault: Over-tight budget triggers infeasible relaxation | 57.2 → **53.1** | **7.29%** | 98.7 | FAIL | PASS | 2 |
| `CIM-24-GUA-compound` | `hot_summer_warm_winter` | Compound fault: missing Pset + bad geom + infeasible budget | 51.0 → **49.6** | **2.64%** | 192.0 | FAIL | PASS | 6 |
| `CIM-25-KUN-clean_bal` | `mild` | Clean IFC + WGS84 site, balanced Pareto | 51.9 → **46.2** | **11.07%** | 232.4 | FAIL | PASS | 2 |
