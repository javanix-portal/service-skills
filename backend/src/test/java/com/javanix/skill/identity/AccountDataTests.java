package com.javanix.skill.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.javanix.skill.identity.internal.persistence.UserRepository;
import com.javanix.skill.settings.internal.UserSettingsRepository;
import com.javanix.portal.testkit.Api;
import com.javanix.skill.testkit.IntegrationTest;
import com.javanix.skill.testkit.TestUsers;
import java.util.List;
import jakarta.persistence.metamodel.EntityType;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import jakarta.persistence.EntityManager;
import org.springframework.session.FindByIndexNameSessionRepository;

@IntegrationTest
class AccountDataTests {

    @Autowired Api api;
    @Autowired TestUsers users;
    @Autowired EntityManager entityManager;
    @Autowired UserRepository userRepository;
    @Autowired UserSettingsRepository settings;
    @Autowired FindByIndexNameSessionRepository<?> sessionsByUser;

    @Test
    void deleteRemovesEveryUserRowAndEverySessionOfThatUserOnly() {
        var f = users.two();
        var otherDevice = users.sessionFor(f.a().id());
        // not vacuous: the zero-rows assertion below runs over these tables, and they have rows to lose
        assertThat(tablesWithUserId()).contains("UserSettingsEntity", "ItemEntity", "EdgeEntity");

        api.as(f.a()).delete("/api/v1/me").expect(204);

        for (var table : tablesWithUserId()) {
            assertThat(entityManager.createQuery("select count(e) from " + table + " e where e.userId = :id", Long.class)
                    .setParameter("id", f.a().id()).getSingleResult()).as(table).isZero();
        }
        assertThat(userRepository.existsById(f.a().id())).isFalse();
        assertThat(sessionsByUser.findByPrincipalName(f.a().id().toString())).isEmpty();
        api.as(f.a()).get("/api/v1/me").expect(401);
        api.as(otherDevice).get("/api/v1/me").expect(401);

        assertThat(settings.findById(f.b().id())).isPresent();
        api.as(f.b()).get("/api/v1/me").expect(200);
    }

    @Test
    void exportIsAnAttachmentWithADatedFileName() {
        var user = users.create();
        var res = api.as(user).get("/api/v1/me/export").expect(200);

        assertThat(res.header("Content-Disposition")).startsWith("attachment")
                .containsPattern("filename=\"skill-export-\\d{4}-\\d{2}-\\d{2}\\.json\"");
    }

    @Test
    void exportIsScopedToTheCallerAndHasNoSessionData() {
        var f = users.two();
        var export = api.as(f.a()).get("/api/v1/me/export").expect(200);

        assertThat(export.<String>json("$.user.id")).isEqualTo(f.a().id().toString());
        assertThat(export.<String>json("$.settings.userId")).isEqualTo(f.a().id().toString());
        assertThat(export.<String>json("$.settings.timezone")).isEqualTo("Europe/Berlin");
        assertThat(export.<String>json("$.exportedAt")).isNotBlank();
        assertThat(export.body()).doesNotContain(f.b().id().toString(), f.a().sessionId())
                .doesNotContainIgnoringCase("session");
        assertThat(api.as(f.b()).get("/api/v1/me/export").<String>json("$.user.id")).isEqualTo(f.b().id().toString());
    }

    /** Entities owned by a user; the metamodel keeps a new user-owned entity from escaping the check. */
    private List<String> tablesWithUserId() {
        var names = entityManager.getMetamodel().getEntities().stream()
                .filter(e -> e.getAttributes().stream().anyMatch(a -> a.getName().equals("userId")))
                .map(EntityType::getName).toList();
        assertThat(names).isNotEmpty();
        return names;
    }
}
