package com.javanix.skill.settings.internal;

import com.javanix.portal.identity.UserCreatedEvent;
import java.time.Clock;
import org.springframework.context.event.EventListener;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/** Synchronous on purpose: it runs in the sign-up transaction, so the user never exists without a settings record. */
@Component
class UserSettingsListener {

    private final UserSettingsRepository settings;

    private final Clock clock;

    UserSettingsListener(UserSettingsRepository settings, Clock clock) {
        this.settings = settings;
        this.clock = clock;
    }

    // first: the tree's sign-up listener reads the zone from this record
    @EventListener
    @Order(Ordered.HIGHEST_PRECEDENCE)
    void on(UserCreatedEvent event) {
        settings.save(new UserSettingsEntity(event.userId(), "UTC", event.locale(), clock.instant()));
    }
}
