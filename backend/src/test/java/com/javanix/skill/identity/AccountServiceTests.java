package com.javanix.skill.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.javanix.portal.identity.ExternalProfile;
import com.javanix.portal.identity.PortalAccountManager;
import com.javanix.skill.identity.internal.persistence.UserRepository;
import com.javanix.skill.settings.internal.UserSettingsRepository;
import com.javanix.skill.testkit.IntegrationTest;
import com.javanix.skill.testkit.TestUsers;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

@IntegrationTest
class AccountServiceTests {

    @Autowired PortalAccountManager accounts;
    @Autowired UserRepository usersRepo;
    @Autowired TestUsers users;
    @Autowired UserSettingsRepository settings;
    @Autowired JdbcTemplate jdbc;

    @Test
    void loginUsesTheIdpSubjectAsTheLocalUserId() {
        var sub = newExternalId();
        assertThat(login(profile(sub, "idp-user", null, null))).isEqualTo(UUID.fromString(sub));
    }

    @Test
    void concurrentFirstLoginsOfOneSubCreateOneUser() {
        var ext = newExternalId();
        var pool = Executors.newFixedThreadPool(8);
        try {
            var ids = IntStream.range(0, 8)
                    .mapToObj(i -> pool.submit(() -> login(profile(ext, "racer", "Racer", null))))
                    .toList().stream().map(f -> {
                        try {
                            return f.get();
                        } catch (Exception e) {
                            throw new AssertionError(e);
                        }
                    }).toList();

            assertThat(ids).containsOnly(ids.getFirst());
            assertThat(usersRepo.findById(UUID.fromString(ext))).isPresent();
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void firstLoginFixesTheLocaleFromTheSignUpLocaleAndLaterLoginsDoNotChangeIt() {
        var ext = newExternalId();
        var userId = accounts.loginOrCreate(profile(ext, "ivan", null, null), "ru");
        accounts.loginOrCreate(profile(ext, "ivan", null, null), "uk");

        assertThat(storedLocale(userId)).isEqualTo("ru");
    }

    private String storedLocale(UUID userId) {
        return settings.findById(userId).orElseThrow().getLocale();
    }

    private UUID login(ExternalProfile profile) {
        return accounts.loginOrCreate(profile, "en");
    }

    private static String newExternalId() {
        return UUID.randomUUID().toString();
    }

    private static ExternalProfile profile(String ext, String login, String name, String avatar) {
        return new ExternalProfile(ext, login, name, avatar);
    }

}
