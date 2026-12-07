import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env";

// sent    = the SMTP server accepted the email
// skipped = email is not configured (no SMTP_* in .env): normal in development
// failed  = configured, but sending did not work
export type MailResult = "sent" | "skipped" | "failed";

let transporter: Transporter | null | undefined;

// Two ways to send, the same result for the rest of the app:
// 1. Brevo HTTP API (BREVO_API_KEY): goes out on port 443, so it also works on
//    hosts that block SMTP ports (Render free plan, for example).
// 2. SMTP (SMTP_HOST...): fine for development and for hosts that allow it.
const API_TIMEOUT_MS = 15_000;
const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";

// "Phoenix Mall <orders@domain.com>"  ->  { name, email }
const parseSender = (value: string): { name?: string; email: string } => {
  const match = value.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (!match) return { email: value.trim() };
  const name = match[1].trim();
  return name ? { name, email: match[2].trim() } : { email: match[2].trim() };
};

// Created once, on first use
const getTransporter = (): Transporter | null => {
  if (transporter !== undefined) return transporter;

  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS || !env.MAIL_FROM) {
    console.warn(
      "✉️  Email is not configured (BREVO_API_KEY, or SMTP_HOST + SMTP_USER + SMTP_PASS, and MAIL_FROM): emails are skipped"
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

const sendWithBrevoApi = async ({
  to,
  subject,
  html,
  text,
}: MailInput): Promise<MailResult> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const response = await fetch(BREVO_API_URL, {
      method: "POST",
      headers: {
        "api-key": env.BREVO_API_KEY as string,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        sender: parseSender(env.MAIL_FROM as string),
        to: [{ email: to }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error(
        `✉️  Email failed: Brevo answered ${response.status} ${detail.slice(
          0,
          300
        )}`
      );
      return "failed";
    }
    return "sent";
  } catch (error) {
    console.error("✉️  Email failed:", (error as Error).message);
    return "failed";
  } finally {
    clearTimeout(timer);
  }
};

// NEVER throws: a failed email must not break an order or any other request.
export const sendMail = async (input: MailInput): Promise<MailResult> => {
  if (env.BREVO_API_KEY && env.MAIL_FROM) return sendWithBrevoApi(input);

  const mailer = getTransporter();
  if (!mailer) return "skipped";

  try {
    await mailer.sendMail({
      from: env.MAIL_FROM,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
    return "sent";
  } catch (error) {
    console.error("✉️  Email failed:", (error as Error).message);
    return "failed";
  }
};
