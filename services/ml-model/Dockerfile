FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ML_ARTIFACTS_DIR=/app/artifacts \
    ML_CONTRACTS_DIR=/app/contracts \
    ML_MAX_BATCH_SIZE=1000

WORKDIR /app

RUN groupadd -r appuser && useradd -r -g appuser -d /app appuser

COPY services/ml-model/requirements.txt /app/requirements.txt
# 构建时可选注入镜像源（离线/内网环境用 --build-arg PIP_INDEX_URL=...）；不传则走 PyPI 官方源。
ARG PIP_INDEX_URL
RUN pip install --no-cache-dir ${PIP_INDEX_URL:+--index-url ${PIP_INDEX_URL}} -r /app/requirements.txt

COPY contracts/schemas/features.schema.json /app/contracts/schemas/features.schema.json
COPY services/ml-model/app /app/app
COPY services/ml-model/artifacts/ /app/artifacts/

RUN chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=5 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
