// Permit and ticket windows checked against the official pages on December 31, 2026.
// Anything that could not be confirmed there is left out. Dates are the published ones, not a guess.

export type PermitWindow = {
  id: string;
  stop: string;
  name: string;
  link: string;
  /** Months of the hike this window can cover, as YYYY-MM. */
  hikeMonths: string[];
  /** First and last day a visitor can act, when the window has fixed dates. Empty for rolling rules. */
  opens: string;
  closes: string;
  detail: string;
};

const HURRICANE = "Hurricane, UT";
const SALT_LAKE = "Salt Lake City, Utah";

export const PERMIT_WINDOWS: PermitWindow[] = [
  {
    id: "angels-spring",
    stop: HURRICANE,
    name: "Angels Landing spring lottery",
    link: "https://www.recreation.gov/permits/4675310",
    hikeMonths: ["2027-03", "2027-04", "2027-05"],
    opens: "2027-01-01",
    closes: "2027-01-20",
    detail:
      "For hikes March 1–May 31. The lottery opens January 1 at 8:00 a.m. MT and closes January 20 at 11:59 p.m. MT. Permits are issued January 25. No permits are issued April 19–22, 2027. A day-before lottery opens at 12:01 a.m. and closes at 3:00 p.m. MT.",
  },
  {
    id: "angels-summer",
    stop: HURRICANE,
    name: "Angels Landing summer lottery",
    link: "https://www.recreation.gov/permits/4675324",
    hikeMonths: ["2027-06", "2027-07", "2027-08"],
    opens: "2027-04-01",
    closes: "2027-04-20",
    detail:
      "For hikes June 1–August 31. The lottery opens April 1 at 8:00 a.m. MT and closes April 20 at 11:59 p.m. MT. Permits are issued April 25. A day-before lottery also runs.",
  },
  {
    id: "subway",
    stop: HURRICANE,
    name: "The Subway seasonal lottery",
    link: "https://www.recreation.gov/permits/4251917",
    hikeMonths: ["2027-04", "2027-05", "2027-06"],
    opens: "2027-02-01",
    closes: "2027-02-25",
    detail:
      "For April, May, and June trips. Applications are received February 1–25. Results go out on the 27th. Unclaimed spots can be reserved March 15 at 10:00 a.m. MT. A daily lottery runs two days before the hike, from midnight to 3:00 p.m. MT.",
  },
  {
    id: "canyoneering",
    stop: HURRICANE,
    name: "Zion canyoneering and Narrows top-down",
    link: "https://www.recreation.gov/permits/4251915",
    hikeMonths: ["2027-04", "2027-05", "2027-06"],
    opens: "2027-03-05",
    closes: "",
    detail:
      "Advance reservations for April, May, and June begin March 5, 2027 at 10:00 a.m. MT. This page is first come, not a lottery. The Subway and Mystery Canyon are not booked here. The bottom-up Narrows day hike does not need a permit.",
  },
  {
    id: "wave",
    stop: HURRICANE,
    name: "The Wave advanced lottery",
    link: "https://www.recreation.gov/permits/274309",
    hikeMonths: ["2027-04", "2027-05", "2027-06"],
    opens: "",
    closes: "",
    detail:
      "Apply during a calendar month for the month four months ahead: December for April, January for May, February for June. The lottery runs on the first of the next month at 9:00 a.m. Winners must confirm by the 15th or the permit is forfeited. Dogs are allowed if they are on the permit.",
  },
  {
    id: "coyote-south",
    stop: HURRICANE,
    name: "Coyote Buttes South advance permits",
    link: "https://www.recreation.gov/permits/16851",
    hikeMonths: ["2027-04", "2027-05", "2027-06"],
    opens: "",
    closes: "",
    detail:
      "Reservations open at 12:00 noon MT on the 1st for the third month ahead: January 1 for April, February 1 for May, March 1 for June. Dogs are allowed if they are on the permit. A daily lottery is the other way in, two days ahead.",
  },
  {
    id: "timpanogos",
    stop: SALT_LAKE,
    name: "Timpooneke timed tickets",
    link: "https://www.recreation.gov/timed-entry/10088965",
    hikeMonths: ["2027-08", "2027-09"],
    opens: "",
    closes: "",
    detail:
      "Tickets are required on Saturdays, Sundays, and holidays from midnight to noon. 76 tickets open 30 days ahead at 10:00 a.m. ET, and 24 more open two days ahead at 10:00 a.m. ET.",
  },
];

export function windowsFor(stop: string, months: string[]): PermitWindow[] {
  return PERMIT_WINDOWS.filter(
    (window) => window.stop === stop && window.hikeMonths.some((month) => months.includes(month)),
  );
}
