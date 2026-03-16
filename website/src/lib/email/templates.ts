const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

const BRAND = {
  orange: "#E8A93E",
  pink: "#D85C74",
  purple: "#6656B2",
  bg: "#07070d",
  surface: "#0a0a14",
  border: "#1c1c28",
  text1: "#ebebeb",
  text2: "#999999",
  text3: "#666666",
};

function layout(content: string): string {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${BRAND.bg};font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};padding:40px 20px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:${BRAND.surface};border:1px solid ${BRAND.border};border-radius:16px;padding:32px;">
        <tr><td>
          <div style="text-align:center;margin-bottom:24px;">
            <span style="font-size:22px;font-weight:700;letter-spacing:-0.02em;background:linear-gradient(135deg,${BRAND.orange},${BRAND.pink},${BRAND.purple});-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text;">Cadence</span>
          </div>
          ${content}
          <div style="margin-top:32px;padding-top:20px;border-top:1px solid ${BRAND.border};text-align:center;">
            <span style="font-size:12px;color:${BRAND.text3};">Cadence — Your DJ library, perfected.</span>
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function button(href: string, label: string): string {
  return `<div style="text-align:center;margin:24px 0;">
    <a href="${href}" style="display:inline-block;padding:12px 32px;background:linear-gradient(135deg,${BRAND.orange},${BRAND.pink},${BRAND.purple});color:#fff;font-size:14px;font-weight:600;text-decoration:none;border-radius:999px;letter-spacing:-0.01em;">${label}</a>
  </div>`;
}

export function welcomeEmail(name?: string): { subject: string; html: string } {
  const greeting = name ? `Hi ${name},` : "Hi there,";
  return {
    subject: "Welcome to Cadence",
    html: layout(`
      <h1 style="color:${BRAND.text1};font-size:22px;margin:0 0 12px;">Welcome to Cadence</h1>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 8px;">${greeting}</p>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 16px;">
        Thanks for signing up! Cadence is the DJ library manager that actually understands how you work.
      </p>
      ${button(`${APP_URL}/account`, "Go to Your Account")}
      <p style="color:${BRAND.text2};font-size:13px;line-height:1.6;margin:0;">
        If you have any questions, just reply to this email.
      </p>
    `),
  };
}

export function waitlistConfirmationEmail(): { subject: string; html: string } {
  return {
    subject: "You're on the Cadence waitlist",
    html: layout(`
      <h1 style="color:${BRAND.text1};font-size:22px;margin:0 0 12px;">You're on the list!</h1>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 16px;">
        Thanks for your interest in Cadence. We'll email you as soon as early access is available.
      </p>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0;">
        In the meantime, check out what Cadence can do:
      </p>
      ${button(APP_URL, "Visit Cadence")}
    `),
  };
}

export function supportTicketEmail(opts: {
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  ticketId: string;
}): { subject: string; html: string } {
  const shortId = opts.ticketId.slice(0, 8).toUpperCase();
  const escapedMessage = opts.message.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
  return {
    subject: `[Support #${shortId}] ${opts.subject}`,
    html: layout(`
      <h1 style="color:${BRAND.text1};font-size:22px;margin:0 0 12px;">New Support Ticket</h1>
      <p style="color:${BRAND.text2};font-size:13px;margin:0 0 20px;">Ticket #${shortId} &middot; ${new Date().toUTCString()}</p>
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:20px;">
        <tr>
          <td style="color:${BRAND.text3};font-size:13px;padding:8px 0;border-bottom:1px solid ${BRAND.border};width:100px;">Name</td>
          <td style="color:${BRAND.text1};font-size:13px;padding:8px 0;border-bottom:1px solid ${BRAND.border};">${opts.name}</td>
        </tr>
        <tr>
          <td style="color:${BRAND.text3};font-size:13px;padding:8px 0;border-bottom:1px solid ${BRAND.border};">Email</td>
          <td style="color:${BRAND.text1};font-size:13px;padding:8px 0;border-bottom:1px solid ${BRAND.border};"><a href="mailto:${opts.email}" style="color:${BRAND.pink};text-decoration:none;">${opts.email}</a></td>
        </tr>
        <tr>
          <td style="color:${BRAND.text3};font-size:13px;padding:8px 0;border-bottom:1px solid ${BRAND.border};">Category</td>
          <td style="color:${BRAND.text1};font-size:13px;padding:8px 0;border-bottom:1px solid ${BRAND.border};">${opts.category}</td>
        </tr>
        <tr>
          <td style="color:${BRAND.text3};font-size:13px;padding:8px 0;border-bottom:1px solid ${BRAND.border};">Subject</td>
          <td style="color:${BRAND.text1};font-size:13px;padding:8px 0;border-bottom:1px solid ${BRAND.border};">${opts.subject}</td>
        </tr>
      </table>
      <div style="background:${BRAND.bg};border:1px solid ${BRAND.border};border-radius:8px;padding:16px;margin-bottom:20px;">
        <p style="color:${BRAND.text1};font-size:13px;line-height:1.7;margin:0;white-space:pre-wrap;">${escapedMessage}</p>
      </div>
      ${button(`mailto:${opts.email}?subject=${encodeURIComponent(`Re: [#${shortId}] ${opts.subject}`)}`, "Reply via Email")}
    `),
  };
}

export function supportConfirmationEmail(opts: {
  name: string;
  ticketId: string;
  category: string;
  subject: string;
}): { subject: string; html: string } {
  const shortId = opts.ticketId.slice(0, 8).toUpperCase();
  return {
    subject: "We received your request — Cadence Support",
    html: layout(`
      <h1 style="color:${BRAND.text1};font-size:22px;margin:0 0 12px;">We've got your message.</h1>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 16px;">
        Hi ${opts.name}, thanks for reaching out. We've received your support request and will get back to you within one business day.
      </p>
      <div style="background:${BRAND.bg};border:1px solid ${BRAND.border};border-radius:8px;padding:16px;margin-bottom:20px;">
        <p style="color:${BRAND.text3};font-size:12px;margin:0 0 4px;">TICKET REFERENCE</p>
        <p style="color:${BRAND.text1};font-size:16px;font-weight:600;margin:0 0 8px;">#${shortId}</p>
        <p style="color:${BRAND.text2};font-size:13px;margin:0;">${opts.category} &middot; ${opts.subject}</p>
      </div>
      ${button(`${APP_URL}/support`, "Visit Support Center")}
      <p style="color:${BRAND.text3};font-size:12px;line-height:1.5;margin:0;">
        If this request was sent in error, you can safely ignore this email.
      </p>
    `),
  };
}

export function adminCreatedAccountEmail(opts: {
  name?: string;
  tempPassword: string;
}): { subject: string; html: string } {
  const greeting = opts.name ? `Hi ${opts.name},` : "Hi there,";
  return {
    subject: "Your Cadence account has been created",
    html: layout(`
      <h1 style="color:${BRAND.text1};font-size:22px;margin:0 0 12px;">Your account is ready</h1>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 8px;">${greeting}</p>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 16px;">
        A Cadence account has been created for you. Use the temporary password below to sign in, then change it in your account settings.
      </p>
      <div style="background:${BRAND.bg};border:1px solid ${BRAND.border};border-radius:8px;padding:16px;margin-bottom:20px;text-align:center;">
        <p style="color:${BRAND.text3};font-size:12px;margin:0 0 4px;">TEMPORARY PASSWORD</p>
        <p style="color:${BRAND.text1};font-size:18px;font-weight:600;font-family:monospace;margin:0;letter-spacing:0.05em;">${opts.tempPassword}</p>
      </div>
      ${button(`${APP_URL}/login`, "Sign In")}
      <p style="color:${BRAND.text3};font-size:12px;line-height:1.5;margin:0;">
        Please change your password after signing in.
      </p>
    `),
  };
}

export function tempPasswordEmail(opts: {
  name?: string;
  tempPassword: string;
}): { subject: string; html: string } {
  const greeting = opts.name ? `Hi ${opts.name},` : "Hi there,";
  return {
    subject: "Your Cadence password has been updated",
    html: layout(`
      <h1 style="color:${BRAND.text1};font-size:22px;margin:0 0 12px;">Password updated</h1>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 8px;">${greeting}</p>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 16px;">
        Your password has been updated by an administrator. Use the temporary password below to sign in.
      </p>
      <div style="background:${BRAND.bg};border:1px solid ${BRAND.border};border-radius:8px;padding:16px;margin-bottom:20px;text-align:center;">
        <p style="color:${BRAND.text3};font-size:12px;margin:0 0 4px;">TEMPORARY PASSWORD</p>
        <p style="color:${BRAND.text1};font-size:18px;font-weight:600;font-family:monospace;margin:0;letter-spacing:0.05em;">${opts.tempPassword}</p>
      </div>
      ${button(`${APP_URL}/login`, "Sign In")}
      <p style="color:${BRAND.text3};font-size:12px;line-height:1.5;margin:0;">
        Please change your password after signing in.
      </p>
    `),
  };
}

export function courtesyExtensionEmail(opts: {
  name?: string;
  days: number;
  plan: string;
}): { subject: string; html: string } {
  const greeting = opts.name ? `Hi ${opts.name},` : "Hi there,";
  return {
    subject: "Extra time added to your Cadence subscription",
    html: layout(`
      <h1 style="color:${BRAND.text1};font-size:22px;margin:0 0 12px;">You've got extra time</h1>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 8px;">${greeting}</p>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 16px;">
        Cadence Support has added <strong style="color:${BRAND.text1};">${opts.days} days</strong> to your <strong style="color:${BRAND.text1};">${opts.plan}</strong> subscription as a courtesy. No action is needed on your end.
      </p>
      <div style="background:${BRAND.bg};border:1px solid ${BRAND.border};border-radius:8px;padding:16px;margin-bottom:20px;text-align:center;">
        <p style="color:${BRAND.text3};font-size:12px;margin:0 0 4px;">ADDED</p>
        <p style="color:${BRAND.text1};font-size:24px;font-weight:700;margin:0;">${opts.days} days</p>
        <p style="color:${BRAND.text3};font-size:12px;margin:4px 0 0;">${opts.plan} plan</p>
      </div>
      ${button(`${APP_URL}/account`, "View Your Account")}
      <p style="color:${BRAND.text3};font-size:12px;line-height:1.5;margin:0;">
        Questions? Just reply to this email — we're happy to help.
      </p>
    `),
  };
}

export function conversionOfferEmail(opts: {
  name?: string;
  promoCode: string;
  checkoutUrl: string;
}): { subject: string; html: string } {
  const greeting = opts.name ? `Hi ${opts.name},` : "Hi there,";
  return {
    subject: "15% off your first month of Cadence Pro",
    html: layout(`
      <h1 style="color:${BRAND.text1};font-size:22px;margin:0 0 12px;">Your library deserves better</h1>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 8px;">${greeting}</p>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 16px;">
        We noticed you&rsquo;ve been using Cadence &mdash; nice! Upgrade to Pro and unlock the full power of your DJ library: health scan fixes, safe duplicate removal, cross-library sync, and more.
      </p>
      <div style="background:${BRAND.bg};border:1px solid ${BRAND.border};border-radius:8px;padding:16px;margin-bottom:20px;text-align:center;">
        <p style="color:${BRAND.text3};font-size:12px;margin:0 0 4px;">YOUR PROMO CODE</p>
        <p style="color:${BRAND.text1};font-size:22px;font-weight:700;font-family:monospace;margin:0;letter-spacing:0.05em;">${opts.promoCode}</p>
        <p style="color:${BRAND.pink};font-size:14px;font-weight:600;margin:8px 0 0;">15% off your first month</p>
      </div>
      ${button(opts.checkoutUrl, "Upgrade Now")}
      <p style="color:${BRAND.text3};font-size:12px;line-height:1.5;margin:0;">
        This offer is exclusive to you. If you have any questions, just reply to this email.
      </p>
    `),
  };
}

export function winBackEmail(opts: {
  name?: string;
  type: "day_7" | "day_30" | "day_90";
}): { subject: string; html: string } {
  const greeting = opts.name ? `Hi ${opts.name},` : "Hi there,";

  const content: Record<string, { subject: string; heading: string; body: string }> = {
    day_7: {
      subject: "We miss you at Cadence",
      heading: "Your library is waiting",
      body: "It&rsquo;s been a week since your Cadence subscription ended. Your DJ library tools are still here, ready when you are. Resubscribe to pick up right where you left off.",
    },
    day_30: {
      subject: "Your DJ library misses you",
      heading: "A lot can change in a month",
      body: "We&rsquo;ve been busy improving Cadence since you left. New features, faster performance, and better library management. Come back and see what&rsquo;s new.",
    },
    day_90: {
      subject: "It's been a while — come back to Cadence",
      heading: "One more chance",
      body: "It&rsquo;s been 3 months and we wanted to reach out one last time. Your DJ library deserves the best management tools. We&rsquo;d love to have you back.",
    },
  };

  const c = content[opts.type];

  return {
    subject: c.subject,
    html: layout(`
      <h1 style="color:${BRAND.text1};font-size:22px;margin:0 0 12px;">${c.heading}</h1>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 8px;">${greeting}</p>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 16px;">${c.body}</p>
      ${button(`${APP_URL}/pricing`, "View Plans")}
      <p style="color:${BRAND.text3};font-size:12px;line-height:1.5;margin:0;">
        No longer interested? You can ignore this email and we won&rsquo;t contact you again about resubscribing.
      </p>
    `),
  };
}

export function passwordResetEmail(resetUrl: string): { subject: string; html: string } {
  return {
    subject: "Reset your Cadence password",
    html: layout(`
      <h1 style="color:${BRAND.text1};font-size:22px;margin:0 0 12px;">Reset your password</h1>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 16px;">
        We received a request to reset your password. Click the button below to choose a new one.
        This link expires in 1 hour.
      </p>
      ${button(resetUrl, "Reset Password")}
      <p style="color:${BRAND.text2};font-size:13px;line-height:1.6;margin:0;">
        If you didn't request this, you can safely ignore this email. Your password won't change.
      </p>
    `),
  };
}

export function emailChangeVerificationEmail(verifyUrl: string): { subject: string; html: string } {
  return {
    subject: "Verify your new email address — Cadence",
    html: layout(`
      <h1 style="color:${BRAND.text1};font-size:22px;margin:0 0 12px;">Verify your new email</h1>
      <p style="color:${BRAND.text2};font-size:14px;line-height:1.6;margin:0 0 16px;">
        You requested to change your Cadence email address. Click the button below to confirm.
        This link expires in 24 hours.
      </p>
      ${button(verifyUrl, "Verify Email")}
      <p style="color:${BRAND.text2};font-size:13px;line-height:1.6;margin:0;">
        If you didn't request this change, you can safely ignore this email.
      </p>
    `),
  };
}
