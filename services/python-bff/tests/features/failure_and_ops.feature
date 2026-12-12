Feature: 故障状态与演示就绪
  Scenario: ml-model 不可用时 python-bff 给出错误状态
    Given ml-model 不可用
    When 调用 GET /health
    Then 响应状态为 200
    And ml_model_status 为 unreachable

  Scenario: ml-model 不可用时提交返回 502
    Given ml-model 不可用
    When 以合法特征调用 POST /api/submit
    Then 响应状态为 502 且错误码为 MODEL_UNAVAILABLE

  Scenario: ml-model 不可用时 model-info 返回 502
    Given ml-model 不可用
    When 调用 GET /api/model-info
    Then 响应状态为 502
    And 返回错误码为 MODEL_UNAVAILABLE

  Scenario: python-bff 自身健康且下游 ml-model 健康
    Given python-bff 监听 "http://localhost:8001" 且下游 ml-model 健康
    When 调用 GET /health
    Then 响应状态为 200
    And status 为 ok
    And ml_model_status 为 ok