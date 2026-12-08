package com.priceforcast.market.controller;

import com.priceforcast.market.client.MlModelClient;
import com.priceforcast.market.service.DatasetLoader;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(OpsController.class)
class OpsControllerTest {

    @Autowired
    MockMvc mvc;

    @MockBean
    DatasetLoader loader;

    @MockBean
    MlModelClient mlClient;

    @Test
    @DisplayName("GET /health both up → ok")
    void healthOk() throws Exception {
        when(loader.isLoaded()).thenReturn(true);
        when(loader.rowCount()).thenReturn(100);
        when(mlClient.health()).thenReturn(true);
        when(mlClient.getBaseUrl()).thenReturn("http://localhost:8000");

        mvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ok"))
                .andExpect(jsonPath("$.dataset_loaded").value(true))
                .andExpect(jsonPath("$.dataset_row_count").value(100))
                .andExpect(jsonPath("$.ml_model_status").value("ok"));
    }

    @Test
    @DisplayName("GET /health dataset up only → degraded")
    void degraded() throws Exception {
        when(loader.isLoaded()).thenReturn(true);
        when(loader.rowCount()).thenReturn(100);
        when(mlClient.health()).thenReturn(false);
        when(mlClient.getBaseUrl()).thenReturn("http://localhost:8000");

        mvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("degraded"));
    }

    @Test
    @DisplayName("GET /health both down → unavailable")
    void unavailable() throws Exception {
        when(loader.isLoaded()).thenReturn(false);
        when(loader.rowCount()).thenReturn(0);
        when(mlClient.health()).thenReturn(false);
        when(mlClient.getBaseUrl()).thenReturn("http://localhost:8000");

        mvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("unavailable"));
    }
}