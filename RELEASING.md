# Releasing Levora

Installers are built and published by GitHub Actions (`.github/workflows/release.yml`)
when a version tag is pushed. Installed copies of Levora find the new release on GitHub
and update themselves (Settings › Updates).

## Make a release

1. Update `version` in `package.json` (for example `1.2.0`), commit it on `main`.
2. Tag the commit with the same version and push the tag:

   ```powershell
   git tag v1.2.0
   ```

   ```powershell
   git push origin v1.2.0
   ```

3. The workflow runs the type checks and every test, then builds on Windows, macOS and
   Linux and publishes a GitHub release with:
   - `Levora-Setup-1.2.0.exe` (Windows installer) and `latest.yml`
   - `Levora-1.2.0-arm64.dmg`, `Levora-1.2.0-x64.dmg`, the matching `.zip` files and `latest-mac.yml`
   - `Levora-1.2.0.AppImage`, `levora_1.2.0_amd64.deb` and `latest-linux.yml`
4. Edit the release on GitHub to add release notes. Levora shows them under
   "What's new" before the update installs.

A tag with a dash, such as `v1.2.0-beta.1`, is published as a pre-release. Only copies
set to the **Beta** channel get it. Try a beta at a rehearsal before releasing it to churches.

The tag must match `package.json`; the workflow stops if it does not.

## How updates behave in a church

- Levora checks about five minutes after it starts, then every six hours, only when
  "Update automatically" is on. Being offline is normal: the check waits for next time.
- A new version downloads only when nothing is playing. If a performance is running, it
  waits until the performance ends.
- It installs when Levora is closed, or when the operator presses "Restart and update".
  Levora never restarts itself, and refuses to restart while a performance is running.
- Updates never touch the library. Uninstalling does not delete it either.
- Downloads are checked against the SHA-512 in `latest.yml` before they are installed.

## Code signing (strongly recommended before churches install it)

Without signing the installers still work, but:

- **Windows** shows a SmartScreen warning ("Windows protected your PC") until the app
  builds a reputation.
- **macOS** refuses to open an unsigned app downloaded from the internet, and
  **automatic updates on macOS only work for a signed and notarised app**.

To sign, add these repository secrets (Settings › Secrets and variables › Actions):

| Secret | What it is |
|---|---|
| `CSC_LINK` | The code-signing certificate (`.p12`/`.pfx`), base64-encoded, or an HTTPS link to it |
| `CSC_KEY_PASSWORD` | Its password |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | For macOS notarisation (Apple Developer account) |

For Windows, an OV or EV certificate from a certificate authority, or Azure Trusted Signing,
removes the SmartScreen warning. electron-builder picks the secrets up automatically.

## Build an installer locally

```powershell
npm run dist:win
```

The installer is written to `release/<version>/`. A local build is not published.
