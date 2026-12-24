package com.jp.projects.posts.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** A post's {@code data}, serialized as JSON, is at most 32 KB. {@code null} is valid. */
@Target({ElementType.FIELD, ElementType.METHOD, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = PostDataSizeValidator.class)
public @interface PostDataSize {

    int MAX_BYTES = 32 * 1024;

    String message() default "must be at most 32 KB as JSON";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
