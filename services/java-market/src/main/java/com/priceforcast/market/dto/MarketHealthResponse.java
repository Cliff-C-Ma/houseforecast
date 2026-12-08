package com.priceforcast.market.dto;

public record MarketHealthResponse(
        String status,
        boolean dataset_loaded,
        int dataset_row_count,
        String ml_model_status,
        String ml_model_url
) {}
