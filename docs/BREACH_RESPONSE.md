# LYCANOR Personal Data Breach Response Runbook and Retention Policy

## 1. Breach Response Runbook

### Phase A: Detection and Initial Triage (0 to 4 Hours)
1. Identify the affected system (database, object storage, application server, third-party provider, or git repository).
2. Assign an Incident Commander from Lycanor engineering/security staff.
3. Open an isolated incident log (do not store raw secrets or sensitive personal data in chat tools).
4. Determine whether personal data, credentials, session tokens, or confidential client project materials are involved.

### Phase B: Containment and Evidence Preservation (4 to 24 Hours)
1. Rotate any exposed secrets immediately (`AUTH_SECRET`, `MFA_ENCRYPTION_KEY`, `DATABASE_URL`, storage keys, email keys, `LYCA_API_KEY`).
2. Invalidate active user sessions (`DELETE FROM sessions`) and require re-authentication if session signing keys or tokens were exposed.
3. Disable compromised accounts or API keys and preserve server/audit logs (`admin_audit_logs`, HTTP access logs) in read-only storage for investigation.
4. Confirm whether any unauthorized access occurred via private object storage or client intake records.

### Phase C: 72-Hour Assessment and Reporting Step
1. Within **72 hours** of becoming aware of a personal data breach, complete the impact assessment:
   - Categories and approximate count of affected users (`student`, `mentor`, `admin`) and client intake contacts.
   - Types of data exposed and potential risk to individuals.
   - Containment and mitigation steps completed.
2. Submit statutory breach notifications within **72 hours** where required under applicable law (including the Digital Personal Data Protection Act, 2023 and CERT-In reporting obligations in India, as confirmed by legal counsel).
3. Notify affected individuals and affected client contacts promptly in plain language describing what happened, what data was affected, actions already taken, and steps they should take (such as resetting passwords or rotating external credentials).

### Phase D: Recovery and Post-Incident Review (Within 7 Days)
1. Patch the root cause, add a regression test to the security test suite, and deploy the verified fix.
2. Re-run the full security verification suite (`npm run security:check`, secret scan, dependency audit, header scan).
3. Document lessons learned and update controls.

---

## 2. Data Retention and Deletion Rules

1. **Under-18 Sign-Up Attempts**: Blocked in memory prior to any database write. Zero personal data (no date of birth, no email, no IP-linked profile) is persisted.
2. **Discovered Underage Accounts**: If an existing account is confirmed to belong to someone under 18, staff immediately set status to `suspended_underage`, revoke all sessions, and purge all personal data across `profiles`, `posts`, `daily_learning_logs`, `messages`, `notifications`, `lyca_messages`, and `uploaded_files`.
3. **User Account Deletion**: Self-service account deletion revokes all sessions, removes user-owned personal records, deletes uploaded files from private object storage, and records a non-PII deletion audit timestamp.
4. **Short-Lived Auth Tokens**:
   - Email verification tokens expire after 24 hours and are single-use.
   - Password reset tokens expire after 30 minutes and are single-use.
   - Expired and used tokens are purged periodically.
5. **Rate Limit Counters and Logs**: Transient rate-limit buckets are pruned after window expiration; structured application logs must never contain passwords, tokens, raw DOB, or personal data.
6. **Client Intake Requests**: Rejected or unaccepted intake requests are purged or anonymized after 12 months unless converted to an active project or legally required to be retained.
