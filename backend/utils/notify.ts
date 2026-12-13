import { Types } from "mongoose";
import Notification, {
  type NotificationParams,
  type NotificationType,
} from "../models/Notification";
import User from "../models/User";
import { sendMail } from "./mailer";
import {
  buildEmail,
  isLang,
  shouldEmail,
  type Lang,
  type MailExtra,
} from "./emailTemplates";

export interface NotifyInput {
  userId: Types.ObjectId | string;
  type: NotificationType;
  params?: NotificationParams;
  // Where a click goes, without the language: "/profile/orders"
  link: string;
  // Extra data for the email (only used when this type has one).
  // lang: customers pass the language of their order; without it the email
  // is written in the language the person used last (sellers), else Arabic.
  mail?: { lang?: Lang; extra?: MailExtra };
}

// An email problem is shown to the admins ONCE per hour, not once per email
const EMAIL_FAILED_COOLDOWN_MS = 60 * 60 * 1000;

// Several emails of one order fail at the same moment: this memory check (done
// BEFORE any waiting) makes sure only the first one raises the warning.
// The database check below covers a server restart.
let lastWarningAt = 0;

const warnAdminsEmailFailed = async (): Promise<void> => {
  if (Date.now() - lastWarningAt < EMAIL_FAILED_COOLDOWN_MS) return;
  lastWarningAt = Date.now();

  const admins = await User.find({
    role: "super-admin",
    isActive: { $ne: false },
  })
    .select("_id")
    .lean();

  const since = new Date(Date.now() - EMAIL_FAILED_COOLDOWN_MS);

  for (const admin of admins) {
    const recent = await Notification.exists({
      user: admin._id,
      type: "email_failed",
      createdAt: { $gte: since },
    });
    if (recent) continue;

    await Notification.create({
      user: admin._id,
      type: "email_failed",
      params: {},
      link: "/admin",
    });
  }
};

// Saves the bell notification and, for the important events, sends the email.
// NEVER throws: a notification problem must not break an order.
export const notify = async (input: NotifyInput): Promise<void> => {
  const params = input.params ?? {};

  try {
    await Notification.create({
      user: input.userId,
      type: input.type,
      params,
      link: input.link,
    });
  } catch (error) {
    console.error("🔔 Could not save a notification:", error);
  }

  if (!input.mail || !shouldEmail(input.type, params)) return;

  try {
    const user = await User.findById(input.userId)
      .select("email emailVerified locale")
      .lean();
    if (!user?.email) return;

    // An address the person never confirmed may belong to someone else:
    // no email goes there (the bell notification above is still saved)
    if (user.emailVerified === false) return;

    const lang: Lang =
      input.mail.lang ?? (isLang(user.locale) ? user.locale : "ar");

    const content = buildEmail(
      input.type,
      lang,
      params,
      input.link,
      input.mail.extra
    );
    if (!content) return;

    const result = await sendMail({ to: user.email, ...content });
    if (result === "failed") await warnAdminsEmailFailed();
  } catch (error) {
    console.error("✉️  Could not prepare an email:", error);
  }
};

export const notifyMany = async (inputs: NotifyInput[]): Promise<void> => {
  await Promise.allSettled(inputs.map((input) => notify(input)));
};

// Runs work in the background (after the response was sent).
// A rejected promise nobody catches would shut the whole API down
// (see index.ts), so EVERYTHING that runs in the background goes through here.
export const runSafely = (label: string, work: () => Promise<void>): void => {
  void work().catch((error) =>
    console.error(`🔔 Background task failed (${label}):`, error)
  );
};
