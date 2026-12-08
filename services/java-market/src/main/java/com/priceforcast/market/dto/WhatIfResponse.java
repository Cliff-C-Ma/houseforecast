package com.priceforcast.market.dto;

import java.util.List;
import java.util.Map;

public record WhatIfResponse(
        int count,
        List<WhatIfItem> results,
        String ml_model_version,
        String request_id
) {
    public record WhatIfItem(
            int index,
            PredictRequest features,
            double predicted_price,
            MarketBaseline market_baseline,
            double delta,
            List<String> warnings
    ) {}

    public record MarketBaseline(double median_price, int sample_count) {}
}
