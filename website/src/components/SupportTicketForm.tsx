"use client";

import { useState, useEffect, type FormEvent } from "react";
import { useSession } from "next-auth/react";
import Turnstile from "@/components/Turnstile";

const INPUT_CLASS =
  "w-full rounded-lg border border-border-glass-strong bg-bg-glass px-4 py-2.5 text-sm text-text-1 placeholder:text-text-3 transition-colors focus:border-accent-pink focus:outline-none";

const CATEGORIES = [
  { value: "", label: "Select a category..." },
  { value: "getting-started", label: "Getting Started" },
  { value: "billing", label: "Billing & Subscriptions" },
  { value: "device", label: "Device / Activation" },
  { value: "bug", label: "Bug Report" },
  { value: "feature", label: "Feature Request" },
  { value: "data-loss", label: "Data / Library Issue" },
  { value: "other", label: "Other" },
] as const;

export default function SupportTicketForm() {
  const { data: session } = useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [category, setCategory] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [ticketId, setTicketId] = useState("");

  useEffect(() => {
    if (session?.user?.name && !name) setName(session.user.name);
    if (session?.user?.email && !email) setEmail(session.user.email);
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const res = await fetch("/api/support", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        category,
        subject,
        message,
        turnstileToken,
      }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({ error: "Something went wrong" }));
      setError(data.error ?? "Something went wrong");
      setLoading(false);
      return;
    }

    const data = await res.json();
    setTicketId(data.ticketId);
    setSubmitted(true);
    setLoading(false);
  }

  if (submitted) {
    const shortId = ticketId.slice(0, 8).toUpperCase();
    return (
      <div className="glass-panel gradient-border mx-auto max-w-xl p-8 text-center">
        {/* Checkmark */}
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-accent-green/10">
          <svg className="h-8 w-8 text-accent-green" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h3 className="gradient-text mb-2 text-xl font-bold">Ticket received</h3>
        <p className="mb-1 text-sm text-text-2">
          Your ticket <span className="font-mono font-semibold text-text-1">#{shortId}</span> has been submitted.
        </p>
        <p className="mb-6 text-sm text-text-3">
          We&apos;ll reply to {email} within one business day.
        </p>
        <button
          onClick={() => {
            setSubmitted(false);
            setTicketId("");
            setCategory("");
            setSubject("");
            setMessage("");
            setTurnstileToken("");
          }}
          className="text-sm text-accent-pink transition-colors hover:text-accent-orange"
        >
          Submit another ticket
        </button>
      </div>
    );
  }

  return (
    <div className="glass-panel gradient-border mx-auto max-w-xl p-8">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {/* Name + Email row */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="support-name" className="mb-1.5 block text-sm font-medium text-text-2">
              Name
            </label>
            <input
              id="support-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={INPUT_CLASS}
              placeholder="Your name"
              maxLength={100}
            />
          </div>
          <div>
            <label htmlFor="support-email" className="mb-1.5 block text-sm font-medium text-text-2">
              Email
            </label>
            <input
              id="support-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={INPUT_CLASS}
              placeholder="you@example.com"
            />
          </div>
        </div>

        {/* Category */}
        <div>
          <label htmlFor="support-category" className="mb-1.5 block text-sm font-medium text-text-2">
            Category
          </label>
          <select
            id="support-category"
            required
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={INPUT_CLASS}
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value} disabled={c.value === ""}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        {/* Subject */}
        <div>
          <label htmlFor="support-subject" className="mb-1.5 block text-sm font-medium text-text-2">
            Subject
          </label>
          <input
            id="support-subject"
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className={INPUT_CLASS}
            placeholder="Brief summary of your issue"
            maxLength={120}
          />
        </div>

        {/* Message */}
        <div>
          <label htmlFor="support-message" className="mb-1.5 block text-sm font-medium text-text-2">
            Message
          </label>
          <textarea
            id="support-message"
            required
            rows={6}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className={`${INPUT_CLASS} resize-none`}
            placeholder="Describe your issue in detail..."
            maxLength={4000}
          />
        </div>

        {/* Turnstile */}
        <div className="flex justify-center">
          <Turnstile
            onVerify={setTurnstileToken}
            onExpire={() => setTurnstileToken("")}
          />
        </div>

        {/* Error */}
        {error && (
          <p className="rounded-lg bg-accent-red/10 px-4 py-2.5 text-center text-sm text-accent-red">
            {error}
          </p>
        )}

        {/* Submit */}
        <button
          type="submit"
          disabled={loading || !turnstileToken}
          className="
            w-full rounded-full bg-gradient-to-r from-accent-orange via-accent-pink to-accent-purple
            px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-accent-pink/20
            transition-all hover:shadow-xl hover:shadow-accent-pink/30
            disabled:cursor-not-allowed disabled:opacity-50
          "
        >
          {loading ? "Sending..." : "Submit Ticket"}
        </button>
      </form>
    </div>
  );
}
