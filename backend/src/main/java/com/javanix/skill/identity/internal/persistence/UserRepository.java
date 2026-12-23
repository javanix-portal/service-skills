package com.javanix.skill.identity.internal.persistence;

import com.javanix.portal.identity.PortalAccountState;
import com.javanix.portal.identity.PortalAccountStore;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

/** Keyed by the user's own id; no finder can return another user's row without that id. */
public interface UserRepository extends JpaRepository<UserEntity, UUID>, PortalAccountStore {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<UserEntity> findForUpdateById(UUID id);

    @Override
    default Optional<PortalAccountState> loadAccountState(UUID id) {
        return findById(id).map(user -> new PortalAccountState(user.isDisabled()));
    }

    @Override
    default void createAccount(UUID id, Instant createdAt) {
        saveAndFlush(new UserEntity(id, createdAt));
    }

    @Override
    default void deleteAccount(UUID id) {
        deleteById(id);
    }
}
