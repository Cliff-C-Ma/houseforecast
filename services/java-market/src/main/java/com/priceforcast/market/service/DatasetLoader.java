package com.priceforcast.market.service;

import com.priceforcast.market.config.AppProperties;
import com.priceforcast.market.dto.DataRow;
import jakarta.annotation.PostConstruct;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

@Service
public class DatasetLoader {

    private static final Logger log = LoggerFactory.getLogger(DatasetLoader.class);
    private final AppProperties props;
    private final ResourceLoader resourceLoader;

    private List<DataRow> rows = Collections.emptyList();
    private boolean loaded = false;

    public DatasetLoader(AppProperties props, ResourceLoader resourceLoader) {
        this.props = props;
        this.resourceLoader = resourceLoader;
    }

    @PostConstruct
    public synchronized void load() {
        try {
            Resource resource = resourceLoader.getResource(props.getDataset().getPath());
            try (InputStream is = resource.getInputStream();
                 CSVParser parser = CSVFormat.DEFAULT.builder()
                         .setHeader()
                         .setSkipHeaderRecord(true)
                         .build()
                         .parse(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                List<DataRow> list = new ArrayList<>();
                for (CSVRecord record : parser) {
                    list.add(new DataRow(
                            Integer.parseInt(record.get("id").trim()),
                            Integer.parseInt(record.get("square_footage").trim()),
                            Integer.parseInt(record.get("bedrooms").trim()),
                            Double.parseDouble(record.get("bathrooms").trim()),
                            Integer.parseInt(record.get("year_built").trim()),
                            Integer.parseInt(record.get("lot_size").trim()),
                            Double.parseDouble(record.get("distance_to_city_center").trim()),
                            Double.parseDouble(record.get("school_rating").trim()),
                            Double.parseDouble(record.get("price").trim())
                    ));
                }
                this.rows = Collections.unmodifiableList(list);
                this.loaded = true;
                log.info("Loaded {} rows from {}", rows.size(), props.getDataset().getPath());
            }
        } catch (Exception e) {
            log.error("Failed to load dataset: {}", e.getMessage());
            this.loaded = false;
            this.rows = Collections.emptyList();
        }
    }

    public List<DataRow> getRows() { return rows; }
    public boolean isLoaded() { return loaded; }
    public int rowCount() { return rows.size(); }
}