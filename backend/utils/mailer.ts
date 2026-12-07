import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env";

// sent    = the SMTP server accepted the email
// skipped = email is not configured (no SMTP_* in .env): normal in development
// failed  = configured, but sending did not work
export type MailResult = "sent" | "skipped" | "failed";

let transporter: Transporter | null | undefined;

// Created once, on first use
const getTransporter = (): Transporter | null => {
  if (transporter !== undefined) return transporter;

  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS || !env.MAIL_FROM) {
    console.warn(
      "✉️  Email is not configured (SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM): emails are skipped"
    );
    transporter = null;
    return null;
  }

  const port = env.SMTP_PORT ?? 587;

  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    // 465 = TLS from the start; 587 = STARTTLS (nodemailer upgrades by itself)
    secure: port === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    // Reuse connections when several emails leave together (one order = several emails)
    pool: true,
    maxConnections: 3,
    // Never let a slow mail server hang a request for long
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  return transporter;
};

interface MailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

// NEVER throws: a failed email must not break an order or any other request.
export const sendMail = async ({
  to,
  subject,
  html,
  text,
}: MailInput): Promise<MailResult> => {
  const mailer = getTransporter();
  if (!mailer) return "skipped";

  try {
    await mailer.sendMail({ from: env.MAIL_FROM, to, subject, html, text });
    return "sent";
  } catch (error) {
    console.error("✉️  Email failed:", (error as Error).message);
    return "failed";
  }
};
