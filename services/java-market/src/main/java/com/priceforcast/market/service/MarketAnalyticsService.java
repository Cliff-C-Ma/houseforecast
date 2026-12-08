package com.priceforcast.market.service;

import com.priceforcast.market.dto.DataRow;
import com.priceforcast.market.dto.SegmentsResponse;
import com.priceforcast.market.dto.SummaryResponse;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class MarketAnalyticsService {

    private final DatasetLoader loader;

    public MarketAnalyticsService(DatasetLoader loader) {
        this.loader = loader;
    }

    @Cacheable(value = "market-summary", key = "'v1'")
    public SummaryResponse buildSummary(boolean cacheHit) {
        List<DataRow> rows = loader.getRows();
        if (rows.isEmpty()) {
            return new SummaryResponse("empty", 0,
                    new SummaryResponse.PriceStats(0, 0, 0, 0, 0, 0),
                    Map.of(), false, Instant.now());
        }

        double[] prices = rows.stream().mapToDouble(DataRow::price).toArray();
        var priceStats = computeStats(prices);

        Map<String, Object> featureStats = new LinkedHashMap<>();
        featureStats.put("square_footage", featureStats(rows.stream().mapToDouble(DataRow::squareFootage).toArray()));
        featureStats.put("bedrooms", featureStats(rows.stream().mapToDouble(DataRow::bedrooms).toArray()));
        featureStats.put("bathrooms", featureStats(rows.stream().mapToDouble(DataRow::bathrooms).toArray()));
        featureStats.put("year_built", featureStats(rows.stream().mapToDouble(DataRow::yearBuilt).toArray()));
        featureStats.put("lot_size", featureStats(rows.stream().mapToDouble(DataRow::lotSize).toArray()));
        featureStats.put("distance_to_city_center", featureStats(rows.stream().mapToDouble(DataRow::distanceToCityCenter).toArray()));
        featureStats.put("school_rating", featureStats(rows.stream().mapToDouble(DataRow::schoolRating).toArray()));

        return new SummaryResponse("HousePriceDataset.csv", rows.size(), priceStats, featureStats, cacheHit, Instant.now());
    }

    @Cacheable(value = "market-segments", key = "#dimensions + ':' + #minCount")
    public SegmentsResponse buildSegments(List<String> dimensions, int minCount, boolean cacheHit) {
        List<DataRow> rows = loader.getRows();
        double median = medianOf(rows.stream().mapToDouble(DataRow::price).toArray());

        Map<List<Object>, List<DataRow>> grouped = new LinkedHashMap<>();
        for (DataRow row : rows) {
            List<Object> key = new ArrayList<>();
            for (String dim : dimensions) {
                key.add(extractDimension(dim, row, median));
            }
            grouped.computeIfAbsent(key, k -> new ArrayList<>()).add(row);
        }

        List<SegmentsResponse.SegmentGroup> groups = grouped.entrySet().stream()
                .filter(e -> e.getValue().size() >= minCount)
                .map(e -> {
                    Map<String, Object> dimMap = new LinkedHashMap<>();
                    for (int i = 0; i < dimensions.size(); i++) {
                        dimMap.put(dimensions.get(i), e.getKey().get(i));
                    }
                    double[] prices = e.getValue().stream().mapToDouble(DataRow::price).toArray();
                    var s = computeStats(prices);
                    return new SegmentsResponse.SegmentGroup(
                            dimMap, s.count(), s.mean(), s.median(), s.std()
                    );
                })
                .sorted(Comparator.comparingInt(g -> -g.count()))
                .collect(Collectors.toList());

        return new SegmentsResponse(dimensions, groups, cacheHit, Instant.now());
    }

    private Object extractDimension(String dim, DataRow row, double median) {
        return switch (dim) {
            case "bedrooms" -> row.bedrooms();
            case "bathrooms" -> row.bathrooms();
            case "year_built" -> yearBucket(row.yearBuilt());
            case "price_segment" -> row.price() < median ? "low" : "high";
            default -> throw new IllegalArgumentException("unknown dimension: " + dim);
        };
    }

    private String yearBucket(int year) {
        if (year < 1990) return "pre-1990";
        if (year < 2000) return "1990-1999";
        if (year < 2010) return "2000-2009";
        if (year < 2020) return "2010-2019";
        return "2020+";
    }

    private SummaryResponse.PriceStats computeStats(double[] values) {
        Arrays.sort(values);
        int n = values.length;
        double mean = Arrays.stream(values).average().orElse(0);
        double median = n == 0 ? 0 : (n % 2 == 0 ? (values[n / 2 - 1] + values[n / 2]) / 2.0 : values[n / 2]);
        double sumSq = Arrays.stream(values).map(v -> (v - mean) * (v - mean)).sum();
        double std = n > 1 ? Math.sqrt(sumSq / (n - 1)) : 0;
        return new SummaryResponse.PriceStats(n, mean, median, std, n > 0 ? values[0] : 0, n > 0 ? values[n - 1] : 0);
    }

    static double medianOf(double[] values) {
        if (values.length == 0) return 0;
        double[] copy = values.clone();
        Arrays.sort(copy);
        int n = copy.length;
        return n % 2 == 0 ? (copy[n / 2 - 1] + copy[n / 2]) / 2.0 : copy[n / 2];
    }

    private Map<String, Object> featureStats(double[] values) {
        Arrays.sort(values);
        int n = values.length;
        double mean = Arrays.stream(values).average().orElse(0);
        double median = n == 0 ? 0 : (n % 2 == 0 ? (values[n / 2 - 1] + values[n / 2]) / 2.0 : values[n / 2]);
        double sumSq = Arrays.stream(values).map(v -> (v - mean) * (v - mean)).sum();
        double std = n > 1 ? Math.sqrt(sumSq / (n - 1)) : 0;

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("mean", mean);
        result.put("median", median);
        result.put("std", std);
        result.put("min", n > 0 ? values[0] : 0);
        result.put("max", n > 0 ? values[n - 1] : 0);

        Set<Double> distinct = new LinkedHashSet<>();
        for (double v : values) distinct.add(v);
        if (distinct.size() <= 10) {
            result.put("distinct_values", distinct);
        }
        return result;
    }
}