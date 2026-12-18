package com.javanix.skill;

import com.javanix.portal.testkit.Api;
import com.javanix.skill.testkit.IntegrationTest;
import com.javanix.skill.testkit.TestUsers;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;

@IntegrationTest
class SecurityTests {

    @Autowired Api api;
    @Autowired TestUsers users;

    @ParameterizedTest
    @CsvSource({"GET,/api/v1/me", "DELETE,/api/v1/me", "GET,/api/v1/me/export",
            "GET,/api/v1/settings", "PATCH,/api/v1/settings"})
    void anonymousIsProblem401(String method, String path) {
        api.send(HttpMethod.valueOf(method), path, "{}").expectProblem(401, "unauthorized");
    }

    @ParameterizedTest
    @CsvSource({"POST,/api/v1/auth/logout", "DELETE,/api/v1/me", "PATCH,/api/v1/settings"})
    void mutationWithoutCsrfTokenIsProblem403AndChangesNothing(String method, String path) {
        var user = users.create();
        api.as(user).noCsrf().send(HttpMethod.valueOf(method), path, "{}").expectProblem(403, "csrf");
        api.as(user).get("/api/v1/me").expect(200);
    }

}
