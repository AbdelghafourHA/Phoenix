import { z } from "zod";
import { MAX_REVIEW_COMMENT } from "../models/Review";

// Tidy text: no blank lines in a row, no repeated spaces
const tidy = (value: string): string =>
  value
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

// Reviews are not a place for advertising
const HAS_LINK = /(https?:\/\/|www\.)/i;

export const reviewSchema = z.object({
  body: z.object({
    rating: z
      .number({ message: "Choose a rating from 1 to 5 stars" })
      .int("Choose a rating from 1 to 5 stars")
      .min(1, "Choose a rating from 1 to 5 stars")
      .max(5, "Choose a rating from 1 to 5 stars"),
    comment: z
      .string()
      .max(
        MAX_REVIEW_COMMENT + 200,
        `The review is too long (${MAX_REVIEW_COMMENT} characters at most)`
      )
      .transform(tidy)
      .refine(
        (value) => value.length <= MAX_REVIEW_COMMENT,
        `The review is too long (${MAX_REVIEW_COMMENT} characters at most)`
      )
      .refine((value) => !HAS_LINK.test(value), "Links are not allowed in a review")
      .optional()
      .default(""),
  }),
});
