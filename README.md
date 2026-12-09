# Basile — Albion Online Desktop Companion

Basile is a Windows app that gathers the information and tools useful for your Albion Online
adventure: character profiles, goals, a dashboard, market prices by city with history, a margin
calculator, net worth tracking, builds with an estimated cost, manual progression tracking, and
(in later phases) island, world and guides. It runs in its own window, works offline for everything local, and keeps your data
on your computer. No account, no telemetry. Market prices come from the community-run
Albion Online Data Project: they can be incomplete or several hours old, and Basile always shows
when they were recorded.

> Unofficial community project, not affiliated with Sandbox Interactive. Basile does not read game
> memory, intercept traffic or automate anything in the game.

## For players: install

1. Get `Basile_<version>_x64-setup.exe` (in `src-tauri/target/release/bundle/nsis/` after a build).
2. Run it. It installs for the current user only (no administrator rights needed) and creates a
   Start menu shortcut. Windows SmartScreen may warn because the installer is not code-signed:
   click "More info" → "Run anyway".
3. WebView2 (the Microsoft component that renders the interface) ships with Windows 10/11. If it is
   missing, the installer downloads and installs it silently (requires Internet once).

Uninstall from Windows Settings → Apps. Your data stays in `%APPDATA%\app.basile.desktop`
(delete that folder to remove it). Use Settings → Backup to export it before.

## For developers

Prerequisites (Windows 10/11): Visual Studio 2022 Build Tools with "Desktop development with C++",
Rust stable (`winget install Rustlang.Rustup`), Node.js and pnpm 10. pnpm downloads the Node
runtime pinned by the project automatically.

```powershell
pnpm install
pnpm tauri dev      # run the app
pnpm check          # typecheck, lint, tests (frontend + Rust), clippy
pnpm tauri build    # produce the NSIS installer
```

See `CLAUDE.md` for conventions and `docs/` for product, architecture, design system, data sources
and roadmap.
