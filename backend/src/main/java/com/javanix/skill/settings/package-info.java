/**
 * Module "settings": the user's single settings record (IANA timezone, UI locale) and its API. The record is
 * created with defaults (UTC, and the locale chosen at sign-up from the event) when the user is, by a synchronous
 * listener on {@code identity.UserCreatedEvent}. {@code SettingsService} is the published API; the tree module asks it for
 * the user's "today" (the date in their time zone).
 */
@ApplicationModule(displayName = "Settings", allowedDependencies = {"identity", "common", "api"})
package com.javanix.skill.settings;

import com.javanix.portal.identity.UserCreatedEvent;

import org.springframework.modulith.ApplicationModule;
