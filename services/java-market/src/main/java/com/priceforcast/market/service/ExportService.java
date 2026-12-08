package com.priceforcast.market.service;

import com.priceforcast.market.dto.SegmentsResponse;
import com.priceforcast.market.dto.SummaryResponse;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.format.DateTimeFormatter;
import java.util.List;

@Service
public class ExportService {

    private final MarketAnalyticsService analytics;

    public ExportService(MarketAnalyticsService analytics) {
        this.analytics = analytics;
    }

    public byte[] exportSummaryCsv() {
        SummaryResponse s = analytics.buildSummary(false);
        StringBuilder sb = new StringBuilder();
        sb.append("metric,value\n");
        sb.append("row_count,").append(s.row_count()).append("\n");
        sb.append("price_mean,").append(s.price_stats().mean()).append("\n");
        sb.append("price_median,").append(s.price_stats().median()).append("\n");
        sb.append("price_std,").append(s.price_stats().std()).append("\n");
        sb.append("price_min,").append(s.price_stats().min()).append("\n");
        sb.append("price_max,").append(s.price_stats().max()).append("\n");
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    public byte[] exportSegmentsCsv(List<String> dimensions, int minCount) {
        SegmentsResponse s = analytics.buildSegments(dimensions, minCount, false);
        StringBuilder sb = new StringBuilder();
        sb.append(String.join(",", dimensions)).append(",count,mean_price,median_price,std_price\n");
        for (var g : s.groups()) {
            List<String> vals = dimensions.stream().map(d -> String.valueOf(g.dimensions().get(d))).toList();
            sb.append(String.join(",", vals)).append(",")
                    .append(g.count()).append(",")
                    .append(g.mean_price()).append(",")
                    .append(g.median_price()).append(",")
                    .append(g.std_price()).append("\n");
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    public byte[] exportSummaryPdf() throws IOException {
        SummaryResponse s = analytics.buildSummary(false);
        try (PDDocument doc = new PDDocument()) {
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(PDType1Font.HELVETICA_BOLD, 14);
                cs.newLineAtOffset(50, 780);
                cs.showText("Market Analysis Summary");
                cs.newLineAtOffset(0, -20);
                cs.setFont(PDType1Font.HELVETICA, 11);
                cs.showText("Dataset: " + s.dataset());
                cs.newLineAtOffset(0, -15);
                cs.showText("Row count: " + s.row_count());
                cs.newLineAtOffset(0, -15);
                cs.showText("Price mean: " + String.format("%.2f", s.price_stats().mean()));
                cs.newLineAtOffset(0, -15);
                cs.showText("Price median: " + String.format("%.2f", s.price_stats().median()));
                cs.newLineAtOffset(0, -15);
                cs.showText("Price std: " + String.format("%.2f", s.price_stats().std()));
                cs.endText();
            }
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            doc.save(baos);
            return baos.toByteArray();
        }
    }

    public byte[] exportSegmentsPdf(List<String> dimensions, int minCount) throws IOException {
        SegmentsResponse s = analytics.buildSegments(dimensions, minCount, false);
        try (PDDocument doc = new PDDocument()) {
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(PDType1Font.HELVETICA_BOLD, 14);
                cs.newLineAtOffset(50, 780);
                cs.showText("Segment Analysis: " + String.join(", ", dimensions));
                cs.newLineAtOffset(0, -25);
                cs.setFont(PDType1Font.HELVETICA, 10);
                for (var g : s.groups()) {
                    StringBuilder sb = new StringBuilder();
                    for (var e : g.dimensions().entrySet()) {
                        sb.append(e.getKey()).append("=").append(e.getValue()).append(" ");
                    }
                    sb.append("| n=").append(g.count())
                            .append(" | median=").append(String.format("%.0f", g.median_price()));
                    cs.showText(sb.toString());
                    cs.newLineAtOffset(0, -15);
                }
                cs.endText();
            }
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            doc.save(baos);
            return baos.toByteArray();
        }
    }
}
