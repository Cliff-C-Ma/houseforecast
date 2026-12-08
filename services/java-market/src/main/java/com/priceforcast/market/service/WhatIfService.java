package com.priceforcast.market.service;

import com.priceforcast.market.client.MlModelClient;
import com.priceforcast.market.dto.DataRow;
import com.priceforcast.market.dto.PredictRequest;
import com.priceforcast.market.dto.PredictResponse;
import com.priceforcast.market.dto.WhatIfResponse;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.stream.Collectors;

@Service
public class WhatIfService {

    private final DatasetLoader loader;
    private final MlModelClient mlClient;

    public WhatIfService(DatasetLoader loader, MlModelClient mlClient) {
        this.loader = loader;
        this.mlClient = mlClient;
    }

    public WhatIfResponse analyze(List<PredictRequest> requests) {
        PredictResponse mlResp = mlClient.predict(requests);
        List<WhatIfResponse.WhatIfItem> items = new ArrayList<>();

        for (int i = 0; i < requests.size(); i++) {
            PredictRequest req = requests.get(i);
            double predictedPrice = (double) mlResp.predictions().get(i).get("predicted_price");
            @SuppressWarnings("unchecked")
            List<String> warnings = (List<String>) mlResp.predictions().get(i).getOrDefault("warnings", new ArrayList<>());

            var baseline = findMarketBaseline(req);
            double delta = predictedPrice - baseline.median_price();

            items.add(new WhatIfResponse.WhatIfItem(
                    i, req, predictedPrice, baseline, delta, warnings
            ));
        }

        return new WhatIfResponse(items.size(), items, mlResp.model_version(), mlResp.request_id());
    }

    private WhatIfResponse.MarketBaseline findMarketBaseline(PredictRequest req) {
        List<DataRow> peers = loader.getRows().stream()
                .filter(r -> r.bedrooms() == req.bedrooms()
                        && Math.abs(r.bathrooms() - req.bathrooms()) < 0.6)
                .collect(Collectors.toList());

        if (peers.isEmpty()) {
            double overall = MarketAnalyticsService.medianOf(loader.getRows().stream().mapToDouble(DataRow::price).toArray());
            return new WhatIfResponse.MarketBaseline(overall, 0);
        }

        double median = MarketAnalyticsService.medianOf(peers.stream().mapToDouble(DataRow::price).toArray());
        return new WhatIfResponse.MarketBaseline(median, peers.size());
    }
}