// Time-based versioning: YYYY.MM.DD.N (N is the change counter for that day).
// Every change bumps the last segment; on a new day the counter restarts at 1.
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const VERSION_PATTERN = /^(\d{4})\.(\d{2})\.(\d{2})\.(\d+)$/;

export function today(now = new Date()) {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}.${month}.${day}`;
}

export function nextVersion(current, date = today()) {
  const match = VERSION_PATTERN.exec(current ?? "");
  if (!match) return `${date}.1`;
  const stamp = `${match[1]}.${match[2]}.${match[3]}`;
  return stamp === date ? `${date}.${Number(match[4]) + 1}` : `${date}.1`;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const raw = await readFile("package.json", "utf8");
  const manifest = JSON.parse(raw);
  const previous = manifest.version;
  manifest.version = nextVersion(previous);
  await writeFile("package.json", JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log(`version: ${previous} -> ${manifest.version}`);
}
