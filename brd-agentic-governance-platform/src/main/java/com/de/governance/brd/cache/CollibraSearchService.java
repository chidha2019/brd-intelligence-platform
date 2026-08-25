package com.de.governance.brd.cache;

import com.de.governance.brd.auth.CollibraAuthService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class CollibraSearchService {

  private final HttpClient httpClient = HttpClient.newBuilder()
      .connectTimeout(Duration.ofSeconds(15))
      .build();

  private final ObjectMapper objectMapper;
  private final CollibraAuthService collibraAuthService;
  @Value("${collibra.base-url}")
  private String baseUrl;
  @Value("${collibra.graphql-path:/graphql/knowledgeGraph/v1}")
  private String graphqlPath;

  @Cacheable(
      cacheNames = "collibraAssets",
      key = "#assetName.toLowerCase() + ':' + #expectedAssetType.toLowerCase()"
  )
  public String search(
      String assetName,
      String expectedAssetType
  ) {

    if (assetName == null || assetName.isBlank()) {

      return errorResult(
          "",
          "Asset name is required"
      );
    }

    String normalizedName = assetName.trim();

    String normalizedType =

        expectedAssetType == null
            || expectedAssetType.isBlank()

            ? "ANY"

            : expectedAssetType.trim();

    log.info(
        "Searching Collibra across visible domains: asset='{}', type='{}'",
        normalizedName,
        normalizedType
    );

    String query = """
        query FindGovernedAssets(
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
        
          }
        }
        """;

    int limit = 100;

    int offset = 0;

    try {

      while (true) {

        Map<String, Object> payload = Map.of(

            "query",
            query,

            "variables",
            Map.of(

                "limit",
                limit,

                "offset",
                offset
            )
        );

        String requestBody =
            objectMapper.writeValueAsString(
                payload
            );

        HttpRequest request = HttpRequest.newBuilder()

            .uri(
                URI.create(
                    baseUrl + graphqlPath
                )
            )

            .header(
                "Authorization",
                "Bearer " + collibraAuthService.getAccessToken()
            )

            .header(
                "Content-Type",
                "application/json"
            )

            .header(
                "Accept",
                "application/json"
            )

            .timeout(
                Duration.ofSeconds(30)
            )

            .POST(
                HttpRequest.BodyPublishers.ofString(
                    requestBody
                )
            )

            .build();

        HttpResponse<String> response = httpClient.send(

            request,

            HttpResponse.BodyHandlers.ofString()
        );

        if (response.statusCode() != 200) {

          log.error(
              "Collibra request failed: status={}, response={}",
              response.statusCode(),
              response.body()
          );

          return errorResult(

              normalizedName,

              "Collibra returned HTTP "
                  + response.statusCode()
          );
        }

        JsonNode responseBody =
            objectMapper.readTree(
                response.body()
            );

        JsonNode errors =
            responseBody.path("errors");

        if (errors.isArray()
            && !errors.isEmpty()) {

          log.error(
              "Collibra GraphQL errors for '{}': {}",
              normalizedName,
              errors
          );

          return errorResult(
              normalizedName,
              errors.toString()
          );
        }

        JsonNode assets = responseBody

            .path("data")

            .path("assets");

        if (!assets.isArray()
            || assets.isEmpty()) {

          break;
        }

        for (JsonNode asset : assets) {

          String displayName = asset

              .path("displayName")

              .asText("");

          String fullName = asset

              .path("fullName")

              .asText("");

          String actualAssetType = asset

              .path("type")

              .path("name")

              .asText("");

          boolean nameMatches =

              displayName.equalsIgnoreCase(
                  normalizedName
              )

                  || fullName.equalsIgnoreCase(
                  normalizedName
              );

          if (!nameMatches) {

            continue;
          }

          boolean typeMatches =

              normalizedType.equalsIgnoreCase(
                  "ANY"
              )

                  || actualAssetType.equalsIgnoreCase(
                  normalizedType
              );

          if (!typeMatches) {

            log.debug(
                """
                    Asset name matched, but type differed:
                    asset={}
                    expectedType={}
                    actualType={}
                    domain={}
                    """,

                displayName,

                normalizedType,

                actualAssetType,

                asset.path("domain")
                    .path("name")
                    .asText("")
            );

            continue;
          }

          String assetId = asset

              .path("id")

              .asText("");

          String domainName = asset

              .path("domain")

              .path("name")

              .asText("");

          String status = asset

              .path("status")

              .path("name")

              .asText("");

          log.info(
              """
                  Collibra asset found:
                    name={}
                    type={}
                    domain={}
                    status={}
                    assetId={}
                  """,

              displayName,

              actualAssetType,

              domainName,

              status,

              assetId
          );

          return objectMapper.writeValueAsString(

              Map.of(

                  "status",
                  "FOUND",

                  "assetName",
                  displayName,

                  "assetType",
                  actualAssetType,

                  "assetId",
                  assetId,

                  "domain",
                  domainName,

                  "approvalStatus",
                  status
              )
          );
        }

        if (assets.size() < limit) {

          break;
        }

        offset += limit;
      }

      log.warn(
          """
              No matching Collibra asset was found:
                asset={}
                expectedType={}
              """,

          normalizedName,

          normalizedType
      );

      return objectMapper.writeValueAsString(

          Map.of(

              "status",
              "NOT_FOUND",

              "assetName",
              normalizedName,

              "assetType",
              normalizedType
          )
      );

    } catch (InterruptedException exception) {

      Thread.currentThread().interrupt();

      return errorResult(

          normalizedName,

          "Collibra request was interrupted"
      );

    } catch (Exception exception) {

      log.error(
          "Collibra search failed for asset '{}'",
          normalizedName,
          exception
      );

      return errorResult(

          normalizedName,

          exception.getMessage()
      );
    }
  }

  private String errorResult(
      String assetName,
      String message
  ) {

    try {

      return objectMapper.writeValueAsString(

          Map.of(

              "status",

              "ERROR",

              "assetName",

              assetName == null
                  ? ""
                  : assetName,

              "message",

              message == null
                  ? "Unknown error"
                  : message
          )
      );

    } catch (Exception exception) {

      throw new IllegalStateException(
          "Unable to serialize Collibra search error",
          exception
      );
    }
  }
}
