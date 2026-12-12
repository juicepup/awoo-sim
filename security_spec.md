# AWOO: the wolf game — Firestore Security Specification

## 1. Data Invariants
1. **Owner-Bound Profiles & Saves**: Every `/users/{userId}`, `/users/{userId}/private/info`, `/pack_saves/{userId}`, and `/ladder_entries/{userId}` document can only be created or modified by the authenticated user whose `request.auth.uid == userId`.
2. **PII Isolation**: User email addresses are stored exclusively inside `/users/{userId}/private/info` and are unreadable by any user other than `userId`.
3. **Strict Stud Market State Machine**: A `/stud_market/{listingId}` listing can only be created with `status == 'open'`, `ownerUid == request.auth.uid`, bounded `mutations` (`<= 6`), and server timestamps. Once `status == 'claimed'`, the document is terminally locked against further edits.
4. **Server Time Integrity**: All `createdAt` and `updatedAt` fields must equal `request.time` via `serverTimestamp()`.
5. **Owner-Bound Multiplayer Territory Claims**: Each `/world_territories/{sectorId}` claim can only be created, updated, or deleted by the authenticated owner (`ownerUid == request.auth.uid`). Other players cannot hijack or overwrite an occupied sector.
6. **Referentially Validated Territory Events**: Each `/territory_events/{eventId}` visit/raid log must verify `actorUid == request.auth.uid`, `targetUid != request.auth.uid`, that `/world_territories/{sectorId}` exists and belongs to `targetUid`, and remain immutable after creation.
7. **Atomic Unique Username Registry**: Every `/usernames/{handle}` document locks a lowercase normalized handle (`^[a-z0-9_]{2,20}$`, excluding reserved system handles) to a single `uid == request.auth.uid`. Creating a profile or renaming a username must atomically claim `/usernames/{handle}` and point `/users/{uid}.username` to that handle (`getAfter`/`existsAfter`), with `allow list: if false` preventing directory scraping.
8. **Curated Avatar Allowlist**: Profile `avatarId` values on `/users`, `/ladder_entries`, and `/world_territories` must belong to the fixed curated emblem enum (`wolf_silver`, `wolf_ember`, etc.), blocking arbitrary external image URLs, SVG injections, or oversized base64 blobs.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on Profile Create**: Adding `{ isAdmin: true }` to `/users/{uid}` -> rejected by `hasOnly(...)`.
2. **UID Spoofing on Profile Create**: Creating `/users/victimUid` with `{ uid: "victimUid" }` while signed in as `attackerUid` -> rejected by `request.auth.uid == userId`.
3. **PII Cross-User Read**: Reading `/users/victimUid/private/info` as `attackerUid` -> rejected by `isOwner(userId)`.
4. **Unverified Clock Spoofing**: Creating `/ladder_entries/{uid}` with client ISO timestamp instead of `request.time` -> rejected by `updatedAt == request.time`.
5. **1MB ID Poisoning**: Creating `/stud_market/<150-char-id>` -> rejected by `isValidId()`.
6. **Stud Market Owner Hijack**: Updating `/stud_market/{id}` `ownerUid` to attacker UID -> rejected by `affectedKeys().hasOnly(...)` & `incoming().ownerUid == existing().ownerUid`.
7. **Terminal Claim Bypass**: Updating a `claimed` stud listing back to `open` -> rejected by `existing().status == 'open'`.
8. **Claim Identity Spoof**: Claiming a stud listing while setting `claimedByUid` to someone else -> rejected by `incoming().claimedByUid == request.auth.uid`.
9. **Array Overflow DoS**: Creating a stud listing with 25 mutations -> rejected by `mutations.size() <= 6`.
10. **Negative / Inflated Score Tampering**: Setting ladder `score: -10` or `score: 999999999` -> rejected by range validation (`0 <= score <= 10000000`).
11. **Oversized Cloud Save Blob**: Saving > 250,000 byte `savePayload` -> rejected by `savePayload.size() <= 250000`.
12. **Blanket User Scraping**: Calling `list` on `/users`, `/usernames`, or `/pack_saves` -> rejected by `allow list: if false`.
13. **Territory Claim Hijack**: Creating or updating `/world_territories/S_1_1` with `ownerUid: "victimUid"` or overwriting someone else's existing claim -> rejected by `ownerUid == request.auth.uid`.
14. **Self-Raid / Phantom Territory Event**: Creating `/territory_events/{id}` targeting a non-existent sector or `targetUid == request.auth.uid` -> rejected by `targetUid != request.auth.uid` and `exists()`/`get()` check on `/world_territories/{sectorId}`.
15. **Oversized Alliance List / Gift Tampering**: Adding > 8 UIDs to `alliedUids`, setting `territorySlots > 6`, or setting `giftAmount > 50` on `/territory_events/{id}` -> rejected by range/array size rules.
16. **Duplicate / Hijacked Username Claim**: Creating or overwriting `/usernames/taken_name` owned by another UID, or updating `/users/{uid}.username` without owning the matching `/usernames/{handle}` document -> rejected by `existsAfter`/`getAfter` atomicity rules.
17. **Reserved System Handle Spoof**: Claiming `admin`, `system`, `guest_1234`, or characters outside `[a-zA-Z0-9_]` -> rejected by `isReservedHandle()` and `isValidUsernameDisplay()`.
18. **Arbitrary Image URL / XSS Avatar Injection**: Setting `avatarId: "javascript:alert(1)"` or an external tracking URL on `/users/{uid}` -> rejected by `isValidAvatarId()`.

