package com.javanix.skill.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.javanix.skill.identity.internal.AccountService;
import com.javanix.skill.identity.internal.persistence.CredentialRepository;
import com.javanix.skill.identity.internal.persistence.UserRepository;
import com.javanix.skill.settings.internal.UserSettingsRepository;
import com.javanix.skill.testkit.IntegrationTest;
import com.javanix.skill.testkit.TestUsers;
import jakarta.persistence.EntityManager;
import jakarta.persistence.metamodel.EntityType;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.session.FindByIndexNameSessionRepository;

/**
 * The IdP's account-deleted notice ends in {@code AccountService.erase(sub)} (the library's {@code AccountErasure}); the
 * subject is the {@code oidc} credential's {@code external_id}.
 */
@IntegrationTest
class AccountErasureTests {

    @Autowired AccountService accounts;
    @Autowired TestUsers users;
    @Autowired CredentialRepository credentials;
    @Autowired UserRepository userRepository;
    @Autowired UserSettingsRepository settings;
    @Autowired EntityManager entityManager;
    @Autowired FindByIndexNameSessionRepository<?> sessionsByUser;

    @Test
    void eraseRemovesThatUsersRowsAndSessionsAndNothingOfTheOther() {
        var f = users.two();
        var otherDevice = users.sessionFor(f.a().id());
        var subA = credentials.findByUserId(f.a().id()).getFirst().getExternalId();
        assertThat(tablesWithUserId()).contains("CredentialEntity", "UserSettingsEntity", "ItemEntity", "EdgeEntity");

        accounts.erase(subA);

        for (var table : tablesWithUserId()) {
            assertThat(count(table, f.a().id())).as(table).isZero();
        }
        assertThat(userRepository.existsById(f.a().id())).isFalse();
        assertThat(sessionsByUser.findByPrincipalName(f.a().id().toString())).isEmpty();
        assertThat(otherDevice.sessionId()).isNotBlank();

        assertThat(userRepository.existsById(f.b().id())).isTrue();
        assertThat(credentials.findByUserId(f.b().id())).hasSize(1);
        assertThat(settings.findById(f.b().id())).isPresent();
        for (var table : tablesWithUserId()) {
            assertThat(count(table, f.b().id())).as(table + " of the other user").isNotNegative();
        }
        assertThat(sessionsByUser.findByPrincipalName(f.b().id().toString())).isNotEmpty();
    }

    @Test
    void unknownSubjectIsANoOpAndARedeliveryIsHarmless() {
        var f = users.two();
        var subA = credentials.findByUserId(f.a().id()).getFirst().getExternalId();

        accounts.erase("no-such-subject");
        assertThat(userRepository.existsById(f.a().id())).isTrue();
        assertThat(userRepository.existsById(f.b().id())).isTrue();

        accounts.erase(subA);
        accounts.erase(subA);
        assertThat(userRepository.existsById(f.a().id())).isFalse();
        assertThat(userRepository.existsById(f.b().id())).isTrue();
    }

    private long count(String entity, java.util.UUID userId) {
        return entityManager.createQuery("select count(e) from " + entity + " e where e.userId = :id", Long.class)
                .setParameter("id", userId).getSingleResult();
    }

    private List<String> tablesWithUserId() {
        var names = entityManager.getMetamodel().getEntities().stream()
                .filter(e -> e.getAttributes().stream().anyMatch(a -> a.getName().equals("userId")))
                .map(EntityType::getName).toList();
        assertThat(names).isNotEmpty();
        return names;
    }
}
