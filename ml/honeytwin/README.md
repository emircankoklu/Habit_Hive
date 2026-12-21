# HoneyTwin model evaluation

This directory contains an offline, step-goal Random Forest training/evaluation pipeline. It does not expose a model endpoint or enable production predictions.

## Dataset contract

Place an approved CSV under `data/real/` or a separate synthetic test dataset under `data/synthetic/`. The command's required `--dataset-kind` selects a separate input and artifact directory. Do not mix the two.

The CSV must contain exactly these columns:

```text
subject_key,date,steps,water,meals,step_goal,water_goal,consent_to_ml
```

`subject_key` must be a 64-character, lowercase or uppercase hexadecimal pseudonym created with a keyed HMAC outside the model service. Never include a Firebase UID, name, email, or other identifier. Each row represents one recorded local calendar day. Rows without explicit ML consent are excluded for that subject; duplicate subject/day rows, unexpected columns, and malformed dates are rejected. Invalid numeric rows are excluded and counted in the report, never imputed as zero.

Current HabitHive records do not include exercise history or historical configurable goals. Therefore this model version does not invent an `exercise_days_7d` input; its features use only the available step, water, meal and calendar history. The fixed current goals do not establish that predictions for changed goals are valid.

## Leakage-safe labels and features

Each label indicates whether the target day's recorded steps met that day's `step_goal`. Rolling averages, current streak, and previous completion rate use only the preceding seven calendar days. A training sample is skipped unless at least five of those days were recorded. The target day's step count is never used as a feature. `subject_key` and date are used for grouping/time splitting but are excluded from model features.

Train/test separation is chronological over distinct target dates, with an 80/20 date split. The evaluation gate requires at least 500 samples, 20 consented subjects, 100 test samples, and at least 10 positive and 10 negative test labels. Smaller or single-class datasets produce an insufficient-data report and no model.

The report includes Accuracy, Precision, Recall, F1, Brier Score, a training-prevalence Brier baseline, and expected calibration error with reliability bins. Calibration or baseline failures mark the candidate `needs_review`. Even a passing real-data candidate is not deployed or automatically enabled; deployment requires a later review and serving stage.

## Run

From this directory, place the reviewed dataset under the matching `data/` subdirectory and run:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m honeytwin_ml.train --dataset-kind real --input approved-cohort.csv
python -m unittest discover -s tests -v
```

Artifacts are written to `artifacts/<dataset-kind>/` and are excluded from Git along with input data. Synthetic test fixtures never qualify for production.
