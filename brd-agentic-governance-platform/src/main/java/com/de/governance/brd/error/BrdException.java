package com.de.governance.brd.error;

import org.springframework.http.HttpStatus;

public final class BrdException extends RuntimeException {

  private final String code;
  private final HttpStatus status;

  public BrdException(String code, HttpStatus status, String message) {
    super(message);
    this.code = code;
    this.status = status;
  }

  public BrdException(String code, HttpStatus status, String message, Throwable cause) {
    super(message, cause);
    this.code = code;
    this.status = status;
  }

  public String code() {
    return code;
  }

  public HttpStatus status() {
    return status;
  }
}
