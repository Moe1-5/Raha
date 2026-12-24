# Image storage with Cloudflare R2

Hotel, room-gallery, hero, offer and other site-image uploads share the same storage layer. Local development defaults to filesystem storage. Set `IMAGE_STORAGE_PROVIDER=r2` on the API to store new uploads in a private Cloudflare R2 bucket through `@aws-sdk/client-s3`.

## Bucket and credentials

1. Create the bucket (the client's current bucket is `raha-photos-production`). Keep public access disabled, including the public development URL and public custom domains. A public bucket would bypass the application's publication controls.
2. In the bucket's Settings, copy its **S3 API endpoint**. Use the account endpoint, not an `r2.dev` URL or a URL with the bucket name appended. Jurisdictional buckets must use their matching endpoint.
3. In R2 Overview, open Manage API Tokens and create an **Object Read & Write** token limited to this bucket. Prefer client-owned account credentials whose lifecycle is independent of a developer's membership. Store its Access Key ID and Secret Access Key in private API environment variables.
4. Configure the API using the values below. Never put them in `VITE_*` variables, the frontend, source control, screenshots or client error messages.

```dotenv
IMAGE_STORAGE_PROVIDER=r2
R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
R2_BUCKET=raha-photos-production
R2_ACCESS_KEY_ID=<private-access-key-id>
R2_SECRET_ACCESS_KEY=<private-secret-access-key>
R2_IMAGE_PREFIX=raha/production/images
```

The default prefix is `raha/images` if omitted. Use a different bucket or prefix for staging and production. Do not point a synthetic demo's dense seeding or local test suite at the production bucket. No browser CORS rule is necessary for this server-to-server upload flow.

## How access works

- The admin uploads to the same API endpoints as before. Existing authorization, rate limits, quotas, deduplication, WebP normalization, size/dimension restrictions and metadata stripping remain in place.
- The database stores each image's provider and immutable object key. Image URLs remain `/v1/hotel-images/<uuid>`, including existing references in room galleries and language-specific site content.
- The API checks that the image is published, or that the caller is an admin, before reading R2. Draft images stay private. Unpublishing withdraws the public image endpoint immediately.
- Reads retain `Cache-Control: no-store`. This implementation provides durable remote storage, not a new public CDN. Do not expose the bucket publicly to add caching without designing separate publication/revocation rules.
- API credentials remain on the server. Storage outages return a generic 503; they do not silently create local files on ephemeral hosting. A missing object returns 404. A missing bucket or rejected credentials returns 503.
- A database-save failure removes only the request's new object when the database confirms that no image record exists. On an uncertain commit or cleanup failure, a private unreferenced object may remain instead of risking deletion of a committed image.

Changing the active bucket/endpoint does not move previously uploaded R2 objects. Preserve those settings, and include the bucket/object keys together with PostgreSQL in backup and recovery planning. Changing the prefix affects only new uploads; saved keys continue to locate earlier images.

## Apply the database migration

Build the API and apply all migrations, including `027_r2_image_storage.sql`, before running the new image endpoints:

```sh
bun run build
bun run migrate:built
```

Existing rows default to `filesystem`; applying the migration alone does not upload or delete any files. Existing filesystem images continue to read from `IMAGE_UPLOAD_DIR`, even after new uploads switch to R2. On ephemeral hosting, migrate approved existing uploads before removing the source directory. Static assets in `public/` and external image URLs are unaffected.

## Test a real bucket connection

With the private R2 variables configured:

```sh
bun run images:verify-r2:built
```

This command needs no database. It writes one tiny WebP under a fresh UUID, reads it back, verifies its checksum, then deletes that probe object. It does not list or modify existing images. Successful execution proves the configured credentials can perform these operations; it does not independently verify that dashboard public access is disabled.

## Migrate existing uploaded images

Take a database backup and preserve the source image directory first. Run this against the chosen source database with the matching absolute `IMAGE_UPLOAD_DIR`. R2 variables are also required for `--apply`; the provider for new uploads may remain `filesystem` until migration is verified.

```sh
bun run images:migrate-r2:built -- --dry-run
bun run images:migrate-r2:built -- --apply
```

Dry-run checks local files against database sizes and SHA-256 values without R2 requests or database changes. Apply copies each image, verifies the remote bytes, then changes that row's provider/key. It preserves image IDs, existing URLs and local files. It uses row locks and is resumable: an already verified cloud copy can be adopted after a previous database failure; migrated rows are skipped. A corrupt local source or a mismatched remote object stops migration. No broad bucket deletion or local-directory deletion is performed.

After migration, verify there are no remaining filesystem records in the production database before deploying without the old files:

```sql
SELECT storage_provider, count(*) FROM hotel_images GROUP BY storage_provider;
```

Then set `IMAGE_STORAGE_PROVIDER=r2`, restart/redeploy the API, and verify an admin upload, private preview, public published image, removal/unpublication, and a process restart. Filesystem-only production remains supported, but requires a backed-up persistent `IMAGE_UPLOAD_DIR`.

## Automated checks

`bun run test:r2` covers configuration, immutable writes, safe error handling, bounded reads, checksum failures and actual SDK signing/serialization against a loopback S3 test server. `bun run test:r2-integration` requires a disposable local `raha_remaining_test_<hex>` database with migrations applied. It mocks the remote S3 transport while exercising real HTTP handlers and PostgreSQL for hotel/site uploads, publication, deduplication, rollback, legacy reads and migration retries. Neither suite uses production R2 credentials.

References: [Cloudflare AWS SDK example](https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/), [R2 authentication](https://developers.cloudflare.com/r2/api/tokens/), [conditional writes](https://developers.cloudflare.com/r2/api/s3/conditional-operations/).
