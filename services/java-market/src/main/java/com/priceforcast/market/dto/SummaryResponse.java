package com.priceforcast.market.dto;

import java.time.Instant;
import java.util.Map;

public record SummaryResponse(
        String dataset,
        int row_count,
        PriceStats price_stats,
        Map<String, Object> feature_stats,
        boolean cache_hit,
        Instant generated_at
) {
    public record PriceStats(int count, double mean, double median, double std, double min, double max) {}
}
