Feature: 房产价值估算器业务流
  Background:
    Given python-bff 监听 "http://localhost:8001" 且下游 ml-model 健康

  Scenario: 全字段表单提交后返回预测价并写入历史
    When 以特征 "1550, 3, 2, 1997, 6800, 4.1, 7.6" 调用 POST /api/submit
    Then 响应状态为 200
    And 返回 predicted_price 为非负数
    And 返回 record_id 且格式为 UUID
    And 历史记录新增一条

  Scenario Outline: 批量估算保持输入顺序并全部入库
    When 用 TestDataForPrediction.csv 的前 "<rows>" 行调用 POST /api/batch-submit
    Then 响应状态为 200
    And 返回 "<rows>" 条结果且顺序与输入一一对应
    And 每条结果都含 record_id

    Examples:
      | rows |
      | 1    |
      | 10   |

  Scenario: 客户端校验拦截非法入参
    When 以 bathrooms 为 1.7 调用 POST /api/submit
    Then 响应状态为 422 且错误信息包含字段 "bathrooms"

  Scenario: 模型不可用时返回 502
    Given ml-model 不可用
    When 以合法特征调用 POST /api/submit
    Then 响应状态为 502 且错误码为 MODEL_UNAVAILABLE

  Scenario: 并排对比按字段对齐
    Given 历史记录中已有两条估算
    When 用这两条的 record_id 调用 POST /api/compare
    Then 响应状态为 200
    And 返回 2 行对比结果且 feature_order 与契约一致

  Scenario: 健康检查同时反映下游 ml-model 状态
    When 调用 GET /health
    Then ml_model_status 为 ok

  Scenario: model-info 透传下游 ml-model 的系数与指标
    When 调用 GET /api/model-info
    Then 响应状态为 200
    And coefficients 含 7 项且每项有 name 和 original_scale_value
    And metrics 含 r2、rmse、mae
    And model_type 为 Ridge