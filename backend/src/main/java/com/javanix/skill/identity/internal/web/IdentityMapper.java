package com.javanix.skill.identity.internal.web;

import com.javanix.skill.api.model.Me;
import com.javanix.portal.identity.CurrentUser;
import java.net.URI;
import org.mapstruct.Mapper;

@Mapper(componentModel = "spring")
interface IdentityMapper {

    Me toMe(CurrentUser user);

    default URI uri(String value) {
        return value == null ? null : URI.create(value);
    }
}
