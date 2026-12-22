import { z } from "zod";
import { HERO_TARGET_KINDS } from "../models/HeroSlide";

const requiredText = (what: string, max: number) =>
  z.object({
    ar: z
      .string()
      .trim()
      .min(1, `The Arabic ${what} is required`)
      .max(max, `${max} characters maximum`),
    fr: z
      .string()
      .trim()
      .min(1, `The French ${what} is required`)
      .max(max, `${max} characters maximum`),
    en: z
      .string()
      .trim()
      .min(1, `The English ${what} is required`)
      .max(max, `${max} characters maximum`),
  });

// Optional text: either empty in the three languages, or filled in all three
// (a slide must never mix a translated language with a missing one).
const optionalText = (what: string, max: number) =>
  z
    .object({
      ar: z.string().trim().max(max, `${max} characters maximum`),
      fr: z.string().trim().max(max, `${max} characters maximum`),
      en: z.string().trim().max(max, `${max} characters maximum`),
    })
    .refine(
      (value) => {
        const filled = [value.ar, value.fr, value.en].filter(Boolean).length;
        return filled === 0 || filled === 3;
      },
      {
        message: `${what}: fill Arabic, French and English, or leave all three empty`,
      }
    );

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// A page of THIS site: starts with one "/", has no spaces, and has no language
// ("/ar", "/fr", "/en": the site adds the language by itself).
const PATH_REGEX = /^\/(?!\/|(?:ar|fr|en)(?:[/?#]|$))[^\s\\]*$/;

const targetSchema = z
  .object({
    kind: z.enum(HERO_TARGET_KINDS),
    value: z.string().trim().max(200).optional(),
  })
  .superRefine((target, ctx) => {
    if (target.kind === "category") {
      if (!target.value || !SLUG_REGEX.test(target.value)) {
        ctx.addIssue({
          code: "custom",
          path: ["value"],
          message: "Choose a category for the button",
        });
      }
    } else if (target.kind === "path") {
      if (!target.value || !PATH_REGEX.test(target.value)) {
        ctx.addIssue({
          code: "custom",
          path: ["value"],
          message:
            "The page must start with “/” and must not include the language (/ar, /fr, /en)",
        });
      }
    }
  });

const slideShape = {
  image: z.string().trim().url("Invalid image link").max(500),
  badge: optionalText("Small label", 40).optional(),
  title: requiredText("title", 80),
  subtitle: optionalText("Description", 200).optional(),
  primary: z.object({
    label: requiredText("button text", 30),
    target: targetSchema,
  }),
  secondary: z
    .object({
      label: optionalText("Second button text", 30),
      target: targetSchema,
    })
    .optional(),
  isActive: z.boolean().optional(),
};

export const createHeroSlideSchema = z.object({
  body: z.object(slideShape),
});

// Every field is optional: send only what you want to change
export const updateHeroSlideSchema = z.object({
  body: z.object(slideShape).partial(),
});

// The ids of ALL the slides, in the new order
export const reorderHeroSlidesSchema = z.object({
  body: z.object({
    ids: z
      .array(z.string().regex(/^[a-f\d]{24}$/i, "Invalid slide ID"))
      .min(1)
      .max(20),
  }),
});

export const heroSettingsSchema = z.object({
  body: z.object({
    autoplaySeconds: z.number().int().min(2).max(15),
  }),
});
