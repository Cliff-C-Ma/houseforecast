Feature: 房产市场分析业务流
  Scenario: 聚合统计与数据集基准一致
    Given java-market 已加载 HousePriceDataset.csv
    When 调用 GET /api/market/summary
    Then 响应状态为 200
    And samples 为 50
    And avg_price 为 264600
    And median_price 为 245000

  Scenario: 筛选联动且提示样本量
    Given java-market 健康且数据集已加载
    When 调用 GET /api/market/segments?bedrooms=3
    Then 响应状态为 200
    And segments 中 bedrooms=3 的 count 与总数一致

  Scenario: what-if 分析反映特征扰动
    Given java-market 健康且模型可用
    When 以 "1550, 3, 2, 1997, 6800, 4.1, 7.6" 为基线调用 POST /api/market/whatif
    And delta square_footage 增加 100
    Then 返回 predicted_price 与基线不同
    And 返回 delta_price 数值

  Scenario: 外推输入显示告警而非报错
    Given java-market 健康且模型可用
    When 以 "2300, 4, 3, 2013, 10300, 8.0, 9.2" 调用 POST /api/market/whatif
    Then 响应状态为 200
    And warnings 包含外推提示

  Scenario: 导出与当前筛选结果一致
    Given java-market 健康且数据集已加载
    When 调用 GET /api/market/export?format=csv
    Then 响应状态为 200
    And Content-Type 为 text/csv
