package com.priceforcast.market;

import com.priceforcast.market.client.MlModelClient;
import com.priceforcast.market.dto.PredictRequest;
import com.priceforcast.market.dto.PredictResponse;
import io.cucumber.spring.CucumberContextConfiguration;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.when;

@CucumberContextConfiguration
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
public class CucumberSpringConfig {

    @MockBean
    MlModelClient mlModelClient;

    public void setupMlHealthy() {
        when(mlModelClient.predict(anyList())).thenAnswer(inv -> {
            List<PredictRequest> reqs = inv.getArgument(0);
            List<Map<String, Object>> preds = new ArrayList<>();
            for (int i = 0; i < reqs.size(); i++) {
                Map<String, Object> p = new HashMap<>();
                p.put("predicted_price", 350000.0);
                p.put("warnings", List.of());
                preds.add(p);
            }
            return new PredictResponse(reqs.size(), preds, "test-model", "v1", UUID.randomUUID().toString());
        });
        when(mlModelClient.health()).thenReturn(true);
    }

    public void setupMlDown() {
        when(mlModelClient.predict(anyList())).thenThrow(new MlModelClient.MlModelUnavailableException("ml-model unavailable"));
        when(mlModelClient.health()).thenReturn(false);
    }
}
