# syntax=docker/dockerfile:1
# Skill Tree: JVM + AOT + tuned flags on a jlink-minimized Java runtime (design: docs/openspec/changes/portal-integration/design.md section 7).
# Build: docker build -f deploy/Dockerfile --secret id=npm_token,env=NODE_AUTH_TOKEN .
# Base images are pinned by digest (the tag is the human-readable part; Dependabot, ecosystem docker, proposes updates).
# alpine gets `apk upgrade` at build time, so security fixes of the packages still arrive.
# The jlink and runtime stages are the same in the four Java services (service-idp, -rwx, -skills, -pinmap): change one, change all.

FROM node:26-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb AS frontend-build
WORKDIR /app
COPY api/ api/
COPY frontend/ frontend/
WORKDIR /app/frontend
# .npmrc (legacy-peer-deps, @javanix-portal registry) is read from frontend/;
# the token is a build secret (docker build --secret id=npm_token), read only for this
# command, so it reaches neither a layer nor the image history
RUN --mount=type=cache,target=/root/.npm \
    --mount=type=secret,id=npm_token \
    NODE_AUTH_TOKEN="$(cat /run/secrets/npm_token 2>/dev/null || true)" npm ci
ARG APP_VERSION=dev
RUN VITE_APP_VERSION=$APP_VERSION npm run build

FROM gradle:9.9.3-jdk25@sha256:eac075c62b05b8129307dace8bdfd5da4e7c9c87ef0fc896324ef1608bab8742 AS backend-build
WORKDIR /src
COPY backend/ backend/
COPY api/ api/
COPY --from=frontend-build /app/frontend/dist /frontend-dist
WORKDIR /src/backend
ARG APP_VERSION=dev
ARG GIT_SHA=unknown
# bootJar runs processAot (management.server.port=8081 is passed to it in build.gradle.kts) and packs the AOT output;
# the wrapper pins the Gradle version, the image only supplies JDK 25
RUN --mount=type=cache,target=/root/.gradle \
    ./gradlew bootJar -PfrontendDist=/frontend-dist -PappVersion=$APP_VERSION -PgitSha=$GIT_SHA --no-daemon

# jlink must run on a musl JDK to match the alpine runtime stage.
FROM eclipse-temurin:25-jdk-alpine@sha256:22edbb1021420ae6e248519d1af07577742314d67d4c60fcbb2e285b7e47fa78 AS jlink
COPY --from=backend-build /src/backend/build/libs/skills.jar /app.jar
# module list: what jdeps finds in the app and its libraries, plus the modules that are loaded reflectively;
# a gap shows as NoClassDefFoundError at a feature's first use, not at startup
RUN java -Djarmode=tools -jar /app.jar extract --destination /x >/dev/null && \
    MODS=$(jdeps --ignore-missing-deps --multi-release 25 --print-module-deps --class-path '/x/lib/*' /x/app.jar) && \
    echo "jdeps modules: $MODS" && \
    jlink --add-modules "$MODS,jdk.crypto.ec,jdk.unsupported,java.management,java.naming,java.sql,java.xml,java.logging,java.security.jgss,java.instrument,jdk.zipfs" \
          --strip-debug --no-man-pages --no-header-files --compress=zip-6 --output /jre

FROM alpine:3@sha256:69447917796609cfd4bc55d0e4989e311549510ca3c5ee4eb768e25dce5f78bc
ARG APP_VERSION=dev
ARG GIT_SHA=unknown
# "created" is added by docker/metadata-action in CI
LABEL org.opencontainers.image.source="https://github.com/davydov-vyacheslav/javanix-skills" \
      org.opencontainers.image.version=$APP_VERSION \
      org.opencontainers.image.revision=$GIT_SHA
# numeric uid: the chart sets runAsNonRoot, which the kubelet can only verify for a number
RUN addgroup -S app && adduser -S -u 10001 app -G app && apk upgrade --no-cache && apk add --no-cache zlib
COPY --from=jlink /jre /opt/jre
COPY --from=jlink /app.jar /app.jar
# Measured on the arm64 k3d on 2026-12-03 (soak median 267 MB RSS, highest 269 MB); the measurement scripts and notes were
# removed, load and performance tests are to be done centrally (infrastructure TODO). Re-check on amd64 after the first deploy. Caps: -Xmx96m is the rule floor (live set about
# 27 MB), code cache 32m (14 MB used), direct 16m, metaspace 128m (88 MB used). The two heap-free ratios let the serial
# collector give heap back after a collection (the largest single lever, about 13 MB); compact object headers save about 4 MB
# (they disable the default CDS archive, which the jlink runtime does not carry anyway). ExitOnOutOfMemoryError ends the
# container on an OOM so that Kubernetes restarts it.
# This is the only place of the flags; the chart value javaOpts replaces the whole variable.
ENV JAVA_TOOL_OPTIONS="-Dspring.aot.enabled=true -XX:+UseSerialGC -Xmx96m -Xss512k -XX:MaxMetaspaceSize=128m -XX:ReservedCodeCacheSize=32m -XX:TieredStopAtLevel=1 -XX:MaxDirectMemorySize=16m -XX:MinHeapFreeRatio=10 -XX:MaxHeapFreeRatio=20 -XX:+UseCompactObjectHeaders -XX:+ExitOnOutOfMemoryError"
USER 10001
# AOT decides at build time that the management server exists; without a port at runtime the app fails to start.
# The chart sets the same value; this keeps a bare `docker run` working.
ENV MANAGEMENT_SERVER_PORT=8081
EXPOSE 8080 8081
ENTRYPOINT ["/opt/jre/bin/java", "-jar", "/app.jar"]
