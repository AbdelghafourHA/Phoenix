import mongoose, { Document, Schema } from "mongoose";

export const DEFAULT_HERO_SECONDS = 4;

// One single document (key "hero") that holds the settings of the home slider.
export interface IHeroSettings extends Document {
  key: string;
  autoplaySeconds: number;
}

const heroSettingsSchema = new Schema<IHeroSettings>(
  {
    key: { type: String, required: true, unique: true, default: "hero" },
    // Seconds each slide stays on screen
    autoplaySeconds: {
      type: Number,
      default: DEFAULT_HERO_SECONDS,
      min: 2,
      max: 15,
    },
  },
  { timestamps: true }
);

const HeroSettings = mongoose.model<IHeroSettings>(
  "HeroSettings",
  heroSettingsSchema
);

export default HeroSettings;
