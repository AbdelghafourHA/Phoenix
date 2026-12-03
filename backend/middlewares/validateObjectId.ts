import { Request, Response, NextFunction } from "express";

// Strict check: exactly 24 hex characters.
// (mongoose.Types.ObjectId.isValid() is too loose: it also accepts any
// 12-character string such as "abcdefghijkl".)
const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

export const isValidObjectId = (value: unknown): value is string =>
  typeof value === "string" && OBJECT_ID_REGEX.test(value);

// Route middleware: rejects a bad :id with 400 before the controller runs.
// Usage: router.put("/:id", validateObjectId(), controller)
export const validateObjectId =
  (paramName = "id") =>
  (req: Request, res: Response, next: NextFunction): void => {
    if (!isValidObjectId(req.params[paramName])) {
      res.status(400).json({ status: "error", message: "Invalid ID format" });
      return;
    }
    next();
  };
