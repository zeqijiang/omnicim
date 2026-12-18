"""
CIMOpt-Agent Revit 2024 Lightweight Bridge Script (for pyRevit / RevitPythonShell).

Usage inside Revit 2024:
1. Export your active model to IFC4 and run CIMOpt-Agent to produce `revit_patch.json`.
2. Run this script via pyRevit / RevitPythonShell and select `revit_patch.json`.
3. It highlights all modified elements in the active 3D view and writes recommended parameters
   inside a single atomic Revit Transaction (fully undoable with Ctrl+Z).
"""

import json
import os

try:
    from Autodesk.Revit.DB import (
        BuiltInParameter,
        Color,
        ElementId,
        OverrideGraphicSettings,
        Transaction,
    )
    from System.Collections.Generic import List
except ImportError:
    print("Run this script inside Autodesk Revit 2024 (pyRevit / RevitPythonShell).")
    raise


def apply_patch(doc, uidoc, patch_json_path):
    if not os.path.exists(patch_json_path):
        raise IOError("Patch file not found: {}".format(patch_json_path))

    with open(patch_json_path, "r") as f:
        bundle = json.load(f)

    patches = bundle.get("patches", [])
    highlight_ids = List[ElementId]()
    updated_count = 0

    override = OverrideGraphicSettings()
    override.SetProjectionLineColor(Color(16, 163, 74))  # Green highlight for optimized elements

    t = Transaction(doc, "CIMOpt-Agent Apply Pareto Solution #{}".format(bundle.get("recommended_solution_id")))
    t.Start()
    try:
        active_view = doc.ActiveView
        for item in patches:
            try:
                eid = ElementId(int(item["revit_element_id"]))
            except Exception:
                continue
            elem = doc.GetElement(eid)
            if elem is None:
                continue

            highlight_ids.Add(eid)
            active_view.SetElementOverrides(eid, override)

            updates = item.get("parameter_updates", {})
            for param_name, val in updates.items():
                if param_name == "Comments":
                    p = elem.get_Parameter(BuiltInParameter.ALL_MODEL_INSTANCE_COMMENTS)
                    if p and not p.IsReadOnly:
                        p.Set(str(val))
                        updated_count += 1
                else:
                    p = elem.LookupParameter(param_name)
                    if p and not p.IsReadOnly:
                        if isinstance(val, (int, float)):
                            p.Set(float(val))
                        else:
                            p.Set(str(val))
                        updated_count += 1
        t.Commit()
    except Exception:
        t.RollBack()
        raise

    if highlight_ids.Count > 0:
        uidoc.Selection.SetElementIds(highlight_ids)

    print(
        "CIMOpt-Agent applied {} parameter updates across {} elements (expected saving: {}%).".format(
            updated_count, highlight_ids.Count, bundle.get("expected_energy_saving_pct")
        )
    )


if __name__ == "__main__":
    # When invoked inside pyRevit, `__revit__` is injected globally
    uidoc = __revit__.ActiveUIDocument  # noqa: F821
    doc = uidoc.Document
    default_patch = os.environ.get("CIMOPT_PATCH_JSON", "")
    if not default_patch:
        from pyrevit import forms
        default_patch = forms.pick_file(file_ext="json", title="Select CIMOpt revit_patch.json")
    if default_patch:
        apply_patch(doc, uidoc, default_patch)
