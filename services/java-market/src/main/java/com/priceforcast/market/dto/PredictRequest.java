package com.priceforcast.market.dto;

import jakarta.validation.constraints.*;

public record PredictRequest(
        @NotNull @Min(1) @Max(100000) int square_footage,
        @NotNull @Min(1) @Max(20) int bedrooms,
        @NotNull @DecimalMin("0.5") @DecimalMax("20.0") double bathrooms,
        @NotNull @Min(1800) @Max(2100) int year_built,
        @NotNull @Min(1) @Max(1000000) int lot_size,
        @NotNull @DecimalMin("0") @DecimalMax("1000") double distance_to_city_center,
        @NotNull @DecimalMin("0") @DecimalMax("10.0") double school_rating
) {}
