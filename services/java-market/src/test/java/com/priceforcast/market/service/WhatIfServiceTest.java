package com.priceforcast.market.service;

import com.priceforcast.market.client.MlModelClient;
import com.priceforcast.market.dto.*;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class WhatIfServiceTest {

    private static final List<DataRow> ROWS = List.of(
            new DataRow(1, 1500, 3, 2.0, 2000, 5000, 5.0, 6.5, 150000),
            new DataRow(2, 1800, 3, 2.0, 2001, 7000, 3.5, 7.5, 250000),
            new DataRow(3, 2200, 4, 2.5, 2005, 9000, 2.0, 8.0, 350000)
    );

    @Mock
    DatasetLoader loader;

    @Mock
    MlModelClient mlClient;

    @InjectMocks
    WhatIfService service;

    @Test
    @DisplayName("calls ml-model and enriches with market baseline")
    void enrichesWithBaseline() {
        when(loader.getRows()).thenReturn(ROWS);

        PredictRequest req = new PredictRequest(1800, 3, 2.0, 2000, 7000, 3.5, 7.5);
        PredictResponse mlResp = new PredictResponse(
                1,
                List.of(Map.of("index", 0, "predicted_price", 275000.0, "warnings", List.of())),
                "1.0.0", "1.0.0", "req-1"
        );
        when(mlClient.predict(anyList())).thenReturn(mlResp);

        WhatIfResponse resp = service.analyze(List.of(req));

        assertThat(resp.count()).isEqualTo(1);
        assertThat(resp.results()).hasSize(1);
        WhatIfResponse.WhatIfItem item = resp.results().get(0);
        assertThat(item.predicted_price()).isEqualTo(275000.0);
        assertThat(item.market_baseline()).isNotNull();
        assertThat(item.market_baseline().sample_count()).isGreaterThan(0);
        assertThat(item.delta()).isNotZero();
        assertThat(resp.ml_model_version()).isEqualTo("1.0.0");
    }

    @Test
    @DisplayName("empty peer group falls back to overall median")
    void emptyPeerFallback() {
        when(loader.getRows()).thenReturn(ROWS);
        PredictRequest req = new PredictRequest(1800, 99, 2.0, 2000, 7000, 3.5, 7.5);
        PredictResponse mlResp = new PredictResponse(
                1,
                List.of(Map.of("index", 0, "predicted_price", 275000.0, "warnings", List.of())),
                "1.0.0", "1.0.0", "req-2"
        );
        when(mlClient.predict(anyList())).thenReturn(mlResp);

        WhatIfResponse resp = service.analyze(List.of(req));
        assertThat(resp.results().get(0).market_baseline().sample_count()).isZero();
        assertThat(resp.results().get(0).market_baseline().median_price()).isPositive();
    }
}