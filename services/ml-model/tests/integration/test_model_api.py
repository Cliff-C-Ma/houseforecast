"""IT-ML-01 ~ IT-ML-04：真实模型产物 + TestClient；容器相关为静态检查 + 可选真实构建。"""
import json
import os
import subprocess

import joblib
import pytest

from app import contract
from tests.conftest import ARTIFACTS_DIR, DOCS_DIR, F_FIELDS, SERVICE_ROOT, read_csv_dicts, typed


@pytest.mark.integration
def test_IT_ML_01_training_rows_round_trip_with_loose_tolerance(client):
    """训练行有真实 price；此处是数量级合理性断言，不是精度断言。"""
    rows = read_csv_dicts(DOCS_DIR / "HousePriceDataset.csv")
    picked = [rows[i - 1] for i in (1, 7, 13, 28, 50)]
    payload = [{key: typed(row)[key] for key in F_FIELDS} for row in picked]
    response = client.post("/predict", json=payload)
    assert response.status_code == 200, response.text
    for row, item in zip(picked, response.json()["predictions"]):
        actual = float(row["price"])
        predicted = item["predicted_price"]
        assert abs(predicted - actual) / actual <= 0.20, (row["id"], predicted, actual)


@pytest.mark.integration
def test_IT_ML_02_artifacts_are_version_consistent(client):
    model = joblib.load(ARTIFACTS_DIR / "model.joblib")
    metrics_doc = json.loads((ARTIFACTS_DIR / "metrics.json").read_text(encoding="utf-8"))
    schema_doc = json.loads((ARTIFACTS_DIR / "feature_schema.json").read_text(encoding="utf-8"))
    info = client.get("/model-info").json()
    health = client.get("/health").json()

    assert model["model_version"] == schema_doc["model_version"] == info["model_version"] == health["model_version"]
    assert model["schema_version"] == schema_doc["schema_version"] == info["schema_version"] == health["schema_version"]
    assert schema_doc["feature_order"] == contract.FEATURE_ORDER
    assert [c["name"] for c in info["coefficients"]] == schema_doc["feature_order"]
    assert metrics_doc["training_samples"] == info["training_samples"] == 50
    assert metrics_doc["metrics"]["r2"] == pytest.approx(info["metrics"]["r2"])


@pytest.mark.integration
def test_IT_ML_03_dockerfile_is_non_root_and_exposes_only_8000():
    text = (SERVICE_ROOT / "Dockerfile").read_text(encoding="utf-8")
    assert "FROM python:3.13-slim" in text
    assert "USER" in text and "useradd" in text, "必须以非 root 用户运行"
    assert "EXPOSE 8000" in text
    assert "HEALTHCHECK" in text
    assert "COPY" in text and "artifacts/" in text, "模型产物必须打进镜像"


@pytest.mark.integration
def test_IT_ML_04_cold_start_needs_no_external_mount():
    text = (SERVICE_ROOT / "Dockerfile").read_text(encoding="utf-8")
    assert "COPY" in text and "artifacts/" in text
    assert "docs/" not in text, "容器内不应依赖宿主机 docs 目录"
    assert "VOLUME" not in text, "模型产物随镜像固化，不靠挂载"


@pytest.mark.integration
@pytest.mark.skipif(os.environ.get("RUN_CONTAINER_TESTS") != "1", reason="真实容器构建由 scripts/verify-container.sh 触发")
def test_IT_ML_03b_real_container_build_and_health():
    image = "priceforcast/ml-model:test"
    build_cmd = ["docker", "build"]
    if os.environ.get("PIP_INDEX_URL"):
        build_cmd += ["--build-arg", f"PIP_INDEX_URL={os.environ['PIP_INDEX_URL']}"]
    build_cmd += ["-f", str(SERVICE_ROOT / "Dockerfile"), "-t", image, str(SERVICE_ROOT.parents[1])]
    subprocess.run(build_cmd, check=True, capture_output=True, text=True)
    result = subprocess.run(
        ["docker", "run", "--rm", "-d", "-p", "18000:8000", image],
        check=True,
        capture_output=True,
        text=True,
    )
    container_id = result.stdout.strip()
    try:
        import time

        import httpx

        for _ in range(60):
            try:
                if httpx.get("http://localhost:18000/health", timeout=1).status_code == 200:
                    break
            except Exception:
                pass
            time.sleep(1)
        else:
            pytest.fail("容器启动后 /health 未就绪")
        assert httpx.post("http://localhost:18000/predict", json={
            "square_footage": 1550, "bedrooms": 3, "bathrooms": 2,
            "year_built": 1997, "lot_size": 6800,
            "distance_to_city_center": 4.1, "school_rating": 7.6,
        }).status_code == 200
    finally:
        subprocess.run(["docker", "rm", "-f", container_id], capture_output=True)
