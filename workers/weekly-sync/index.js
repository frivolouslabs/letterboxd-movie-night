// Weekly sync Worker. Every hour it checks the local day and hour (TIMEZONE, DAY, HOUR in wrangler.toml);
// at the right time it calls the site's /api/admin/sync, which adds the friend's new diary entries.
// Secret: ADMIN_KEY (the same value as the site's ADMIN_KEY).
function local(date, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", hourCycle: "h23" })
    .formatToParts(date).map((x) => [x.type, x.value]));
  return { day: p.weekday, hour: Number(p.hour) };
}

export default {
  async scheduled(event, env) {
    const now = local(new Date(event.scheduledTime), env.TIMEZONE || "America/New_York");
    if (now.day !== (env.DAY || "Mon") || now.hour !== Number(env.HOUR ?? 3)) return;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const r = await fetch(env.SYNC_URL, { method: "POST", headers: { "x-admin-key": env.ADMIN_KEY } }).catch((e) => ({ ok: false, status: e.message }));
      if (r.ok) { console.log("synced", await r.text()); return; }
      console.warn(`sync attempt ${attempt} failed: ${r.status}`);
      await new Promise((ok) => setTimeout(ok, 30000 * attempt));
    }
    throw new Error("weekly sync failed");
  },
};
export { local };
