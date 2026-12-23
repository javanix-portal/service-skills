/**
 * Module "identity": the local user-store adapter and account export. The shared {@code com.javanix.portal:identity}
 * library provides OIDC login, account lifecycle behavior, current-user access and the sign-up event. The service keeps
 * its JPA mapping, repositories, export contributor and web endpoints.
 */
@ApplicationModule(displayName = "Identity", allowedDependencies = {"common", "api"})
package com.javanix.skill.identity;

import org.springframework.modulith.ApplicationModule;
