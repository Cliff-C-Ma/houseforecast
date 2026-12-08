package com.priceforcast.market.service;

import com.priceforcast.market.dto.DataRow;
import com.priceforcast.market.dto.SegmentsResponse;
import com.priceforcast.market.dto.SummaryResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MarketAnalyticsServiceTest {

    private static final List<DataRow> ROWS = List.of(
            new DataRow(1, 1500, 2, 1.0, 1995, 5000, 5.0, 6.5, 150000),
            new DataRow(2, 1800, 3, 2.0, 2000, 7000, 3.5, 7.5, 250000),
            new DataRow(3, 2200, 4, 2.5, 2005, 9000, 2.0, 8.0, 350000),
            new DataRow(4, 1400, 2, 1.0, 1990, 4500, 6.0, 5.5, 120000),
            new DataRow(5, 2000, 3, 2.0, 2010, 8000, 3.0, 9.0, 280000)
    );

    @Mock
    DatasetLoader loader;

    @InjectMocks
    MarketAnalyticsService service;

    @BeforeEach
    void setUp() {
        when(loader.getRows()).thenReturn(ROWS);
    }

    @Nested
    @DisplayName("buildSummary")
    class BuildSummary {

        @Test
        @DisplayName("returns correct row count and basic stats")
        void basicStats() {
            SummaryResponse resp = service.buildSummary(false);
            assertThat(resp.row_count()).isEqualTo(5);
            assertThat(resp.dataset()).isEqualTo("HousePriceDataset.csv");
            assertThat(resp.price_stats()).isNotNull();
            assertThat(resp.price_stats().count()).isEqualTo(5);
            assertThat(resp.price_stats().min()).isEqualTo(120000);
            assertThat(resp.price_stats().max()).isEqualTo(350000);
        }

        @Test
        @DisplayName("feature_stats contains all 7 features")
        void allFeaturesPresent() {
            SummaryResponse resp = service.buildSummary(false);
            var fs = resp.feature_stats();
            assertThat(fs).containsKeys(
                    "square_footage", "bedrooms", "bathrooms", "year_built",
                    "lot_size", "distance_to_city_center", "school_rating"
            );
        }

        @Test
        @DisplayName("empty dataset returns zero stats")
        void emptyDataset() {
            when(loader.getRows()).thenReturn(List.of());
            SummaryResponse resp = service.buildSummary(false);
            assertThat(resp.row_count()).isZero();
            assertThat(resp.price_stats().count()).isZero();
        }
    }

    @Nested
    @DisplayName("buildSegments")
    class BuildSegments {

        @Test
        @DisplayName("single dimension bedrooms groups correctly")
        void singleBedrooms() {
            SegmentsResponse resp = service.buildSegments(List.of("bedrooms"), 1, false);
            assertThat(resp.dimensions()).containsExactly("bedrooms");
            assertThat(resp.groups()).isNotEmpty();
            int total = resp.groups().stream().mapToInt(SegmentsResponse.SegmentGroup::count).sum();
            assertThat(total).isEqualTo(5);
        }

        @Test
        @DisplayName("min_count filters small groups")
        void minCountFilter() {
            SegmentsResponse resp = service.buildSegments(List.of("bedrooms"), 3, false);
            assertThat(resp.groups()).allMatch(g -> g.count() >= 3);
        }

        @Test
        @DisplayName("price_segment splits at median")
        void priceSegment() {
            SegmentsResponse resp = service.buildSegments(List.of("price_segment"), 1, false);
            assertThat(resp.groups()).hasSize(2);
            int total = resp.groups().stream().mapToInt(SegmentsResponse.SegmentGroup::count).sum();
            assertThat(total).isEqualTo(5);
        }

        @Test
        @DisplayName("year_bucket returns string ranges")
        void yearBucket() {
            SegmentsResponse resp = service.buildSegments(List.of("year_built"), 1, false);
            assertThat(resp.groups()).allMatch(g ->
                    g.dimensions().get("year_built") instanceof String
            );
        }

        @Test
        @DisplayName("unknown dimension throws")
        void unknownDimension() {
            assertThatThrownBy(() -> service.buildSegments(List.of("foobar"), 1, false))
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }
}