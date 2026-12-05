import { Request, Response } from "express";
import { AppError, sendError } from "../middlewares/errorHandler";
import Category from "../models/Category";
import { generateJson, isGeminiConfigured } from "../utils/gemini";
import {
  PRODUCT_TEXT_SYSTEM_PROMPT,
  buildProductPrompt,
  cleanProductText,
  hasArabic,
} from "../utils/aiProductText";
import { productTextAnswerSchema } from "../validators/aiValidator";

// GET /ai/status: lets the form hide the AI button when no key is set
export const getAiStatus = (req: Request, res: Response): void => {
  res
    .status(200)
    .json({ status: "success", data: { enabled: isGeminiConfigured() } });
};

// ---- the categories the AI can choose from ----
interface CategoryChoice {
  categoryId: string;
  subCategoryId: string | null;
  label: string; // shown to the seller (Arabic)
  promptLabel: string; // sent to the AI (Arabic + English)
}

const MAX_CATEGORY_CHOICES = 150;
let choicesCache: { at: number; items: CategoryChoice[] } | null = null;

const getCategoryChoices = async (): Promise<CategoryChoice[]> => {
  if (choicesCache && Date.now() - choicesCache.at < 5 * 60_000) {
    return choicesCache.items;
  }

  const categories = await Category.find({ isActive: true })
    .sort({ order: 1 })
    .select("name parent")
    .lean();

  const items: CategoryChoice[] = [];
  for (const main of categories.filter((c) => !c.parent)) {
    const mainPrompt = `${main.name.ar} / ${main.name.en}`;
    const subs = categories.filter(
      (c) => c.parent && String(c.parent) === String(main._id)
    );

    if (subs.length === 0) {
      items.push({
        categoryId: String(main._id),
        subCategoryId: null,
        label: main.name.ar,
        promptLabel: mainPrompt,
      });
      continue;
    }
    for (const sub of subs) {
      items.push({
        categoryId: String(main._id),
        subCategoryId: String(sub._id),
        label: `${main.name.ar} > ${sub.name.ar}`,
        promptLabel: `${mainPrompt} > ${sub.name.ar} / ${sub.name.en}`,
      });
    }
  }

  const limited = items.slice(0, MAX_CATEGORY_CHOICES);
  choicesCache = { at: Date.now(), items: limited };
  return limited;
};

// POST /ai/product-text: improves the name, writes the description (ar, fr, en)
// and, when the seller has not chosen a category yet, suggests one.
export const generateProductText = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const choices = req.body.category ? [] : await getCategoryChoices();

    const answer = await generateJson({
      system: PRODUCT_TEXT_SYSTEM_PROMPT,
      prompt: buildProductPrompt(
        req.body,
        choices.map((choice, index) => `${index + 1}. ${choice.promptLabel}`)
      ),
    });

    const parsed = productTextAnswerSchema.safeParse(answer);
    if (!parsed.success) {
      throw new AppError(
        "The AI returned an unexpected answer. Please try again.",
        502
      );
    }

    const result = cleanProductText(parsed.data);
    if (!hasArabic(result.description.ar)) {
      throw new AppError(
        "The AI returned an unexpected answer. Please try again.",
        502
      );
    }

    // The AI answers with a NUMBER; we turn it into real ids ourselves, so a
    // made-up number can never become a made-up category.
    const number = parsed.data.categoryNumber;
    const choice =
      choices.length > 0 && typeof number === "number"
        ? choices[number - 1]
        : undefined;

    res.status(200).json({
      status: "success",
      data: {
        ...result,
        category: choice
          ? {
              categoryId: choice.categoryId,
              subCategoryId: choice.subCategoryId,
              label: choice.label,
            }
          : null,
      },
    });
  } catch (error) {
    sendError(res, error);
  }
};
