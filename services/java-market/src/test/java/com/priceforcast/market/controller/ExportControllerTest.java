package com.priceforcast.market.controller;

import com.priceforcast.market.service.ExportService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(ExportController.class)
class ExportControllerTest {

    @Autowired
    MockMvc mvc;

    @MockBean
    ExportService exportService;

    @Test
    @DisplayName("GET /api/market/export?scope=summary&format=csv returns 200")
    void summaryCsv() throws Exception {
        when(exportService.exportSummaryCsv()).thenReturn("id,price\n1,100000".getBytes());
        mvc.perform(get("/api/market/export").param("scope", "summary").param("format", "csv"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("GET export scope=summary format=pdf returns 200")
    void summaryPdf() throws Exception {
        when(exportService.exportSummaryPdf()).thenReturn(new byte[0]);
        mvc.perform(get("/api/market/export").param("scope", "summary").param("format", "pdf"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("GET export with invalid scope returns 400")
    void badScope() throws Exception {
        mvc.perform(get("/api/market/export").param("scope", "bogus").param("format", "csv"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("GET export segments without dimensions returns 400")
    void segmentsNoDims() throws Exception {
        mvc.perform(get("/api/market/export").param("scope", "segments").param("format", "csv"))
                .andExpect(status().isBadRequest());
    }
}