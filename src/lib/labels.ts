import type { Tone } from "../ui/theme";
import type { CallStatus, CallType, PatientStatus, Quality, Relation } from "./types";

/** How the backend's values read on screen. */

type Labels<K extends string> = Record<K, { label: string; tone: Tone }>;

export const PATIENT_STATUS: Labels<PatientStatus> = {
  new: { label: "New", tone: "accent" },
  walked_in: { label: "Walked in", tone: "accent" },
  followup: { label: "Follow-up", tone: "warn" },
  operating: { label: "Operating", tone: "bad" },
  diagnosed: { label: "Diagnosed", tone: "good" },
  referred: { label: "Referred", tone: "plain" },
  completed: { label: "Completed", tone: "plain" },
};

export const CALL_STATUS: Labels<CallStatus> = {
  ringing: { label: "Ringing", tone: "accent" },
  in_progress: { label: "On the line", tone: "accent" },
  normal_hangup: { label: "Finished", tone: "good" },
  hangup: { label: "Cut off", tone: "warn" },
  missed: { label: "Missed", tone: "bad" },
  no_answer: { label: "No answer", tone: "plain" },
};

export const QUALITY: Labels<Quality> = {
  good: { label: "Good", tone: "good" },
  average: { label: "Average", tone: "warn" },
  poor: { label: "Poor", tone: "bad" },
};

export const CALL_TYPE: Record<CallType, string> = {
  inbound_new: "Inbound, first call",
  inbound_followup: "Inbound, known client",
  outbound_new: "Outbound, first call",
  outbound_followup: "Outbound, follow-up",
};

export const RELATION: Record<Relation, string> = {
  self: "Client themselves",
  spouse: "Spouse",
  child: "Child",
  parent: "Parent",
  other: "Other",
};

export const options = <K extends string>(labels: Record<K, string | { label: string }>) =>
  (Object.entries(labels) as [K, string | { label: string }][]).map(([value, l]) => ({
    value,
    label: typeof l === "string" ? l : l.label,
  }));

/**
 * A number as the backend keeps it, or null: 10 digits for India (a toll-free one
 * has 11), otherwise + and the country code. The rule of Backend-CM/src/lib/phone.ts.
 */
export function dialable(typed: string): string | null {
  const kept = typed.replace(/[^\d+*#]/g, '').replace(/^00/, '+');
  if (!/^\+?\d+$/.test(kept)) return null;
  if (/^\+(?!91)/.test(kept)) return /^\+[1-9]\d{7,14}$/.test(kept) ? kept : null;
  const digits = kept.replace(/^\+?0*/, '');
  if (/^18[06]0\d{7}$/.test(digits)) return digits;
  const national = digits.length === 12 ? digits.replace(/^91/, '') : digits;
  return /^[1-9]\d{9}$/.test(national) ? national : null;
}

export const showPhone = (phone: string) => (/^\d{10}$/.test(phone) ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone);
export const clientName = (c: { name: string | null; phone: string }) => c.name ?? showPhone(c.phone);
