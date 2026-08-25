package com.de.governance.brd.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Slf4j
@Service
public class CollibraAuthService {

  private final HttpClient httpClient = HttpClient.newHttpClient();
  private final ObjectMapper mapper = new ObjectMapper();

  @Value("${collibra.oauth.token-url}")
  private String tokenUrl;

  @Value("${collibra.oauth.client-id}")
  private String clientId;

  @Value("${collibra.oauth.client-secret}")
  private String clientSecret;

  private String cachedToken = null;
  private long tokenExpiryTime = 0;

  public synchronized String getAccessToken() {
    // Return cached token if it's still valid (with a 60-second buffer)
    if (cachedToken != null && System.currentTimeMillis() < (tokenExpiryTime - 60000)) {
      return cachedToken;
    }

    log.info("Fetching fresh OAuth access token from Collibra...");

    try {
      String credentials = clientId + ":" + clientSecret;
      String encodedCredentials = Base64.getEncoder()
          .encodeToString(credentials.getBytes(StandardCharsets.UTF_8));

      String formBody = "grant_type=client_credentials";

      HttpRequest request = HttpRequest.newBuilder()
          .uri(URI.create(tokenUrl))
          .header("Authorization", "Basic " + encodedCredentials)
          .header("Content-Type", "application/x-www-form-urlencoded")
          .header("Accept", "application/json")
          .POST(HttpRequest.BodyPublishers.ofString(formBody))
          .build();

      HttpResponse<String> response = httpClient.send(request,
          HttpResponse.BodyHandlers.ofString());

      if (response.statusCode() == 200) {
        JsonNode root = mapper.readTree(response.body());
        cachedToken = root.path("access_token").asText();

        // Default expiration to 1 hour if not specified in response
        long expiresIn = root.path("expires_in").asLong(3600);
        tokenExpiryTime = System.currentTimeMillis() + (expiresIn * 1000);

        log.info("Successfully acquired new Collibra OAuth access token.");
        return cachedToken;
      } else {
        log.error("Failed to obtain OAuth token. Status: {}, Body: {}", response.statusCode(),
            response.body());
        throw new RuntimeException(
            "Collibra authentication failed with status: " + response.statusCode());
      }

    } catch (Exception e) {
      log.error("Exception occurred while fetching OAuth token", e);
      throw new RuntimeException("Failed to connect to Collibra auth server: " + e.getMessage(), e);
    }
  }
}