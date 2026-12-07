import "./config/env";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import mongoose from "mongoose";
import { connectDB } from "./config/db";
import authRoutes from "./routes/authRoutes";
import productRoutes from "./routes/productRoutes";
import uploadRoutes from "./routes/uploadRoutes";
import sellerRoutes from "./routes/sellerRoutes";
import categoryRoutes from "./routes/categoryRoutes";
import cartRoutes from "./routes/cartRoutes";
import shippingRoutes from "./routes/shippingRoutes";
import orderRoutes from "./routes/orderRoutes";
import aiRoutes from "./routes/aiRoutes";
import notificationRoutes from "./routes/notificationRoutes";
import analyticsRoutes from "./routes/analyticsRoutes";
import Order from "./models/Order";
import ShippingZone from "./models/ShippingZone";
import { apiLimiter } from "./middlewares/rateLimiters";
import { notFound, errorHandler } from "./middlewares/errorHandler";
import compression from "compression";

const app = express();

// If the API runs behind ONE reverse proxy (Nginx, Render, Railway...), trust it.
if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);

// Security headers
app.use(helmet());

// Compress API responses (gzip/Brotli where supported)
app.use(compression());
if (process.env.NODE_ENV === "production" && !process.env.CLIENT_URL) {
  console.warn(
    "⚠️ CLIENT_URL is not set: the frontend will be blocked by CORS"
  );
}
const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim());
app.use(cors({ origin: allowedOrigins }));
app.use("/api", apiLimiter);
app.use(express.json());

// Health endpoint for VPS/uptime monitoring. 503 if MongoDB is not ready.
app.get("/health", (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    status: dbReady ? "ok" : "degraded",
    database: dbReady ? "connected" : "disconnected",
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/products", productRoutes);
app.use("/api/upload", uploadRoutes);
app.use("/api/sellers", sellerRoutes);
app.use("/api/categories", categoryRoutes);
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
  server.close(() => {
    void mongoose.disconnect().finally(() => {
      console.log("Shutdown complete.");
      process.exit(exitCode);
    });
  });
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
  await Promise.all([Order.init(), ShippingZone.init()]);
  await Order.collection.createIndex(
    { customer: 1, checkoutKey: 1 },
    {
      unique: true,
      partialFilterExpression: {
        checkoutKey: { $type: "string" },
      },
      name: "uniq_customer_checkout_key",
    }
  );
  server = app.listen(PORT, () =>
    console.log(`🚀 Server running on port ${PORT}`)
  );
};

void start().catch((error) => {
  console.error("Failed to start API:", error);
  process.exit(1);
});
