package com.de.governance.brd.api;

import com.de.governance.brd.model.LineageGraph;
import com.de.governance.brd.service.LineageGraphService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/brd/documents/{documentId}/lineage")
@RequiredArgsConstructor
public class LineageController {

  private final LineageGraphService lineageGraphService;

  @PostMapping("/generate")
  public LineageGraph generate(@PathVariable UUID documentId) {
    return lineageGraphService.generate(documentId);
  }

  @GetMapping
  public LineageGraph get(@PathVariable UUID documentId) {
    return lineageGraphService.get(documentId);
  }
}
