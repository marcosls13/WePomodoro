import { createServer } from "node:http";
import { Server } from "socket.io";
import type { Context } from "./api/common.js";
import { registerSocketHandlers } from "./sockets/registerSocketHandlers.js";
import type { TypedServer } from "./sockets/types.js";
import { cleanupExpiredSessions } from "./api/lifecycle.js";
import { createApp } from "./app.js";
import { providersFromEnv } from "./auth/oauth.providers.js";
import { consoleMailer, type Mailer } from "./mail/mailer.js";
import { createSmtpMailer, smtpConfigFromEnv } from "./mail/smtp.js";
import { prisma } from "./prisma.js";

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("PORT must be between 1 and 65535");

const trustProxy = Number(process.env.TRUST_PROXY ?? 0);
if (!Number.isInteger(trustProxy) || trustProxy < 0 || trustProxy > 10)
  throw new Error("TRUST_PROXY must be an integer between 0 and 10");

function createMailer(): Mailer {
  const config = smtpConfigFromEnv(process.env);
  if (!config) {
    if (process.env.NODE_ENV === "production")
      throw new Error("SMTP_USER and SMTP_PASSWORD are required in production");
    console.warn("SMTP_USER is not set: emails are only logged, not sent");
    return consoleMailer;
  }
  const smtp = createSmtpMailer(config);
  smtp
    .verify()
    .then(() => {
      console.log(`Email ready: sending as ${config.from}`);
    })
    .catch((error: unknown) => {
      console.error("Could not log in to the SMTP server", error);
    });
  return smtp.mailer;
}

new URL(process.env.FRONTEND_URL ?? "https://localhost:5173");
const ctx: Context = {
  db: prisma,
  now: () => new Date(),
  mailer: createMailer(),
  oauth: providersFromEnv(process.env),
};

const app = createApp(ctx, {
  trustProxy,
  origins: (process.env.CORS_ORIGIN ?? "https://localhost:5173")
    .split(",")
    .map((origin) => origin.trim()),
  onError: (error) => {
    console.error("API request failed", error);
  },
});

const server = createServer(app);
const io: TypedServer = new Server(server, {
  cors: {
    origin: (process.env.CORS_ORIGIN ?? "https://localhost:5173")
      .split(",")
      .map((origin) => origin.trim()),
  },
  maxHttpBufferSize: 16384,
});
const stopRealtime = registerSocketHandlers(io, ctx);
server.listen(port, () => {
  console.log(`WePomodoro API listening on port ${port}`);
});

let cleaning: Promise<void> | null = null;
const worker = setInterval(() => {
  if (cleaning) return;
  cleaning = cleanupExpiredSessions(ctx)
    .catch((error: unknown) => {
      console.error("Expired session cleanup failed", error);
    })
    .finally(() => {
      cleaning = null;
    });
}, 60_000);

worker.unref();

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  clearInterval(worker);
  const forced = setTimeout(() => {
    console.error("Graceful shutdown timed out; forcing exit");
    process.exit(1);
  }, 10000);
  forced.unref();
  const closed = stopRealtime();
  // Idle keep-alive connections would otherwise hold server.close() open.
  server.closeIdleConnections();
  await closed;
  await cleaning;
  await prisma.$disconnect();
  process.exit(0);
}

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => void shutdown());
