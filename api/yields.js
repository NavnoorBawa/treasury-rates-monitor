import { CACHE_TTL_MS } from "../server/config.js";
import { getTreasuryYieldData } from "../server/clients/treasuryClient.js";
import { YIELDS_SNAPSHOT } from "../server/snapshots/yieldsSnapshot.js";

let cachedValue = null;
let expiresAt = 0;

const ttlSeconds = Math.round(CACHE_TTL_MS / 1000);

// Treasury's endpoint costs ~20s per cold call, and a serverless instance's
// in-memory cache dies with the instance. The shared CDN cache is therefore
// the thing that keeps the dashboard instant for everyone after the first
// successful fetch: fresh for 10 minutes, then served stale for up to 24h
// while a single background request revalidates.
const FRESH_CACHE = "public, s-maxage=600, stale-while-revalidate=86400";

// Never let a failure be cached for long, or one bad minute sticks around.
const FAILURE_CACHE = "public, s-maxage=30, stale-while-revalidate=300";

const send = (response, status, cacheHeader, body) => {
  response.setHeader("Cache-Control", cacheHeader);
  return response.status(status).json(body);
};

export default async function handler(_request, response) {
  if (cachedValue && Date.now() < expiresAt) {
    return send(response, 200, FRESH_CACHE, {
      ...cachedValue,
      cache: { status: "hit", ttlSeconds }
    });
  }

  try {
    const data = await getTreasuryYieldData();
    cachedValue = data;
    expiresAt = Date.now() + CACHE_TTL_MS;

    return send(response, 200, FRESH_CACHE, {
      ...data,
      cache: {
        status: "refresh",
        ttlSeconds,
        // Surfaced only when a year feed was dropped but the payload is still
        // built from observed Treasury records.
        warning: data.source.degraded
          ? `Partial Treasury feed: ${data.source.degraded
              .map((failure) => `${failure.year} unavailable`)
              .join(", ")}. Latest observation and curve are official; the history window is shorter than usual.`
          : undefined
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown feed error";

    // Tier 1: this instance already served good data. Keep serving it.
    if (cachedValue) {
      return send(response, 200, FAILURE_CACHE, {
        ...cachedValue,
        cache: {
          status: "stale",
          ttlSeconds,
          warning: `Using the last successfully retrieved official observation because the Treasury feed could not be reached (${message}).`
        }
      });
    }

    // Tier 2: cold instance. Serve the committed snapshot rather than 503 —
    // a labelled last-known-official record beats an empty dashboard. The
    // record date travels with it, so the staleness is always visible.
    if (YIELDS_SNAPSHOT?.summary?.length) {
      return send(response, 200, FAILURE_CACHE, {
        ...YIELDS_SNAPSHOT,
        cache: {
          status: "snapshot",
          ttlSeconds,
          warning: `Live Treasury feed unreachable (${message}). Showing the last verified official record from ${YIELDS_SNAPSHOT.source.recordDate}. This is not a live observation.`
        }
      });
    }

    return send(response, 503, FAILURE_CACHE, {
      error: "Treasury data unavailable",
      message
    });
  }
}
