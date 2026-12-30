"""End-to-end orchestrator for the EuroSAT Land-Cover Audit pipeline."""

from __future__ import annotations

import sys

from src.audit_calibration import run_calibration_audit
from src.audit_conformal import run_conformal_audit
from src.audit_gradcam import run_gradcam_export
from src.audit_stress_test import run_stress_test
from src.download_and_split import download_eurosat, validate_and_split
from src.export_web_data import export_all
from src.features_classical import extract_all_features
from src.train_baselines import run_baselines
from src.train_resnet18 import train_resnet18


def main() -> int:
    _root, used_url = download_eurosat()
    validate_and_split(source_url=used_url)
    extract_all_features()
    run_baselines()
    train_resnet18()
    run_calibration_audit()
    run_conformal_audit()
    run_stress_test()
    run_gradcam_export()
    export_all()
    print("[pipeline] Complete.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
