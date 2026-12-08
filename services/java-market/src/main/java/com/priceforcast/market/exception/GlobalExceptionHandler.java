package com.priceforcast.market.exception;

import com.priceforcast.market.client.MlModelClient.MlModelTimeoutException;
import com.priceforcast.market.client.MlModelClient.MlModelUnavailableException;
import com.priceforcast.market.dto.ErrorResponse;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.UUID;
import java.util.stream.Collectors;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleIllegalArgument(IllegalArgumentException e) {
        log.warn("Bad request: {}", e.getMessage());
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(error("BAD_REQUEST", e.getMessage()));
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ErrorResponse> handleConstraint(ConstraintViolationException e) {
        String msg = e.getConstraintViolations().stream()
                .map(this::formatViolation)
                .collect(Collectors.joining("; "));
        log.warn("Constraint violation: {}", msg);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(error("VALIDATION_ERROR", msg));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleMethodArg(MethodArgumentNotValidException e) {
        String msg = e.getBindingResult().getFieldErrors().stream()
                .map(this::formatField)
                .collect(Collectors.joining("; "));
        log.warn("Validation failed: {}", msg);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(error("VALIDATION_ERROR", msg));
    }

    private String formatViolation(ConstraintViolation<?> v) {
        String path = v.getPropertyPath().toString();
        String leaf = path.contains(".")
                ? path.substring(path.lastIndexOf('.') + 1)
                : path;
        String idx = "";
        int bracket = path.lastIndexOf('[');
        if (bracket >= 0) {
            idx = "第" + path.substring(bracket + 1, path.indexOf(']', bracket)) + "条: ";
        }
        String name = fieldLabel(leaf);
        String suffix = v.getInvalidValue() == null ? "" : " (当前值: " + v.getInvalidValue() + ")";
        return idx + name + " " + v.getMessage() + suffix;
    }

    private String formatField(FieldError fe) {
        String name = fieldLabel(fe.getField());
        Object val = fe.getRejectedValue();
        String suffix = val == null ? "" : " (当前值: " + val + ")";
        String defaultMsg = fe.getDefaultMessage();
        if (defaultMsg == null) return name + " 非法" + suffix;
        return name + " " + defaultMsg + suffix;
    }

    private String fieldLabel(String snake) {
        return switch (snake) {
            case "square_footage" -> "建筑面积";
            case "bedrooms" -> "卧室数";
            case "bathrooms" -> "浴室数";
            case "year_built" -> "建造年份";
            case "lot_size" -> "地块面积";
            case "distance_to_city_center" -> "距市中心";
            case "school_rating" -> "学校评分";
            default -> snake;
        };
    }

    @ExceptionHandler(MlModelUnavailableException.class)
    public ResponseEntity<ErrorResponse> handleMlUnavailable(MlModelUnavailableException e) {
        log.error("ML model unavailable: {}", e.getMessage());
        return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(error("ML_MODEL_UNAVAILABLE", "预测服务暂不可用，请稍后重试"));
    }

    @ExceptionHandler(MlModelTimeoutException.class)
    public ResponseEntity<ErrorResponse> handleMlTimeout(MlModelTimeoutException e) {
        log.error("ML model timeout: {}", e.getMessage());
        return ResponseEntity.status(HttpStatus.GATEWAY_TIMEOUT).body(error("ML_MODEL_TIMEOUT", "预测服务响应超时，请稍后重试"));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleAny(Exception e) {
        log.error("Unhandled exception", e);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(error("INTERNAL_ERROR", "服务内部错误，请联系管理员"));
    }

    private ErrorResponse error(String code, String message) {
        return new ErrorResponse(new ErrorResponse.Error(code, message, null, UUID.randomUUID().toString()));
    }
}
