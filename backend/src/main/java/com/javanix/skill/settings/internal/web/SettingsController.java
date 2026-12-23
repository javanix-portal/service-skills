package com.javanix.skill.settings.internal.web;

import com.javanix.skill.api.SettingsApi;
import com.javanix.skill.api.model.UpdateSettingsRequest;
import com.javanix.skill.api.model.UserSettings;
import com.javanix.portal.identity.CurrentUserProvider;
import com.javanix.skill.settings.internal.UserSettingsService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

@RestController
class SettingsController implements SettingsApi {

    private final CurrentUserProvider currentUser;
    private final UserSettingsService settings;
    private final SettingsMapper mapper;

    SettingsController(CurrentUserProvider currentUser, UserSettingsService settings, SettingsMapper mapper) {
        this.currentUser = currentUser;
        this.settings = settings;
        this.mapper = mapper;
    }

    @Override
    public ResponseEntity<UserSettings> getSettings() {
        return ResponseEntity.ok(mapper.toSettings(settings.get(currentUser.current().id())));
    }

    @Override
    public ResponseEntity<UserSettings> updateSettings(UpdateSettingsRequest request) {
        var row = settings.update(currentUser.current().id(), request.getTimezone(), request.getLocale());
        return ResponseEntity.ok(mapper.toSettings(row));
    }
}
