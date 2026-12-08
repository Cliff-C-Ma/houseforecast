package com.priceforcast.market.dto;

public record DataRow(
        int id,
        double squareFootage,
        int bedrooms,
        double bathrooms,
        int yearBuilt,
        int lotSize,
        double distanceToCityCenter,
        double schoolRating,
        double price
) {
    public static final int[] FEATURE_ORDER = {0, 1, 2, 3, 4, 5, 6};
}
