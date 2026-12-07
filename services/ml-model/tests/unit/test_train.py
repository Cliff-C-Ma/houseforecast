"""UT-ML-01 ~ UT-ML-06：纯进程内单元测试，不启动网络或容器。"""
import numpy as np
import pytest
from sklearn.model_selection import GroupKFold

from app import contract, data, metrics, train
from app.config import settings
from tests.conftest import F_ROW1, SERVICE_ROOT


@pytest.mark.unit
def test_UT_ML_01_load_training_csv_skips_bom_and_excludes_id_price():
    X, y, groups = data.load_training_dataset()
    assert X.shape == (50, 7), "50 行 × 7 特征"
    assert list(X.columns) == contract.FEATURE_ORDER, "BOM 必须被跳过，字段顺序必须与契约一致"
    assert "id" not in X.columns and "price" not in X.columns
    assert len(y) == 50 and len(groups) == 50
    assert float(y.mean()) == pytest.approx(264600)
    assert float(y.median()) == pytest.approx(245000)
    assert X.isna().sum().sum() == 0


@pytest.mark.unit
def test_UT_ML_02_pipeline_structure_and_coefficient_order():
    pipeline = train.build_pipeline()
    assert list(pipeline.named_steps) == ["scaler", "regressor"]
    assert pipeline.named_steps["scaler"].__class__.__name__ == "StandardScaler"
    X, y, _ = data.load_training_dataset()
    pipeline.fit(X, y)
    coef = pipeline.named_steps["regressor"].coef_
    assert len(coef) == 7
    assert isinstance(float(pipeline.named_steps["regressor"].intercept_), float)


@pytest.mark.unit
def test_UT_ML_03_training_is_reproducible():
    first = train.train_model()
    second = train.train_model()
    a = first.pipeline.named_steps["regressor"].coef_
    b = second.pipeline.named_steps["regressor"].coef_
    assert np.allclose(a, b, rtol=0, atol=0), "固定种子两次训练系数必须逐值相等"
    assert first.metrics == second.metrics, "指标也必须逐值相等"
    assert list(first.feature_order) == contract.FEATURE_ORDER


@pytest.mark.unit
def test_UT_ML_04_cross_validation_metrics_carry_evaluation_scope():
    result = train.train_model()
    m = result.metrics
    for key in ("r2", "rmse", "mae", "evaluation", "n_splits", "grouping", "segment_metrics"):
        assert key in m, f"model-info 必须标注评估口径，缺少 {key}"
    assert m["n_splits"] == 5
    assert "GroupKFold" in m["evaluation"]
    assert isinstance(m["r2"], float) and isinstance(m["rmse"], float) and isinstance(m["mae"], float)


@pytest.mark.unit
def test_UT_ML_05_template_groups_prevent_leakage():
    ids = np.arange(1, 51)
    groups = train.assign_template_groups(ids)
    assert groups[30] == groups[0], "id=31 是 id=1 的扰动副本，必须同组"
    assert groups[49] == groups[19], "id=50 是 id=20 的扰动副本，必须同组"
    X, y, groups = data.load_training_dataset()
    for train_idx, valid_idx in GroupKFold(n_splits=5).split(X, y, groups):
        assert set(groups[train_idx]).isdisjoint(set(groups[valid_idx])), "同模板不得同时进训练折与验证折"


@pytest.mark.unit
def test_UT_ML_06_segment_metrics_for_bimodal_target():
    y_true = np.array([160000.0, 180000.0, 200000.0, 350000.0, 380000.0, 410000.0])
    y_pred = y_true * 0.98
    seg = metrics.segment_metrics(y_true, y_pred)
    assert set(seg) == {"low", "high"}
    for part in seg.values():
        assert set(part) >= {"count", "r2", "rmse", "mae"}
        assert part["count"] >= 1


@pytest.mark.unit
def test_UT_ML_07_write_artifacts_are_self_consistent(tmp_path):
    import json

    import joblib

    result = train.train_model()
    written = train.write_artifacts(result, tmp_path)
    assert set(written) == {"model", "metrics", "feature_schema"}
    payload = joblib.load(written["model"])
    assert payload["feature_order"] == contract.FEATURE_ORDER
    assert payload["schema_version"] == result.schema_version
    metrics_doc = json.loads(written["metrics"].read_text(encoding="utf-8"))
    assert metrics_doc["metrics"] == result.metrics
    schema_doc = json.loads(written["feature_schema"].read_text(encoding="utf-8"))
    assert schema_doc["training_samples"] == 50
    assert schema_doc["source_contract"].endswith("features.schema.json")


@pytest.mark.unit
def test_UT_ML_08_prediction_inputs_are_10_rows_without_id_price():
    rows = data.load_prediction_inputs()
    assert len(rows) == 10
    for row in rows:
        assert list(row) == contract.FEATURE_ORDER
        assert "id" not in row and "price" not in row


@pytest.mark.unit
def test_UT_ML_09_registry_without_artifacts_fails_gracefully(tmp_path):
    from app.model import ModelNotReady, ModelRegistry

    registry = ModelRegistry(tmp_path)
    registry.load()
    assert registry.ready is False
    assert registry.health()["status"] == "unavailable"
    with pytest.raises(ModelNotReady):
        registry.predict([F_ROW1])
    with pytest.raises(RuntimeError):
        contract.contract.assert_matches(list(reversed(contract.FEATURE_ORDER)))


@pytest.mark.unit
def test_UT_ML_10_bad_training_csv_fails_loudly(tmp_path):
    import pandas as pd

    good = pd.read_csv(settings.dataset_path, encoding="utf-8-sig")
    renamed = good.rename(columns={"square_footage": "area"})
    renamed_path = tmp_path / "renamed.csv"
    renamed.to_csv(renamed_path, index=False)
    with pytest.raises(ValueError, match="列名"):
        data.load_training_dataset(renamed_path)

    with_missing = good.copy()
    with_missing.loc[0, "price"] = None
    missing_path = tmp_path / "missing.csv"
    with_missing.to_csv(missing_path, index=False)
    with pytest.raises(ValueError, match="缺失"):
        data.load_training_dataset(missing_path)


@pytest.mark.unit
def test_UT_ML_11_bad_prediction_csv_fails_loudly(tmp_path):
    import pandas as pd

    frame = pd.DataFrame(data.load_prediction_inputs()).rename(columns={"bedrooms": "rooms"})
    path = tmp_path / "bad_predict.csv"
    frame.to_csv(path, index=False)
    with pytest.raises(ValueError, match="字段"):
        data.load_prediction_inputs(path)


@pytest.mark.unit
def test_UT_ML_12_module_entrypoint_writes_artifacts(tmp_path):
    import os
    import subprocess
    import sys

    env = os.environ.copy()
    env["ML_ARTIFACTS_DIR"] = str(tmp_path)
    process = subprocess.run(
        [sys.executable, "-m", "app.train"],
        cwd=str(SERVICE_ROOT),
        env=env,
        capture_output=True,
        text=True,
    )
    assert process.returncode == 0, process.stderr
    assert "训练完成" in process.stdout
    for name in ("model.joblib", "metrics.json", "feature_schema.json"):
        assert (tmp_path / name).exists()
