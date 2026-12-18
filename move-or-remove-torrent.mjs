#!/usr/bin/env node
// =============================================================================
//  Move or Remove Torrent after Download
//  Version:   1.0.0
//  Developer: Douglas Shaw
//
//  Purpose:   When OrbTorrent finishes a download, find the .torrent file it
//             came from (matched by info hash, ORB_HASH) and move it to another
//             folder, put it in the Trash, or delete it.
//
//  Requires:  Node.js 18+ (e.g. `brew install node`)
//
//  Instructions:
//    1. Edit the Settings below:
//         SOURCE_DIRS  folders where your .torrent files land, e.g. ["~/Downloads"]
//         ACTION       "move"   - move the .torrent to MOVE_TO
//                      "trash"  - move it to the macOS Trash (recoverable)
//                      "delete" - delete it permanently
//         MOVE_TO      destination folder for "move" (created if missing)
//    2. Make the script executable:
//         chmod +x move-or-remove-torrent.mjs
//    3. Check it works:
//         ./move-or-remove-torrent.mjs --self-test
//    4. In OrbTorrent: Settings > Downloads > When a Download Finishes,
//       click "Choose..." next to "Run" and select this script.
//    5. Results are logged to:
//         ~/Library/Application Support/OrbTorrent/Logs/When a Download Finishes.log
//
//  Notes:
//    - OrbTorrent runs only one program on finish; if you already use one,
//      call this script from it.
//    - Magnet-link downloads have no .torrent file; nothing is changed.
//    - Manual run: ORB_HASH=<info hash> ./move-or-remove-torrent.mjs
// =============================================================================

// ---- Settings -------------------------------------------------------------
const SOURCE_DIRS = ["~/Downloads"]; // folders to look in for .torrent files
const ACTION = "move";               // "move" | "trash" | "delete"
const MOVE_TO = "~/Torrents/Done";   // used when ACTION = "move"
// ---------------------------------------------------------------------------

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const expand = (p) => p.replace(/^~(?=\/|$)/, os.homedir());

// Returns the index just past the bencoded value that starts at i.
function skip(buf, i) {
  const c = buf[i];
  if (c === 0x69) { // i...e
    const e = buf.indexOf(0x65, i);
    if (e < 0) throw new Error("bad int");
    return e + 1;
  }
  if (c === 0x6c || c === 0x64) { // l...e / d...e
    i++;
    while (buf[i] !== 0x65) {
      if (i >= buf.length) throw new Error("unterminated");
      i = skip(buf, i);
    }
    return i + 1;
  }
  if (c >= 0x30 && c <= 0x39) { // <len>:<bytes>
    const colon = buf.indexOf(0x3a, i);
    if (colon < 0) throw new Error("bad string");
    const end = colon + 1 + Number(buf.toString("latin1", i, colon));
    if (end > buf.length) throw new Error("short string");
    return end;
  }
  throw new Error("bad bencode");
}

// Raw bytes of the top-level "info" dict, or null.
export function infoBytes(buf) {
  if (buf[0] !== 0x64) return null;
  let i = 1;
  while (i < buf.length && buf[i] !== 0x65) {
    const keyEnd = skip(buf, i);
    const key = buf.toString("latin1", buf.indexOf(0x3a, i) + 1, keyEnd);
    const valEnd = skip(buf, keyEnd);
    if (key === "info") return buf.subarray(keyEnd, valEnd);
    i = valEnd;
  }
  return null;
}

// v1 (SHA-1), v2 (SHA-256) and truncated v2 hashes, so hybrids match too.
function matches(buf, hash) {
  const info = infoBytes(buf);
  if (!info) return false;
  const sha1 = crypto.createHash("sha1").update(info).digest("hex");
  const sha256 = crypto.createHash("sha256").update(info).digest("hex");
  return hash === sha1 || hash === sha256 || hash === sha256.slice(0, 40);
}

function freeName(dir, name) {
  const { name: base, ext } = path.parse(name);
  let dest = path.join(dir, name);
  for (let n = 1; fs.existsSync(dest); n++) dest = path.join(dir, `${base} (${n})${ext}`);
  return dest;
}

function moveInto(file, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const dest = freeName(dir, path.basename(file));
  try {
    fs.renameSync(file, dest);
  } catch (e) {
    if (e.code !== "EXDEV") throw e;
    fs.copyFileSync(file, dest, fs.constants.COPYFILE_EXCL);
    fs.unlinkSync(file);
  }
  return dest;
}

export function run({ hash, sourceDirs, action, moveTo, trashDir = "~/.Trash" }) {
  hash = hash.toLowerCase();
  const handled = [];
  for (const dir of sourceDirs.map(expand)) {
    let names;
    try { names = fs.readdirSync(dir); } catch (e) { console.log(`skip ${dir}: ${e.message}`); continue; }
    for (const name of names) {
      if (!name.toLowerCase().endsWith(".torrent")) continue;
      const file = path.join(dir, name);
      let ok;
      try { ok = matches(fs.readFileSync(file), hash); } catch { continue; } // not a valid torrent
      if (!ok) continue;
      if (action === "delete") {
        fs.unlinkSync(file);
        console.log(`deleted ${file}`);
      } else {
        const target = expand(action === "trash" ? trashDir : moveTo);
        console.log(`${action === "trash" ? "trashed" : "moved"} ${file} -> ${moveInto(file, target)}`);
      }
      handled.push(file);
    }
  }
  if (!handled.length) console.log(`no .torrent file found for ${hash} (magnet link?)`);
  return handled;
}

function selfTest() {
  const assert = (c, m) => { if (!c) throw new Error(`self-test failed: ${m}`); };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "orb-mrt-"));
  const src = path.join(tmp, "src");
  fs.mkdirSync(src);
  const info = "d4:name4:teste";
  const torrent = Buffer.from(`d8:announce3:foo4:info${info}e`);
  const hash = crypto.createHash("sha1").update(info).digest("hex").toUpperCase();
  const opts = { hash, sourceDirs: [src], moveTo: path.join(tmp, "done"), trashDir: path.join(tmp, "trash") };
  const put = () => {
    fs.writeFileSync(path.join(src, "a.torrent"), torrent);
    fs.writeFileSync(path.join(src, "other.torrent"), "d4:infod4:name5:othere"); // must not match
    fs.writeFileSync(path.join(src, "junk.torrent"), "not bencode");
  };

  assert(infoBytes(torrent).toString() === info, "info bytes");

  put();
  run({ ...opts, action: "move" });
  assert(fs.existsSync(path.join(tmp, "done", "a.torrent")), "moved");
  assert(fs.existsSync(path.join(src, "other.torrent")), "other untouched");
  put();
  run({ ...opts, action: "move" });
  assert(fs.existsSync(path.join(tmp, "done", "a (1).torrent")), "name clash");

  put();
  run({ ...opts, action: "trash" });
  assert(fs.existsSync(path.join(tmp, "trash", "a.torrent")), "trashed");

  put();
  run({ ...opts, action: "delete" });
  assert(!fs.existsSync(path.join(src, "a.torrent")), "deleted");

  assert(run({ ...opts, hash: "0".repeat(40), action: "delete" }).length === 0, "no match");
  fs.rmSync(tmp, { recursive: true });
  console.log("self-test passed");
}

if (process.argv.includes("--self-test")) {
  selfTest();
} else {
  if (!process.env.ORB_HASH) {
    console.error("ORB_HASH not set; run this from OrbTorrent's 'When a Download Finishes' setting.");
    process.exit(1);
  }
  if (!["move", "trash", "delete"].includes(ACTION)) {
    console.error(`ACTION must be "move", "trash" or "delete", not "${ACTION}"`);
    process.exit(1);
  }
  run({ hash: process.env.ORB_HASH, sourceDirs: SOURCE_DIRS, action: ACTION, moveTo: MOVE_TO });
}
