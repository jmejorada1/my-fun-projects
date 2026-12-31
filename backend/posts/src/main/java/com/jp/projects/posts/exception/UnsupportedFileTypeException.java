package com.jp.projects.posts.exception;

/** Mapped to 415 by {@link GlobalExceptionHandler}. */
public class UnsupportedFileTypeException extends RuntimeException {

    public UnsupportedFileTypeException(String message) {
        super(message);
    }
}
