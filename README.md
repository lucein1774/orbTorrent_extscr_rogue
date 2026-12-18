# Move or Remove Torrent after Download

A script for [OrbTorrent](https://orbtorrent.com), the BitTorrent app for macOS. When OrbTorrent finishes a download, the script finds the `.torrent` file the download came from and does one of three things with it:

- **move** it to a folder you choose
- **trash** it, so you can still recover it from the macOS Trash
- **delete** it permanently

The script finds the file by its **info hash**, not its file name, so it gets the right file even if the `.torrent` file was named something like `download (3).torrent`.

## Why a script and not an extension?

OrbTorrent extensions can't move or delete files yet, and they aren't told where the `.torrent` file is. The [extension docs](https://orbtorrent.com/docs/extensions) list file changes as "on the roadmap". Until then, OrbTorrent's built-in [Run a program](https://orbtorrent.com/docs/guides/run-a-program) setting is the supported way to do this.

## Requirements

- macOS with OrbTorrent installed
- Node.js 18 or later (see [Installing Node.js](#installing-nodejs) below)

## Installing Node.js

To see whether Node.js is already installed, open **Terminal** and run:

```sh
node --version
```

If it prints `v18` or higher (for example `v22.13.0`), skip to [Installation](#installation). If it prints `command not found` or a lower version, install Node.js using **one** of the options below.

### Option A: the official installer (easiest)

1. Go to [nodejs.org](https://nodejs.org) and download the **LTS** version for macOS (the `.pkg` file).
2. Open the downloaded file and follow the installer's steps.
3. Close Terminal, open it again, and run `node --version` to check.

The installer puts Node.js in `/usr/local/bin`, which is a folder OrbTorrent looks in, so nothing else needs setting up.

### Option B: Homebrew

1. If you don't have [Homebrew](https://brew.sh) yet, install it by pasting this into Terminal:
   ```sh
   /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
   ```
   When it finishes, run the **Next steps** commands it prints. Those commands add Homebrew to your PATH.
2. Install Node.js:
   ```sh
   brew install node
   ```
3. Run `node --version` to check.

Homebrew puts Node.js in `/opt/homebrew/bin` on Apple silicon Macs or in `/usr/local/bin` on Intel Macs. OrbTorrent looks in both.

### If you use nvm, fnm, asdf or Volta

Version managers keep Node.js in your home folder, for example `~/.nvm`. OrbTorrent doesn't look there, so the script fails with `env: node: No such file or directory`. To fix this, make a link that OrbTorrent can find:

```sh
sudo mkdir -p /usr/local/bin
sudo ln -sf "$(which node)" /usr/local/bin/node
```

Run these commands again whenever you switch to another Node.js version. If you'd rather not, change the first line of the script to the full path that `which node` prints, for example `#!/Users/you/.nvm/versions/node/v22.13.0/bin/node`.

## Installation

1. **Download the script** into a folder on your Mac's internal drive, for example `~/Scripts`:
   ```sh
   mkdir -p ~/Scripts
   curl -L -o ~/Scripts/move-or-remove-torrent.mjs \
     https://raw.githubusercontent.com/lucein1774/orbTorrent_extscr_rogue/main/move-or-remove-torrent.mjs
   chmod +x ~/Scripts/move-or-remove-torrent.mjs
   ```
   Keep it somewhere it will stay. If you move the file later, choose it again in OrbTorrent. Don't keep it on an external drive: if that drive isn't connected when a download finishes, the script can't run.

2. **Edit the settings** near the top of the script:
   ```js
   const SOURCE_DIRS = ["~/Downloads"]; // folders to look in for .torrent files
   const ACTION = "move";               // "move" | "trash" | "delete"
   const MOVE_TO = "~/Torrents/Done";   // used when ACTION = "move"
   ```
   | Setting | What it does |
   |---|---|
   | `SOURCE_DIRS` | The folders where your `.torrent` files land. You can list more than one: `["~/Downloads", "~/Desktop"]`. Only the top level of each folder is searched, not subfolders. |
   | `ACTION` | `"move"` moves the file to `MOVE_TO`. `"trash"` sends it to the macOS Trash. `"delete"` removes it permanently. |
   | `MOVE_TO` | The folder that `"move"` sends files to. It's created if it doesn't exist. If a file with the same name is already there, the moved file is renamed `name (1).torrent`, `name (2).torrent` and so on. |

3. **Check that it works:**
   ```sh
   ~/Scripts/move-or-remove-torrent.mjs --self-test
   ```
   You should see `self-test passed`. The test uses temporary folders and never touches your own files.

4. **Connect it to OrbTorrent:** open **Settings > Downloads**. Under **When a Download Finishes**, click **Choose…** next to **Run**, then pick the script.

## How it works

1. A download finishes and OrbTorrent's checks run.
2. OrbTorrent runs the script, passing the download's info hash in the `ORB_HASH` environment variable.
3. The script reads every `*.torrent` file in `SOURCE_DIRS` and works out each one's info hash. It supports v1 (SHA-1), v2 (SHA-256) and hybrid torrents.
4. The file whose hash matches is moved, trashed or deleted. Other files aren't touched.

## Logs

Each run writes one line to:

```
~/Library/Application Support/OrbTorrent/Logs/When a Download Finishes.log
```

You can also open it from OrbTorrent with **Show Log**. Example lines:

```
moved /Users/you/Downloads/ubuntu.torrent -> /Users/you/Torrents/Done/ubuntu.torrent
no .torrent file found for 3b245504cf5f11bbdbe1201cea6a6bf45aee1bc0 (magnet link?)
```

## Running it by hand

To run it on a single download, get the download's info hash from OrbTorrent or with `npx orb downloads`, then run:

```sh
ORB_HASH=<info hash> ~/Scripts/move-or-remove-torrent.mjs
```

## Troubleshooting

| Problem | Fix |
|---|---|
| Nothing happens and the log says `no .torrent file found` | The download came from a magnet link, so there's no `.torrent` file, or the file isn't in any of the `SOURCE_DIRS` folders. Check the folder list. |
| The log says `skip ~/Downloads: operation not permitted` | macOS is blocking access to the folder. Allow OrbTorrent in **System Settings > Privacy & Security > Files and Folders**, or **Full Disk Access**. |
| The log says `env: node: No such file or directory` | Node.js isn't installed, or OrbTorrent can't find it. See [Installing Node.js](#installing-nodejs), including the note for nvm and other version managers. |
| The log says `permission denied` | Run `chmod +x` on the script. |
| The script never runs | OrbTorrent must be open when the download finishes. The script is also skipped if one of the download's checks failed. |
| I already run another program when downloads finish | OrbTorrent runs only one program. Call this script from your existing one, for example by adding `~/Scripts/move-or-remove-torrent.mjs` to it. The environment variables are passed along. |

## Updating

Download the script again (step 1 under Installation), then apply your settings again. Each release's version number is in the header at the top of the script.

## Version history

- **1.0.0**: First release: move, trash or delete the `.torrent` file by matching its info hash.

## Author

Douglas Shaw
