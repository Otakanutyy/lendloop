import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("re-drive stuck n8n deliveries", { minutes: 2 }, internal.automation.sweepOutbox, {});
crons.interval("alert admins when an n8n schedule goes quiet", { hours: 1 }, internal.automation.checkHeartbeats, {});

crons.daily("delete photo uploads no listing uses", { hourUTC: 3, minuteUTC: 17 }, internal.tools.sweepOrphanPhotos, {});

export default crons;
