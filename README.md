<p align="center"><img src="public/cortex.png" width="68" alt=""></p>

# Cortex

**Pick up where you left off.** Cortex is a local-first desktop app that remembers the files, apps, links, and unfinished tasks for each project. Resume an entire workspace or choose just the items you need.

![Cortex home screen with the Atlas Studio example workspace, open tasks, and recent files](docs/home.webp)

## Run it

**Windows x64** · For a prebuilt installer, open a successful [desktop build](https://github.com/aryanpol73/cortex/actions/workflows/desktop.yml) while signed in to GitHub and download the **Cortex-Windows-x64** artifact. Extract the ZIP first. The installer is unsigned and each artifact is retained for 14 days.

**From source** · Install Node.js 24 with npm and Git. From PowerShell or a terminal, run

```sh
git clone https://github.com/aryanpol73/cortex.git
cd cortex
npm ci
npm start
```

The first install downloads Electron and build tools. The desktop runs offline without an account, API key, or model download. The interface depends on the Electron bridge, so open it with `npm start`.

Choose **Try examples** to explore three editable projects in a local sandbox, or **Connect folder** to use one of your own. Set a display name in Settings if you'd like a personalized greeting.

## A two-minute tour

1. Connect a project folder. Open **Organizer** and pin a few files. Cortex groups files by type without changing the folder.
2. Select the workspace in the sidebar. Add an app and a web link. **Edit** lets you change the name, accent and tags.
3. Press **Ctrl+N** and add a task. **Save snapshot** records a working set plus an optional note. On Windows, **Choose running apps** can also save selected app positions.
4. Switch projects or quit Cortex. Choose **Resume workspace** to open the current working set, or **Review and restore** for an earlier snapshot. Review individual targets and deselect anything you don't want opened.
5. Add the same tag to two projects and visit **Connections**. Select a neighbor to recenter the map. Shared pinned apps and web domains also form connections.

### Ask Cortex

Press **Ctrl+K** or click the search bar. Use **Ctrl+B** to collapse the sidebar. On macOS, Command also works.

| Try typing | What happens |
| --- | --- |
| `What was I working on?` | Read the last snapshot note, open tasks, and recently changed files. |
| `Remind me to review designs in Atlas Studio` | Review a new project task. Tasks are a persistent list without timed notifications. |
| `Complete review designs` | Confirm completion of a matching task. |
| `Open Design brief.md` | Review the exact local file before opening it. |
| `Find notes` | Filter the active folder by filename or relative path. |
| `Restore my last snapshot` | Review the latest saved set in the active workspace. |
| `Organize my files` | Preview eligible moves, with conflicts listed separately. |
| `Show connections` | Explore the project map. |

Cortex uses built-in commands first. It recommends previously saved apps by comparing project tags and file extensions with your pinned files and snapshots. The ranking runs on your device. Hover over a suggestion to see its path.

### Optional local AI

Run a local Ollama installation with a downloaded text model that supports structured output. For example, after installing Ollama, use `ollama pull qwen2.5:3b`. Go to **Settings → Detect models**, select the model, and save. Select **Built-in commands only** to turn this off.

Only unmatched requests use the model. They include the prompt, current workspace, workspace names, and up to 50 open task titles. Cortex calls the loopback service at `127.0.0.1:11434`. Use a trusted local model and disable cloud features in that service. Cortex sends no file contents or file index to it. Generated actions are limited to known intents. They cannot supply shell commands or executable paths.

## What stays on your computer

- **Local profile.** Cortex keeps workspace paths, saved items, tasks, snapshots, settings, and the latest 200 activity events in `cortex.sqlite`. Settings shows the exact profile directory. The database is unencrypted. Avoid saving secrets or private tokens in links and notes. Close Cortex before copying the database for a backup.
- **Index.** Only selected folders are scanned. The index uses names, sizes and modification dates. Scans refresh on navigation, returning to Cortex, or manual refresh. They skip symlinks, dotfiles, common key files and large build directories. Each scan is limited to 1,500 files, 6,000 entries, 250 directories and five nested levels.
- **File moves.** **Review moves** sorts only supported top-level documents, images, media, design assets, archives, CSV and TSV files. Check paths referenced by other software before moving. On filesystems supporting hard links, Cortex creates the new name exclusively and then removes the old one. Changed files, occupied names and unsupported filesystems can prevent a move. A locked source can leave both names. Check the results and use **Activity → Undo moves** for unchanged files while the event is retained. Undo leaves empty category folders in place.
- **Workspace memory.** The live set includes the project folder, pinned items and up to five files opened through Cortex. A snapshot stores references, up to 50 snapshots per project. It cannot recover unsaved edits, restore process memory, or capture arbitrary browser tabs. Add important URLs explicitly. Apps updated in place may need to be attached again.
- **Windows integration.** Optional window capture uses Windows PowerShell and native window APIs to identify visible, non-minimized apps and their bounds. Placement is best effort for one main window per executable. Protected apps, multiple windows, and display changes can affect results. Other platforms use manually attached apps.
- **External actions.** Approved links and launched apps can access the network. The renderer uses local assets with Node integration off, context isolation and sandboxing on. Inspect paths before approving launches. Disconnecting a workspace removes its records and undo history from Cortex, leaving the files on disk.

## Build and test

| Command | Purpose |
| --- | --- |
| `npm run check` | Type-check the UI, run backend tests, and bundle the renderer |
| `npm run test:desktop` | Exercise Electron with Playwright, a temporary profile and intercepted external launches |
| `npm run pack:win` | Build a Windows x64 NSIS installer on Windows |
| `npm run pack:linux` | Build an x64 AppImage on Linux |

For a portable Windows executable, run `npm run check` followed by `npx electron-builder --win portable --x64 --publish never`. Builds go into `release/`. Local packages are unsigned unless you configure signing credentials. This is an early desktop build. Try the example projects before sorting a real folder.

### Project layout

- `desktop/main.cjs` and `preload.cjs` manage the Electron window, native dialogs and IPC bridge.
- `desktop/core.cjs` validates actions and owns short-lived, single-use preview tokens. `store.cjs` handles SQLite persistence.
- `desktop/files.cjs`, `windows.cjs`, `recommend.cjs` and `assistant.cjs` implement indexing, file moves, OS integration, suggestions and command handling.
- `src/` contains the React and TypeScript interface, connection map, dialogs and animated canvas.
- `tests/` contains filesystem, command, persistence and desktop integration tests.

See the [third-party notices](docs/THIRD_PARTY_NOTICES.txt) for the bundled interface libraries, icons, and font.
