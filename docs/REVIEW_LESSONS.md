# Review lessons

Read [portal development standards](https://github.com/javanix-portal/infrastructure/blob/main/docs/standards/development.md) before writing code.
Common rules are enforced by PortalArchitectureRules from com.javanix.portal:testkit;
ArchitectureTests supplies this app's scopes/exceptions. Frozen baselines only shrink.
Fix shared facilities in shared-java-libs and release them; never copy them back into the app.

## Local rules

Tree model and locking rules live in the current tree spec, OpenAPI and the implemented ux-rework deltas. No additional exceptions to the shared review rules.
