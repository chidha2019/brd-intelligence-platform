package com.de.governance.brd.exceptions;

import com.de.governance.brd.error.BrdException;
import java.net.URI;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@RestControllerAdvice
public class ApiExceptionHandler {

  @ExceptionHandler(BrdException.class)
  public ProblemDetail brd(BrdException exception) {
    ProblemDetail problem = ProblemDetail.forStatusAndDetail(exception.status(),
        exception.getMessage());
    problem.setTitle("BRD canonicalization error");
    problem.setType(URI.create("urn:governance:brd:" + exception.code().toLowerCase()));
    problem.setProperty("errorCode", exception.code());
    problem.setProperty("correlationId", MDC.get("correlationId"));
    return problem;
  }

  @ExceptionHandler(MaxUploadSizeExceededException.class)
  public ProblemDetail upload(MaxUploadSizeExceededException exception) {
    ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.PAYLOAD_TOO_LARGE,
        "The uploaded BRD exceeds the configured multipart size limit");
    problem.setProperty("errorCode", "DOCUMENT_TOO_LARGE");
    return problem;
  }
}
