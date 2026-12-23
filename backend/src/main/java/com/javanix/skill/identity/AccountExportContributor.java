package com.javanix.skill.identity;

import com.javanix.skill.api.model.Tree;
import com.javanix.skill.api.model.UserSettings;
import java.util.Optional;
import java.util.UUID;

/**
 * Implemented by modules to add their section to {@code GET /me/export}: identity the profile, settings the
 * settings record, tree the items and edges. Each method receives the id of the caller and returns only that user's data;
 * session data is never exported.
 */
public interface AccountExportContributor {

    /** The user's settings record; exactly one contributor (the settings module) provides it. */
    default Optional<UserSettings> settings(UUID userId) {
        return Optional.empty();
    }

    /** The user's items and edges, as in {@code GET /tree}; optional, provided by the tree module. */
    default Optional<Tree> tree(UUID userId) {
        return Optional.empty();
    }
}
