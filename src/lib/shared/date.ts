export function familyDate(instant: Date, timeZone: string) {
  if (!timeZone) throw new Error("FAMILY_TIME_ZONE is required");
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone, calendar: "gregory", numberingSystem: "latn",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(instant);
}

// Date-only calendar arithmetic uses UTC fields throughout, independent of DST.
function civil(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(0);
  value.setUTCFullYear(year, month - 1, day);
  return value;
}

export function addDays(date: string, days: number) {
  const value = civil(date);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().split("T")[0];
}

export function daysBetween(from: string, to: string) {
  return (civil(to).getTime() - civil(from).getTime()) / 86_400_000;
}

export function weekOf(date: string) {
  const offset = (civil(date).getUTCDay() + 1) % 7;
  return Array.from({ length: 7 }, (_, index) => addDays(date, index - offset));
}

const persian = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "long", timeZone: "UTC" });
export function jalali(date: string) {
  return persian.format(civil(date));
}
