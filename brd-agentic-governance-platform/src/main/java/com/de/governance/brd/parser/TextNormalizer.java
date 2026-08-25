package com.de.governance.brd.parser;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

@Component
public class TextNormalizer {

  private static final Pattern NUMBER_PREFIX = Pattern.compile("^\\s*\\d+(?:\\.\\d+)*[.)]?\\s+");
  private static final Pattern WHITESPACE = Pattern.compile("\\s+");

  public String normalizeText(String input) {
    if (input == null) {
      return "";
    }
    return WHITESPACE.matcher(Normalizer.normalize(input, Normalizer.Form.NFKC))
        .replaceAll(" ").trim();
  }

  public String normalizeHeading(String input) {
    String noNumber = NUMBER_PREFIX.matcher(normalizeText(input)).replaceFirst("");
    return noNumber.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9 ]", " ")
        .replaceAll("\\s+", " ").trim();
  }

  public boolean containsNormalized(String haystack, String needle) {
    return normalizeText(haystack).toLowerCase(Locale.ROOT)
        .contains(normalizeText(needle).toLowerCase(Locale.ROOT));
  }
}
