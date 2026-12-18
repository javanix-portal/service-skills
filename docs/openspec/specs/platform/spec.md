# Platform specification

Inherits [shared platform requirements v1](https://github.com/javanix-portal/infrastructure/blob/main/docs/contracts/application-platform-v1.md#verification)
and the [application/platform contract v1](https://github.com/javanix-portal/infrastructure/blob/main/docs/contracts/application-platform-v1.md).
These define build/AOT, deployment/secrets, management/probes, runtime portal configuration,
schema management, local development and image/release requirements and scenarios.
App parameters/exceptions: [infra-contract](../../../infra-contract.md).
Existing implementation/deployment evidence remains in the portal-integration change; this consolidation
makes no new deployment or test claims. App-specific requirements follow.

### Requirement: Memory footprint
The container SHALL run the measured flag set (Spring AOT, `-XX:+UseSerialGC`, a `-Xmx` cap, `-Xss512k`, caps for metaspace, code cache and direct memory, `-XX:TieredStopAtLevel=1`, `-XX:+ExitOnOutOfMemoryError`), a small Hikari pool and capped Tomcat threads, defined once in the Dockerfile with the chart's `javaOpts` as an optional override. The final values, and the chart memory request and limit, SHALL be taken from a recorded measurement (RSS idle and after load on the documented dataset) and SHALL be re-measured after a Boot or JDK upgrade. The proposed target is about 200 MB RSS after load with a ceiling of 250 MB, to be confirmed after the measurement. AOT cache and native images SHALL NOT be used.

Measured once on the arm64 k3d on 2026-12-03 (soak median 267 MB, highest 269 MB, chart request 288Mi and limit 352Mi). The measurement scripts and notes were removed by the owner on 2026-12-03: systematic performance and load tests are to be done centrally for the portal (see the portal's `infrastructure/TODO.md`). Not verified: amd64.

#### Scenario: Measured limits
- WHEN the chart sets the memory request and limit
- THEN they equal the values derived from the recorded soak peak and median (request = median, limit = peak x 1.25, rounded up to 32Mi)

#### Scenario: Out of memory
- WHEN the heap or metaspace is exhausted
- THEN the JVM exits and Kubernetes restarts the container

#### Scenario: Tree read under load
- WHEN the documented load runs against the tuned image on the documented dataset
- THEN there are no errors or out-of-memory events and RSS after the soak is within the confirmed target
