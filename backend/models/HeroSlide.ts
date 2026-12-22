import mongoose, { Document, Schema } from "mongoose";

// Where a hero button can go. "category" and "path" also carry a value.
export const HERO_TARGET_KINDS = [
  "products",
  "category",
  "sellers",
  "contact",
  "path",
] as const;

export type HeroTargetKind = (typeof HERO_TARGET_KINDS)[number];

export interface IHeroText {
  ar: string;
  fr: string;
  en: string;
}

export interface IHeroButton {
  label: IHeroText;
  target: { kind: HeroTargetKind; value: string };
}

export interface IHeroSlide extends Document {
  image: string;
  badge: IHeroText;
  title: IHeroText;
  subtitle: IHeroText;
  primary: IHeroButton;
  secondary: IHeroButton;
  order: number;
  isActive: boolean;
}

// A text in the three languages of the site. `required` texts must be filled
// in all three languages; the others may stay empty.
const text = (required: boolean) => ({
  ar: { type: String, required, trim: true, default: "" },
  fr: { type: String, required, trim: true, default: "" },
  en: { type: String, required, trim: true, default: "" },
});

const button = (labelRequired: boolean) => ({
  label: text(labelRequired),
  target: {
    kind: {
      type: String,
      enum: [...HERO_TARGET_KINDS],
      default: "products",
    },
    // category slug (kind "category") or site path (kind "path")
    value: { type: String, trim: true, default: "" },
  },
});

const heroSlideSchema = new Schema<IHeroSlide>(
  {
    // Cloudinary link of the photo (uploaded by the admin from the dashboard)
    image: { type: String, required: true, trim: true },
    badge: text(false),
    title: text(true),
    subtitle: text(false),
    primary: button(true),
    // No second button when its label is empty
    secondary: button(false),
    // Display order (smaller number = shown first)
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

heroSlideSchema.index({ isActive: 1, order: 1, createdAt: 1 });

const HeroSlide = mongoose.model<IHeroSlide>("HeroSlide", heroSlideSchema);

export default HeroSlide;
