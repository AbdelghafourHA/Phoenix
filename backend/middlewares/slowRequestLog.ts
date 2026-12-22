import type { Request, Response, NextFunction } from "express";

// Prints one line for every request slower than a threshold, so the slow
// endpoints are easy to find in the hosting logs (Render -> Logs).
// The query string is NOT printed: it can contain search words or emails.

const SLOW_MS = Number(process.env.SLOW_REQUEST_MS ?? 1500);

export const slowRequestLog = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const start = process.hrtime.bigint();

  res.once("finish", () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    if (ms >= SLOW_MS) {
      console.warn(
        `🐢 Slow request: ${req.method} ${req.originalUrl.split("?")[0]} -> ${
          res.statusCode
        } in ${Math.round(ms)} ms`
      );
    }
  });

  next();
};
