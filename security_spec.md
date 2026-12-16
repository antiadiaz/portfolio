# Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Owner-Only Mutations**: Only the verified site owner (`request.auth.token.email_verified == true` and allowlisted owner email or admin document) can create, update, delete, or list unpublished/private documents across `site_content`, `projects`, and `media_assets`.
2. **Public Catalog Scoping**: Unauthenticated visitors may read `site_content/home_dev_design`, read/list `projects` **only when `resource.data.published == true`**, and read individual `media_assets/{assetId}` documents referenced by published projects (no public collection `list` on `site_content`, `media_assets`, or `admins`).
3. **Strict Schema & Bounded Payloads**: Every write validates exact key sets (`hasAll` + `hasOnly`), field types, string `.size()` limits, integer ranges (`col` in `1..4`, `cardOrder` in `0..999`), enum allowlists (`aspect`, `mimeType`), bounded lists (`aboutParagraphs <= 10`, `aboutRoles <= 10`, `tags <= 5`, `tech <= 15`, `gallery <= 25`), `ownerUid == request.auth.uid`, immutable `createdAt`, and server-enforced `request.time`.
4. **Path Hardening**: All `{docId}`, `{projectId}`, and `{assetId}` path segments must pass `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. Anonymous / unauthenticated write to `site_content/home_dev_design`.
2. Signed-in non-owner user (`attacker@example.com`, `email_verified: true`) creating or updating `site_content/home_dev_design`.
3. Owner-email spoof (`antiadiazc@alumnos.cei.es` with `email_verified: false`) attempting any write.
4. Owner creating `projects/rubearth` with an extra ghost field (`isVerified: true` — fails `hasOnly`).
5. Owner updating `projects/rubearth` while spoofing `ownerUid` to another UID.
6. Owner creating `projects/bad..id` with path-traversal or >128 chars in document ID.
7. Owner submitting oversized string (`desc.size() > 3000` or `heroLine1Sans.size() > 60`).
8. Owner submitting invalid `aspect: "ultrawide"` or invalid `col: 9`.
9. Owner updating `projects/rubearth` and mutating `createdAt` (`incoming.createdAt != existing.createdAt`).
10. Owner submitting client-forged `updatedAt` timestamp instead of `serverTimestamp()`.
11. Unauthenticated visitor attempting `list` on `media_assets` or `site_content`.
12. Unauthenticated visitor attempting `get` or `list` on an unpublished project (`published: false`).
