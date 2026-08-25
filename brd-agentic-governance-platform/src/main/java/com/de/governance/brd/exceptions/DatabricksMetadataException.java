package com.de.governance.brd.exceptions;


public class DatabricksMetadataException extends RuntimeException {

  private final String qualifiedTableName;

  private final String errorCode;

  public DatabricksMetadataException(

      String qualifiedTableName,

      String errorCode,

      String message

  ) {

    super(message);

    this.qualifiedTableName = qualifiedTableName;

    this.errorCode = errorCode;
  }

  public DatabricksMetadataException(

      String qualifiedTableName,

      String errorCode,

      String message,

      Throwable cause

  ) {

    super(message, cause);

    this.qualifiedTableName = qualifiedTableName;

    this.errorCode = errorCode;
  }

  public String getQualifiedTableName() {

    return qualifiedTableName;
  }

  public String getErrorCode() {

    return errorCode;
  }
}