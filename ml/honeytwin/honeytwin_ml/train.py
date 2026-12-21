from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Sequence

import joblib
import pandas as pd

from honeytwin_ml.pipeline import MODEL_VERSION, evaluate_dataset

ROOT = Path(__file__).resolve().parents[1]


def _write_json(path: Path, value: object) -> None:
    temporary_path = path.with_suffix(f"{path.suffix}.tmp")
    temporary_path.write_text(
        json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False),
        encoding="utf-8",
    )
    temporary_path.replace(path)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Build and evaluate a time-split HoneyTwin step-goal model."
    )
    parser.add_argument("--dataset-kind", choices=("real", "synthetic"), required=True)
    parser.add_argument("--input", required=True, help="CSV file under data/<dataset-kind>/")
    args = parser.parse_args(argv)

    dataset_root = (ROOT / "data" / args.dataset_kind).resolve()
    input_path = (dataset_root / args.input).resolve()
    if not input_path.is_relative_to(dataset_root):
        parser.error("--input must remain inside data/<dataset-kind>/.")
    if not input_path.is_file():
        parser.error("Dataset file does not exist.")

    try:
        outcome = evaluate_dataset(pd.read_csv(input_path), args.dataset_kind)
    except (OSError, UnicodeError, ValueError, pd.errors.ParserError) as error:
        parser.error(f"Dataset could not be evaluated: {error}")

    run_key = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    output_dir = ROOT / "artifacts" / args.dataset_kind / f"{MODEL_VERSION}-{run_key}"
    output_dir.mkdir(parents=True, exist_ok=False)
    report_path = output_dir / "report.json"
    _write_json(report_path, outcome.report)
    if outcome.model is not None:
        joblib.dump(outcome.model, output_dir / "model.joblib")

    print(json.dumps(outcome.report, ensure_ascii=False, indent=2, allow_nan=False))
    return 0 if outcome.report["status"] == "evaluated" else 2


if __name__ == "__main__":
    sys.exit(main())
