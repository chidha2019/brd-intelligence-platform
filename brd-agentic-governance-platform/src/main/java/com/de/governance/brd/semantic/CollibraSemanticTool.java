package com.de.governance.brd.semantic;

import com.de.governance.brd.cache.CollibraCatalogService;
import com.fasterxml.jackson.databind.JsonNode;
import dev.langchain4j.agent.tool.P;
import dev.langchain4j.agent.tool.Tool;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class CollibraSemanticTool {

  private final CollibraCatalogService collibraCatalogService;

  private final CollibraSemanticMatchingService collibraSemanticMatchingService;

  @Tool("""
      Search and semantically validate a governed Collibra asset.
      
      Compare business meaning, parent entity, definitions,
      approval status, and compatible asset types.
      
      Never search physical Databricks datasets.
      """)
  public String searchCollibra(@P("Business concept from the BRD") String assetName,
      @P("Expected governed asset category") String assetType,
      @P("Related business entity, when available") String relatedEntity,
      @P("Business description or rule description") String businessDescription) {

    List<JsonNode> availableAssets = collibraCatalogService.getCachedAssets();

    return collibraSemanticMatchingService.findBestMatch(assetName, assetType, relatedEntity,
        businessDescription, availableAssets);
  }
}