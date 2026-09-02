import { HISTORY_CACHE_TTL_MS } from "../server/config.js";
import { getHistoricalYieldData } from "../server/clients/historicalClient.js";

let cachedValue = null;
let expiresAt = 0;

// H.15 publishes once a day and this endpoint costs ~25s on a cold instance
// (the Fed CSV plus the Treasury XML supplement for the latest observation).
// A 30-minute stale window meant the Research tab paid that cost several times
// a day. Serve stale for 24h while one background request revalidates.
const FRESH_CACHE = "public, s-maxage=600, stale-while-revalidate=86400";
const FAILURE_CACHE = "public, s-maxage=30, stale-while-revalidate=300";

export default async function handler(_request, response) {
  if (cachedValue && Date.now() < expiresAt) {
    response.setHeader("Cache-Control", FRESH_CACHE);
    return response.status(200).json({
      ...cachedValue,
      cache: { status: "hit", ttlSeconds: Math.round(HISTORY_CACHE_TTL_MS / 1000) }
    });
  }

  try {
    const data = await getHistoricalYieldData();
    cachedValue = data;
    expiresAt = Date.now() + HISTORY_CACHE_TTL_MS;
    response.setHeader("Cache-Control", FRESH_CACHE);
    return response.status(200).json({
      ...data,
      cache: { status: "refresh", ttlSeconds: Math.round(HISTORY_CACHE_TTL_MS / 1000) }
    });
  } catch (error) {
    if (cachedValue) {
      response.setHeader("Cache-Control", FAILURE_CACHE);
      return response.status(200).json({
        ...cachedValue,
        cache: {
          status: "stale",
          ttlSeconds: Math.round(HISTORY_CACHE_TTL_MS / 1000),
          warning: "Using stale cached data because the Federal Reserve H.15 download could not be reached."
        }
      });
    }

    response.setHeader("Cache-Control", FAILURE_CACHE);
    return response.status(503).json({
      error: "Historical Treasury data unavailable",
      message: error instanceof Error ? error.message : "Unknown historical feed error"
    });
  }
}
