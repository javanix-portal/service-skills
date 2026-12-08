package com.javanix.skill;

import static org.assertj.core.api.Assertions.assertThat;

import com.javanix.portal.testkit.Api;
import com.javanix.skill.testkit.IntegrationTest;
import com.javanix.skill.testkit.TestUsers;
import com.zaxxer.hikari.HikariDataSource;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.tomcat.autoconfigure.TomcatServerProperties;
import org.springframework.core.io.ClassPathResource;

/** Schema, static assets, probes, info and headers. SPA fixture: src/test/resources/static/index.html. */
@IntegrationTest
class PlatformTests {

    @Autowired Api api;
    @Autowired TestUsers users;
    @Autowired Flyway flyway;
    @Autowired DataSource dataSource;

    // a loaded context also means ddl-auto=validate passed
    @Test
    void baselineMigrationAndSessionTablesExist() throws Exception {
        var current = flyway.info().current();
        assertThat(current.getVersion().getVersion()).isEqualTo("001");
        assertThat(current.getState().isApplied()).isTrue();
        assertThat(current.getState().isFailed()).isFalse();

        try (var connection = dataSource.getConnection()) {
            for (var table : new String[] {"users", "credentials", "user_settings", "spring_session",
                    "spring_session_attributes"}) {
                try (var found = connection.getMetaData().getTables(connection.getCatalog(), connection.getSchema(), table, null)) {
                    assertThat(found.next()).as(table).isTrue();
                }
            }
        }
    }

    @Test
    void v001SessionDdlMatchesSpringSessionJdbc() throws Exception {
        var v001 = normalize(read("db/migration/V001__initial_schema.sql"));
        for (var statement : normalize(read("org/springframework/session/jdbc/schema-postgresql.sql")).split(";")) {
            assertThat(v001).contains(statement.strip());
        }
    }

    @Test
    void infoIsPublicAndCarriesVersionAndCommit() {
        var info = api.get("/api/v1/info").expect(200);

        assertThat(info.<String>json("$.version")).isEqualTo(System.getProperty("expected.version"));
        assertThat(info.<String>json("$.commit")).isEqualTo(System.getProperty("expected.commit"));
        assertThat(info.body()).doesNotContain("time");
    }

    @Test
    void unknownApiPathIsProblem404() {
        api.as(users.create()).get("/api/v1/nope").expectProblem(404, null);
    }

    @Test
    void spaFallbackServesIndexHtml() {
        var deepLink = api.get("/tree/42").expect(200);
        assertThat(deepLink.header("Cache-Control")).isEqualTo("no-cache");
        assertThat(deepLink.body()).contains("skill test");
        assertThat(api.get("/index.html").expect(200).body()).contains("skill test");
        // Boot forwards "/" to index.html; MockMvc does not follow forwards
        assertThat(api.get("/").expect(200).raw().getForwardedUrl()).isEqualTo("index.html");
    }

    @Test
    void oauthPathsAreNotTheSpaFallback() {
        // answered by Spring Security (redirect to the IdP), never index.html
        assertThat(api.get("/oauth2/authorization/idp").raw().getStatus()).isEqualTo(302);
    }

    @Test
    void contentSecurityPolicyIsOnPagesApiAndNotFound() {
        var user = api.as(users.create());
        var expected = new String[] {"default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
                "img-src 'self' data: https://avatars.githubusercontent.com https://auth.example.com https://*.example.com",
                "font-src 'self' data:", "connect-src 'self' https://auth.example.com", "object-src 'none'",
                "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"};
        for (var response : new Api.Res[] {api.get("/tree/42"), user.get("/api/v1/me"), user.get("/api/v1/nope")}) {
            assertThat(response.header("Content-Security-Policy")).contains(expected);
            assertThat(response.header("Referrer-Policy")).isEqualTo("no-referrer");
            assertThat(response.header("X-Content-Type-Options")).isEqualTo("nosniff");
        }
    }

    @Test
    void contentSecurityPolicyNamesNoHostBesidesTheAvatarCdnAndTheAppsOrigin() {
        var csp = api.get("/tree/42").header("Content-Security-Policy");
        var hosts = java.util.regex.Pattern.compile("https?://[^\\s;]+").matcher(csp).results()
                .map(java.util.regex.MatchResult::group).distinct().toList();
        assertThat(hosts).containsExactlyInAnyOrder("https://avatars.githubusercontent.com", "https://auth.example.com", "https://*.example.com");
    }

    // the SPA loads no worker and no blob: those stay closed (pinmap opens them for MapLibre)
    @Test
    void contentSecurityPolicyOpensNoWorkerAndNoBlob() {
        var csp = api.get("/tree/42").header("Content-Security-Policy");
        assertThat(csp).doesNotContain("worker-src").doesNotContain("blob:").doesNotContain("'unsafe-eval'");
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "/liveness", "/readiness"})
    void healthProbesArePublicAndUp(String probe) {
        assertThat(api.get("/actuator/health" + probe).expect(200).<String>json("$.status")).isEqualTo("UP");
    }

    // no management port in this context: the rest of the actuator stays on the app port, behind the session
    @Test
    void prometheusNeedsASessionWithoutManagementPort() {
        api.get("/actuator/prometheus").expectProblem(401, "unauthorized");
        api.as(users.create()).get("/actuator/prometheus").expect(200);
    }

    // only health and prometheus are exposed; GET /api/v1/info serves the version
    @Test
    void infoEndpointIsNotExposed() {
        api.as(users.create()).get("/actuator/info").expectProblem(404, null);
    }

    @Test
    void connectionAndThreadLimitsAreSet(@Autowired HikariDataSource hikari, @Autowired TomcatServerProperties tomcat) {
        assertThat(hikari.getMaximumPoolSize()).isEqualTo(4);
        assertThat(hikari.getMinimumIdle()).isEqualTo(1);
        assertThat(tomcat.getThreads().getMax()).isEqualTo(20);
        assertThat(tomcat.getThreads().getMinSpare()).isEqualTo(2);
    }

    @Test
    void csrfCookieIsReadableByScript() {
        var cookie = api.get("/").cookie("XSRF-TOKEN");
        assertThat(cookie).isNotNull();
        assertThat(cookie.isHttpOnly()).isFalse();
    }

    private static String read(String path) throws Exception {
        return new ClassPathResource(path).getContentAsString(StandardCharsets.UTF_8);
    }

    private static String normalize(String sql) {
        return Pattern.compile("--[^\\n]*").matcher(sql).replaceAll("").replaceAll("\\s+", " ")
                .replace("( ", "(").replace(" )", ")").toLowerCase();
    }
}
