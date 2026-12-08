package com.priceforcast.market.controller;

import com.priceforcast.market.dto.PredictRequest;
import com.priceforcast.market.dto.WhatIfResponse;
import com.priceforcast.market.service.WhatIfService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/market")
@Validated
public class WhatIfController {

    private final WhatIfService service;

    public WhatIfController(WhatIfService service) {
        this.service = service;
    }

    @PostMapping("/what-if")
    public ResponseEntity<WhatIfResponse> whatIf(@RequestBody @Valid List<PredictRequest> requests) {
        if (requests.isEmpty()) {
            throw new IllegalArgumentException("requests 不能为空");
        }
        if (requests.size() > 50) {
            throw new IllegalArgumentException("批量上限 50，实际 " + requests.size());
        }
        return ResponseEntity.ok(service.analyze(requests));
    }
}
