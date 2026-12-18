package com.javanix.skill.identity;

import static org.assertj.core.api.Assertions.assertThat;

import com.javanix.skill.identity.internal.persistence.CredentialRepository;
import com.javanix.portal.testkit.Api;
import com.javanix.portal.testkit.Api.Res;
import com.javanix.skill.testkit.IntegrationTest;
import com.javanix.portal.testkit.OidcStub;
import com.javanix.skill.testkit.TestUsers;
import com.javanix.portal.identity.UserPrincipal;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import jakarta.servlet.http.Cookie;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.session.SessionRepository;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.web.util.UriComponentsBuilder;
import org.springframework.web.util.UriUtils;

/** App login/persistence wiring. Shared protocol rejection cases live in portal:identity LoginFlowTests;
 * the fake provider is tested in portal:testkit OidcStubTests. */
@IntegrationTest
@RecordApplicationEvents
@ExtendWith(OutputCaptureExtension.class)
class OidcLoginTests {

    static final String CALLBACK = "/api/v1/auth/oidc/callback?";
    @Autowired Api api;
    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired SessionRepository<?> sessions;
    @Autowired CredentialRepository credentials;
    @Autowired OidcStub idp;
    @Autowired ApplicationEvents events;

    /** The authorization redirect the browser would follow, and the pre-auth session it belongs to. */
    record Started(Cookie session, String location, String state) {
    }

    @AfterEach
    void resetStub() {
        idp.failTokenEndpoint = false;
        idp.signWithForeignKey = false;
    }

    @Test
    void firstLoginCreatesUserAndCredentialAndAFreshSession() {
        var sub = newSub();
        var started = start();
        idp.issueCode("c1", started.location(), c -> c.subject(sub));
        var done = callback(started, "code=c1&state=" + started.state()).expect(302);
        var fresh = done.cookie("SESSION");

        assertThat(done.header("Location")).isEqualTo("/");
        assertThat(fresh.getValue()).as("session fixation").isNotEqualTo(started.session().getValue());
        api.withCookie(started.session()).get("/api/v1/me").expect(401);
        var me = api.withCookie(fresh).get("/api/v1/me").expect(200);
        assertThat(me.<String>json("$.displayName")).isEqualTo("Octo Cat");
        assertThat(me.<String>json("$.avatarUrl")).isEqualTo("https://a/x.png");
        var credential = credentials.findByTypeAndExternalId("oidc", sub).orElseThrow();
        assertThat(credential.getUserId().toString()).isEqualTo(me.<String>json("$.id"));
        // the sample tree is created by the sign-up event: more than the root alone
        assertThat(api.withCookie(fresh).get("/api/v1/tree").expect(200).<List<?>>json("$.items").size()).isGreaterThan(1);
    }

    @Test
    void newSubCreatesOneUserAndPublishesTheEventOnceSecondLoginReusesIt() {
        var sub = newSub();
        var first = login(sub, c -> { }).expect(302).cookie("SESSION");
        var firstId = api.withCookie(first).get("/api/v1/me").expect(200).<String>json("$.id");
        var second = login(sub, c -> { }).expect(302).cookie("SESSION");
        var secondId = api.withCookie(second).get("/api/v1/me").expect(200).<String>json("$.id");

        assertThat(secondId).isEqualTo(firstId);
        assertThat(events.stream(UserCreatedEvent.class).filter(e -> e.userId().toString().equals(firstId)))
                .hasSize(1);
        assertThat(credentials.findByUserId(UUID.fromString(firstId))).hasSize(1);
    }

    @Test
    void renamedProfileUpdatesTheCredentialMetadataOnly() {
        var sub = newSub();
        login(sub, c -> c.claim("preferred_username", "old").claim("name", "Old").claim("picture", "https://a/1.png"))
                .expect(302);
        var userId = credentials.findByTypeAndExternalId("oidc", sub).orElseThrow().getUserId();
        login(sub, c -> c.claim("preferred_username", "new").claim("name", "New").claim("picture", "https://a/2.png"))
                .expect(302);

        var credential = credentials.findByTypeAndExternalId("oidc", sub).orElseThrow();
        assertThat(credential.getUserId()).isEqualTo(userId);
        assertThat(credential.login() + "|" + credential.name() + "|" + credential.avatarUrl())
                .isEqualTo("new|New|https://a/2.png");
    }

    @Test
    void missingNameFallsBackToTheLoginAndNoPictureIsNull() {
        var sub = newSub();
        var fresh = login(sub, c -> c.claim("name", null).claim("picture", null)).expect(302).cookie("SESSION");

        var me = api.withCookie(fresh).get("/api/v1/me").expect(200);
        assertThat(me.<String>json("$.displayName")).isEqualTo("octo");
        assertThat(me.<String>json("$.avatarUrl")).isNull();
    }

    @Test
    void sessionIsShortLivedBeforeLoginAndFullTtlAfterwards() {
        var started = start();
        assertThat(maxInactive(started.session())).isEqualTo(600);

        idp.issueCode("c2", started.location());
        var done = callback(started, "code=c2&state=" + started.state()).expect(302);

        assertThat(maxInactive(done.cookie("SESSION"))).isEqualTo(30 * 24 * 3600);
        assertThat(done.setCookie("SESSION")).contains("HttpOnly", "SameSite=Lax", "Max-Age=2592000");
    }

    @Test
    void badSignatureFailsGenerically() {
        idp.signWithForeignKey = true;
        var sub = newSub();

        assertFailed(login(sub, c -> { }));
        assertThat(credentials.findByTypeAndExternalId("oidc", sub)).isEmpty();
    }

    @Test
    void disabledAccountFails() {
        var sub = newSub();
        login(sub, c -> { }).expect(302);
        var userId = credentials.findByTypeAndExternalId("oidc", sub).orElseThrow().getUserId();
        users.setDisabled(userId, true);

        assertFailed(login(sub, c -> { }));
    }

    @ParameterizedTest
    @ValueSource(strings = {"ru,en;q=0.5", "uk-UA", "de"})
    void signUpLocaleComesFromTheCallbacksAcceptLanguage(String header) throws Exception {
        var started = start();
        idp.issueCode("loc", started.location(), c -> c.subject(newSub()));
        var done = new Res(mvc.perform(MockMvcRequestBuilders.get(CALLBACK + "code=loc&state=" + started.state())
                .cookie(started.session()).header("Accept-Language", header)).andReturn().getResponse()).expect(302);

        var expected = header.startsWith("ru") ? "ru" : header.startsWith("uk") ? "uk" : "en";
        assertThat(api.withCookie(done.cookie("SESSION")).get("/api/v1/settings").expect(200).<String>json("$.locale"))
                .isEqualTo(expected);
    }

    @Test
    void tokensAndSecretAreNeverLoggedOrStored(CapturedOutput output) {
        var fresh = login(newSub(), c -> { }).expect(302).cookie("SESSION");
        assertFailed(login(newSub(), c -> c.issuer("http://evil.example")));

        // "eyJ" opens every serialized JWT; the session keeps the ID token string (the logout hint) and nothing else
        assertThat(output.getAll()).doesNotContain(OidcStub.ACCESS_TOKEN, OidcStub.CLIENT_SECRET, "eyJ");
        var session = sessions.findById(sessionId(fresh));
        assertThat(session).isNotNull();
        for (var name : session.getAttributeNames()) {
            assertThat(String.valueOf(session.<Object>getAttribute(name))).as(name)
                    .doesNotContain(OidcStub.ACCESS_TOKEN);
        }
        assertThat(credentials.findAll()).noneMatch(c -> String.valueOf(c.getData()).contains("eyJ"));
    }

    @Test
    void sessionStoreRoundTripsThePrincipalWithItsIdToken() throws Exception {
        var sub = newSub();
        var fresh = login(sub, c -> { }).expect(302).cookie("SESSION");

        // findById deserializes the row written by the real JDBC store
        var session = sessions.findById(sessionId(fresh));
        var context = session.<SecurityContext>getAttribute("SPRING_SECURITY_CONTEXT");
        var principal = (UserPrincipal) context.getAuthentication().getPrincipal();
        // only the token string is stored, not the parsed token
        assertThat(principal.idToken()).isInstanceOf(String.class);
        assertThat(SignedJWT.parse(principal.idToken()).getJWTClaimsSet().getSubject()).isEqualTo(sub);
    }

    @Test
    void logoutReturnsTheEndSessionUrlWithTheStoredHintAndEndsTheSession(CapturedOutput output) throws Exception {
        var sub = newSub();
        var fresh = login(sub, c -> { }).expect(302).cookie("SESSION");

        var out = api.withCookie(fresh).post("/api/v1/auth/logout").expect(200);

        var url = UriComponentsBuilder.fromUriString(out.<String>json("$.redirectUrl")).build();
        assertThat(url.getScheme() + "://" + url.getHost() + ":" + url.getPort() + url.getPath())
                .isEqualTo(idp.issuer() + "/connect/logout");
        var hint = UriUtils.decode(url.getQueryParams().getFirst("id_token_hint"), StandardCharsets.UTF_8);
        assertThat(SignedJWT.parse(hint).getJWTClaimsSet().getSubject()).isEqualTo(sub);
        assertThat(UriUtils.decode(url.getQueryParams().getFirst("post_logout_redirect_uri"), StandardCharsets.UTF_8))
                .isEqualTo("http://localhost/");
        assertThat(url.getQueryParams()).doesNotContainKey("state");
        assertThat(out.cookie("SESSION").getMaxAge()).isZero();
        api.withCookie(fresh).get("/api/v1/me").expectProblem(401, null);
        assertThat(output.getAll()).doesNotContain(hint);
    }

    @Test
    void behindAProxyThatTerminatesHttpsTheCookiesAreSecure() {
        var https = api.withHeader("X-Forwarded-Proto", "https");
        var res = https.get("/oauth2/authorization/idp");
        assertThat(res.raw().getStatus()).isIn(302, 303); // behind a proxy the framework's forwarded-header filter turns a 302 into a 303
        var location = res.header("Location");
        var state = UriUtils.decode(UriComponentsBuilder.fromUri(URI.create(location)).build().getQueryParams().getFirst("state"),
                StandardCharsets.UTF_8);
        assertThat(res.setCookie("SESSION")).contains("Secure", "HttpOnly", "SameSite=Lax");
        idp.issueCode("secure-1", location, c -> c.subject(newSub()));

        var done = https.withCookie(res.cookie("SESSION")).get(CALLBACK + "code=secure-1&state=" + state);
        assertThat(done.raw().getStatus()).isIn(302, 303);

        // Max-Age is the session timeout (spring.session.timeout, 30 days)
        assertThat(done.setCookie("SESSION")).contains("Secure", "HttpOnly", "SameSite=Lax", "Max-Age=2592000");
        // (MockMvc does not render SameSite of the CSRF cookie; on a real server it is "Secure; SameSite=Lax", checked by hand)
        assertThat(https.get("/").setCookie("XSRF-TOKEN")).contains("Secure");
    }

    @Test
    void overPlainHttpTheCookiesAreNotSecureSoLocalDevelopmentWorks() {
        var res = api.get("/oauth2/authorization/idp").expect(302);

        assertThat(res.setCookie("SESSION")).doesNotContain("Secure").contains("HttpOnly");
        assertThat(api.get("/").setCookie("XSRF-TOKEN")).doesNotContain("Secure");
    }

    private Started start() {
        var res = api.get("/oauth2/authorization/idp").expect(302);
        var location = res.header("Location");
        var uri = URI.create(location);
        var query = UriComponentsBuilder.fromUri(uri).build().getQueryParams();
        assertThat(location).startsWith(idp.issuer() + "/oauth2/authorize?");
        assertThat(query.getFirst("client_id")).isEqualTo(OidcStub.CLIENT_ID);
        assertThat(query.getFirst("scope")).isEqualTo("openid%20profile");
        assertThat(query.getFirst("response_type")).isEqualTo("code");
        assertThat(query.getFirst("nonce")).isNotBlank();
        assertThat(query.getFirst("redirect_uri")).endsWith("/api/v1/auth/oidc/callback");
        // the stub rejects a code exchange without the matching verifier, so a completed login proves PKCE is sent
        assertThat(query.getFirst("code_challenge_method")).isEqualTo("S256");
        return new Started(res.cookie("SESSION"), location,
                UriUtils.decode(query.getFirst("state"), StandardCharsets.UTF_8));
    }

    private Res callback(Started started, String query) {
        return api.withCookie(started.session()).get(CALLBACK + query);
    }

    private Res login(String sub, Consumer<JWTClaimsSet.Builder> tweak) {
        var started = start();
        var code = UUID.randomUUID().toString();
        idp.issueCode(code, started.location(), c -> {
            c.subject(sub);
            tweak.accept(c);
        });
        return callback(started, "code=" + code + "&state=" + started.state());
    }

    private static String newSub() {
        return "sub-" + UUID.randomUUID();
    }

    // a failed login may expire the pre-auth cookie, but must never set a live one
    private static void assertFailed(Res res) {
        res.expect(302);
        assertThat(res.header("Location")).isEqualTo("/login?error");
        var cookie = res.cookie("SESSION");
        assertThat(cookie == null || cookie.getMaxAge() == 0).as("no live SESSION cookie").isTrue();
    }

    private int maxInactive(Cookie session) {
        return (int) sessions.findById(sessionId(session)).getMaxInactiveInterval().toSeconds();
    }

    private static String sessionId(Cookie session) {
        return new String(Base64.getDecoder().decode(session.getValue()), StandardCharsets.UTF_8);
    }
}
