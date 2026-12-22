import mongoose from "mongoose";

// Pool sizes: one API instance never needs more than a few dozen connections.
// (MongoDB Atlas M10 allows 1500, the free tier only 500: stay far below.)
const MAX_POOL_SIZE = Number(process.env.MONGO_MAX_POOL ?? 50);

export const connectDB = async () => {
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    throw new Error("MONGO_URI is not configured");
  }

  try {
    const conn = await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10_000,
      // Under pressure, requests wait for a free connection instead of
      // opening hundreds of new ones
      maxPoolSize:
        Number.isInteger(MAX_POOL_SIZE) && MAX_POOL_SIZE >= 5
          ? MAX_POOL_SIZE
          : 50,
      minPoolSize: 5,
      // A query that hangs must fail (and free its connection), not wait forever
      socketTimeoutMS: 45_000,
      // Give back connections nobody uses
      maxIdleTimeMS: 60_000,
    });

    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.error("❌ Error connecting to MongoDB:", error);
    throw error;
  }
};
