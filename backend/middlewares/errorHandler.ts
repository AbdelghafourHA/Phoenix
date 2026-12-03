import { Request, Response, NextFunction } from "express";

// An error we throw ON PURPOSE, with a message that is safe to show to the user.
export class AppError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "AppError";
    this.status = status;
  }
}

// Turns ANY error into a safe { status, message } for the client.
// The real error is only printed in the server console, never sent to the browser.
const toErrorResponse = (
  err: any,
  fallbackMessage: string
): { status: number; message: string } => {
  // Errors we threw on purpose
  if (err instanceof AppError) {
    return { status: err.status, message: err.message };
  }

  // Multer (file upload) errors
  if (err?.name === "MulterError") {
    if (err.code === "LIMIT_FILE_SIZE") {
      return { status: 400, message: "File is too large (max 5MB)" };
    }
    return { status: 400, message: "Invalid file upload" };
  }

  // Bad JSON body / body too large (thrown by express.json)
  if (err?.type === "entity.parse.failed") {
    return { status: 400, message: "Invalid JSON body" };
  }
  if (err?.type === "entity.too.large") {
    return { status: 413, message: "Request body is too large" };
  }

  // Mongoose: bad ObjectId or wrong type, e.g. /products/abc or ?minPrice=abc
  if (err?.name === "CastError") {
    return {
      status: 400,
      message:
        err.path === "_id"
          ? "Invalid ID format"
          : `Invalid value for "${err.path}"`,
    };
  }

  // Mongoose: schema validation failed
  if (err?.name === "ValidationError" && err.errors) {
    const message = Object.values(err.errors)
      .map((e: any) => e.message)
      .join(", ");
    return { status: 400, message: message || "Validation Error" };
  }

  // MongoDB: duplicate unique value (e.g. the same email registered twice at once)
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0];
    return {
      status: 409,
      message:
        field === "email"
          ? "Email is already registered"
          : `${field || "Value"} already exists`,
    };
  }

  // Anything else is unexpected: log it, hide the details from the client
  console.error(err);
  return { status: 500, message: fallbackMessage };
};

// Used inside controllers: catch (error) { sendError(res, error); }
export const sendError = (
  res: Response,
  err: unknown,
  fallbackMessage = "Server Error"
): void => {
  const { status, message } = toErrorResponse(err, fallbackMessage);
  res.status(status).json({ status: "error", message });
};

// 404 for unknown routes (JSON instead of Express's default HTML page)
export const notFound = (req: Request, res: Response): void => {
  res.status(404).json({
    status: "error",
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
};

// Global error handler: catches errors from middleware (multer, express.json, ...)
// Must be registered LAST in index.ts.
export const errorHandler = (
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (res.headersSent) {
    next(err);
    return;
  }
  sendError(res, err);
};
