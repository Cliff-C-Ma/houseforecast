package com.priceforcast.market.controller;

import com.priceforcast.market.client.MlModelClient;
import com.priceforcast.market.dto.MarketHealthResponse;
import com.priceforcast.market.service.DatasetLoader;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class OpsController {

    private final DatasetLoader loader;
    private final MlModelClient mlClient;

    public OpsController(DatasetLoader loader, MlModelClient mlClient) {
        this.loader = loader;
        this.mlClient = mlClient;
    }

    @GetMapping("/health")
    public ResponseEntity<MarketHealthResponse> health() {
        boolean datasetOk = loader.isLoaded();
        boolean mlOk = mlClient.health();
        String status;
        if (datasetOk && mlOk) status = "ok";
        else if (!datasetOk && !mlOk) status = "unavailable";
        else status = "degraded";

        var body = new MarketHealthResponse(
                status,
                datasetOk,
                loader.rowCount(),
                mlOk ? "ok" : "unreachable",
                mlClient.getBaseUrl()
        );
        return ResponseEntity.ok(body);
    }
}
