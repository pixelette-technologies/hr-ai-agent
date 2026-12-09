const MEETING_ID = "88681417651";

export type NamedEmployee = {
  fullName: string;
  slackUserId: string;
};

export type NameMatch =
  | { matchLabel: "matched"; slackUserId: string }
  | { matchLabel: "not_in_directory"; slackUserId: null };

export function meetingDigits(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}

export function isStandingMeeting(value: unknown): boolean {
  return meetingDigits(value) === MEETING_ID;
}

function words(value: unknown): string[] {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

export function nameMatches(displayName: unknown, fullName: unknown): boolean {
  const display = words(displayName);
  const full = words(fullName);
  if (display.length === 0 || display.length > full.length) {
    return false;
  }
  for (let start = 0; start <= full.length - display.length; start += 1) {
    let same = true;
    for (let index = 0; index < display.length; index += 1) {
      if (full[start + index] !== display[index]) {
        same = false;
        break;
      }
    }
    if (same) {
      return true;
    }
  }
  return false;
}

export function resolveDisplayName(displayName: unknown, employees: readonly NamedEmployee[]): NameMatch {
  const hits = employees.filter(
    (employee) => employee.slackUserId && nameMatches(displayName, employee.fullName),
  );
  if (hits.length === 1) {
    return { matchLabel: "matched", slackUserId: hits[0].slackUserId };
  }
  return { matchLabel: "not_in_directory", slackUserId: null };
}
