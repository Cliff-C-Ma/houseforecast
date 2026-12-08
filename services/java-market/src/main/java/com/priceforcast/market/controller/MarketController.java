package com.priceforcast.market.controller;

import com.priceforcast.market.dto.SegmentsResponse;
import com.priceforcast.market.dto.SummaryResponse;
import com.priceforcast.market.service.MarketAnalyticsService;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@RestController
@RequestMapping("/api/market")
@EnableCaching
public class MarketController {

    private static final Set<String> VALID_DIMENSIONS = Set.of(
            "bedrooms", "bathrooms", "year_built", "price_segment"
    );

    private final MarketAnalyticsService analytics;
    private final CacheManager cacheManager;

    public MarketController(MarketAnalyticsService analytics, CacheManager cacheManager) {
        this.analytics = analytics;
        this.cacheManager = cacheManager;
    }

    @GetMapping("/summary")
    public ResponseEntity<SummaryResponse> summary(
            @RequestParam(defaultValue = "false") boolean refresh) {
        boolean cacheHit = false;
        Cache cache = cacheManager.getCache("market-summary");
        if (refresh && cache != null) {
            cache.clear();
        } else if (cache != null && cache.get("v1") != null) {
            cacheHit = true;
        }

        SummaryResponse resp = analytics.buildSummary(false);
        resp = new SummaryResponse(
                resp.dataset(), resp.row_count(), resp.price_stats(),
                resp.feature_stats(), cacheHit, resp.generated_at()
        );
        return ResponseEntity.ok(resp);
    }

    @GetMapping("/segments")
    public ResponseEntity<SegmentsResponse> segments(
            @RequestParam String dimensions,
            @RequestParam(defaultValue = "1") int min_count,
            @RequestParam(defaultValue = "false") boolean refresh) {
        List<String> dims = Arrays.asList(dimensions.split(","));
        if (dims.size() > 2) {
            throw new IllegalArgumentException("dimensions 最多 2 个，实际 " + dims.size());
        }
        Set<String> unknown = new HashSet<>(dims);
        unknown.removeAll(VALID_DIMENSIONS);
        if (!unknown.isEmpty()) {
            throw new IllegalArgumentException("非法维度: " + unknown);
        }

        boolean cacheHit = false;
        Cache cache = cacheManager.getCache("market-segments");
        String cacheKey = dims + ":" + min_count;
        if (refresh && cache != null) {
            cache.clear();
        } else if (cache != null && cache.get(cacheKey) != null) {
            cacheHit = true;
        }

        SegmentsResponse resp = analytics.buildSegments(dims, min_count, false);
        resp = new SegmentsResponse(
                resp.dimensions(), resp.groups(), cacheHit, resp.generated_at()
        );
        return ResponseEntity.ok(resp);
    }
}
