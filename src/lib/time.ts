/** Everything on screen is Indian time, wherever the phone thinks it is. */

const ZONE = "Asia/Kolkata";
const format = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-IN", { timeZone: ZONE, ...options });
  return (iso: string | null | undefined) => (iso ? f.format(new Date(iso)) : "—");
};

export const showDate = format({ day: "numeric", month: "short", year: "numeric" });
export const showTime = format({ hour: "numeric", minute: "2-digit" });
export const showDateTime = format({ day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
export const showLongDay = format({ weekday: "long", day: "numeric", month: "long" });

/** "YYYY-MM-DD" and "HH:mm" in India, as date and time inputs want them. */
export function istParts(when: string | Date = new Date()): { date: string; time: string } {
  const text = new Date(new Date(when).getTime() + 5.5 * 3600e3).toISOString();
  return { date: text.slice(0, 10), time: text.slice(11, 16) };
}

export const istIso = (date: string, time: string) => `${date}T${time}:00+05:30`;

/** The start of the day after `date`, for "until" filters. */
export const dayAfter = (date: string) => istIso(istParts(new Date(Date.parse(istIso(date, "00:00")) + 86400e3)).date, "00:00");

export function showDuration(seconds: number | null | undefined): string {
  if (!seconds) return "—";
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
