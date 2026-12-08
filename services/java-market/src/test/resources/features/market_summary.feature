Feature: 房产市场分析汇总统计
  Background:
    Given java-market 启动并加载了 HousePriceDataset.csv（50 行）

  Scenario: GET /api/market/summary 返回全局聚合基准
    When 调用 GET /api/market/summary
    Then 响应状态为 200
    And row_count 为 50
    And price_stats 含 count / mean / median / std / min / max
    And feature_stats 含 7 个特征
    And cache_hit 为 false

  Scenario: 二次调用命中 Caffeine 缓存
    When 调用两次 GET /api/market/summary
    Then 第二次的 cache_hit 为 true

  Scenario: refresh=true 强制刷新缓存
    When 先调用 GET /api/market/summary
    And 再调用 GET /api/market/summary?refresh=true
    Then 第二次的 cache_hit 为 false
