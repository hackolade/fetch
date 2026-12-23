# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.6.0] - Unreleased

### Added

- Added `hckFetchAzureCoreHttpClient()`, an HTTP client for the newer Azure SDKs, those built on `@azure/core-rest-pipeline`, such as Cosmos DB 4 and Entra ID sign-in; `@azure/core-rest-pipeline` is an optional peer dependency, used for types only

### Fixed

- `hckFetchAzureStorageHttpClient()` also names the request in the error when the connection is lost while a text response, such as a listing, is read
- `hckFetchAzureStorageHttpClient()` no longer keeps the cookies of a response to send them with the next requests

## [1.5.0] - 2026-12-18

### Added

- Added the `@hackolade/fetch/node-fetch` entry point, whose default export is `nodeFetchOverHckFetch()`, to replace `node-fetch` with a bundler alias

### Fixed

- `nodeFetchOverHckFetch()` no longer returns the `content-encoding` and `content-length` headers of an encoded response, since its body is already decoded; the Google Cloud Storage SDK failed to load files stored gzip-encoded
- `nodeFetchOverHckFetch()` applies the `timeout` option of `node-fetch`; without it, the Google sign-in lookup used when there is no key file waited forever for a server that did not answer

## [1.4.0] - 2026-12-11

### Added

- Added `hckFetchAzureStorageHttpClient()`, an HTTP client for the Azure Blob Storage and Delta Lake SDKs that streams downloads, bypasses the HTTP cache and hides SAS signatures in network errors; `@azure/storage-blob` is an optional peer dependency, used for types only
- Added `nodeFetchOverHckFetch()`, a node-fetch–compatible `hckFetch()` with a Node stream body, for HTTP clients built on `node-fetch` such as `gaxios` and `teeny-request`, used by the Google Cloud Storage SDK

## [1.3.2] - 2026-08-26

### Fixed

- Fixed creation of GitHub release after NPM publishing

## [1.3.1] - 2026-08-26

### Fixed

- Added `types` to package `exports` map
- Added missing default export to `index.d.ts`
- Fixed `repository` declaration in package.json
- Fixed GitHub action for NPM publishing

### Changed

- Bumped Electron dev dependency from 36.2.0 to 43.4.1 to align with Hackolade Studio and close Dependabot advisories

## [1.3.0] - 2025-05-14

### Fixed

- Migrated from SWC to esbuild in order to generate a dedicated entrypoint for browser deployments without any reference to Electron

## [1.2.1] - 2025-03-20

### Fixed

- Moved default export to barrel file for making this library a drop-in replacement of node-fetch

## [1.2.0] - 2025-03-20

### Added

- Added default export for making this library a drop-in replacement of node-fetch

## [1.1.1] - 2025-03-06

### Fixed

- Added `.js` extension to relative imports and exports for compliance with ESM requirement
- Added _package.json_ with `{ "type": "module" }` in ESM build
- Preserved dynamic import of _electron_ in both CommonJS and ESM builds
