package com.priceforcast.market.dto;

import java.util.List;
import java.util.Map;

public record PredictResponse(
        int count,
        List<Map<String, Object>> predictions,
        String model_version,
        String schema_version,
        String request_id
) {}
