package com.jp.projects.posts.exception;

/** Mapped to 413 by {@link GlobalExceptionHandler}. */
public class FileTooLargeException extends RuntimeException {

    public FileTooLargeException(String message) {
        super(message);
    }
}
