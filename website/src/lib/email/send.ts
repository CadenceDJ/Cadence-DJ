import { resend, EMAIL_FROM } from "./index";
import {
  welcomeEmail,
  waitlistConfirmationEmail,
  passwordResetEmail,
  supportTicketEmail,
  supportConfirmationEmail,
  adminCreatedAccountEmail,
  tempPasswordEmail,
  courtesyExtensionEmail,
  conversionOfferEmail,
  winBackEmail,
  emailChangeVerificationEmail,
} from "./templates";

export async function sendWelcomeEmail(to: string, name?: string): Promise<void> {
  try {
    const { subject, html } = welcomeEmail(name);
    await resend.emails.send({ from: EMAIL_FROM, to, subject, html });
  } catch (err) {
    console.error("Failed to send welcome email:", err);
  }
}

export async function sendWaitlistEmail(to: string): Promise<void> {
  try {
    const { subject, html } = waitlistConfirmationEmail();
    await resend.emails.send({ from: EMAIL_FROM, to, subject, html });
  } catch (err) {
    console.error("Failed to send waitlist email:", err);
  }
}

export async function sendSupportTicketEmail(opts: {
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  ticketId: string;
}): Promise<void> {
  try {
    const { subject, html } = supportTicketEmail(opts);
    await resend.emails.send({ from: EMAIL_FROM, to: "support@cadencedj.com", subject, html });
  } catch (err) {
    console.error("Failed to send support ticket email:", err);
  }
}

export async function sendSupportConfirmationEmail(
  to: string,
  opts: { name: string; ticketId: string; category: string; subject: string }
): Promise<void> {
  try {
    const { subject, html } = supportConfirmationEmail(opts);
    await resend.emails.send({ from: EMAIL_FROM, to, subject, html });
  } catch (err) {
    console.error("Failed to send support confirmation email:", err);
  }
}

export async function sendAdminCreatedAccountEmail(
  to: string,
  opts: { name?: string; tempPassword: string }
): Promise<void> {
  try {
    const { subject, html } = adminCreatedAccountEmail(opts);
    await resend.emails.send({ from: EMAIL_FROM, to, subject, html });
  } catch (err) {
    console.error("Failed to send admin-created account email:", err);
  }
}

export async function sendTempPasswordEmail(
  to: string,
  opts: { name?: string; tempPassword: string }
): Promise<void> {
  try {
    const { subject, html } = tempPasswordEmail(opts);
    await resend.emails.send({ from: EMAIL_FROM, to, subject, html });
  } catch (err) {
    console.error("Failed to send temp password email:", err);
  }
}

export async function sendCourtesyExtensionEmail(
  to: string,
  opts: { name?: string; days: number; plan: string }
): Promise<void> {
  try {
    const { subject, html } = courtesyExtensionEmail(opts);
    await resend.emails.send({ from: EMAIL_FROM, to, subject, html });
  } catch (err) {
    console.error("Failed to send courtesy extension email:", err);
  }
}

export async function sendConversionOfferEmail(
  to: string,
  opts: { name?: string; promoCode: string; checkoutUrl: string }
): Promise<void> {
  try {
    const { subject, html } = conversionOfferEmail(opts);
    await resend.emails.send({ from: EMAIL_FROM, to, subject, html });
  } catch (err) {
    console.error("Failed to send conversion offer email:", err);
  }
}

export async function sendWinBackEmail(
  to: string,
  opts: { name?: string; type: "day_7" | "day_30" | "day_90" }
): Promise<void> {
  try {
    const { subject, html } = winBackEmail(opts);
    await resend.emails.send({ from: EMAIL_FROM, to, subject, html });
  } catch (err) {
    console.error("Failed to send win-back email:", err);
  }
}

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
  try {
    const { subject, html } = passwordResetEmail(resetUrl);
    await resend.emails.send({ from: EMAIL_FROM, to, subject, html });
  } catch (err) {
    console.error("Failed to send password reset email:", err);
  }
}

export async function sendEmailChangeVerification(to: string, verifyUrl: string): Promise<void> {
  try {
    const { subject, html } = emailChangeVerificationEmail(verifyUrl);
    await resend.emails.send({ from: EMAIL_FROM, to, subject, html });
  } catch (err) {
    console.error("Failed to send email change verification:", err);
  }
}
