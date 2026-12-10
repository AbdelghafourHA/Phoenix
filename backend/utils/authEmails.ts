import { sendMail, type MailResult } from "./mailer";
import {
  absoluteLink,
  frame,
  paragraph,
  type EmailContent,
  type Lang,
} from "./emailTemplates";

// The emails of the account security flows (not related to orders).
// Same look as the order emails (frame / paragraph come from emailTemplates).

type Kind = "verify" | "reset" | "changed";

interface Copy {
  subject: string;
  title: string;
  intro: string;
  button?: string;
  outro: string;
}

const COPY: Record<Kind, Record<Lang, Copy>> = {
  verify: {
    ar: {
      subject: "أكّد بريدك الإلكتروني",
      title: "أكّد بريدك الإلكتروني",
      intro: "مرحباً، اضغط على الزر أدناه لتأكيد بريدك الإلكتروني وتفعيل حسابك في Phoenix Mall.",
      button: "تأكيد البريد الإلكتروني",
      outro: "ينتهي هذا الرابط خلال 24 ساعة. إذا لم تنشئ حساباً لدينا فتجاهل هذه الرسالة.",
    },
    fr: {
      subject: "Confirmez votre adresse e-mail",
      title: "Confirmez votre adresse e-mail",
      intro: "Bonjour, cliquez sur le bouton ci-dessous pour confirmer votre adresse e-mail et activer votre compte Phoenix Mall.",
      button: "Confirmer mon e-mail",
      outro: "Ce lien expire dans 24 heures. Si vous n’avez pas créé de compte, ignorez ce message.",
    },
    en: {
      subject: "Confirm your email address",
      title: "Confirm your email address",
      intro: "Hello, click the button below to confirm your email address and activate your Phoenix Mall account.",
      button: "Confirm my email",
      outro: "This link expires in 24 hours. If you did not create an account, ignore this message.",
    },
  },
  reset: {
    ar: {
      subject: "إعادة تعيين كلمة المرور",
      title: "إعادة تعيين كلمة المرور",
      intro: "وصلنا طلب لإعادة تعيين كلمة مرور حسابك. اضغط على الزر أدناه لاختيار كلمة مرور جديدة.",
      button: "اختيار كلمة مرور جديدة",
      outro: "ينتهي هذا الرابط خلال ساعة واحدة ويعمل مرة واحدة فقط. إذا لم تطلب ذلك فتجاهل هذه الرسالة، ولن يتغيّر شيء في حسابك.",
    },
    fr: {
      subject: "Réinitialisation du mot de passe",
      title: "Réinitialisation du mot de passe",
      intro: "Nous avons reçu une demande de réinitialisation du mot de passe de votre compte. Cliquez sur le bouton ci-dessous pour en choisir un nouveau.",
      button: "Choisir un nouveau mot de passe",
      outro: "Ce lien expire dans 1 heure et ne fonctionne qu’une fois. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : votre compte ne change pas.",
    },
    en: {
      subject: "Reset your password",
      title: "Reset your password",
      intro: "We received a request to reset your account password. Click the button below to choose a new one.",
      button: "Choose a new password",
      outro: "This link expires in 1 hour and works only once. If you did not ask for this, ignore this message: your account stays as it is.",
    },
  },
  changed: {
    ar: {
      subject: "تم تغيير كلمة مرور حسابك",
      title: "تم تغيير كلمة المرور",
      intro: "تم تغيير كلمة مرور حسابك في Phoenix Mall، وتم تسجيل الخروج من بقية الأجهزة.",
      outro: "إذا لم تكن أنت من قام بذلك، فاستخدم «نسيت كلمة المرور» فوراً لاستعادة حسابك، وتواصل معنا.",
    },
    fr: {
      subject: "Le mot de passe de votre compte a été modifié",
      title: "Mot de passe modifié",
      intro: "Le mot de passe de votre compte Phoenix Mall a été modifié et vos autres appareils ont été déconnectés.",
      outro: "Si ce n’était pas vous, utilisez immédiatement « Mot de passe oublié » pour récupérer votre compte et contactez-nous.",
    },
    en: {
      subject: "Your account password was changed",
      title: "Password changed",
      intro: "The password of your Phoenix Mall account was changed and your other devices were logged out.",
      outro: "If this was not you, use “Forgot password” right away to recover your account and contact us.",
    },
  },
};

const build = (kind: Kind, lang: Lang, link?: string): EmailContent => {
  const copy = COPY[kind][lang];
  const href = link ? absoluteLink(lang, link) : undefined;

  const body = `${paragraph(copy.intro)}${paragraph(copy.outro)}${
    href
      ? `<p style="margin:12px 0 0;font-size:12px;color:#6b7280;word-break:break-all;">${href
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")}</p>`
      : ""
  }`;

  return {
    subject: copy.subject,
    html: frame(
      lang,
      copy.title,
      body,
      href && copy.button ? { label: copy.button, href } : undefined
    ),
    text: `${copy.intro}\n\n${href ? `${href}\n\n` : ""}${copy.outro}`,
  };
};

// While developing without an email service the link is printed in the server
// console, so the whole flow can still be tested. Never done in production
// (a link in the logs would be a way into the account).
const send = async (
  to: string,
  kind: Kind,
  lang: Lang,
  link?: string
): Promise<MailResult> => {
  const result = await sendMail({ to, ...build(kind, lang, link) });
  if (result === "skipped" && process.env.NODE_ENV !== "production" && link) {
    console.log(`✉️  [dev] ${kind} link for ${to}: ${absoluteLink(lang, link)}`);
  }
  return result;
};

export const sendVerificationEmail = (
  to: string,
  lang: Lang,
  token: string
): Promise<MailResult> =>
  send(to, "verify", lang, `/verify-email?token=${encodeURIComponent(token)}`);

export const sendPasswordResetEmail = (
  to: string,
  lang: Lang,
  token: string
): Promise<MailResult> =>
  send(to, "reset", lang, `/reset-password?token=${encodeURIComponent(token)}`);

export const sendPasswordChangedEmail = (
  to: string,
  lang: Lang
): Promise<MailResult> => send(to, "changed", lang);
