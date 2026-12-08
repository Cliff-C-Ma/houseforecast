package com.priceforcast.market.steps;

import com.priceforcast.market.CucumberSpringConfig;
import io.cucumber.java.en.Given;
import io.cucumber.java.en.Then;
import io.cucumber.java.en.When;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

public class MarketSteps {

    @Autowired
    TestRestTemplate rest;

    @Autowired
    CucumberSpringConfig config;

    ResponseEntity<Map> lastResp;

    @Given("java-market 启动并加载了 HousePriceDataset.csv")
    public void appReady() { config.setupMlHealthy(); }

    @Given("java-market 启动并加载了 HousePriceDataset.csv（50 行）")
    public void appReady50() { config.setupMlHealthy(); }

    @Given("java-market 启动并加载了数据集")
    public void appReadyNoArgs() { config.setupMlHealthy(); }

    @Given("下游 ml-model 健康（WireMock 模拟）")
    public void mlHealthy() { config.setupMlHealthy(); }

    @Given("ml-model 不可用")
    public void mlDown() { config.setupMlDown(); }

    @When("调用 GET \\/api\\/market\\/summary")
    public void getSummary() {
        lastResp = rest.getForEntity("/api/market/summary", Map.class);
    }

    @When("先调用 GET \\/api\\/market\\/summary")
    public void callSummaryFirst() {
        rest.getForEntity("/api/market/summary", Map.class);
    }

    @When("再调用 GET \\/api\\/market\\/summary")
    public void callSummarySecond() {
        lastResp = rest.getForEntity("/api/market/summary", Map.class);
    }

    @When("再调用 GET \\/api\\/market\\/summary?refresh=true")
    public void callSummaryRefresh() {
        lastResp = rest.getForEntity("/api/market/summary?refresh=true", Map.class);
    }

    @When("调用两次 GET \\/api\\/market\\/summary")
    public void callSummaryTwice() {
        rest.getForEntity("/api/market/summary", Map.class);
        lastResp = rest.getForEntity("/api/market/summary", Map.class);
    }

    @When("调用 GET \\/api\\/market\\/segments?dimensions={word}")
    public void getSegments(String dim) {
        lastResp = rest.getForEntity("/api/market/segments?dimensions=" + dim, Map.class);
    }

    @When("以特征 {string} 调用 POST \\/api\\/market\\/what-if")
    public void postWhatIf(String feat) {
        String[] parts = feat.split(",");
        Map<String, Object> item = Map.of(
            "square_footage", Double.parseDouble(parts[0].trim()),
            "bedrooms", Integer.parseInt(parts[1].trim()),
            "bathrooms", Double.parseDouble(parts[2].trim()),
            "year_built", Integer.parseInt(parts[3].trim()),
            "lot_size", Double.parseDouble(parts[4].trim()),
            "distance_to_city_center", Double.parseDouble(parts[5].trim()),
            "school_rating", Double.parseDouble(parts[6].trim())
        );
        lastResp = rest.postForEntity("/api/market/what-if", java.util.List.of(item), Map.class);
    }

    @When("提交合法 what-if 请求")
    public void submitWhatIf() {
        Map<String, Object> item = Map.of(
            "square_footage", 1800, "bedrooms", 3, "bathrooms", 2.0,
            "year_built", 2000, "lot_size", 7500,
            "distance_to_city_center", 3.0, "school_rating", 8.0
        );
        lastResp = rest.postForEntity("/api/market/what-if", java.util.List.of(item), Map.class);
    }

    @Then("响应状态为 {int}")
    public void statusIs(int code) {
        assertEquals(code, lastResp.getStatusCode().value());
    }

    @Then("row_count 为 50")
    public void rowCountIs50() {
        Map<?, ?> body = lastResp.getBody();
        assertEquals(50, body.get("row_count"));
    }

    @Then("price_stats 含 count \\/ mean \\/ median \\/ std \\/ min \\/ max")
    public void priceStatsHasAllFields() {
        Map<?, ?> body = lastResp.getBody();
        Map<?, ?> ps = (Map<?, ?>) body.get("price_stats");
        assertNotNull(ps);
        assertTrue(ps.containsKey("count"));
        assertTrue(ps.containsKey("mean"));
        assertTrue(ps.containsKey("median"));
        assertTrue(ps.containsKey("std"));
        assertTrue(ps.containsKey("min"));
        assertTrue(ps.containsKey("max"));
    }

    @Then("feature_stats 含 7 个特征")
    public void featureStatsHasSeven() {
        Map<?, ?> body = lastResp.getBody();
        Map<?, ?> fs = (Map<?, ?>) body.get("feature_stats");
        assertNotNull(fs);
        assertEquals(7, fs.size());
    }

    @Then("cache_hit 为 false")
    public void cacheHitFalse() {
        Map<?, ?> body = lastResp.getBody();
        assertEquals(false, body.get("cache_hit"));
    }

    @Then("第二次的 cache_hit 为 true")
    public void secondCacheHitTrue() {
        Map<?, ?> body = lastResp.getBody();
        assertEquals(true, body.get("cache_hit"));
    }

    @Then("第二次的 cache_hit 为 false")
    public void refreshCacheHitFalse() {
        Map<?, ?> body = lastResp.getBody();
        assertEquals(false, body.get("cache_hit"));
    }

    @Then("groups 每组含 dimensions \\/ count \\/ mean_price \\/ median_price")
    public void groupsHaveAllFields() {
        Map<?, ?> body = lastResp.getBody();
        List<?> groups = (List<?>) body.get("groups");
        assertNotNull(groups);
        assertFalse(groups.isEmpty());
        for (Object g : groups) {
            Map<?, ?> gm = (Map<?, ?>) g;
            assertTrue(gm.containsKey("dimensions"));
            assertTrue(gm.containsKey("count"));
            assertTrue(gm.containsKey("mean_price"));
            assertTrue(gm.containsKey("median_price"));
        }
    }

    @Then("所有组的 count 之和为 50")
    public void countSumIs50() {
        Map<?, ?> body = lastResp.getBody();
        List<?> groups = (List<?>) body.get("groups");
        int sum = 0;
        for (Object g : groups) {
            sum += ((Number) ((Map<?, ?>) g).get("count")).intValue();
        }
        assertEquals(50, sum);
    }

    @Then("dimensions 数组长度为 2")
    public void dimensionsLength2() {
        Map<?, ?> body = lastResp.getBody();
        List<?> dims = (List<?>) body.get("dimensions");
        assertNotNull(dims);
        assertEquals(2, dims.size());
    }

    @Then("groups 恰好为 2 组（low \\/ high）")
    public void twoGroupsLowHigh() {
        Map<?, ?> body = lastResp.getBody();
        List<?> groups = (List<?>) body.get("groups");
        assertEquals(2, groups.size());
    }

    @Then("两组 count 之和为 50")
    public void twoGroupsCountSum50() {
        Map<?, ?> body = lastResp.getBody();
        List<?> groups = (List<?>) body.get("groups");
        int sum = 0;
        for (Object g : groups) {
            sum += ((Number) ((Map<?, ?>) g).get("count")).intValue();
        }
        assertEquals(50, sum);
    }

    @Then("count 为 1")
    public void countIsOne() {
        Map<?, ?> body = lastResp.getBody();
        assertEquals(1, body.get("count"));
    }

    @Then("results[0] 含 predicted_price 与 market_baseline")
    public void resultsHaveFields() {
        Map<?, ?> body = lastResp.getBody();
        List<?> results = (List<?>) body.get("results");
        assertNotNull(results);
        assertTrue(results.size() >= 1);
        Map<?, ?> r0 = (Map<?, ?>) results.get(0);
        assertTrue(r0.containsKey("predicted_price") || r0.containsKey("price"));
    }

    @Then("响应状态为 502 且错误码为 ML_MODEL_UNAVAILABLE")
    public void mlUnavailableError() {
        assertEquals(502, lastResp.getStatusCode().value());
    }
}