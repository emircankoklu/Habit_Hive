from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Literal

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    brier_score_loss,
    f1_score,
    precision_score,
    recall_score,
)

MODEL_VERSION = "1.0.0"
FEATURE_COLUMNS = (
    "average_steps_7d",
    "average_water_7d",
    "average_meals_7d",
    "current_streak",
    "step_goal",
    "water_goal",
    "weekday",
    "previous_completion_rate",
)
SOURCE_COLUMNS = {
    "subject_key",
    "date",
    "steps",
    "water",
    "meals",
    "step_goal",
    "water_goal",
    "consent_to_ml",
}
NUMERIC_LIMITS = {
    "steps": (0, 100_000),
    "water": (0, 30),
    "meals": (0, 6),
    "step_goal": (1, 100_000),
    "water_goal": (1, 30),
}
MINIMUM_HISTORY_DAYS = 5
MINIMUM_SAMPLE_COUNT = 500
MINIMUM_SUBJECT_COUNT = 20
MINIMUM_TEST_SAMPLE_COUNT = 100
MINIMUM_TEST_CLASS_COUNT = 10
MAXIMUM_CALIBRATION_ERROR = 0.1

DatasetKind = Literal["real", "synthetic"]


@dataclass
class TrainingOutcome:
    report: dict[str, Any]
    model: RandomForestClassifier | None


def _parse_consent(value: object) -> bool | None:
    if isinstance(value, (bool, np.bool_)):
        return bool(value)
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized == "true":
            return True
        if normalized == "false":
            return False
    return None


def _validate_source(raw: pd.DataFrame) -> tuple[pd.DataFrame, dict[str, int]]:
    if raw.columns.has_duplicates:
        raise ValueError("Dataset contains duplicate column names.")
    if not SOURCE_COLUMNS.issubset(raw.columns):
        raise ValueError("Dataset is missing required columns.")
    if set(raw.columns) != SOURCE_COLUMNS:
        raise ValueError("Dataset contains unsupported columns; identifiers and extra fields are not accepted.")
    if raw.empty:
        raise ValueError("Dataset contains no rows.")

    frame = raw.copy()
    frame["subject_key"] = frame["subject_key"].astype("string")
    valid_subject_key = frame["subject_key"].str.fullmatch(r"[a-fA-F0-9]{64}", na=False)
    if not valid_subject_key.all():
        raise ValueError("Each subject_key must be a 64-character pseudonymous hexadecimal key.")

    consent = frame["consent_to_ml"].map(_parse_consent)
    if consent.isna().any():
        raise ValueError("Every row must have an explicit consent_to_ml value.")
    frame["consent_to_ml"] = consent
    withdrawn_subjects = set(frame.loc[~frame["consent_to_ml"], "subject_key"])
    frame = frame.loc[~frame["subject_key"].isin(withdrawn_subjects)].copy()

    quality = {
        "input_rows": len(raw),
        "excluded_withdrawn_subjects": len(withdrawn_subjects),
        "excluded_invalid_rows": 0,
    }
    if frame.empty:
        return frame, quality

    dates = pd.to_datetime(frame["date"], format="%Y-%m-%d", errors="coerce")
    valid_dates = dates.notna()
    quality["excluded_invalid_rows"] += int((~valid_dates).sum())
    frame = frame.loc[valid_dates].copy()
    frame["date"] = dates.loc[valid_dates]
    if frame.empty:
        return frame, quality

    if frame.duplicated(["subject_key", "date"]).any():
        raise ValueError("Dataset contains duplicate daily records for a subject.")

    valid_metrics = pd.Series(True, index=frame.index)
    for column, (minimum, maximum) in NUMERIC_LIMITS.items():
        values = pd.to_numeric(frame[column], errors="coerce")
        valid = (
            values.notna()
            & np.isfinite(values)
            & values.mod(1).eq(0)
            & values.between(minimum, maximum)
        )
        valid_metrics &= valid
        frame[column] = values

    quality["excluded_invalid_rows"] += int((~valid_metrics).sum())
    frame = frame.loc[valid_metrics].copy()
    frame = frame.sort_values(["date", "subject_key"], kind="stable").reset_index(drop=True)
    return frame, quality


def build_training_samples(
    daily_records: pd.DataFrame,
) -> tuple[pd.DataFrame, int]:
    samples: list[dict[str, Any]] = []
    skipped_history = 0
    for subject_key, subject_rows in daily_records.groupby("subject_key", sort=False):
        by_date = {
            row.date.date(): row
            for row in subject_rows.itertuples(index=False)
        }
        for target_date, target in by_date.items():
            history = [
                by_date.get(target_date - timedelta(days=offset))
                for offset in range(1, 8)
            ]
            observed = [record for record in history if record is not None]
            if len(observed) < MINIMUM_HISTORY_DAYS:
                skipped_history += 1
                continue

            completed = [
                record.steps >= record.step_goal
                for record in observed
            ]
            streak = 0
            for record in history:
                if record is None or record.steps < record.step_goal:
                    break
                streak += 1

            samples.append(
                {
                    "prediction_date": target_date.isoformat(),
                    "subject_key": subject_key,
                    "average_steps_7d": float(np.mean([record.steps for record in observed])),
                    "average_water_7d": float(np.mean([record.water for record in observed])),
                    "average_meals_7d": float(np.mean([record.meals for record in observed])),
                    "current_streak": streak,
                    "step_goal": int(target.step_goal),
                    "water_goal": int(target.water_goal),
                    "weekday": target_date.weekday(),
                    "previous_completion_rate": float(np.mean(completed)),
                    "step_completed": int(target.steps >= target.step_goal),
                }
            )

    return pd.DataFrame(samples), skipped_history


def chronological_split(
    samples: pd.DataFrame,
    train_fraction: float = 0.8,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    if not 0 < train_fraction < 1:
        raise ValueError("train_fraction must be between 0 and 1.")
    if samples.empty or "prediction_date" not in samples:
        raise ValueError("No valid training samples are available.")

    dates = sorted(samples["prediction_date"].unique())
    split_index = int(len(dates) * train_fraction)
    if split_index == 0 or split_index == len(dates):
        raise ValueError("Not enough distinct dates for a chronological split.")

    first_test_date = dates[split_index]
    train = samples.loc[samples["prediction_date"] < first_test_date].copy()
    test = samples.loc[samples["prediction_date"] >= first_test_date].copy()
    if train.empty or test.empty:
        raise ValueError("Chronological split produced an empty partition.")
    return train, test


def calibration_summary(
    actual: np.ndarray,
    probability: np.ndarray,
    bin_count: int = 10,
) -> dict[str, Any]:
    edges = np.linspace(0.0, 1.0, bin_count + 1)
    bins: list[dict[str, float | int]] = []
    weighted_error = 0.0
    for index in range(bin_count):
        lower = edges[index]
        upper = edges[index + 1]
        in_bin = (probability >= lower) & (
            probability <= upper if index == bin_count - 1 else probability < upper
        )
        count = int(in_bin.sum())
        if count == 0:
            continue
        mean_probability = float(probability[in_bin].mean())
        observed_rate = float(actual[in_bin].mean())
        weighted_error += count / len(actual) * abs(mean_probability - observed_rate)
        bins.append(
            {
                "count": count,
                "mean_probability": round(mean_probability, 4),
                "observed_rate": round(observed_rate, 4),
            }
        )
    return {
        "expected_calibration_error": round(weighted_error, 4),
        "bins": bins,
    }


def evaluate_dataset(
    raw: pd.DataFrame,
    dataset_kind: DatasetKind,
) -> TrainingOutcome:
    if dataset_kind not in ("real", "synthetic"):
        raise ValueError("dataset_kind must be 'real' or 'synthetic'.")
    daily_records, quality = _validate_source(raw)
    samples, skipped_history = build_training_samples(daily_records)
    report: dict[str, Any] = {
        "model_version": MODEL_VERSION,
        "dataset_kind": dataset_kind,
        "status": "insufficient_data",
        "production_eligible": False,
        "feature_columns": list(FEATURE_COLUMNS),
        "source_rows": quality["input_rows"],
        "excluded_withdrawn_subjects": quality["excluded_withdrawn_subjects"],
        "excluded_invalid_rows": quality["excluded_invalid_rows"],
        "skipped_insufficient_history": skipped_history,
        "sample_count": len(samples),
        "subject_count": int(daily_records["subject_key"].nunique()),
    }
    if samples.empty:
        report["reason"] = "No rows have enough prior recorded days to build leakage-safe features."
        return TrainingOutcome(report, None)

    try:
        train, test = chronological_split(samples)
    except ValueError as error:
        report["reason"] = str(error)
        return TrainingOutcome(report, None)

    train_counts = train["step_completed"].value_counts()
    test_counts = test["step_completed"].value_counts()
    positive_test = int(test_counts.get(1, 0))
    negative_test = int(test_counts.get(0, 0))
    report.update(
        {
            "train_samples": len(train),
            "test_samples": len(test),
            "train_start": train["prediction_date"].min(),
            "train_end": train["prediction_date"].max(),
            "test_start": test["prediction_date"].min(),
            "test_end": test["prediction_date"].max(),
            "test_positive_samples": positive_test,
            "test_negative_samples": negative_test,
        }
    )

    minimums_met = (
        len(samples) >= MINIMUM_SAMPLE_COUNT
        and report["subject_count"] >= MINIMUM_SUBJECT_COUNT
        and len(test) >= MINIMUM_TEST_SAMPLE_COUNT
        and int(train_counts.get(0, 0)) > 0
        and int(train_counts.get(1, 0)) > 0
        and positive_test >= MINIMUM_TEST_CLASS_COUNT
        and negative_test >= MINIMUM_TEST_CLASS_COUNT
    )
    if not minimums_met:
        report["reason"] = (
            "Evaluation requires at least 500 samples, 20 consented subjects, "
            "100 chronological test samples, and 10 examples of each test class."
        )
        return TrainingOutcome(report, None)

    model = RandomForestClassifier(
        n_estimators=200,
        max_depth=8,
        min_samples_leaf=5,
        class_weight="balanced_subsample",
        random_state=42,
        n_jobs=-1,
    )
    model.fit(train.loc[:, list(FEATURE_COLUMNS)], train["step_completed"])
    positive_class_index = int(np.flatnonzero(model.classes_ == 1)[0])
    probability = model.predict_proba(test.loc[:, list(FEATURE_COLUMNS)])[:, positive_class_index]
    predicted = (probability >= 0.5).astype(int)
    actual = test["step_completed"].to_numpy(dtype=int)
    baseline_probability = float(train["step_completed"].mean())
    brier_score = float(brier_score_loss(actual, probability))
    baseline_brier_score = float(
        brier_score_loss(actual, np.full(len(actual), baseline_probability))
    )
    calibration = calibration_summary(actual, probability)
    calibration_acceptable = (
        calibration["expected_calibration_error"] <= MAXIMUM_CALIBRATION_ERROR
        and brier_score < baseline_brier_score
    )
    report.update(
        {
            "status": "evaluated" if calibration_acceptable else "needs_review",
            "metrics": {
                "accuracy": round(float(accuracy_score(actual, predicted)), 4),
                "precision": round(float(precision_score(actual, predicted, zero_division=0)), 4),
                "recall": round(float(recall_score(actual, predicted, zero_division=0)), 4),
                "f1": round(float(f1_score(actual, predicted, zero_division=0)), 4),
                "brier_score": round(brier_score, 4),
                "baseline_brier_score": round(baseline_brier_score, 4),
            },
            "calibration": {
                **calibration,
                "status": "acceptable" if calibration_acceptable else "needs_review",
                "maximum_expected_calibration_error": MAXIMUM_CALIBRATION_ERROR,
            },
            "production_eligible": dataset_kind == "real" and calibration_acceptable,
            "reason": (
                "Evaluation passed the initial data and calibration gates."
                if calibration_acceptable
                else "Calibration or Brier-score gate did not pass; do not enable predictions."
            ),
        }
    )
    return TrainingOutcome(report, model)
