package com.javanix.skill.identity.internal.web;

import com.javanix.skill.api.MeApi;
import com.javanix.skill.api.model.AccountExport;
import com.javanix.skill.api.model.Me;
import com.javanix.skill.identity.AccountExportContributor;
import com.javanix.portal.identity.AccountEndpoints;
import com.javanix.portal.identity.CurrentUserProvider;
import jakarta.servlet.http.HttpSession;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.BiFunction;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

@RestController
class MeController implements MeApi {

    private final CurrentUserProvider currentUser;
    private final AccountEndpoints endpoints;
    private final IdentityMapper mapper;
    private final List<AccountExportContributor> contributors;
    // Spring's injectable proxy for the current request's session
    private final HttpSession session;

    MeController(CurrentUserProvider currentUser, AccountEndpoints endpoints, IdentityMapper mapper,
            List<AccountExportContributor> contributors, HttpSession session) {
        this.currentUser = currentUser;
        this.endpoints = endpoints;
        this.mapper = mapper;
        this.contributors = contributors;
        this.session = session;
    }

    @Override
    public ResponseEntity<Me> getMe() {
        return ResponseEntity.ok(mapper.toMe(currentUser.current()));
    }

    @Override
    public ResponseEntity<Void> deleteMe() {
        endpoints.deleteMe(session);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<AccountExport> exportMe() {
        return endpoints.export("skill", (user, exportedAt) -> {
            var id = user.id();
            var export = new AccountExport(exportedAt, mapper.toMe(user),
                    section(id, AccountExportContributor::settings, "settings"));
            contributors.stream().flatMap(c -> c.tree(id).stream()).findFirst().ifPresent(export::setTree);
            return export;
        });
    }

    private <T> T section(UUID id, BiFunction<AccountExportContributor, UUID, Optional<T>> section, String name) {
        return contributors.stream().flatMap(c -> section.apply(c, id).stream()).findFirst()
                .orElseThrow(() -> new IllegalStateException("no " + name + " contributor"));
    }
}
