// Where generated deploy builds live. Deliberately OUTSIDE cloud-synced folders (OneDrive re-syncs every
// rebuild and starves the build of CPU). Override with ULC_BUILD_DIR.
import os from "node:os";
import path from "node:path";

export function buildDir(slug, month) {
  return path.join(process.env.ULC_BUILD_DIR || path.join(os.homedir(), "ulc-engine-builds"), `${slug}-${month}`);
}

// CLI: node scripts/lib/paths.mjs <slug> <month>  → prints the build dir (used by deploy.sh)
if (process.argv[1] && process.argv[1].endsWith("paths.mjs") && process.argv[2]) console.log(buildDir(process.argv[2], process.argv[3]));
