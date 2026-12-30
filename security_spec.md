# Security Spec — Bilingual Library Cloud Sync

## Data Invariants
1. Every document under `/users/{userId}/...` belongs strictly to `userId` (`request.auth.uid == userId`), and writes require `request.auth.token.email_verified == true`.
2. Every document stores `ownerId == request.auth.uid`, which is immutable after creation.
3. No unauthenticated or cross-user read, list, create, update, or delete is permitted anywhere.
4. Every single-document path parameter (`userId`, `docId`, `bookId`, `chapterId`, `highlightId`, `noteId`, `bookmarkId`, `entryId`) must match `^[a-zA-Z0-9_-]+$` and length `<= 128`.
5. Chapters may only reference a `bookId` that exists (via `existsAfter` to allow atomic book + chapter batch uploads) under the same user's `/users/{userId}/books/`.
6. Highlights, paragraph notes, and bookmarks must reference a `chapterId` that exists (via `existsAfter` for atomic batches) under the same user's `/users/{userId}/chapters/`.
7. Every string and array field is strictly bounded in size; `paragraphs` is bounded at `<= 500` items with first-element type validation.
8. Strict allowed/required key lists (`hasAll` + `hasOnly`) on `create`, and action-scoped `affectedKeys().hasOnly(...)` on `update`, prevent shadow/ghost fields.
9. `createdAt` is immutable on update and must equal `request.time` on create; `updatedAt` must equal `request.time` on create and update.
10. Private PII (`email`, `displayName`, `photoURL`) is isolated in `/users/{userId}/private/info` and strictly owner-only.

## Dirty Dozen Adversarial Payloads
1. **Cross-user read**: Authenticated user B tries `get /users/userA/books/book_1` -> `PERMISSION_DENIED`.
2. **Cross-user list**: Authenticated user B tries `list /users/userA/chapters` -> `PERMISSION_DENIED`.
3. **Unverified email write**: User A with `email_verified: false` tries `create /users/userA/books/book_1` -> `PERMISSION_DENIED`.
4. **OwnerId spoofing**: User A tries `create /users/userA/books/book_1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
5. **Shadow/Ghost field**: User A tries `create /users/userA/books/book_1` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
6. **ID poisoning**: User A tries `create /users/userA/books/<150-char-junk>` -> `PERMISSION_DENIED`.
7. **Orphaned chapter**: User A tries `create /users/userA/chapters/ch_1` with non-existent `bookId: "missing"` -> `PERMISSION_DENIED`.
8. **Immutable field tampering**: User A tries `update /users/userA/books/book_1` modifying `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
9. **Client timestamp forgery**: User A tries `create /users/userA/books/book_1` with `createdAt: "2020-01-01T00:00:00Z"` -> `PERMISSION_DENIED`.
10. **Value poisoning on update**: User A tries `update /users/userA/highlights/hl_1` setting `color: "neon_invalid"` or `note: "<10000 chars>"` -> `PERMISSION_DENIED`.
11. **Unbounded paragraphs array**: User A tries `create /users/userA/chapters/ch_1` with `paragraphs.length == 501` -> `PERMISSION_DENIED`.
12. **PII cross-user access**: Authenticated user B tries `get /users/userA/private/info` -> `PERMISSION_DENIED`.
