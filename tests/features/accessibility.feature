Feature: 可访问性
  Scenario: estimator 页面提交后焦点移到结果区
    Given 打开 /estimator 且模型服务健康
    When 填完所有字段并提交
    Then 结果区域获得焦点或可通过键盘到达

  Scenario: 表单字段都有 label 关联
    Given 打开 /estimator
    Then 每个 input 字段都有对应的 label 元素
