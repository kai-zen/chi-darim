export function familyDate(instant: Date, timeZone: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone, calendar: "gregory", numberingSystem: "latn",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(instant);
}
