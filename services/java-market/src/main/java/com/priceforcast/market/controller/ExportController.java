package com.priceforcast.market.controller;

import com.priceforcast.market.service.ExportService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/market")
public class ExportController {

    private final ExportService export;

    public ExportController(ExportService export) {
        this.export = export;
    }

    @GetMapping("/export")
    public ResponseEntity<byte[]> export(
            @RequestParam String format,
            @RequestParam String scope,
            @RequestParam(required = false) String dimensions) throws Exception {
        byte[] data;
        String filename;
        MediaType mediaType;

        boolean isPdf = format.equalsIgnoreCase("pdf");
        List<String> dims = dimensions != null ? List.of(dimensions.split(",")) : List.of();

        if ("summary".equals(scope)) {
            if (isPdf) {
                data = export.exportSummaryPdf();
                filename = "market-summary.pdf";
            } else {
                data = export.exportSummaryCsv();
                filename = "market-summary.csv";
            }
        } else if ("segments".equals(scope)) {
            if (dims.isEmpty()) {
                throw new IllegalArgumentException("scope=segments 时 dimensions 必填");
            }
            if (isPdf) {
                data = export.exportSegmentsPdf(dims, 1);
                filename = "market-segments.pdf";
            } else {
                data = export.exportSegmentsCsv(dims, 1);
                filename = "market-segments.csv";
            }
        } else {
            throw new IllegalArgumentException("非法 scope: " + scope);
        }

        mediaType = isPdf ? MediaType.APPLICATION_PDF : MediaType.parseMediaType("text/csv");
        return ResponseEntity.ok()
                .contentType(mediaType)
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .body(data);
    }
}
