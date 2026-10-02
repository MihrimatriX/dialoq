import { createVadidenServer } from "./server";

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";

const server = createVadidenServer();

server
  .listen(PORT, HOST)
  .then((port) => {
    console.log(`Vadiden server listening on ${HOST}:${port}`);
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
