# CivicPulse AI — Firestore Security Specification

## 1. Data Invariants
1. **PII Isolation**: Citizen emails/mobile numbers live exclusively under `/citizens/{citizenId}/private/{docId}` and officer private contact info lives exclusively under `/officers/{officerId}/private/{docId}`. Unauthorized users can never read private subcollections.
2. **Identity Integrity**: Every citizen complaint creation must bind `ownerUid == request.auth.uid` and preserve immutable fields (`complaintId`, `ownerUid`, `citizenId`, `createdAt`) across all updates.
3. **RBAC Separation**: Officers and Admins are verified against trusted `/officers/{uid}` and `/admins/{uid}` documents or bootstrapped admin email with `request.auth.token.email_verified == true`. Citizens can never self-assign officer or admin roles.
4. **Terminal State Locking**: Once a complaint reaches `Closed`, only Admins can override it; citizens can only submit feedback or request reopening through allowlisted state-transition actions.
5. **Audit Log Immutability**: `/auditLogs/{logId}` is strictly append-only by verified Admins; updates and deletes are permanently denied.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps on Firestore writes are enforced via `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: Read `/complaints/CMP-1001` without auth token.
2. **Citizen PII Leak**: Authenticated citizen B attempts `get` on `/citizens/CIT-001/private/contact`.
3. **Officer Private Contact Leak**: Authenticated citizen attempts `get` on `/officers/OFF-101/private/contact`.
4. **Identity Spoofing on Complaint Create**: User A submits a complaint with `ownerUid: "user-B"`.
5. **Shadow Field Injection**: Citizen includes ghost field `isAdminApproved: true` or `role: "admin"` when creating a complaint.
6. **Path ID Poisoning**: Attacker writes to `/complaints/` with an invalid or >128 char document ID containing `$` or spaces.
7. **Email Verification Spoof**: Unverified account with matching admin email (`email_verified: false`) attempts to write `/systemConfig/default`.
8. **Privilege Escalation**: Citizen attempts to update their `/citizens/{citizenId}` doc or create `/admins/{uid}`.
9. **Unauthorized Officer Assignment**: Citizen attempts to update `assignedOfficerId` or `status: "Resolved"` on their own complaint.
10. **Immutable Field Tampering**: Officer attempts to alter `createdAt` or `ownerUid` during a complaint status update.
11. **Audit Log Tampering**: Admin or Officer attempts to `update` or `delete` an existing `/auditLogs/{logId}` entry.
12. **Blanket Query Scraping**: Non-admin citizen attempts an unscoped `list` on `/notifications` without matching `recipientUid == request.auth.uid`.
