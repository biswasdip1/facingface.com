import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { initLiveStreamSocket } from "../liveStream";
import { registerStripeWebhook } from "../stripeWebhook";
import { startAccountMediaPurgeWorker } from "../accountMediaPurge";
import { ensureDanceLiveSchema, registerDanceLiveMedia } from "../danceLive";
import { ensureDanceLiveLiveSchema } from "../danceLiveLive";
import { ensureAccountDeletionSchema } from "../accountDeletionSchema";
import { deleteExpiredStories, ensureInactiveReminderStorage, ensureLegacyRuntimeSchema, getDb } from "../db";
import { runAllSeeds } from "../seed";
import { registerChildSafetyPage } from "../childSafetyPage";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import path from "path";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  // Existing Render databases must not re-run the full migration history on
  // every restart. The current production database already contains an enum
  // that its migration journal does not record, which produces a misleading
  // duplicate-enum error. For a deliberate one-time migration, set
  // RUN_DATABASE_MIGRATIONS_ON_STARTUP=true for that deployment only.
  const shouldRunMigrations =
    process.env.NODE_ENV !== "production" ||
    process.env.RUN_DATABASE_MIGRATIONS_ON_STARTUP === "true";

  if (process.env.DATABASE_URL && shouldRunMigrations) {
    const migrationClient = postgres(process.env.DATABASE_URL, {
      ssl: { rejectUnauthorized: false },
      max: 1,
      connect_timeout: 30,
    });
    try {
      const migrationDb = drizzle(migrationClient);
      const migrationsFolder = path.resolve(process.cwd(), "drizzle");
      await migrate(migrationDb, { migrationsFolder });
      console.log("[DB] Migrations applied successfully.");
    } catch (err) {
      console.error("[DB] One-time migration failed:", err);
    } finally {
      await migrationClient.end();
    }
  } else if (process.env.DATABASE_URL) {
    console.info("[DB] Startup migrations skipped; existing production database retained.");
  }
  // These fixed additive 0015/0016 changes are separate from the unsafe legacy
  // migration journal. They must finish before any users.deletedAt query runs.
  if (process.env.DATABASE_URL) {
    const db = await getDb();
    if (!db) throw new Error("[DB] Cannot connect for required account-deletion schema validation.");
    await ensureAccountDeletionSchema(db);
    console.info("[DB] Account deletion schema ready; existing accounts and subscription rows retained.");
    await ensureDanceLiveSchema();
    await ensureDanceLiveLiveSchema(db);
    console.info("[DB] D&L additive tables ready; existing migration history retained.");
  }
  // Creates only the missing reminder-history table and indexes for legacy
  // production databases. This remains safe while global migrations are off.
  await ensureInactiveReminderStorage();
  // Repairs only observed legacy column mismatches before audit and reaction
  // features run. It does not replay the blocked global migration history.
  await ensureLegacyRuntimeSchema();
  // Seed super admin account and media limits on first startup (no-op if already exists)
  await runAllSeeds();
  const app = express();
  const server = createServer(app);
  registerChildSafetyPage(app);
  // Shared cards are opt-in link pages, not a searchable member directory.
  app.use("/member", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });
  // Stripe webhook MUST be before express.json() to receive raw body for signature verification
  registerStripeWebhook(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  registerStorageProxy(app);
  registerDanceLiveMedia(app);
  registerOAuthRoutes(app);
  initLiveStreamSocket(server);
  // Health check endpoint — used by Render uptime checks and monitoring
  const startTime = Date.now();
  app.get("/api/health", async (_req, res) => {
    let dbStatus = "unreachable";
    let accountDeletionSchemaStatus = "unavailable";
    try {
      const db = await getDb();
      if (db) {
        await db.execute(sql`SELECT 1`);
        dbStatus = "connected";
        // Validate required fields without reading or exposing member data.
        await db.execute(sql`SELECT u."deletedAt", i."identityHash", i."deletedAt", j."userId", j."createdAt", j."completedAt"
          FROM public.users u
          LEFT JOIN public.deleted_account_identities i ON false
          LEFT JOIN public.account_media_purge_jobs j ON false LIMIT 0`);
        accountDeletionSchemaStatus = "ready";
      }
    } catch {
      if (dbStatus !== "connected") dbStatus = "error";
      accountDeletionSchemaStatus = "error";
    }
    const uptimeSeconds = Math.floor((Date.now() - startTime) / 1000);
    const status = dbStatus === "connected" && accountDeletionSchemaStatus === "ready" ? "ok" : "degraded";
    res.status(status === "ok" ? 200 : 503).json({
      status,
      db: dbStatus,
      accountDeletionSchema: accountDeletionSchemaStatus,
      uptime: uptimeSeconds,
      timestamp: new Date().toISOString(),
    });
  });
  // Scheduled cleanup endpoint — called by the hourly scheduled task
  app.post("/api/scheduled/story-cleanup", async (_req, res) => {
    try {
      await deleteExpiredStories();
      console.log("[Cleanup] Expired stories deleted");
      res.json({ success: true, timestamp: new Date().toISOString() });
    } catch (err) {
      console.error("[Cleanup] Error:", err);
      res.status(500).json({ success: false, error: String(err) });
    }
  });
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
    const stopPurgeWorker = startAccountMediaPurgeWorker();
    server.once("close", stopPurgeWorker);
  });
}

startServer().catch(error => {
  console.error("[Startup] Website initialization failed; refusing to advertise a healthy deployment.", error);
  process.exit(1);
});
