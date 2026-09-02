/**
 * Regenerates the committed last-resort Treasury snapshot.
 *
 * WHY THIS EXISTS: /api/yields runs on serverless instances whose in-memory
 * cache dies with the instance. When Treasury's XML endpoint is slow or down
 * and no CDN copy is warm, a cold instance had nothing to serve and returned
 * 503 — which is what blanked the dashboard on 2026-09-02.
 *
 * The snapshot is written as a JS module rather than JSON so that serverless
 * bundling always includes it; a JSON file read through fs is not guaranteed
 * to be traced into the function bundle.
 *
 * Run: npm run refresh:snapshot
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { getTreasuryYieldData } from "../server/clients/treasuryClient.js";

const here = dirname(fileURLToPath(import.meta.url));
const target = resolve(here, "../server/snapshots/yieldsSnapshot.js");

const data = await getTreasuryYieldData();

if (!data?.summary?.length || !data?.curve?.length) {
  throw new Error("Refusing to write a snapshot with no summary or curve points.");
}

const banner = `// GENERATED FILE - do not edit by hand. Run: npm run refresh:snapshot
// Last-resort fallback for /api/yields when the Treasury feed cannot be
// reached and no warm cache exists. Served with an explicit staleness warning
// so it can never be mistaken for a live observation.
// Generated: ${new Date().toISOString()}
// Record date: ${data.source.recordDate}
`;

writeFileSync(target, `${banner}export const YIELDS_SNAPSHOT = ${JSON.stringify(data, null, 2)};\n`);

console.log(`Snapshot written: record ${data.source.recordDate}, ${data.curve.length} curve points -> ${target}`);
