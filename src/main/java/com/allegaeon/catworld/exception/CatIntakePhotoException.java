package com.allegaeon.catworld.exception;

import com.allegaeon.catworld.dto.CatIntakeDtos.SubmittedPhotoPart;
import lombok.Getter;

@Getter
public class CatIntakePhotoException extends CatPhotoException {
    private final SubmittedPhotoPart photo;

    public CatIntakePhotoException(CatPhotoErrorCode code, SubmittedPhotoPart photo) {
        super(code);
        this.photo = photo;
    }

    public CatIntakePhotoException(CatPhotoException cause, SubmittedPhotoPart photo) {
        this(cause.getCode(), photo);
        initCause(cause);
    }
}
