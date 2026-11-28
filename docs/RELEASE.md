# Releasing

1. Make sure `main` is green (CI and Build desktop apps).
2. Bump the version in **all three** files:
   - `package.json` → `"version"`
   - `src-tauri/Cargo.toml` → `version`
   - `src-tauri/tauri.conf.json` → `"version"`
3. Commit with the message `Release vX.Y.Z` and open a PR. Merge it after CI
   passes.
4. Tag `main` and push the tag:

   ```bash
   git checkout main && git pull
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```

5. The **Build desktop apps** workflow builds every bundle, runs the Linux
   install/launch smoke tests and the Windows launch test, and creates a
   **draft** release with the `.deb`, `.AppImage`, `.rpm`, `.msi` and `.exe`
   attached.
6. Open the draft on GitHub, edit the notes, and click **Publish**.

The installers are not code-signed. Windows SmartScreen may warn on first run
("More info → Run anyway"). Signing can be added later with a certificate
stored in GitHub secrets. Never commit signing keys.
