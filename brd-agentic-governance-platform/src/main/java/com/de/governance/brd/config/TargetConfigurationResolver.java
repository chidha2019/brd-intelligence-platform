package com.de.governance.brd.config;


import com.de.governance.brd.canonical.CanonicalBrd;
import com.de.governance.brd.model.TargetConfiguration;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

@Slf4j
@Component
public class TargetConfigurationResolver {

  private static final Pattern QUALIFIED_TABLE_PATTERN = Pattern.compile(

      "(?<![A-Za-z0-9_])"

          + "([A-Za-z_][A-Za-z0-9_]*)"

          + "\\."

          + "([A-Za-z_][A-Za-z0-9_]*)"

          + "\\."

          + "([A-Za-z_][A-Za-z0-9_]*)"

          + "(?![A-Za-z0-9_])"

  );

  public TargetConfiguration resolve(

      CanonicalBrd canonicalBrd

  ) {

    if (canonicalBrd == null) {

      throw new IllegalArgumentException("Canonical BRD is required.");
    }

    if (canonicalBrd.businessRequirements() == null || canonicalBrd.businessRequirements()
        .isEmpty()) {

      throw new IllegalArgumentException("Canonical BRD does not contain business requirements "
          + "from which a target dataset can be resolved.");
    }

    Set<String> sourceTables = resolveDeclaredSourceTables(canonicalBrd);

    Set<String> targetCandidates = new LinkedHashSet<>();

    canonicalBrd.businessRequirements()

        .forEach(

            requirement -> {

              collectNonSourceTables(

                  requirement.title(),

                  sourceTables,

                  targetCandidates

              );

              collectNonSourceTables(

                  requirement.description(),

                  sourceTables,

                  targetCandidates

              );
            }

        );

    if (targetCandidates.isEmpty()) {

      throw new IllegalArgumentException(

          "No target dataset was found in the canonical BRD. "

              + "Add a fully qualified target table to a business "

              + "requirement, using catalog.schema.table format."

      );
    }

    if (targetCandidates.size() > 1) {

      throw new IllegalArgumentException(

          "The canonical BRD contains multiple possible target "

              + "datasets: "

              + targetCandidates

              + ". An explicit target dataset must be selected."

      );
    }

    String qualifiedName = targetCandidates.iterator().next();

    String[] parts = qualifiedName.split("\\.");

    TargetConfiguration target = new TargetConfiguration(

        parts[0],

        parts[1],

        parts[2],

        qualifiedName

    );

    log.info("""
            BRD_TARGET_CONFIGURATION_RESOLVED
            documentId={}
            workflowId={}
            catalog={}
            schema={}
            table={}
            qualifiedName={}
            """,

        canonicalBrd.artifact().documentId(),

        canonicalBrd.artifact().workflowId(),

        target.catalog(),

        target.schema(),

        target.table(),

        target.qualifiedName()

    );

    return target;
  }

  private Set<String> resolveDeclaredSourceTables(

      CanonicalBrd canonicalBrd

  ) {

    Set<String> sourceTables = new LinkedHashSet<>();

    if (canonicalBrd.sourceDatasets() == null) {

      return sourceTables;
    }

    canonicalBrd.sourceDatasets()

        .forEach(

            dataset -> {

              if (dataset.qualifiedName() != null && !dataset.qualifiedName().isBlank()) {

                sourceTables.add(

                    normalize(dataset.qualifiedName())

                );
              }
            }

        );

    return sourceTables;
  }

  private void collectNonSourceTables(

      String text,

      Set<String> sourceTables,

      Set<String> targetCandidates

  ) {

    if (text == null || text.isBlank()) {

      return;
    }

    Matcher matcher = QUALIFIED_TABLE_PATTERN.matcher(text);

    while (matcher.find()) {

      String qualifiedName = matcher.group(1)

          + "."

          + matcher.group(2)

          + "."

          + matcher.group(3);

      if (!sourceTables.contains(normalize(qualifiedName))) {

        targetCandidates.add(qualifiedName);
      }
    }
  }

  private String normalize(

      String value

  ) {

    return value

        .trim()

        .toLowerCase(Locale.ROOT);
  }
}