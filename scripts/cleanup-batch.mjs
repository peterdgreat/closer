export async function cleanupBatch(db, remove) {
  const { data, error } = await db.rpc("claim_media_cleanup");
  if (error || !data) throw new Error("Lease failed");
  let failed = 0;
  const queue = [...data];
  async function consume() {
    while (queue.length) {
      const { key_name: key, ticket } = queue.shift();
      try {
        const match = /^(families\/[a-f0-9-]{36}\/(moments|videos)\/[A-Za-z0-9_-]+)(\.[A-Za-z0-9]+)$/.exec(key);
        if (!match) throw new Error("Unexpected key");
        const [, base, folder, extension] = match;
        const variants = folder === "videos" ? [base + "-poster.jpg"]
          : [base + "-thumbnail" + extension, base + "-display" + extension];
        for (const target of [key, ...variants]) await remove(target);
        const ack = await db.rpc("ack_media_cleanup", { p_ticket: ticket });
        if (ack.error) throw new Error("Acknowledgment failed");
      } catch {
        failed++;
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, consume));
  return { leased: data.length, failed };
}
