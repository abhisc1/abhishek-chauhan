# Security Specification — Neelam Textile

## 1. Data Invariants
1. **Identity Integrity**: Every created `MillUnit`, `Party`, `YarnEntry`, and `MonthlyBill` must set `createdBy == request.auth.uid`, and `createdBy` is immutable on update.
2. **Approval Gate**: An `operator` may only create `YarnEntry` documents with `status == "pending"`. Only an `admin` or designated `approver` may transition `status` to `"approved"` or `"rejected"`.
3. **Terminal State Locking**: Once a `YarnEntry` reaches `"approved"` or `"rejected"`, non-admin users cannot modify it. Once a `MonthlyBill` reaches `paymentStatus == "paid"`, non-admin users cannot alter it.
4. **PII Isolation**: `/users/{userId}` stores personal email/phone and is readable/writable strictly by `userId == request.auth.uid` or verified `admin`.
5. **No Self-Assigned Roles**: Users cannot create or mutate their own `/teamRoles/{userId}` document unless they are already a verified `admin`.
6. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on update.
7. **Multi-Unit Integrity**: `/units/{unitId}` is readable by verified team members and writable strictly by verified `admin`. Optional `unitId` on operational documents must pass `isValidId`.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on Entry**: Creating `/entries/e1` with an extra ghost field `isVerified: true`.
2. **Self-Approval Escalation**: Operator creating `/entries/e2` directly with `status: "approved"`.
3. **Unauthorized Approval Update**: Operator updating `/entries/e1` to change `status` from `"pending"` to `"approved"`.
4. **Post-Approval Tampering**: Operator modifying `netWeightKg` on an already `"approved"` entry.
5. **Identity Spoofing**: Creating `/parties/p1` with `createdBy: "other-user-uid"`.
6. **Role Self-Elevation**: Non-admin writing `/teamRoles/{ownUid}` with `role: "admin"`.
7. **PII Leak Attempt**: Non-admin reading `/users/another-user-uid`.
8. **Unverified Admin Spoofing**: Request claiming `email: "abhishek141992@gmail.com"` with `email_verified: false`.
9. **ID Poisoning**: Creating `/parties/../../evil$id` with illegal characters or >128 chars.
10. **Value Poisoning**: Updating `status` on `/entries/e1` with a non-enum string `"hacked"` or boolean `true`.
11. **Timestamp Forgery**: Creating `/bills/b1` with a client-forged past `createdAt` instead of `request.time`.
12. **Orphaned Entry**: Creating `/entries/e3` referencing a non-existent `partyId`.
