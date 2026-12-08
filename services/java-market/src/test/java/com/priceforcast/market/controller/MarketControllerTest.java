package com.priceforcast.market.controller;

import com.priceforcast.market.service.MarketAnalyticsService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.cache.CacheManager;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(MarketController.class)
class MarketControllerTest {

    @Autowired
    MockMvc mvc;

    @MockBean
    MarketAnalyticsService analytics;

    @MockBean
    CacheManager cacheManager;

    @Test
    @DisplayName("GET /api/market/summary returns 200")
    void summaryOk() throws Exception {
        when(analytics.buildSummary(anyBoolean())).thenReturn(
                new com.priceforcast.market.dto.SummaryResponse(
                        "test.csv", 50,
                        new com.priceforcast.market.dto.SummaryResponse.PriceStats(50, 200000, 190000, 50000, 100000, 500000),
                        java.util.Map.of(), false, java.time.Instant.now()
                )
        );
        mvc.perform(get("/api/market/summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.row_count").value(50))
                .andExpect(jsonPath("$.price_stats.count").value(50));
    }

    @Test
    @DisplayName("GET /api/market/segments with valid dimensions returns 200")
    void segmentsOk() throws Exception {
        when(analytics.buildSegments(anyList(), anyInt(), anyBoolean())).thenReturn(
                new com.priceforcast.market.dto.SegmentsResponse(
                        java.util.List.of("bedrooms"),
                        java.util.List.of(new com.priceforcast.market.dto.SegmentsResponse.SegmentGroup(
                                java.util.Map.of("bedrooms", 3), 10, 200000.0, 190000.0, 30000.0
                        )),
                        false, java.time.Instant.now()
                )
        );
        mvc.perform(get("/api/market/segments").param("dimensions", "bedrooms"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.groups").isArray());
    }

    @Test
    @DisplayName("GET /api/market/segments with invalid dimensions returns 400")
    void segmentsBadRequest() throws Exception {
        mvc.perform(get("/api/market/segments").param("dimensions", "foobar"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("GET /api/market/segments with > 2 dimensions returns 400")
    void segmentsTooManyDims() throws Exception {
        mvc.perform(get("/api/market/segments").param("dimensions", "bedrooms,bathrooms,year_built"))
                .andExpect(status().isBadRequest());
    }
}