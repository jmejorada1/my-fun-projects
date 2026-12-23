package com.jp.projects.posts.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import lombok.RequiredArgsConstructor;
import tools.jackson.databind.json.JsonMapper;

@RequiredArgsConstructor
public class PostDataSizeValidator implements ConstraintValidator<PostDataSize, Object> {

    private final JsonMapper jsonMapper;

    @Override
    public boolean isValid(Object data, ConstraintValidatorContext context) {
        return data == null || jsonMapper.writeValueAsBytes(data).length <= PostDataSize.MAX_BYTES;
    }
}
