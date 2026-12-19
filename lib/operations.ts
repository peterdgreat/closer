type Operation = "readiness" | "media_sign" | "memory_finalize" | "timeline_poll";

export async function observe(operation: Operation, run: () => Promise<Response>): Promise<Response> {
  const start = performance.now();
  let status = 500;
  try {
    const result = await run();
    status = result.status;
    return result;
  } finally {
    // Never log headers, user identifiers, URLs, request bodies or exception text.
    if (process.env.CLOSER_METRICS === "1") {
      console.info(JSON.stringify({ operation, status, duration_ms: Math.round(performance.now() - start) }));
    }
  }
}
