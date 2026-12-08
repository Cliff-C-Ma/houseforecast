package com.priceforcast.market.controller;

import com.priceforcast.market.dto.PredictRequest;
import com.priceforcast.market.dto.WhatIfResponse;
import com.priceforcast.market.exception.GlobalExceptionHandler;
import com.priceforcast.market.service.WhatIfService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(WhatIfController.class)
@Import(GlobalExceptionHandler.class)
class WhatIfControllerTest {

    @Autowired
    MockMvc mvc;

    @MockBean
    WhatIfService whatIfService;

    @Test
    @DisplayName("POST /api/market/what-if returns 200")
    void whatIfOk() throws Exception {
        WhatIfResponse resp = new WhatIfResponse(
                1,
                List.of(new WhatIfResponse.WhatIfItem(
                        0,
                        new PredictRequest(1800, 3, 2.0, 2000, 7000, 3.5, 7.5),
                        275000.0,
                        new WhatIfResponse.MarketBaseline(250000.0, 30),
                        25000.0,
                        List.of()
                )),
                "1.0.0",
                "req-test"
        );
        when(whatIfService.analyze(anyList())).thenReturn(resp);

        mvc.perform(post("/api/market/what-if")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                [{"square_footage":1800,"bedrooms":3,"bathrooms":2,"year_built":2000,"lot_size":7000,"distance_to_city_center":3.5,"school_rating":7.5}]
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(1));
    }

    @Test
    @DisplayName("POST what-if with bedrooms=99 (over max) returns 400")
    void whatIfBadBedrooms() throws Exception {
        mvc.perform(post("/api/market/what-if")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                [{"square_footage":1800,"bedrooms":99,"bathrooms":2,"year_built":2000,"lot_size":7000,"distance_to_city_center":3.5,"school_rating":7.5}]
                                """))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("POST what-if with empty list returns 400")
    void whatIfEmpty() throws Exception {
        mvc.perform(post("/api/market/what-if")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("[]"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("POST what-if with 51 items (over 50 limit) returns 400")
    void whatIfTooMany() throws Exception {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < 51; i++) {
            if (i > 0) sb.append(",");
            sb.append("{\"square_footage\":1800,\"bedrooms\":3,\"bathrooms\":2,\"year_built\":2000,\"lot_size\":7000,\"distance_to_city_center\":3.5,\"school_rating\":7.5}");
        }
        sb.append("]");

        mvc.perform(post("/api/market/what-if")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(sb.toString()))
                .andExpect(status().isBadRequest());
    }
}