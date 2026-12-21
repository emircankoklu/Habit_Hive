from __future__ import annotations

import unittest
from datetime import date, timedelta

import numpy as np
import pandas as pd

from honeytwin_ml.pipeline import (
    FEATURE_COLUMNS,
    build_training_samples,
    chronological_split,
    evaluate_dataset,
)


def make_dataset(subject_count: int = 20, day_count: int = 45) -> pd.DataFrame:
    start = date(2026, 1, 1)
    rows = []
    for subject_index in range(subject_count):
        for day_index in range(day_count):
            current_date = start + timedelta(days=day_index)
            rows.append(
                {
                    "subject_key": f"{subject_index:064x}",
                    "date": current_date.isoformat(),
                    "steps": 2_500 + subject_index * 450 + (day_index % 3) * 250,
                    "water": 4 + subject_index % 5,
                    "meals": 2 + subject_index % 2,
                    "step_goal": 8_000,
                    "water_goal": 8,
                    "consent_to_ml": True,
                }
            )
    return pd.DataFrame(rows)


class TrainingPipelineTests(unittest.TestCase):
    def test_features_use_only_prior_days_and_have_no_identifiers(self) -> None:
        raw = make_dataset(subject_count=1, day_count=9)
        samples, skipped = build_training_samples(raw.assign(date=pd.to_datetime(raw["date"])))

        self.assertEqual(skipped, 5)
        self.assertEqual(len(samples), 4)
        self.assertEqual(samples.iloc[0]["prediction_date"], "2026-01-06")
        self.assertTrue(set(FEATURE_COLUMNS).issubset(samples.columns))
        self.assertNotIn("subject_key", FEATURE_COLUMNS)
        self.assertEqual(samples.iloc[0]["average_steps_7d"], 2_700)

    def test_target_day_steps_do_not_change_features(self) -> None:
        raw = make_dataset(subject_count=1, day_count=9)
        raw["date"] = pd.to_datetime(raw["date"])
        baseline, _ = build_training_samples(raw)
        changed = raw.copy()
        changed.loc[changed["date"] == pd.Timestamp("2026-01-06"), "steps"] = 9_000
        modified, _ = build_training_samples(changed)

        self.assertEqual(
            baseline.iloc[0]["average_steps_7d"],
            modified.iloc[0]["average_steps_7d"],
        )
        self.assertEqual(baseline.iloc[0]["step_completed"], 0)
        self.assertEqual(modified.iloc[0]["step_completed"], 1)

    def test_chronological_split_keeps_dates_disjoint_and_ordered(self) -> None:
        samples = pd.DataFrame(
            {
                "prediction_date": ["2026-01-01"] * 3
                + ["2026-01-02"] * 2
                + ["2026-01-03"] * 4
                + ["2026-01-04"] * 2
                + ["2026-01-05"] * 3,
            }
        )
        train, test = chronological_split(samples, train_fraction=0.6)

        self.assertLess(train["prediction_date"].max(), test["prediction_date"].min())
        self.assertEqual(len(train), 9)
        self.assertEqual(len(test), 5)

    def test_identifier_columns_and_duplicate_daily_rows_are_rejected(self) -> None:
        raw = make_dataset(subject_count=1, day_count=8)
        with_identifier = raw.assign(email="not-an-address")
        with self.assertRaisesRegex(ValueError, "unsupported columns"):
            evaluate_dataset(with_identifier, "synthetic")

        with_duplicate = pd.concat([raw, raw.iloc[[0]]], ignore_index=True)
        with self.assertRaisesRegex(ValueError, "duplicate daily records"):
            evaluate_dataset(with_duplicate, "synthetic")

    def test_withdrawn_subjects_are_excluded_before_feature_generation(self) -> None:
        raw = make_dataset(subject_count=2, day_count=9)
        raw.loc[raw["subject_key"] == f"{0:064x}", "consent_to_ml"] = False
        outcome = evaluate_dataset(raw, "synthetic")

        self.assertEqual(outcome.report["excluded_withdrawn_subjects"], 1)
        self.assertEqual(outcome.report["subject_count"], 1)
        self.assertFalse(outcome.report["production_eligible"])

    def test_synthetic_model_evaluation_never_becomes_production_eligible(self) -> None:
        raw = make_dataset()
        outcome = evaluate_dataset(raw, "synthetic")

        self.assertIsNotNone(outcome.model)
        self.assertFalse(outcome.report["production_eligible"])
        self.assertIn(outcome.report["status"], {"evaluated", "needs_review"})
        self.assertEqual(
            set(outcome.report["metrics"]),
            {
                "accuracy",
                "precision",
                "recall",
                "f1",
                "brier_score",
                "baseline_brier_score",
            },
        )
        self.assertIn("expected_calibration_error", outcome.report["calibration"])

    def test_small_dataset_does_not_train_a_model(self) -> None:
        outcome = evaluate_dataset(make_dataset(subject_count=2, day_count=10), "synthetic")

        self.assertIsNone(outcome.model)
        self.assertEqual(outcome.report["status"], "insufficient_data")

    def test_invalid_numeric_rows_are_counted_and_not_imputed(self) -> None:
        raw = make_dataset(subject_count=2, day_count=10)
        raw.loc[0, "steps"] = np.nan
        outcome = evaluate_dataset(raw, "synthetic")

        self.assertEqual(outcome.report["excluded_invalid_rows"], 1)
        self.assertEqual(outcome.report["sample_count"], 9)
        self.assertEqual(outcome.report["skipped_insufficient_history"], 10)
        self.assertFalse(outcome.report["production_eligible"])


if __name__ == "__main__":
    unittest.main()
