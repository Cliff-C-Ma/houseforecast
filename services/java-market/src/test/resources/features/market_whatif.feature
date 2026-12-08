Feature: what-if 预测工具
  Background:
    Given java-market 启动并加载了数据集
    And 下游 ml-model 健康（WireMock 模拟）

  Scenario: POST /api/market/what-if 返回预测价 + 市场基准
    When 以特征 "1800, 3, 2, 2000, 7500, 3.0, 8.0" 调用 POST /api/market/what-if
    Then 响应状态为 200
    And count 为 1
    And results[0] 含 predicted_price 与 market_baseline

  Scenario: ml-model 不可用时 what-if 返回 502
    Given ml-model 不可用
    When 提交合法 what-if 请求
    Then 响应状态为 502 且错误码为 ML_MODEL_UNAVAILABLE
