Feature: 房产市场细分统计
  Background:
    Given java-market 启动并加载了 HousePriceDataset.csv

  Scenario: 按 bedrooms 单维度分组
    When 调用 GET /api/market/segments?dimensions=bedrooms
    Then 响应状态为 200
    And groups 每组含 dimensions / count / mean_price / median_price
    And 所有组的 count 之和为 50

  Scenario: 按 bedrooms + year_built 双维度分组
    When 调用 GET /api/market/segments?dimensions=bedrooms,year_built
    Then 响应状态为 200
    And dimensions 数组长度为 2

  Scenario: 非法 dimensions 返回 400
    When 调用 GET /api/market/segments?dimensions=foo
    Then 响应状态为 400

  Scenario: price_segment 自动派生（median 分低/高）
    When 调用 GET /api/market/segments?dimensions=price_segment
    Then 响应状态为 200
    And groups 恰好为 2 组（low / high）
    And 两组 count 之和为 50
