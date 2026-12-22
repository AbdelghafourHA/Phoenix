import { Request, Response } from "express";
import { AuthRequest } from "../middlewares/authMiddleware";
import { AppError, sendError } from "../middlewares/errorHandler";
import HeroSlide, {
  type HeroTargetKind,
  type IHeroButton,
} from "../models/HeroSlide";
import HeroSettings, { DEFAULT_HERO_SECONDS } from "../models/HeroSettings";
import Category from "../models/Category";
import {
  deleteImagesFromCloudinary,
  isOwnUpload,
} from "../utils/cloudinaryImages";

// More slides slow the first page down and nobody watches them all
export const MAX_HERO_SLIDES = 8;

const SETTINGS_KEY = "hero";

const currentUserId = (req: Request): string => (req as AuthRequest).user!.id;

type InputText = { ar: string; fr: string; en: string };
type InputButton = {
  label: InputText;
  target: { kind: HeroTargetKind; value?: string };
};

const EMPTY_TEXT: InputText = { ar: "", fr: "", en: "" };

// Only "category" and "path" keep their value, the other kinds never have one
const cleanButton = (button: InputButton): IHeroButton => ({
  label: button.label,
  target: {
    kind: button.target.kind,
    value:
      button.target.kind === "category" || button.target.kind === "path"
        ? button.target.value ?? ""
        : "",
  },
});

// A second button without text does not exist: its target is reset too
const cleanSecondary = (button: InputButton): IHeroButton =>
  button.label.ar || button.label.fr || button.label.en
    ? cleanButton(button)
    : {
        label: { ...EMPTY_TEXT },
        target: { kind: "products", value: "" },
      };

// A button that points to a category needs that category to exist
const assertCategoriesExist = async (buttons: InputButton[]) => {
  const slugs = buttons
    .filter((button) => button.target.kind === "category")
    .map((button) => button.target.value ?? "");

  for (const slug of new Set(slugs)) {
    if (!(await Category.exists({ slug }))) {
      throw new AppError("The category chosen for a button does not exist", 400);
    }
  }
};

const readAutoplaySeconds = async (): Promise<number> => {
  const settings = await HeroSettings.findOne({ key: SETTINGS_KEY })
    .select("autoplaySeconds")
    .lean();
  return settings?.autoplaySeconds ?? DEFAULT_HERO_SECONDS;
};

// -----------------------------------------------------------------------------
// GET /hero (PUBLIC): the visible slides, in order
// -----------------------------------------------------------------------------

export const getHero = async (_req: Request, res: Response): Promise<void> => {
  try {
    const [slides, autoplaySeconds] = await Promise.all([
      HeroSlide.find({ isActive: true })
        .sort({ order: 1, createdAt: 1 })
        .select("image badge title subtitle primary secondary")
        .lean(),
      readAutoplaySeconds(),
    ]);

    // The home page asks once a minute at most: let browsers keep it as well
    res.set("Cache-Control", "public, max-age=60");
    res.status(200).json({
      status: "success",
      data: { slides, autoplaySeconds },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// -----------------------------------------------------------------------------
// GET /hero/manage (ADMIN): every slide, hidden ones included
// -----------------------------------------------------------------------------

export const getHeroAdmin = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const [slides, autoplaySeconds] = await Promise.all([
      HeroSlide.find().sort({ order: 1, createdAt: 1 }).select("-__v").lean(),
      readAutoplaySeconds(),
    ]);

    res.status(200).json({
      status: "success",
      data: { slides, autoplaySeconds, maxSlides: MAX_HERO_SLIDES },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// -----------------------------------------------------------------------------
// POST /hero (ADMIN)
// -----------------------------------------------------------------------------

export const createHeroSlide = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = currentUserId(req);
    const { image, badge, title, subtitle, primary, secondary, isActive } =
      req.body;

    if (!isOwnUpload(image, userId)) {
      throw new AppError(
        "The slide image must be uploaded from your dashboard",
        400
      );
    }

    if ((await HeroSlide.countDocuments()) >= MAX_HERO_SLIDES) {
      throw new AppError(
        `You can have ${MAX_HERO_SLIDES} slides at most. Delete one first`,
        409
      );
    }

    const secondaryInput: InputButton = secondary ?? {
      label: { ...EMPTY_TEXT },
      target: { kind: "products" },
    };
    const secondaryButton = cleanSecondary(secondaryInput);

    await assertCategoriesExist([
      primary,
      ...(secondaryButton.label.ar ? [secondaryInput] : []),
    ]);

    // New slides go to the end of the list
    const last = await HeroSlide.findOne()
      .sort({ order: -1 })
      .select("order")
      .lean();

    const slide = await HeroSlide.create({
      image,
      badge: badge ?? { ...EMPTY_TEXT },
      title,
      subtitle: subtitle ?? { ...EMPTY_TEXT },
      primary: cleanButton(primary),
      secondary: secondaryButton,
      order: (last?.order ?? -1) + 1,
      isActive: isActive ?? true,
    });

    res.status(201).json({
      status: "success",
      message: "Slide created successfully",
      data: { slide },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// -----------------------------------------------------------------------------
// PUT /hero/:id (ADMIN)
// -----------------------------------------------------------------------------

export const updateHeroSlide = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const userId = currentUserId(req);
    const { image, badge, title, subtitle, primary, secondary, isActive } =
      req.body;

    const slide = await HeroSlide.findById(req.params.id);
    if (!slide) throw new AppError("Slide not found", 404);

    const oldImage = slide.image;
    let imageChanged = false;

    if (image !== undefined && image !== slide.image) {
      if (!isOwnUpload(image, userId)) {
        throw new AppError(
          "The slide image must be uploaded from your dashboard",
          400
        );
      }
      slide.image = image;
      imageChanged = true;
    }

    if (badge !== undefined) slide.badge = badge;
    if (title !== undefined) slide.title = title;
    if (subtitle !== undefined) slide.subtitle = subtitle;
    if (isActive !== undefined) slide.isActive = isActive;

    const changedButtons: InputButton[] = [];
    if (primary !== undefined) {
      slide.primary = cleanButton(primary);
      changedButtons.push(primary);
    }
    if (secondary !== undefined) {
      const cleaned = cleanSecondary(secondary);
      slide.secondary = cleaned;
      if (cleaned.label.ar) changedButtons.push(secondary);
    }
    await assertCategoriesExist(changedButtons);

    await slide.save();

    // The old photo is removed only once the new one is saved
    if (imageChanged) {
      await deleteImagesFromCloudinary([oldImage], [userId]);
    }

    res.status(200).json({
      status: "success",
      message: "Slide updated successfully",
      data: { slide },
    });
  } catch (error) {
    sendError(res, error);
  }
};

// -----------------------------------------------------------------------------
// DELETE /hero/:id (ADMIN)
// -----------------------------------------------------------------------------

export const deleteHeroSlide = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const slide = await HeroSlide.findByIdAndDelete(req.params.id);
    if (!slide) throw new AppError("Slide not found", 404);

    await deleteImagesFromCloudinary([slide.image], [currentUserId(req)]);

    res.status(200).json({
      status: "success",
      message: "Slide deleted successfully",
    });
  } catch (error) {
    sendError(res, error);
  }
};

// -----------------------------------------------------------------------------
// PATCH /hero/reorder (ADMIN): body { ids } = ALL the slides in the new order
// -----------------------------------------------------------------------------

export const reorderHeroSlides = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const ids: string[] = req.body.ids;

    if (new Set(ids).size !== ids.length) {
      throw new AppError("The same slide appears twice", 400);
    }

    const [total, found] = await Promise.all([
      HeroSlide.countDocuments(),
      HeroSlide.countDocuments({ _id: { $in: ids } }),
    ]);

    // Someone added or deleted a slide meanwhile: the screen must be refreshed
    if (found !== ids.length || total !== ids.length) {
      throw new AppError(
        "The list of slides changed. Refresh the page and try again",
        409
      );
    }

    await HeroSlide.bulkWrite(
      ids.map((id, index) => ({
        updateOne: { filter: { _id: id }, update: { $set: { order: index } } },
      }))
    );

    res.status(200).json({
      status: "success",
      message: "Slides reordered successfully",
    });
  } catch (error) {
    sendError(res, error);
  }
};

// -----------------------------------------------------------------------------
// PUT /hero/settings (ADMIN)
// -----------------------------------------------------------------------------

export const updateHeroSettings = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const settings = await HeroSettings.findOneAndUpdate(
      { key: SETTINGS_KEY },
      { $set: { autoplaySeconds: req.body.autoplaySeconds } },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    );

    res.status(200).json({
      status: "success",
      message: "Slider settings saved",
      data: { autoplaySeconds: settings?.autoplaySeconds },
    });
  } catch (error) {
    sendError(res, error);
  }
};
