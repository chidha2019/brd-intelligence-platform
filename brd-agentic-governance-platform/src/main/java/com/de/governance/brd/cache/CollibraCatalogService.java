package com.de.governance.brd.cache;

import com.de.governance.brd.auth.CollibraAuthService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

@Slf4j
@Service
public class CollibraCatalogService {

  private static final String CATALOG_QUERY = """
      query LoadGovernedAssets(
          $limit: Int!,
          $offset: Int!
      ) {
      
        assets(
          limit: $limit
          offset: $offset
        ) {
      
          id
      
          displayName
      
          fullName
      
          type {
            name
            publicId
          }
      
          domain {
            id
            name
          }
      
          status {
            name
          }
      
          stringAttributes {
      
            type {
              name
            }
      
            stringValue
          }
        }
      }
      """;

  private final HttpClient httpClient;

  private final ObjectMapper objectMapper;

  private final String baseUrl;

  private final String graphqlPath;

  private final CollibraAuthService collibraAuthService;

  private final int pageSize;

  private final int maxPages;

  public CollibraCatalogService(

      ObjectMapper objectMapper,

      @Value("${collibra.base-url}") String baseUrl,

      @Value("${collibra.graphql-path:/graphql/knowledgeGraph/v1}") String graphqlPath,

      @Value("${collibra.catalog.page-size:100}") int pageSize,

      @Value("${collibra.catalog.max-pages:100}") int maxPages,
      CollibraAuthService collibraAuthService

  ) {

    if (pageSize <= 0) {

      throw new IllegalArgumentException("collibra.catalog.page-size must be greater than zero");
    }

    if (maxPages <= 0) {

      throw new IllegalArgumentException("collibra.catalog.max-pages must be greater than zero");
    }

    this.objectMapper = objectMapper;

    this.baseUrl = removeTrailingSlash(baseUrl);

    this.graphqlPath = graphqlPath.startsWith("/")

        ? graphqlPath

        : "/" + graphqlPath;

    this.collibraAuthService = collibraAuthService;

    this.pageSize = pageSize;

    this.maxPages = maxPages;

    this.httpClient = HttpClient.newBuilder()

        .connectTimeout(Duration.ofSeconds(15))

        .build();
  }

  @Cacheable(cacheNames = "collibraCatalog", key = "'visible-assets'", sync = true)
  public List<JsonNode> getCachedAssets() {

    log.info("""
            Loading Collibra catalog:
              endpoint={}
              pageSize={}
              maxPages={}
            """,

        baseUrl + graphqlPath,

        pageSize,

        maxPages);

    List<JsonNode> collectedAssets = new ArrayList<>();

    for (

        int page = 0;

        page < maxPages;

        page++

    ) {

      int offset = page * pageSize;

      JsonNode assets = fetchPage(

          pageSize,

          offset);

      if (!assets.isArray()) {
        throw new IllegalStateException("Collibra response does not contain data.assets");
      }

      if (assets.isEmpty()) {
        log.info("Collibra catalog loaded: {} visible assets", collectedAssets.size());
        return List.copyOf(collectedAssets);
      }

      assets.forEach(collectedAssets::add);

      log.info("""
          Collibra catalog page loaded:
            page={}
            pageAssets={}
            totalAssets={}
          """, page + 1, assets.size(), collectedAssets.size());

      if (assets.size() < pageSize) {
        log.info("Collibra catalog loaded: {} visible assets", collectedAssets.size());
        return List.copyOf(collectedAssets);
      }
    }

    throw new IllegalStateException(

        """
            Collibra catalog exceeded the configured pagination limit.
            pageSize=%d
            maxPages=%d
            collectedAssets=%d
            
            Increase collibra.catalog.max-pages or narrow the service
            account's authorized catalog scope.
            """.formatted(pageSize, maxPages, collectedAssets.size()));
  }

  private JsonNode fetchPage(int limit, int offset) {

    try {

      Map<String, Object> payload = Map.of("query", CATALOG_QUERY, "variables",
          Map.of("limit", limit, "offset", offset));

      String requestBody = objectMapper.writeValueAsString(payload);

      HttpRequest request = HttpRequest.newBuilder().uri(URI.create(baseUrl + graphqlPath))
          .header("Authorization", "Bearer " + collibraAuthService.getAccessToken())
          .header("Content-Type", "application/json").header("Accept", "application/json")
          .timeout(Duration.ofSeconds(180)).POST(HttpRequest.BodyPublishers.ofString(requestBody))
          .build();

      HttpResponse<String> response = httpClient.send(request,
          HttpResponse.BodyHandlers.ofString());

      if (response.statusCode() != 200) {
        log.error("""
                Collibra GraphQL request failed:
                  httpStatus={}
                  offset={}
                  response={}
                """,

            response.statusCode(),

            offset,

            response.body());

        throw new IllegalStateException(

            "Collibra returned HTTP "

                + response.statusCode()

                + " while loading catalog page at offset "

                + offset);
      }

      JsonNode responseBody =

          objectMapper.readTree(response.body());

      JsonNode errors = responseBody.path("errors");

      if (errors.isArray()

          && !errors.isEmpty()) {

        log.error(

            "Collibra GraphQL errors at offset {}: {}",

            offset,

            errors);

        throw new IllegalStateException(

            "Collibra GraphQL catalog query failed: "

                + errors);
      }

      return responseBody

          .path("data")

          .path("assets");

    } catch (InterruptedException exception) {

      Thread.currentThread().interrupt();

      throw new IllegalStateException(

          "Interrupted while loading the Collibra catalog",

          exception);

    } catch (IOException exception) {

      throw new IllegalStateException(

          "Unable to load the Collibra catalog",

          exception);
    }
  }

  private static String removeTrailingSlash(

      String value

  ) {

    if (value.endsWith("/")) {

      return value.substring(

          0,

          value.length() - 1);
    }

    return value;
  }
}