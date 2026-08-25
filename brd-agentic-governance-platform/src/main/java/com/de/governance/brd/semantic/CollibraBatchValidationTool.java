package com.de.governance.brd.semantic;


import com.de.governance.brd.cache.CollibraCatalogService;
import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.langchain4j.agent.tool.P;
import dev.langchain4j.agent.tool.Tool;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Slf4j
@Component
public class CollibraBatchValidationTool {

  private static final String STATUS_VALIDATED = "VALIDATED";

  private static final String STATUS_MISSING = "MISSING";

  private static final String STATUS_REVIEW_REQUIRED = "REVIEW_REQUIRED";

  private final CollibraCatalogService catalogService;

  private final CollibraSemanticMatchingService matchingService;

  private final ObjectMapper objectMapper;

  private final double minimumConfidence;

  public CollibraBatchValidationTool(

      CollibraCatalogService catalogService,

      CollibraSemanticMatchingService matchingService,

      ObjectMapper objectMapper,

      @Value("${governance.validation.auto-accept-threshold:0.88}") double minimumConfidence

  ) {

    if (minimumConfidence < 0.0 || minimumConfidence > 1.0) {
      throw new IllegalArgumentException(
          "governance.validation.auto-accept-threshold " + "must be between 0.0 and 1.0");
    }

    this.catalogService = catalogService;

    this.matchingService = matchingService;

    this.objectMapper = objectMapper;

    this.minimumConfidence = minimumConfidence;
  }

  @Tool("""
      Validate Collibra governance items in one batch.
      
      Validate only:
      
      - Business terms.
      - Business entities and attributes represented as business terms.
      - Source systems and applications.
      
      Do not validate:
      
      - Business rules.
      - Data-quality rules.
      - Physical Databricks datasets.
      - STTM implementation requirements.
      
      Expected input:
      
      {
        "collibra": {
          "businessTerms": [],
          "sourceSystems": []
        }
      }
      
      Call this tool once for all applicable Collibra items.
      
      Return validated, missing, and reviewRequired lists,
      together with supporting match evidence.
      """)
  public String validateCollibraBatch(@P("""
      JSON containing all Collibra business terms,
      source systems, business rules, and
      data-quality rules.
      """) String governanceItemsJson

  ) {

    List<GovernanceItem> items;

    try {

      items = parseGovernanceItems(governanceItemsJson);

    } catch (Exception exception) {

      log.error(

          "Unable to parse Collibra batch request",

          exception);

      return serialize(

          new BatchValidationResult(

              "ERROR",

              0,

              0,

              0,

              0,

              List.of(),

              List.of(),

              List.of(),

              List.of(),

              List.of(

                  "Unable to parse batch request: "

                      + safeMessage(exception))));
    }

    log.info(

        """
            Starting Collibra batch validation:
              totalItems={}
              minimumConfidence={}
            """,

        items.size(),

        minimumConfidence);

    if (items.isEmpty()) {

      return serialize(

          new BatchValidationResult(

              "COMPLETED",

              0,

              0,

              0,

              0,

              List.of(),

              List.of(),

              List.of(),

              List.of(),

              List.of()));
    }

    List<JsonNode> cachedAssets;

    try {

      cachedAssets = catalogService.getCachedAssets();

      log.info(

          "Using cached Collibra catalog: {} assets",

          cachedAssets.size());

    } catch (Exception exception) {

      log.error(

          "Unable to load cached Collibra assets",

          exception);

      return catalogFailureResult(

          items,

          exception);
    }

    Map<String, JsonNode> assetsById = indexAssetsById(cachedAssets);

    List<ItemResult> findings = new ArrayList<>(items.size());

    for (GovernanceItem item : items) {
      findings.add(validateItem(item, cachedAssets, assetsById));
    }

    return summarize(items.size(), findings, List.of());
  }

  private List<GovernanceItem> parseGovernanceItems(

      String rawRequest

  ) throws Exception {

    if (rawRequest == null || rawRequest.isBlank()) {

      throw new IllegalArgumentException(

          "Governance batch request cannot be empty");
    }

    JsonNode root = objectMapper.readTree(normalizeAgentJson(rawRequest));

    if (root.isArray()) {

      List<GovernanceItem> items = objectMapper.convertValue(root, new TypeReference<>() {
      });

      /*
       * Protect against callers passing business rules or DQ rules
       * directly in the normalized array.
       */
      return items.stream().filter(this::isCollibraValidationItem).toList();
    }

    if (!root.isObject()) {
      throw new IllegalArgumentException("Expected a JSON array or governance request object");
    }

    JsonNode collibraSection = root.has("collibra") ? root.path("collibra") : root;

    List<GovernanceItem> items = new ArrayList<>();

    addBusinessTerms(collibraSection.path("businessTerms"), items);

    addSourceSystems(collibraSection.path("sourceSystems"), items);

    /*
     * Deliberately do not call:
     *
     * addBusinessRules(...)
     * addDataQualityRules(...)
     *
     * Those requirements belong to STTM generation.
     */
    return List.copyOf(items);
  }

  private boolean isCollibraValidationItem(GovernanceItem item) {

    if (item == null || isBlank(item.assetType())) {
      return false;
    }

    return "Business Term".equalsIgnoreCase(item.assetType()) || "System".equalsIgnoreCase(
        item.assetType()) || "Application".equalsIgnoreCase(item.assetType());
  }

  private void addBusinessTerms(JsonNode nodes, List<GovernanceItem> destination) {

    if (!nodes.isArray()) {
      return;
    }

    for (JsonNode node : nodes) {

      destination.add(

          new GovernanceItem(

              firstAvailableText(

                  node,

                  "name",

                  "displayName"),

              "Business Term",

              firstAvailableText(

                  node,

                  "relatedEntity",

                  "entityName"),

              firstAvailableText(

                  node,

                  "businessDescription",

                  "description",

                  "definition")));
    }
  }

  private void addSourceSystems(

      JsonNode nodes,

      List<GovernanceItem> destination

  ) {

    if (!nodes.isArray()) {

      return;
    }

    for (JsonNode node : nodes) {

      destination.add(

          new GovernanceItem(

              firstAvailableText(

                  node,

                  "name",

                  "displayName"),

              "System",

              null,

              firstAvailableText(

                  node,

                  "description",

                  "businessDescription")));
    }
  }

  private void addBusinessRules(

      JsonNode nodes,

      List<GovernanceItem> destination

  ) {

    if (!nodes.isArray()) {

      return;
    }

    for (JsonNode node : nodes) {

      destination.add(

          new GovernanceItem(

              firstAvailableText(

                  node,

                  "title",

                  "name"),

              "Business Rule",

              firstAvailableText(

                  node,

                  "relatedEntity",

                  "entityName"),

              firstAvailableText(

                  node,

                  "description",

                  "businessDescription")));
    }
  }

  private void addDataQualityRules(

      JsonNode nodes,

      List<GovernanceItem> destination

  ) {

    if (!nodes.isArray()) {

      return;
    }

    for (JsonNode node : nodes) {

      destination.add(

          new GovernanceItem(

              firstAvailableText(

                  node,

                  "title",

                  "name"),

              "Data Quality Rule",

              firstAvailableText(

                  node,

                  "relatedEntity",

                  "relatedAttribute"),

              firstAvailableText(

                  node,

                  "description",

                  "businessDescription")));
    }
  }

  private ItemResult validateItem(

      GovernanceItem item,

      List<JsonNode> cachedAssets,

      Map<String, JsonNode> assetsById

  ) {

    if (item == null) {

      return reviewResult(

          new GovernanceItem(

              null,

              null,

              null,

              null),

          "INVALID_INPUT",

          "The governance item is null");
    }

    if (isBlank(item.name())) {

      return reviewResult(

          item,

          "INVALID_INPUT",

          "Governance asset name is missing");
    }

    if (isBlank(item.assetType())) {

      return reviewResult(

          item,

          "INVALID_INPUT",

          "Governance asset type is missing");
    }

    try {

      String rawMatch =

          matchingService.findBestMatch(

              item.name(),

              item.assetType(),

              item.relatedEntity(),

              item.businessDescription(),

              cachedAssets);

      /*
       * Important:
       *
       * The semantic agent may return:
       *
       * ```json
       * { ... }
       * ```
       *
       * Normalize the response before parsing.
       */
      JsonNode match =

          parseSemanticMatchingResponse(

              rawMatch);

      String matcherStatus =

          match

              .path("status")

              .asText("ERROR")

              .toUpperCase(Locale.ROOT);

      String matchedAssetId =

          firstAvailableText(

              match,

              "matchedAssetId",

              "assetId");

      JsonNode matchedAsset =

          matchedAssetId == null

              ? null

              : assetsById.get(matchedAssetId);

      double confidence =

          match

              .path("confidence")

              .asDouble(0.0);

      String requestedStatus =

          classify(

              matcherStatus,

              confidence,

              matchedAsset);

      String matchedAssetName =

          firstNonBlank(

              firstAvailableText(

                  match,

                  "matchedAssetName",

                  "assetName"),

              readDisplayName(matchedAsset));

      String matchedAssetType =

          firstNonBlank(

              firstAvailableText(

                  match,

                  "matchedAssetType",

                  "assetType"),

              nestedText(

                  matchedAsset,

                  "type",

                  "name"));

      String matchedDomain =

          firstNonBlank(

              firstAvailableText(

                  match,

                  "matchedDomain",

                  "domain"),

              nestedText(

                  matchedAsset,

                  "domain",

                  "name"));

      String matchedAssetStatus =

          firstNonBlank(

              firstAvailableText(

                  match,

                  "matchedAssetStatus",

                  "approvalStatus"),

              nestedText(

                  matchedAsset,

                  "status",

                  "name"));

      String strategy =

          determineMatchStrategy(

              item,

              match,

              matchedAssetName);

      String reason =

          determineReason(

              requestedStatus,

              matcherStatus,

              match,

              confidence,

              matchedAssetStatus);

      List<CandidateResult> candidates =

          parseCandidates(

              match.path("candidates"),

              assetsById);

      ItemResult finding =

          new ItemResult(

              item.name(),

              item.assetType(),

              item.relatedEntity(),

              requestedStatus,

              matchedAssetId,

              matchedAssetName,

              matchedAssetType,

              matchedDomain,

              matchedAssetStatus,

              confidence,

              strategy,

              reason,

              candidates);

      log.info("""
              Collibra batch item processed:
                requestedName={}
                expectedType={}
                status={}
                matchedAsset={}
                confidence={}
                strategy={}
                reason={}
              """, finding.requestedName(), finding.requestedAssetType(), finding.status(),
          finding.matchedAssetName(), finding.confidence(), finding.matchStrategy(),
          finding.reason());

      return finding;

    } catch (Exception exception) {

      log.error("Semantic validation failed for '{}'", item.name(), exception);

      return reviewResult(

          item,

          "MATCHER_ERROR",

          safeMessage(exception));
    }
  }

  private JsonNode parseSemanticMatchingResponse(

      String rawMatch

  ) {

    if (rawMatch == null || rawMatch.isBlank()) {

      throw new IllegalStateException(

          "Semantic matching agent returned an empty response");
    }

    try {

      String normalizedJson = normalizeAgentJson(rawMatch);

      JsonNode match =

          objectMapper.readTree(normalizedJson);

      if (match == null || !match.isObject()) {

        throw new IllegalStateException(

            "Semantic matching response must be a JSON object");
      }

      if (!match.hasNonNull("status")) {

        throw new IllegalStateException(

            "Semantic matching response is missing status");
      }

      return match;

    } catch (Exception exception) {

      throw new IllegalStateException(

          "Unable to parse semantic matching response",

          exception);
    }
  }

  private String normalizeAgentJson(String rawResponse) {
    if (rawResponse == null || rawResponse.isBlank()) {
      throw new IllegalArgumentException("Agent response cannot be empty");
    }

    String content = rawResponse.trim();

    // 1. Remove Byte Order Mark (BOM)
    if (content.startsWith("\uFEFF")) {
      content = content.substring(1).trim();
    }

    // 2. Find start of JSON structure
    int firstBrace = content.indexOf('{');
    int firstBracket = content.indexOf('[');

    int startIdx = -1;
    if (firstBrace != -1 && firstBracket != -1) {
      startIdx = Math.min(firstBrace, firstBracket);
    } else if (firstBrace != -1) {
      startIdx = firstBrace;
    } else if (firstBracket != -1) {
      startIdx = firstBracket;
    }

    // 3. Find end of JSON structure
    int lastBrace = content.lastIndexOf('}');
    int lastBracket = content.lastIndexOf(']');
    int endIdx = Math.max(lastBrace, lastBracket);

    // 4. Return clean JSON slice
    if (startIdx != -1 && endIdx != -1 && endIdx >= startIdx) {
      return content.substring(startIdx, endIdx + 1).trim();
    }

    // 5. Fallback regex cleanup
    return content.replaceAll("(?s)^.*?```(?:json)?\\s*", "").replaceAll("(?s)\\s*```.*?$", "")
        .trim();
  }

  private String classify(

      String matcherStatus,

      double confidence,

      JsonNode matchedAsset

  ) {

    if (

        "NOT_FOUND".equals(matcherStatus)

            || "MISSING".equals(matcherStatus)

    ) {

      return STATUS_MISSING;
    }

    if (

        !"FOUND".equals(matcherStatus)

            && !"MATCH".equals(matcherStatus)

            && !"VALIDATED".equals(matcherStatus)

    ) {

      return STATUS_REVIEW_REQUIRED;
    }

    if (matchedAsset == null) {

      return STATUS_REVIEW_REQUIRED;
    }

    if (!isApproved(matchedAsset)) {

      return STATUS_REVIEW_REQUIRED;
    }

    if (confidence < minimumConfidence) {

      return STATUS_REVIEW_REQUIRED;
    }

    return STATUS_VALIDATED;
  }

  private boolean isApproved(

      JsonNode asset

  ) {

    String approvalStatus =

        nestedText(

            asset,

            "status",

            "name");

    if (approvalStatus == null) {

      return false;
    }

    return approvalStatus.equalsIgnoreCase(

        "Approved"

    )

        || approvalStatus.equalsIgnoreCase(

        "Accepted");
  }

  private String determineMatchStrategy(

      GovernanceItem item,

      JsonNode match,

      String matchedAssetName

  ) {

    String configuredStrategy =

        firstAvailableText(

            match,

            "strategy",

            "matchStrategy");

    if (!isBlank(configuredStrategy)) {

      return configuredStrategy;
    }

    if (

        !isBlank(matchedAssetName)

            && normalize(item.name())

            .equals(

                normalize(matchedAssetName))

    ) {

      return "EXACT_NAME";
    }

    if (!isBlank(matchedAssetName)) {

      return "SEMANTIC_MATCH";
    }

    return "NONE";
  }

  private String determineReason(

      String finalStatus,

      String matcherStatus,

      JsonNode match,

      double confidence,

      String matchedAssetStatus

  ) {

    String providedReason =

        firstAvailableText(

            match,

            "reason",

            "explanation",

            "message");

    if (

        STATUS_REVIEW_REQUIRED.equals(finalStatus)

            && (

            "FOUND".equals(matcherStatus)

                || "MATCH".equals(matcherStatus))

    ) {

      if (

          !isBlank(matchedAssetStatus)

              && !matchedAssetStatus.equalsIgnoreCase(

              "Approved")

              && !matchedAssetStatus.equalsIgnoreCase(

              "Accepted")

      ) {

        return "Matching asset has non-approved status: "

            + matchedAssetStatus;
      }

      if (confidence < minimumConfidence) {

        return "Semantic confidence %.2f is below the configured threshold %.2f"

            .formatted(

                confidence,

                minimumConfidence);
      }

      if (isBlank(matchedAssetStatus)) {

        return "Matched asset could not be verified in the cached catalog";
      }
    }

    if (!isBlank(providedReason)) {

      return providedReason;
    }

    return switch (finalStatus) {

      case STATUS_VALIDATED -> "Approved Collibra asset verified";

      case STATUS_MISSING -> "No matching Collibra asset was found";

      default -> "Steward review is required";
    };
  }

  private List<CandidateResult> parseCandidates(

      JsonNode candidates,

      Map<String, JsonNode> assetsById

  ) {

    if (!candidates.isArray()) {

      return List.of();
    }

    List<CandidateResult> results = new ArrayList<>();

    for (JsonNode candidate : candidates) {

      String candidateId =

          firstAvailableText(

              candidate,

              "assetId",

              "id");

      JsonNode cachedAsset =

          candidateId == null

              ? null

              : assetsById.get(candidateId);

      results.add(

          new CandidateResult(

              candidateId,

              firstNonBlank(

                  firstAvailableText(

                      candidate,

                      "assetName",

                      "displayName",

                      "name"),

                  readDisplayName(cachedAsset)),

              firstNonBlank(

                  firstAvailableText(

                      candidate,

                      "assetType"),

                  nestedText(

                      candidate,

                      "type",

                      "name"),

                  nestedText(

                      cachedAsset,

                      "type",

                      "name")),

              firstNonBlank(

                  firstAvailableText(

                      candidate,

                      "domain"),

                  nestedText(

                      candidate,

                      "domain",

                      "name"),

                  nestedText(

                      cachedAsset,

                      "domain",

                      "name")),

              firstNonBlank(

                  firstAvailableText(

                      candidate,

                      "approvalStatus",

                      "status"),

                  nestedText(

                      candidate,

                      "status",

                      "name"),

                  nestedText(

                      cachedAsset,

                      "status",

                      "name")),

              candidate.path("confidence")

                  .asDouble(0.0)));
    }

    return List.copyOf(results);
  }

  private Map<String, JsonNode> indexAssetsById(

      List<JsonNode> cachedAssets

  ) {

    Map<String, JsonNode> index = new LinkedHashMap<>();

    for (JsonNode asset : cachedAssets) {

      String assetId =

          firstAvailableText(

              asset,

              "id",

              "assetId");

      if (!isBlank(assetId)) {

        index.putIfAbsent(

            assetId,

            asset);
      }
    }

    return index;
  }

  private String summarize(

      int requestedCount,

      List<ItemResult> findings,

      List<String> warnings

  ) {

    if (requestedCount != findings.size()) {

      throw new IllegalStateException(

          "Incomplete Collibra validation: requested=%d, processed=%d"

              .formatted(

                  requestedCount,

                  findings.size()));
    }

    List<String> validated = findings

        .stream()

        .filter(finding ->

            STATUS_VALIDATED.equals(

                finding.status()))

        .map(ItemResult::requestedName)

        .toList();

    List<String> missing = findings

        .stream()

        .filter(finding ->

            STATUS_MISSING.equals(

                finding.status()))

        .map(ItemResult::requestedName)

        .toList();

    List<String> reviewRequired = findings

        .stream()

        .filter(finding ->

            STATUS_REVIEW_REQUIRED.equals(

                finding.status()))

        .map(ItemResult::requestedName)

        .toList();

    BatchValidationResult result =

        new BatchValidationResult(

            warnings.isEmpty()

                ? "COMPLETED"

                : "COMPLETED_WITH_WARNINGS",

            requestedCount,

            validated.size(),

            missing.size(),

            reviewRequired.size(),

            validated,

            missing,

            reviewRequired,

            List.copyOf(findings),

            List.copyOf(warnings));

    log.info(

        """
            Collibra batch validation completed:
              requested={}
              validated={}
              missing={}
              reviewRequired={}
            """,

        result.requestedCount(),

        result.validatedCount(),

        result.missingCount(),

        result.reviewRequiredCount());

    return serialize(result);
  }

  private String catalogFailureResult(

      List<GovernanceItem> items,

      Exception exception

  ) {

    String reason =

        "Collibra catalog could not be loaded: "

            + safeMessage(exception);

    List<ItemResult> findings = items

        .stream()

        .map(item ->

            reviewResult(

                item,

                "CATALOG_ERROR",

                reason))

        .toList();

    return summarize(

        items.size(),

        findings,

        List.of(reason));
  }

  private ItemResult reviewResult(

      GovernanceItem item,

      String strategy,

      String reason

  ) {

    return new ItemResult(

        item.name(),

        item.assetType(),

        item.relatedEntity(),

        STATUS_REVIEW_REQUIRED,

        null,

        null,

        null,

        null,

        null,

        0.0,

        strategy,

        reason,

        List.of());
  }

  private String readDisplayName(

      JsonNode asset

  ) {

    if (asset == null) {

      return null;
    }

    return firstAvailableText(

        asset,

        "displayName",

        "fullName");
  }

  private String firstAvailableText(

      JsonNode node,

      String... properties

  ) {

    if (node == null || node.isMissingNode() || node.isNull()) {

      return null;
    }

    for (String property : properties) {

      JsonNode value = node.path(property);

      if (

          value.isMissingNode()

              || value.isNull()

              || !value.isValueNode()

      ) {

        continue;
      }

      String text = value.asText();

      if (!isBlank(text)) {

        return text.trim();
      }
    }

    return null;
  }

  private String nestedText(JsonNode node, String parent, String child) {
    if (node == null) {
      return null;
    }
    return firstAvailableText(node.path(parent), child);
  }

  private String firstNonBlank(String... candidates) {

    for (String candidate : candidates) {

      if (!isBlank(candidate)) {

        return candidate.trim();
      }
    }

    return null;
  }

  private boolean isBlank(

      String value

  ) {

    return value == null

        || value.isBlank();
  }

  private String normalize(

      String value

  ) {

    return Objects.toString(

            value,

            "")

        .toLowerCase(Locale.ROOT)

        .replaceAll(

            "[^a-z0-9]+",

            " ")

        .trim();
  }

  private String safeMessage(

      Exception exception

  ) {

    return isBlank(

        exception.getMessage()

    )

        ? exception.getClass().getSimpleName()

        : exception.getMessage();
  }

  private String serialize(

      BatchValidationResult result

  ) {

    try {

      return objectMapper.writeValueAsString(result);

    } catch (Exception exception) {

      throw new IllegalStateException(

          "Unable to serialize Collibra batch result",

          exception);
    }
  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record GovernanceItem(

      @JsonAlias({"title", "displayName"}) String name,

      @JsonAlias({"expectedAssetType", "type"}) String assetType,

      @JsonAlias({"entityName", "parentEntity", "relatedAttribute"}) String relatedEntity,

      @JsonAlias({"description", "definition"}) String businessDescription

  ) {

  }

  public record BatchValidationResult(

      String executionStatus,

      int requestedCount,

      int validatedCount,

      int missingCount,

      int reviewRequiredCount,

      List<String> validated,

      List<String> missing,

      List<String> reviewRequired,

      List<ItemResult> findings,

      List<String> warnings

  ) {

  }

  public record ItemResult(

      String requestedName,

      String requestedAssetType,

      String relatedEntity,

      String status,

      String matchedAssetId,

      String matchedAssetName,

      String matchedAssetType,

      String matchedDomain,

      String matchedAssetStatus,

      double confidence,

      String matchStrategy,

      String reason,

      List<CandidateResult> candidates

  ) {

  }

  public record CandidateResult(

      String assetId,

      String assetName,

      String assetType,

      String domain,

      String approvalStatus,

      double confidence

  ) {

  }
}