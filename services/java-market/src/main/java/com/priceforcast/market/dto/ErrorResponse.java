package com.priceforcast.market.dto;

import java.util.List;

public record ErrorResponse(Error error) {
    public record Error(String code, String message, List<ErrorDetail> details, String request_id) {}
    public record ErrorDetail(String field, String message) {}
}
