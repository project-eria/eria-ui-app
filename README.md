# eria-ui-app

The ERIA app (Tauri 2): controls the services of the house (lights, shutters, contexts…)
through [eria-ui-server](https://github.com/project-eria/eria-ui-server). SvelteKit SPA + Lit
widgets in the window, Rust for the network. Design and plan: [PLAN.md](PLAN.md). Themes: [THEMES.md](THEMES.md).
Accessibility: [REPORT.md](REPORT.md).

The administration (terminals, profiles, devices, orchestrator, catalog) is another app,
[eria-ui-admin](../eria-ui-admin). What both share on the Rust side (the channel to
eria-ui-server, auth, identities, servers, discovery) is the crate [eria-ui-core](../eria-ui-core),
a path dependency: clone it next to this repository.

## Develop

Needs Rust (stable) and Node + pnpm. The interface runs only inside the Tauri window: the
Rust side (`src-tauri/`) holds the channel to eria-ui-server, the session token, the
terminal secret and the local copy; the interface talks to it through commands and events. That Rust side is mostly
eria-ui-core's; `src-tauri/src` adds the themes (theme://) and the updates.

```sh
pnpm install
pnpm tauri dev                     # desktop app; choose the server at first start
pnpm check && pnpm test            # interface
cd src-tauri && cargo test && cargo clippy --all-targets
```

Plain `http://` server addresses are accepted by development builds only; release builds
require `https://` (PLAN §10).

A development build keeps its servers, secrets and caches in a `dev` folder of the app's data
folder (`~/Library/Application Support/com.eria.app/dev` on macOS), apart from the installed
app's: the installed app stays on the real house, `pnpm tauri dev` on the test
houses (eria-dummy, the bench). Only development builds trust the test root anyway.

## Build

```sh
pnpm tauri build                   # desktop bundle (Android: `pnpm tauri android build`, needs the Android SDK)
```

On macOS the bundles are signed with the Developer ID: `bundle.macOS.signingIdentity` in
`tauri.conf.json` is « Developer ID Application », without the accented name (nix-shell mangles
it), so it must stay the only certificate of that kind in the keychain. A stable identity keeps
macOS's « Réseau local » permission and the keychain access from one build to the next; an ad hoc
signature changes at each build, and macOS then blocks the app's local network silently.

## Distribute (AUTH-DESIGN §1.2, §3.4)

Release builds need the update key's public half in `src-tauri/keys/themes.key.pub` and the
house's roots in `eria-ui-core/keys/roots.pem` (`eria-coordinator tls-root` on the coordinator);
the build scripts refuse them otherwise.

**Computers**: on each computer kind (Mac, Windows, Linux), build and deposit on the coordinator:

```sh
scripts/release.sh <coordinator-host>:<appReleasesDir>
```

It builds the package signed with the update key (`~/.tauri/eria.key`, password asked),
copies it to `<appReleasesDir>/<version>/<target>/` with its `.sig`, and prints its
fingerprint. Publish it from eria-ui-admin (Orchestration, Application tab) after comparing
the fingerprint; the inner eria-ui-server then offers it to every computer. Bump `version` in
`tauri.conf.json` first: a computer never installs a version that isn't higher. `--debug`
builds a development package, to try the path on eria-dummy with `keys/test.key`.

**iPhone (ad hoc)**: the phones are declared in the Apple Developer account, then:

```sh
pnpm ios build --export-method release-testing
```

and install the `.ipa` (`src-tauri/gen/apple/build/arm64/`) with Finder or
`xcrun devicectl device install app --device <id> <ipa>`. The profile lasts one year: the
app sends its expiry to auth, whose daily summary names the phone 30 days before. An update in
place keeps the keys; uninstalling means enrolling again.
