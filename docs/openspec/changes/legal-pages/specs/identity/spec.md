# identity specification (delta: legal-pages)

## ADDED Requirements

### Requirement: Erasure on the identity provider's account-deleted notice
When the identity provider deletes a portal account it SHALL be able to have this app erase the user's data: the shared library's back-channel endpoint, on a verified token carrying the event `urn:javanix-portal:event:account-deleted` and a `sub`, SHALL call `AccountErasure.erase(sub)`, implemented by `AccountService`. The subject is the `external_id` of the user's `oidc` credential. Erasure SHALL remove the same data as `DELETE /api/v1/me` (the user row with every user-owned table by cascade, and every session of the user) in one transaction, and only that user's. A subject without a credential SHALL be a successful no-op, so a redelivery succeeds. A failure SHALL propagate so that the library answers 5xx and the identity provider retries.

#### Scenario: Known subject
- WHEN `erase(sub)` is called for user A's `oidc` credential
- THEN no row of user A remains in any user-owned table, A's sessions are gone, and user B's rows and sessions are untouched

#### Scenario: Unknown subject and redelivery
- WHEN `erase` is called with a subject that has no credential, or twice for the same subject
- THEN it succeeds and changes nothing beyond the first erasure
