package com.priceforcast.market.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@ConfigurationProperties(prefix = "app")
public class AppProperties {
    private MlModel mlModel = new MlModel();
    private Dataset dataset = new Dataset();
    private Market market = new Market();

    public MlModel getMlModel() { return mlModel; }
    public Dataset getDataset() { return dataset; }
    public Market getMarket() { return market; }

    public static class MlModel {
        private String url = "http://ml-model:8000";
        private int timeoutSeconds = 5;
        public String getUrl() { return url; }
        public void setUrl(String url) { this.url = url; }
        public int getTimeoutSeconds() { return timeoutSeconds; }
        public void setTimeoutSeconds(int timeoutSeconds) { this.timeoutSeconds = timeoutSeconds; }
    }

    public static class Dataset {
        private String path = "classpath:data/HousePriceDataset.csv";
        public String getPath() { return path; }
        public void setPath(String path) { this.path = path; }
    }

    public static class Market {
        private String cacheKeyPrefix = "market";
        public String getCacheKeyPrefix() { return cacheKeyPrefix; }
        public void setCacheKeyPrefix(String cacheKeyPrefix) { this.cacheKeyPrefix = cacheKeyPrefix; }
    }
}
