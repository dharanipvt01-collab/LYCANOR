import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface SentEmailRecord {
  to: string;
  subject: string;
  text: string;
  sentAt: string;
}

const testOutbox: SentEmailRecord[] = [];

export function getTestEmailOutbox(): SentEmailRecord[] {
  return testOutbox;
}

export function clearTestEmailOutbox(): void {
  testOutbox.length = 0;
}

export async function sendTransactionalEmail(message: EmailMessage): Promise<void> {
  const env = getEnv();

  if (env.NODE_ENV === "test") {
    testOutbox.push({
      to: message.to,
      subject: message.subject,
      text: message.text,
      sentAt: new Date().toISOString()
    });
    return;
  }

  if (env.EMAIL_PROVIDER === "console") {
    // Log only template subject/provider in console mode without recipient PII or tokens
    logger.info("email.console_dispatched", {
      subject: message.subject,
      textLength: message.text.length
    });
    if (env.NODE_ENV === "development") {
      // Development preview only; never active in production
      console.info(`[DEV EMAIL] Subject: ${message.subject}\n${message.text}`);
    }
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {})
    })
  });

  if (!response.ok) {
    logger.error("email.resend_failed", { status: response.status });
    throw new Error("Failed to send transactional email");
  }
}
