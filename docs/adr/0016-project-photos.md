# ADR-0016: Project photos
- Status: Accepted
- Date: 2026-11-23
- Deciders: product owner (D43, 23 Nov 2026), architect; backend, database and API engineers informed

## Context
D43: each project may have **one photo**, set by **admins only** (upload / replace / remove, JPG / PNG / WebP up to
5 MB, a focal point for the banner crop). It is shown on the project dashboard banner, in the portfolio mosaic and as a
thumbnail in the Projects table, project switcher and command palette, **only to signed-in users who can see the project**.
Deleting a project deletes its photo.

An uploaded image is untrusted input. Photos straight from a phone carry EXIF with the **GPS position** of the site and the
camera owner; a file can be a polyglot (a valid JPEG that is also a ZIP or HTML), an SVG with script, an `.exe` renamed
`.png`, or a "decompression bomb" (a few KB of PNG declaring billions of pixels). The server may be on-premise without
internet (ADR-0002), and bytes live behind the `StoragePort` (local disk or Azure Blob).

## Options considered
1. **Store the upload as is** and serve it back. Pro: no image library. Con: keeps EXIF / GPS, serves whatever bytes were
   sent (polyglots, oversized originals to every thumbnail). Rejected.
2. **Strip metadata by editing the file** (remove EXIF segments). Con: format-specific parsing, still serves the original
   bytes (appended payloads survive), no small thumbnail. Rejected.
3. **Decode and re-encode server-side into fixed renditions** with `sharp` (libvips). Pro: the stored bytes are new pixels
   written by our encoder, so metadata and anything hidden in the file are gone; one format (WebP) and two bounded sizes;
   `sharp` ships prebuilt binaries per platform (no compiler, no network at runtime). Con: a native dependency (~10 MB per
   platform) and CPU per upload (admin-only, rare). **Chosen.**
4. Re-encode in the browser before upload. Con: the server still has to trust the bytes; does not remove the need for 3.

## Decision
- **Who:** writes need `projects:image` (admins only); `GET` needs `projects:read` and the global guard's project scoping
  (admins any project, others ACTIVE projects they belong to; else 404). Signed-out = 401.
- **Endpoints** (contract `packages/contracts/src/project-image.ts`): `PUT /projects/{id}/image` (multipart `file`),
  `PATCH` (focal point `{focalX, focalY}` in 0..1), `DELETE` (204; 404 without a photo), `GET ?size=banner|thumb&v=…`.
- **Checks, in order:** file present (400 `PROJECT_IMAGE_FILE_MISSING`) → ≤ 5 MB (413 `PROJECT_IMAGE_TOO_LARGE`; multer
  stops the body one byte over) → type from **magic bytes** only, JPEG / PNG / WebP (415 `PROJECT_IMAGE_TYPE_NOT_ALLOWED`;
  the file name and the part's Content-Type are ignored, so an SVG or a renamed `.exe` is refused before any decoder runs)
  → header read: ≤ **50 megapixels** (422 `PROJECT_IMAGE_TOO_MANY_PIXELS`, also `limitInputPixels` on the decoder) →
  decode (422 `PROJECT_IMAGE_UNREADABLE`, `failOn: 'error'`, first frame only).
- **Re-encode:** EXIF orientation applied, then two WebP renditions, aspect kept, never enlarged: **banner** ≤ 1920 px and
  **thumb** ≤ 320 px on the long side. `sharp` writes no metadata unless asked, so EXIF / GPS / XMP / ICC text are dropped;
  `sharp.cache(false)` in the API process. Unit tests check EXIF, GPS and an appended payload are absent from the output.
- **Memory bound (security review, 23 Nov):** renders are **serialised** through a one-slot queue in the API process and
  the two renditions are made **one after the other**, so at most one decode (~200 MB for 50 MP) is in memory at a time,
  whatever the number of concurrent uploads; later uploads wait their turn (admin-only, rare).
- **Storage:** through files' `StoragePort` under project-scoped keys `projects/{projectId}/image/{uploadId}-{banner|thumb}.webp`,
  a fresh `uploadId` per upload (a replace never overwrites bytes in use). Table `project_images` (1:1, cascade with the
  project): keys, sizes, focal point, `version` (a trigger adds 1 when a key changes).
- **Order of writes:** new bytes → one unit of work (lock the project row, upsert the row, audit `project.image.set`) →
  old bytes removed after the commit (best effort, logged). A failure before the commit removes the new bytes. `DELETE`
  takes the same project row lock, removes the row + audits `project.image.removed`, then the bytes: a remove racing a
  replace runs before or after it, never deleting the newer row and orphaning its bytes. Focal-point changes are not audited (no content change).
- **Serving:** `image/webp`, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`, strong `ETag`
  (`"{imageId}.{version}-{size}"`), `If-None-Match` → 304 without reading the bytes. The urls in every project shape carry
  `v={imageId}.{version}`; `Cache-Control: private, max-age=31536000, immutable` when `v` is current, else
  `private, no-cache`. The row id is part of `v`, so a photo removed and uploaded again never reuses a cached URL.
- **Project delete:** `ProjectRemoval.purge` (projects) reads the two keys before the row goes and returns them; the
  project-admin delete removes them through the `StoragePort` after the commit, like attachments and kept log files.
- **Module graph:** new arrow `projects → files` (StoragePort), in `apps/api/arch-rules.cjs` and docs/02 §3.
- **Dependency:** `sharp@0.35.5` in `apps/api` (already in the lockfile through Next.js). It has no install script, so
  `pnpm-workspace.yaml` `allowBuilds` needs no entry; the platform binary comes from the optional `@img/sharp-<os>-<arch>`
  package pnpm picks at install time.

## Consequences
- The API image must run `pnpm install` for its own platform (glibc `linux-x64` or musl `linuxmusl-x64`); copying a
  `node_modules` built on Windows into a Linux image would miss the binary.
- Upload CPU and memory are bounded (5 MB, 50 MP, two renditions); uploads are admin-only, so no queue is needed.
- Bytes orphaned by a crash between the storage write and the commit are possible (as for attachments); a storage
  sweep can find keys under `projects/*/image/` that no `project_images` row names.
- The original upload is never kept: a better rendition later means re-uploading the photo.
