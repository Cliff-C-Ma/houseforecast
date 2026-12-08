package com.priceforcast.market.client;

import com.priceforcast.market.config.AppProperties;
import com.priceforcast.market.dto.PredictRequest;
import com.priceforcast.market.dto.PredictResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.*;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;

import java.util.List;
import java.util.UUID;

@Component
public class MlModelClient {

    private static final Logger log = LoggerFactory.getLogger(MlModelClient.class);
    private final AppProperties props;
    private final RestTemplate restTemplate;

    public MlModelClient(AppProperties props) {
        this.props = props;
        this.restTemplate = new RestTemplate();
    }

    public PredictResponse predict(List<PredictRequest> features) throws MlModelUnavailableException, MlModelTimeoutException {
        String requestId = UUID.randomUUID().toString();
        String url = props.getMlModel().getUrl() + "/predict";

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Request-ID", requestId);

        Object body = features.size() == 1 ? features.get(0) : features;
        HttpEntity<Object> entity = new HttpEntity<>(body, headers);

        try {
            ResponseEntity<PredictResponse> resp = restTemplate.exchange(
                    url, HttpMethod.POST, entity, PredictResponse.class);
            return resp.getBody();
        } catch (HttpServerErrorException e) {
            throw new MlModelUnavailableException("ml-model returned " + e.getStatusCode() + ": " + e.getResponseBodyAsString());
        } catch (ResourceAccessException e) {
            String msg = e.getMessage() == null ? "ml-model error" : e.getMessage().toLowerCase();
            if (msg.contains("timeout") || msg.contains("connect")) {
                throw new MlModelTimeoutException("ml-model timeout: " + e.getMessage());
            }
            throw new MlModelUnavailableException("ml-model unavailable: " + e.getMessage());
        } catch (Exception e) {
            throw new MlModelUnavailableException("ml-model error: " + e.getMessage());
        }
    }

    public boolean health() {
        try {
            ResponseEntity<String> resp = restTemplate.getForEntity(
                    props.getMlModel().getUrl() + "/health", String.class);
            return resp.getStatusCode().is2xxSuccessful();
        } catch (Exception e) {
            log.debug("ml-model health check failed: {}", e.getMessage());
            return false;
        }
    }

    public String getBaseUrl() {
        return props.getMlModel().getUrl();
    }

    public static class MlModelUnavailableException extends RuntimeException {
        public MlModelUnavailableException(String msg) { super(msg); }
    }
    public static class MlModelTimeoutException extends RuntimeException {
        public MlModelTimeoutException(String msg) { super(msg); }
    }
}
