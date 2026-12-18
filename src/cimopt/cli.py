from __future__ import annotations

import argparse
from pathlib import Path
from rich.console import Console
from rich.table import Table

from cimopt.agent.state_machine import CIMOptStateMachine
from cimopt.config import AppConfig
from cimopt.data_gen.sample_generator import generate_all_samples


def main() -> None:
    parser = argparse.ArgumentParser(description="CIMOpt-Agent CLI")
    parser.add_argument(
        "--prompt",
        type=str,
        default="针对西安校园教学楼，在增量改造成本不超过260元/m2的前提下，结合周边建筑遮挡优化各朝向窗墙比、保温与外遮阳，目标综合节能15%以上。",
    )
    parser.add_argument("--ifc", type=Path, default=None, help="Path to input IFC file")
    parser.add_argument("--site", type=Path, default=None, help="Path to site buildings GeoJSON")
    parser.add_argument("--parcel", type=Path, default=None, help="Path to site parcel GeoJSON")
    parser.add_argument("--fault-test", action="store_true", help="Use missing-Pset IFC + invalid-geometry GeoJSON to test self-healing")
    parser.add_argument("--provider", type=str, default="auto", choices=["auto", "openai", "gemini", "mock"])
    args = parser.parse_args()

    console = Console()
    cfg = AppConfig()
    samples = generate_all_samples(cfg.default_data_dir)

    if args.fault_test:
        ifc_path = args.ifc or samples["ifc_missing_pset"]
        site_path = args.site or samples["site_buildings_invalid"]
    else:
        ifc_path = args.ifc or samples["ifc_normal"]
        site_path = args.site or samples["site_buildings"]
    parcel_path = args.parcel or samples["site_parcel"]

    console.print(f"[bold cyan]CIMOpt-Agent[/bold cyan] starting with IFC=[green]{ifc_path.name}[/green], Site=[green]{site_path.name}[/green]")
    sm = CIMOptStateMachine(config=cfg, llm_provider=args.provider)  # type: ignore[arg-type]
    result = sm.run(
        user_prompt=args.prompt,
        ifc_path=ifc_path,
        site_buildings_geojson=site_path,
        site_parcel_geojson=parcel_path,
    )

    table = Table(title=f"Execution Trace ({result.run_id})")
    table.add_column("Step", style="cyan")
    table.add_column("Status", style="bold")
    table.add_column("Time (s)", justify="right")
    table.add_column("Summary")
    for tr in result.traces:
        color = "green" if tr.status == "ok" else ("yellow" if tr.status == "repaired" else "red")
        table.add_row(tr.step_name, f"[{color}]{tr.status}[/{color}]", f"{tr.duration_sec:.2f}", tr.summary)
    console.print(table)
    console.print(f"\n[bold green]Artifacts saved to:[/bold green] {result.output_dir}")


if __name__ == "__main__":
    main()
