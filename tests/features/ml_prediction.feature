Feature: 模型服务预测契约
  Background:
    Given 模型服务健康且已加载模型产物

  Scenario: 用测试集第一行做单条预测
    When 以特征 "1550, 3, 2, 1997, 6800, 4.1, 7.6" 调用 POST /predict
    Then 响应状态为 200
    And 返回 1 条预测且 predicted_price 为非负数
    And 响应中不含字段 "id" 与 "price"

  Scenario Outline: 批量预测保持输入顺序
    When 用 TestDataForPrediction.csv 的前 "<rows>" 行调用 POST /predict
    Then 返回 "<rows>" 条预测且索引与输入顺序一一对应
    Examples:
      | rows |
      | 1    |
      | 10   |

  Scenario: 边界外推放行并给出告警
    When 以 "2300, 4, 3, 2013, 10300, 8.0, 9.2" 调用 POST /predict
    Then 响应状态为 200
    And 响应包含说明超出训练范围的 warning

  Scenario Outline: 非法入参被拒绝并定位字段
    When 提交 "<case>" 的请求
    Then 响应状态为 422 且错误信息包含字段 "<field>"
    Examples:
      | case                  | field            |
      | 缺少 square_footage   | square_footage   |
      | bedrooms 为 three     | bedrooms         |
      | bathrooms 为 1.7      | bathrooms        |
      | lot_size 为 -1        | lot_size         |

  Scenario: 模型系数与性能指标可查
    When 调用 GET /model-info
    Then coefficients 含 7 项且顺序与 feature_schema 一致
    And metrics 含 r2、rmse、mae 与评估口径
    And 训练样本数为 50
