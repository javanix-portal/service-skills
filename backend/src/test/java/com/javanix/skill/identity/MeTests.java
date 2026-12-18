package com.javanix.skill.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.javanix.portal.testkit.Api;
import com.javanix.skill.identity.internal.persistence.UserRepository;
import com.javanix.skill.testkit.IntegrationTest;
import com.javanix.skill.testkit.TestUsers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

@IntegrationTest
class MeTests {

    @Autowired Api api;
    @Autowired TestUsers users;
    @Autowired UserRepository userRepository;

    @Test
    void meIsPerUserAndHasNoAuthMode() {
        var f = users.two();
        var a = api.as(f.a()).get("/api/v1/me").expect(200);

        assertThat(a.<String>json("$.id")).isEqualTo(f.a().id().toString());
        assertThat(a.<String>json("$.displayName")).isEqualTo("Name " + f.a().id());
        assertThat(a.body()).doesNotContain("authMode").doesNotContain("timeZone").doesNotContain("locale");
        assertThat(api.as(f.b()).get("/api/v1/me").<String>json("$.id")).isEqualTo(f.b().id().toString());
    }
    @Test
    void existingSessionsCannotReadDeletedOrDisabledAccounts() {
        var deleted = users.create();
        var disabled = users.create();
        api.as(deleted).get("/api/v1/me").expect(200);
        api.as(disabled).get("/api/v1/me").expect(200);
        userRepository.deleteById(deleted.id());
        users.setDisabled(disabled.id(), true);

        api.as(deleted).get("/api/v1/me").expectProblem(401, "unauthorized");
        api.as(disabled).get("/api/v1/me").expectProblem(401, "unauthorized");
    }
}
