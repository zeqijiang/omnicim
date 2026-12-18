# OmniCIM

**Closed-loop AI Agent coupling BIM (Revit 2024 / IFC4), GIS (QGIS 4.4), and MATLAB (R2025b Global Optimization Toolbox) for sustainable building & site design.**

🌐 **Live Interactive Dashboard (GitHub Pages)**: [https://zeqijiang.github.io/omnicim/](https://zeqijiang.github.io/omnicim/)  
*(Built from real IfcOpenShell + QGIS 4.4 + MATLAB R2025b run snapshots across Xi'an, Harbin, and Guangzhou; supports interactive Pareto selection & Revit 2024 patch export directly in browser.)*

## 为什么做 OmniCIM？
在建筑与城市协同设计（CIM）中，**BIM 只管单体构件**、**GIS 只管场地环境**、**性能与成本寻优依赖 MATLAB 数值模型**，三套重型软件割裂且大模型极易产生空间/物理数值幻觉。

**OmniCIM** 采用 **“3 份强类型 JSON 契约解耦 + 无头三引擎 + 轻量 Revit 2024 回写桥接 + 确定性自修复状态机”** 架构，打通从自然语言设计目标到真实工程参数回写的全闭环：

```text
Natural Language Goal
   └─▶ Finite-State Agent (Parse → BIM → GIS → MATLAB → Verify/Self-Heal → Grounded Report)
         ├─▶ BIM Engine   : IfcOpenShell (IFC2x3/IFC4 解析 + 缺失热工 Pset 自动补全 + Revit ElementId 映射)
         ├─▶ GIS Engine   : QGIS 4.4 CLI (native:fixgeometries + native:reprojectlayer + 四立面遮挡角 & 红线退距)
         ├─▶ Opt Engine   : MATLAB R2025b (gamultiobj 多目标 Pareto 前沿 + Monte Carlo 鲁棒性仿真)
         └─▶ Revit Bridge : revit_patch.json → Revit 2024 原子事务按 ElementId 高亮并写回最优参数
```

## 核心工程亮点
- **4 类确定性工程自修复（Self-Heal）**：
  1. IFC 缺失热工属性（`ThermalTransmittance` / `SHGC` / `OverhangDepthM`）自动按 GB 55015 气候区补全并标注；
  2. GIS 几何自相交拓扑错误自动触发 `QGIS native:fixgeometries` 修复；
  3. WGS84 经纬度未投影图层自动识别并调用 `QGIS native:reprojectlayer` 转为当地 UTM 投影坐标系；
  4. MATLAB 严苛预算无可行解（Infeasible）自动松弛冲突约束重算并记录权衡依据；
- **防幻觉硬校验门禁（Groundedness Gate）**：代码级逐项核对报告中的所有核心工程指标必须 100% 溯源三引擎真实 JSON 输出。
- **全栈前后端分离工作台（React 19 + TypeScript + Tailwind + Motion ↔ FastAPI SSE）**：
  - 支持 **深色数字孪生 / 浅色建筑极简** 双主题一键切换与 4 大平滑切换工作台；
  - 支持拖拽上传真实 Revit `.ifc` 与场地 `.geojson`、通过 **SSE（Server-Sent Events）** 实时流式推送三引擎进度与自修复脉冲；
  - 内置 **Human-in-the-Loop 滑动审批控件（Slide-to-Confirm）**，点击任意 Pareto 解可动态滚动指标并审批导出对应 `revit_patch.json`。
- **自动化评测基准（`OmniCIM-Bench`）**：覆盖 5 大中国热工气候区与 4 类注入故障，量化对比基线与完整自修复闭环的成功率、自愈率与节能收益。

## OmniCIM-Bench 实测结果（Quick N=6，覆盖 5 大中国气候区 + 4 类工程故障）

| 系统方案 | 端到端成功率 | 故障自愈率 | 防幻觉门禁通过率 | 平均综合节能率 | 平均耗时 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Single-Pass Heuristic (Baseline-1)** | 33.3% | 0.0% | 0.0% | 8.71% | 1.8s |
| **No-Repair Pipeline (Baseline-2)** | 16.7% | 0.0% | 16.7% | 17.03% | 49.1s |
| **OmniCIM Full (Self-Heal + Gate)** | **100.0%** | **100.0%** | **100.0%** | **12.87%**（严寒/寒冷 17.0%~22.0%） | 49.1s |

> 完整逐题明细见 [eval/results/BENCHMARK_REPORT.md](eval/results/BENCHMARK_REPORT.md)，已定义 36 题全量套件（`--mode full`）。

## 快速开始

```powershell
# 1. 创建 Python 3.12 环境并安装依赖
uv venv --python 3.12
uv pip install -e ".[dev]"

# 2. 运行 CLI 端到端闭环（示范教学楼 + 西安场地）
.\.venv\Scripts\python.exe -m cimopt.cli --provider mock

# 3. 运行故障注入自修复验证（缺失热工 Pset + 自相交拓扑 + WGS84 未投影）
.\.venv\Scripts\python.exe -m cimopt.cli --fault-test --provider mock

# 4. 启动交互式 Web 决策看板（默认 http://127.0.0.1:8000）
.\.venv\Scripts\python.exe -m cimopt.api.server

# 5. 运行 OmniCIM-Bench 自动化对比评测
.\.venv\Scripts\python.exe eval/run_benchmark.py --mode quick
```
