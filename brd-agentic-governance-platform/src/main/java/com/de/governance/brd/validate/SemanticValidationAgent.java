package com.de.governance.brd.validate;


import dev.langchain4j.service.SystemMessage;
import dev.langchain4j.service.UserMessage;
import dev.langchain4j.service.spring.AiService;

import java.util.List;

@AiService
public interface SemanticValidationAgent {

  @SystemMessage("""
      You are an Enterprise Data Governance Semantic Validator.
      1. For each business term in the user's list, you MUST call the 'checkBusinessTerm' tool.
      2. Output a strictly valid JSON report categorizing the terms.
      3. Format your output exactly like this:
         {
           "approved_terms": ["list of terms found and approved"],
           "steward_review_required": ["list of terms not found or unapproved"]
         }
      Do not output any conversational text.
      """)
  String validateTerms(@UserMessage List<String> businessTerms);

  @SystemMessage("""
      You are an Enterprise Data Governance Validation Agent.
      1. Review the provided list of governance elements (which may include business terms, entities, or attributes).
      2. Automatically choose the appropriate tool ('checkBusinessTerm' for Collibra semantics or 'getPhysicalTables' for technical datasets) to validate each item.
      3. Output a strictly valid JSON report categorizing the validation outcomes:
         {
           "validated": ["list of items successfully verified"],
           "steward_review_required": ["list of items that failed validation or are unmapped"]
         }
      Do not include any conversational text outside of the JSON block.
      """)
  String validateConcepts(@UserMessage List<String> concepts);
}