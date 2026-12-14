const KARACHI = "Asia/Karachi";

export function pakistanHeaderDate(now = new Date()): { title: string; sub: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: KARACHI,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return {
    title: `${read("day")} ${read("month")}`,
    sub: `${read("weekday")} · ${KARACHI}`,
  };
}
