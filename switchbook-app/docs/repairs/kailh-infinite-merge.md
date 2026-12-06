# Kailh Infinite → Kailh x Chosfox Box Speed Ultimate

## Evidence and scope

Approved owner request, December 5, 2026. Source `cmsupyn8v058cnu27hp7w4sma`, canonical target `cmf42ahxw01ibnp2o2vtzqhz8`, pending edit `cmvnsqx89000bp91h7b2k8g1g`. Chinese name: **无极轴**.

- https://ysyswitch.saberkeebs.com/switch/2247 — original Chinese name, Kailh, 42/55g, 1.2/3.8mm, PC/POM/POM.
- https://www.reddit.com/r/mechmarket/comments/s2o0y6/gb_box_speed_ultimate_switch/ — Chosfox launch announcement corroborates name “ultimate (wuji)” and specifications.
- https://www.reddit.com/r/switchmodders/comments/s2nwr0/chosfox_box_speed_ultimate_switch/ — vendor confirms PC cover.

No deletion or consolidation of personal collections. Two personal collection items belong to the same owner; both remain. One source gallery image also belongs to a collection: only its master reference changes. MMD Holy Panda suggestion is unrelated and untouched.

## Release before repair

Deploy lifecycle-aware read/write code before changing data. No database migration. Existing partner `/api/v1/catalog/switches/:id` tombstone semantics remain intact; only active candidate discovery is filtered. Legacy public source ID/share pages redirect to the canonical detail. Legacy source detail/history/share APIs resolve canonical contents. Stale collection/wishlist/edit/image writes return 409 instead of silently changing the mutation target.

## Runner

The Docker image includes `/app/dist/repair-kailh-infinite-merge.cjs`. It uses the existing runtime database connection and does not log its value. `node dist/repair-kailh-infinite-merge.cjs` is database dry-run only. It reports aggregate counts/hash, never personal data. No emails or network calls are sent; existing partner lifecycle outbox records are queued transactionally.

1. Confirm successful release and healthy application. Retain the private full database backup.
2. Run dry-run with `--backup /tmp/kailh-merge-before.json`. File creation is exclusive, fsynced, mode0600; it contains private scoped records. Copy it from the container to a protected durable directory on the host **before apply**, verify checksum and permissions. Never use a web-accessible uploads directory.
3. Review dry-run: two masters, four collection rows, four images (including collection-owned images), one edit, six views, two resolved force-review cases, zero wishlists/curve mappings/feedback/partner submissions/corrections/lifecycle/audit records. Reads may add views between review/apply; any exact-state mismatch refuses apply. Re-capture using a fresh filename and re-review, never overwrite the prior snapshot.
4. Choose the existing owner ADMIN ID by read-only query. Do not create an account or session.
5. Execute `node dist/repair-kailh-infinite-merge.cjs --apply --backup /tmp/kailh-merge-before.json --actor EXISTING_ADMIN_ID` in the app working directory. This locks participating tables during a short SERIALIZABLE transaction and asserts the reviewed state. A failed check rolls back everything. Legacy catalog mutations take the shared lifecycle lock and perform guard plus all DB writes on the same transaction client; merger takes the exclusive lock. In-flight writes therefore finish before merge, or wait and reject the tombstone after merge. Image processing/storage remains outside the guarded DB transaction. Force-curve publication revalidates staged master IDs under the shared lock.
6. Repeat apply with the same backup: `already-applied`, no new version, audit, or outbox entry.
7. Copy protected backup and command results to durable evidence; remove only ephemeral container copies after acceptance.

`--apply` without reviewed backup and explicit existing admin is refused. Unexpected references, versions, specs, lifecycle state, pending status, or changed backup fail closed. The runner synchronizes only fields still inherited from their prior master; explicit overrides and undeclared field differences are preserved, personal metadata and image IDs are excluded. All four personal records reach canonical version2 with truthful modified-field flags.

## Verify

- Active browse/search and partner matching offer target only; target Chinese name `无极轴`, version2.
- `/switches/cmsupyn8v058cnu27hp7w4sma` and `/share/switch/o9fN_1JPLN` redirect to `/switches/cmf42ahxw01ibnp2o2vtzqhz8`.
- Old legacy API/share/history requests return target/history; partner v1 source returns `MERGED` with target ID, not an invented ACTIVE record.
- Four collection IDs remain, all canonical-linked. Owner overlap remains two separate items. Compatibility override, quantities, acquisition dates, personal notes/tags, share IDs, primary image IDs and all image bytes/URLs unchanged.
- Source image `cmsupygzi058anu27oow4djxi` retains `switchId=cmsupygx40588nu27tnjqtbw9`; master FK changes to target.
- Edit status APPROVED, original proposal snapshots retained, merge reason/audit retained; no email. MMD request remains pending.
- Source master remains as a tombstone. Existing views and resolved review cases are preserved.

## Rollback

Keep both protected full DB dump and scoped JSON. Do **not** restore the full database over newer unrelated production changes. If rollback is required, pause catalog writes, compare current affected rows against the applied snapshot/receipt and check whether any later canonical edits, user changes or webhook deliveries occurred. If so, reconcile them explicitly first.

Within a checked transaction: restore only the two master scalar snapshots and the four collection scalar snapshots; restore image master FKs (never delete image rows/files); restore the edit's original FK/status/approver, views' original FKs and review cases' original FKs; remove only the source lifecycle tombstone created by this repair. Preserve original JSON history. Record a compensating audit event referencing `kailh-infinite-merge-20261205`. Cancel only still-pending outbox entries from this exact repair; delivered events require compensating partner notification instead of pretending delivery never happened. The immutable before snapshot is the authority for exact prior values. Recheck personal fields, both public links and catalogue membership. Roll back application code only if needed, using Compose and the prior image; removing lifecycle awareness while a tombstone remains is unsafe.
