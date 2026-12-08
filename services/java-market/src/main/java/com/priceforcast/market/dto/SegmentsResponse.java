package com.priceforcast.market.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public record SegmentsResponse(
        List<String> dimensions,
        List<SegmentGroup> groups,
        boolean cache_hit,
        Instant generated_at
) {
    public record SegmentGroup(
            Map<String, Object> dimensions,
            int count,
            double mean_price,
            double median_price,
            double std_price
    ) {}
}
