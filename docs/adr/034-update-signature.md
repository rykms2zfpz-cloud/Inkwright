# ADR 034: Updates are installed only with a valid minisign signature on latest.yml

- Date: 2026-12-07
- Status: accepted (the check is active once `resources/update-key.pub` is committed)

## Context
The installer isn't code-signed yet (SignPath needs CI-built installers, see review item 5). electron-updater checks
the downloaded installer against the SHA-512 in `latest.yml`, but `latest.yml` comes from the same GitHub release, so
anyone who can publish a release could ship any installer. HANDOFF Part 3 item 6 and Part 13 scenario 15 ask for a
minisign signature on `latest.yml` that the app checks before installing.

## Decision
- `electron/core/updateSig.cjs` verifies minisign signatures with Node's built-in Ed25519 (no new dependency). It
  reads both minisign forms: "Ed" (the whole file is signed) and "ED" (BLAKE2b-512 prehash, if the runtime has it),
  and checks the trusted comment's global signature too.
- On `update-downloaded`, Inkwright downloads `latest.yml` and `latest.yml.minisig` from the release of that version
  and accepts the update only if (1) the signature is valid for the public key in `resources/update-key.pub`, (2) the
  signed file names the same installer SHA-512 that electron-updater checked, and (3) the version matches.
  `autoInstallOnAppQuit` stays off until then. A refused update says why and the app keeps running as it is.
- `scripts/update-key.mjs new|sign` makes the key pair (secret key encrypted with a passphrase, kept outside the
  repo) and signs `release/latest.yml` in the "Ed" form, checking the result against the committed public key.

## Consequences
- Without `resources/update-key.pub` there is nothing to check against and updates work as before. Committing the
  public key turns the check on for every build after it; from then on every release needs `latest.yml.minisig`, or
  installs of that build refuse it.
- Losing the secret key means a new key in a new version, and users of older versions have to download that version
  by hand once.
- Once the installer is code-signed (SignPath), `publisherName` takes over; this check can stay as a second layer.
