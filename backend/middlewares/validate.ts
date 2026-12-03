import { Request, Response, NextFunction } from "express";
import { ZodType, ZodError } from "zod";

// Generic middleware factory that accepts any Zod schema.
// It validates the request AND replaces req.body with the cleaned result,
// so any field that is NOT in the schema (isFeatured, ratings, ...) is removed
// before the controller ever sees it.
export const validate = (schema: ZodType<any>) => {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const parsed = await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
      });

      // Keep ONLY what the schema allows (unknown keys are stripped by Zod)
      req.body = parsed.body;

      next();
    } catch (error) {
      if (error instanceof ZodError) {
        res.status(400).json({
          status: "error",
          message: "Validation failed",
          errors: error.issues.map((issue) => ({
            field: issue.path.join("."), // e.g., "body.name"
            message: issue.message,
          })),
        });
        return;
      }

      res
        .status(500)
        .json({ status: "error", message: "Internal Server Error" });
    }
  };
};
