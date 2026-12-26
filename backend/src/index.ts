import { appendFile } from "fs";
import { createDialoqServer } from "./server";

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";

const REPORTS_FILE = process.env.REPORTS_FILE || "reports.jsonl";
const CORS_ORIGIN = (process.env.CORS_ORIGIN ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const server = createDialoqServer({
  corsOrigin: CORS_ORIGIN.length > 0 ? CORS_ORIGIN : "*",
  onReport: (report) => {
    appendFile(REPORTS_FILE, `${JSON.stringify(report)}\n`, (err) => {
      if (err) console.error("Report could not be saved:", err);
    });
  },
});

server
  .listen(PORT, HOST)
  .then((port) => {
    console.log(`Dialoq server listening on ${HOST}:${port}`);
  })
  .catch((err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") {
      console.error(`Port ${PORT} is already in use. Set PORT=<another port> and retry.`);
    } else {
      console.error("Server failed to start:", err);
    }
    process.exit(1);
  });

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, closing connections...`);
  server.close().then(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
