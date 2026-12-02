import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("re-drive stuck n8n deliveries", { minutes: 2 }, internal.automation.sweepOutbox, {});

export default crons;
