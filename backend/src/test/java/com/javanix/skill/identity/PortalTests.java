package com.javanix.skill.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.javanix.portal.testkit.Api;
import com.javanix.skill.testkit.IntegrationTest;
import com.javanix.skill.testkit.TestUsers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

@IntegrationTest
class PortalTests {

    @Autowired Api api;
    @Autowired TestUsers users;

    @Test
    void configuredUrlIsReturnedToASignedInUser() {
        var res = api.as(users.create()).get("/api/v1/portal").expect(200);
        assertThat(res.<String>json("$.appsUrl")).isEqualTo("https://auth.example.com/apps.json");
    }

    @Test
    void portalSettingsArePublicAndCarryOnlyTheAppsUrl() {
        var res = api.get("/api/v1/portal").expect(200);
        assertThat(res.<String>json("$.appsUrl")).isEqualTo("https://auth.example.com/apps.json");
        assertThat(res.body()).doesNotContain("privacyUrl").doesNotContain("termsUrl");
    }
}
