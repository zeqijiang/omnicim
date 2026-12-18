from __future__ import annotations

import os
from pathlib import Path
from pydantic import BaseModel, Field


def _default_qgis_process() -> Path:
    env_val = os.getenv("CIMOPT_QGIS_PROCESS")
    if env_val:
        return Path(env_val)
    candidates = [
        Path(r"C:\Program Files\QGIS 4.4.0\bin\qgis_process-qgis.bat"),
        Path(r"C:\Program Files\QGIS 3.40.0\bin\qgis_process-qgis.bat"),
        Path(r"C:\Program Files\QGIS 3.36.0\bin\qgis_process-qgis.bat"),
    ]
    for p in candidates:
        if p.exists():
            return p
    return candidates[0]


def _default_matlab_exe() -> Path:
    env_val = os.getenv("CIMOPT_MATLAB_EXE")
    if env_val:
        return Path(env_val)
    candidates = [
        Path(r"C:\Program Files\MATLAB\R2025b\bin\matlab.exe"),
        Path(r"C:\Program Files\MATLAB\R2024b\bin\matlab.exe"),
    ]
    for p in candidates:
        if p.exists():
            return p
    return candidates[0]


class AppConfig(BaseModel):
    project_root: Path = Field(default_factory=lambda: Path(__file__).resolve().parents[2])
    qgis_process_bat: Path = Field(default_factory=_default_qgis_process)
    matlab_exe: Path = Field(default_factory=_default_matlab_exe)
    matlab_timeout_sec: int = 180
    qgis_timeout_sec: int = 90
    max_repair_retries: int = 2

    @property
    def matlab_scripts_dir(self) -> Path:
        return self.project_root / "src" / "cimopt" / "matlab"

    @property
    def default_data_dir(self) -> Path:
        return self.project_root / "data" / "sample_xian_campus"

    @property
    def default_runs_dir(self) -> Path:
        return self.project_root / "runs"
