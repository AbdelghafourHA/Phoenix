import "./config/env";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import mongoose from "mongoose";
import { connectDB } from "./config/db";
import authRoutes from "./routes/authRoutes";
import productRoutes from "./routes/productRoutes";
import reviewRoutes from "./routes/reviewRoutes";
import uploadRoutes from "./routes/uploadRoutes";
import sellerRoutes from "./routes/sellerRoutes";
import categoryRoutes from "./routes/categoryRoutes";
import heroRoutes from "./routes/heroRoutes";
import cartRoutes from "./routes/cartRoutes";
import shippingRoutes from "./routes/shippingRoutes";
import orderRoutes from "./routes/orderRoutes";
import aiRoutes from "./routes/aiRoutes";
import notificationRoutes from "./routes/notificationRoutes";
import analyticsRoutes from "./routes/analyticsRoutes";
import Order from "./models/Order";
import ShippingZone from "./models/ShippingZone";
import { apiLimiter } from "./middlewares/rateLimiters";
import { originGuard } from "./middlewares/originGuard";
import { changeWatcher } from "./middlewares/changeWatcher";
import { slowRequestLog } from "./middlewares/slowRequestLog";
import Session from "./models/Session";
import AuthToken from "./models/AuthToken";
import RateLimit from "./models/RateLimit";
import { checkRateLimiter } from "./utils/rateLimit";
import { notFound, errorHandler } from "./middlewares/errorHandler";
import compression from "compression";

const app = express();

// The API runs behind reverse proxies. Express must know HOW MANY to trust, to
// find the real visitor's IP in X-Forwarded-For (every IP limit depends on it):
//  - too LOW: all visitors look like the same proxy IP and share one limit.
//  - too HIGH: a visitor can fake the header and escape the limits.
// Set TRUST_PROXY_HOPS in the host's environment (default 1). Never use "true".
const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 1);
if (process.env.NODE_ENV === "production") {
  app.set(
    "trust proxy",
    Number.isInteger(proxyHops) && proxyHops >= 0 && proxyHops <= 5
      ? proxyHops
      : 1,
  );
}

// Security headers (this API only sends JSON, so the strictest defaults fit)
app.use(helmet());

// One log line for every slow request (see middlewares/slowRequestLog.ts)
app.use(slowRequestLog);

// Compress API responses (gzip/Brotli where supported)
app.use(compression());
if (process.env.NODE_ENV === "production" && !process.env.CLIENT_URL) {
  console.warn(
    "⚠️ CLIENT_URL is not set: the frontend will be blocked by CORS",
  );
}
// A trailing slash ("https://shop.dz/") would never match the Origin header
const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);
// credentials: true = the browser may send / receive the login cookie.
// Only the websites in CLIENT_URL are accepted (never "*").
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use("/api", apiLimiter);
// Requests that change data must come from our own website (CSRF protection)
app.use("/api", originGuard);
// After a successful change made by a seller or the admin, the website's
// cached pages are refreshed at once (see middlewares/changeWatcher.ts)
app.use("/api", changeWatcher);
// Every route reads a small JSON body (100 KB). The CSV import is the only
// exception: it sends the whole file as text, so its route reads a bigger body
// (3 MB), but only AFTER the login and role checks (see routes/productRoutes.ts):
// nobody who is not a logged-in seller can make the server read 3 MB.
const smallJson = express.json({ limit: "100kb" });
app.use((req, res, next) => {
  if (req.method === "POST" && req.path === "/api/products/import") {
    next();
    return;
  }
  smallJson(req, res, next);
});

// Private answers (account, orders, cart, notifications...) must never be kept
// by a browser cache or a proxy
const noStore: express.RequestHandler = (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
};
for (const prefix of [
  "/api/auth",
  "/api/orders",
  "/api/cart",
  "/api/notifications",
  "/api/analytics",
  "/api/upload",
]) {
  app.use(prefix, noStore);
}

// Health endpoint for VPS/uptime monitoring. 503 if MongoDB is not ready.
app.get("/health", (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    status: dbReady ? "ok" : "degraded",
    database: dbReady ? "connected" : "disconnected",
  });
});

app.use("/api/auth", authRoutes);
// BEFORE /api/products: that router asks every request that reaches its end to
// log in, but reading the reviews is public
app.use("/api/products/:productId/reviews", reviewRoutes);
app.use("/api/products", productRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/sellers", sellerRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/hero", heroRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/shipping", shippingRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/analytics", analyticsRoutes);

app.get("/", (_req, res) => res.send("🚀 API is running perfectly!"));
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
let server: ReturnType<typeof app.listen> | undefined;
let shuttingDown = false;

const shutdown = (signal: string, exitCode = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal} received. Shutting down gracefully...`);
  if (!server) {
    void mongoose.disconnect().finally(() => process.exit(exitCode));
    return;
  }
  // Stop taking new connections, finish the running requests, then leave.
  server.close(() => {
    void mongoose.disconnect().finally(() => {
      console.log("Shutdown complete.");
      process.exit(exitCode);
    });
  });
  // Idle keep-alive connections would keep the server open for nothing
  server.closeIdleConnections();
  // A request that never ends must not block the restart forever
  setTimeout(() => {
    console.error("Shutdown took too long: forcing exit");
    process.exit(exitCode || 1);
  }, 15_000).unref();
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
  shutdown("unhandledRejection", 1);
});
process.on("uncaughtException", (error) => {
  console.error("Uncaught exception:", error);
  shutdown("uncaughtException", 1);
});

const start = async () => {
  await connectDB();
  // Create the collections and indexes BEFORE the first request: a transaction
  // (checkout) must not run while a collection is still being created
  await Promise.all([
    Order.init(),
    ShippingZone.init(),
    // their expiry (TTL) indexes must exist before the first login
    Session.init(),
    AuthToken.init(),
    RateLimit.init(),
  ]);
  await checkRateLimiter();
  await Order.collection.createIndex(
    { customer: 1, checkoutKey: 1 },
    {
      unique: true,
      partialFilterExpression: {
        checkoutKey: { $type: "string" },
      },
      name: "uniq_customer_checkout_key",
    },
  );
  server = app.listen(PORT, () =>
    console.log(`🚀 Server running on port ${PORT}`),
  );
  // Behind a load balancer (Render, Cloudflare...) the balancer closes idle
  // connections after ~60 s. Node must keep them open LONGER than that, or a
  // request sent on a connection that Node just closed fails with a 502.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  // A request that takes more than 2 minutes is not a normal request
  server.requestTimeout = 120_000;
};

void start().catch((error) => {
  console.error("Failed to start API:", error);
  process.exit(1);
});
