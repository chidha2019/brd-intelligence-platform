package com.de.governance.brd.config;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

@Validated
@ConfigurationProperties(prefix = "governance.brd")
public record BrdCanonicalProperties(
    @NotBlank String schemaVersion,
    @NotBlank String artifactVersion,
    @Min(1024) @Max(104_857_600) int maxDocumentBytes,
    @Min(1000) int maxDocumentCharacters,
    @Min(1) @Max(5000) int maxSections,
    @Min(1) @Max(100_000) int maxTableRows,
    boolean requireSourceSystems,
    boolean requireBusinessEntities,
    boolean requireBusinessRequirements,
    boolean requireBusinessRules,
    boolean requireDataQualityRules) {

}
