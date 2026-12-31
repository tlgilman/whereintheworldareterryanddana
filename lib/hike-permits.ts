// Permit and ticket windows checked against the official pages on December 31, 2026.
// Anything that could not be confirmed there is left out. Dates are the published ones, not a guess.

export type PermitKind = "lottery" | "reservation" | "timed ticket" | "ticket";

export type PermitWindow = {
  id: string;
  stop: string;
  name: string;
  link: string;
  kind: PermitKind;
  hikeIds: string[];
  hikeNames: string[];
  /** Months of the hike this window can cover, as YYYY-MM. */
  hikeMonths: string[];
  /** First and last day a visitor can act. Empty when the official page gives no fixed close. */
  opens: string;
  closes: string;
  detail: string;
};

export type DeadlineItem = PermitWindow & {
  /** The date used to sort this window: the close date when it has one, otherwise the open date. */
  sortDate: string;
  state: "open" | "upcoming" | "passed" | "undated";
};

const HURRICANE = "Hurricane, UT";
const SALT_LAKE = "Salt Lake City, Utah";

export const PERMIT_WINDOWS: PermitWindow[] = [
  {
    id: "wave-2027-04",
    stop: HURRICANE,
    name: "The Wave lottery for April",
    link: "https://www.recreation.gov/permits/274309",
    kind: "lottery",
    hikeIds: ["hurricane-wave"],
    hikeNames: ["The Wave (Coyote Buttes North)"],
    hikeMonths: ["2027-04"],
    opens: "2026-12-01",
    closes: "2026-12-31",
    detail: "Apply during December 2026 for April permits. The lottery runs January 1 at 9:00 a.m. Winners must confirm by January 15.",
  },
  {
    id: "angels-spring",
    stop: HURRICANE,
    name: "Angels Landing spring lottery",
    link: "https://www.recreation.gov/permits/4675310",
    kind: "lottery",
    hikeIds: ["hurricane-angels-landing"],
    hikeNames: ["Angels Landing"],
    hikeMonths: ["2027-03", "2027-04", "2027-05"],
    opens: "2027-01-01",
    closes: "2027-01-20",
    detail: "For hikes March 1–May 31. Opens January 1 at 8:00 a.m. MT and closes January 20 at 11:59 p.m. MT. Permits are issued January 25. No permits April 19–22, 2027.",
  },
  {
    id: "wave-2027-05",
    stop: HURRICANE,
    name: "The Wave lottery for May",
    link: "https://www.recreation.gov/permits/274309",
    kind: "lottery",
    hikeIds: ["hurricane-wave"],
    hikeNames: ["The Wave (Coyote Buttes North)"],
    hikeMonths: ["2027-05"],
    opens: "2027-01-01",
    closes: "2027-01-31",
    detail: "Apply during January 2027 for May permits. The lottery runs February 1 at 9:00 a.m. Winners must confirm by February 15.",
  },
  {
    id: "coyote-south-2027-05",
    stop: HURRICANE,
    name: "Coyote Buttes South permits for May",
    link: "https://www.recreation.gov/permits/16851",
    kind: "reservation",
    hikeIds: ["hurricane-coyote-south"],
    hikeNames: ["Coyote Buttes South"],
    hikeMonths: ["2027-05"],
    opens: "2027-01-01",
    closes: "",
    detail: "Advance reservations for May open January 1 at 12:00 noon MT. Dogs are allowed if they are on the permit.",
  },
  {
    id: "wave-2027-06",
    stop: HURRICANE,
    name: "The Wave lottery for June",
    link: "https://www.recreation.gov/permits/274309",
    kind: "lottery",
    hikeIds: ["hurricane-wave"],
    hikeNames: ["The Wave (Coyote Buttes North)"],
    hikeMonths: ["2027-06"],
    opens: "2027-02-01",
    closes: "2027-02-28",
    detail: "Apply during February 2027 for June permits. The lottery runs March 1 at 9:00 a.m. Winners must confirm by March 15.",
  },
  {
    id: "subway",
    stop: HURRICANE,
    name: "The Subway seasonal lottery",
    link: "https://www.recreation.gov/permits/4251917",
    kind: "lottery",
    hikeIds: ["hurricane-subway"],
    hikeNames: ["The Subway"],
    hikeMonths: ["2027-04", "2027-05", "2027-06"],
    opens: "2027-02-01",
    closes: "2027-02-25",
    detail: "For April, May, and June trips. Applications are received February 1–25. Unclaimed spots can be reserved March 15 at 10:00 a.m. MT.",
  },
  {
    id: "mystery",
    stop: HURRICANE,
    name: "Mystery Canyon seasonal lottery",
    link: "https://www.recreation.gov/permits/4251916",
    kind: "lottery",
    hikeIds: ["hurricane-mystery"],
    hikeNames: ["Mystery Canyon"],
    hikeMonths: ["2027-04", "2027-05", "2027-06"],
    opens: "2027-02-01",
    closes: "2027-02-25",
    detail: "For April, May, and June trips. The seasonal lottery window is February 1–25. Unclaimed spots can be reserved March 15 at 10:00 a.m. MT.",
  },
  {
    id: "coyote-south-2027-06",
    stop: HURRICANE,
    name: "Coyote Buttes South permits for June",
    link: "https://www.recreation.gov/permits/16851",
    kind: "reservation",
    hikeIds: ["hurricane-coyote-south"],
    hikeNames: ["Coyote Buttes South"],
    hikeMonths: ["2027-06"],
    opens: "2027-02-01",
    closes: "",
    detail: "Advance reservations for June open February 1 at 12:00 noon MT.",
  },
  {
    id: "canyoneering",
    stop: HURRICANE,
    name: "Zion canyoneering and Narrows top-down",
    link: "https://www.recreation.gov/permits/4251915",
    kind: "reservation",
    hikeIds: ["hurricane-narrows-top"],
    hikeNames: ["The Narrows, top-down"],
    hikeMonths: ["2027-04", "2027-05", "2027-06"],
    opens: "2027-03-05",
    closes: "",
    detail: "Advance reservations for April, May, and June begin March 5, 2027 at 10:00 a.m. MT. This is first come, not a lottery.",
  },
  {
    id: "angels-summer",
    stop: HURRICANE,
    name: "Angels Landing summer lottery",
    link: "https://www.recreation.gov/permits/4675324",
    kind: "lottery",
    hikeIds: ["hurricane-angels-landing"],
    hikeNames: ["Angels Landing"],
    hikeMonths: ["2027-06", "2027-07", "2027-08"],
    opens: "2027-04-01",
    closes: "2027-04-20",
    detail: "For hikes June 1–August 31. Opens April 1 at 8:00 a.m. MT and closes April 20 at 11:59 p.m. MT. Permits are issued April 25.",
  },
  {
    id: "coyote-south-2027-04",
    stop: HURRICANE,
    name: "Coyote Buttes South permits for April",
    link: "https://www.recreation.gov/permits/16851",
    kind: "reservation",
    hikeIds: ["hurricane-coyote-south"],
    hikeNames: ["Coyote Buttes South"],
    hikeMonths: ["2027-04"],
    opens: "2026-12-01",
    closes: "",
    detail: "Advance reservations for April opened December 1 at 12:00 noon MT. The calendar stays open while dates remain.",
  },
  {
    id: "kanarra",
    stop: HURRICANE,
    name: "Kanarra Falls tickets",
    link: "https://kanarrafalls.com/kanarra-falls-admission/",
    kind: "ticket",
    hikeIds: ["hurricane-kanarra"],
    hikeNames: ["Kanarra Falls"],
    hikeMonths: ["2027-04", "2027-05", "2027-06"],
    opens: "",
    closes: "",
    detail: "Tickets are required and sold for a specific date. The official site does not publish a single release date.",
  },
  {
    id: "timpanogos",
    stop: SALT_LAKE,
    name: "Timpooneke timed tickets",
    link: "https://www.recreation.gov/timed-entry/10088965",
    kind: "timed ticket",
    hikeIds: ["slc-timpanogos"],
    hikeNames: ["Mount Timpanogos via Timpooneke"],
    hikeMonths: ["2027-08", "2027-09"],
    opens: "",
    closes: "",
    detail: "Tickets are required on Saturdays, Sundays, and holidays from midnight to noon. 76 tickets open 30 days ahead at 10:00 a.m. ET, and 24 more open two days ahead at 10:00 a.m. ET.",
  },
];

function stateOf(window: PermitWindow, today: string): DeadlineItem["state"] {
  if (!window.opens && !window.closes) return "undated";
  if (window.closes && today > window.closes) return "passed";
  if (window.opens && today < window.opens) return "upcoming";
  return "open";
}

/** Windows still worth acting on, soonest date first. Passed windows are left out. */
export function deadlineBoard(today: string): DeadlineItem[] {
  return PERMIT_WINDOWS.map((window) => ({
    ...window,
    sortDate: stateOf(window, today) === "upcoming" ? window.opens : (window.closes || (stateOf(window, today) === "open" ? today : window.opens) || "9999-12-31"),
    state: stateOf(window, today),
  }))
    .filter((window) => window.state !== "passed")
    .sort((a, b) => a.sortDate.localeCompare(b.sortDate) || a.name.localeCompare(b.name));
}

export function windowsForHike(permitIds: string[] | undefined, months: string[] | undefined): PermitWindow[] {
  const ids = Array.isArray(permitIds) ? permitIds : [];
  const monthList = Array.isArray(months) ? months : [];
  return PERMIT_WINDOWS.filter(
    (window) => ids.includes(window.id) && (monthList.length === 0 || window.hikeMonths.some((month) => monthList.includes(month))),
  );
}

export function windowState(window: PermitWindow, today: string): DeadlineItem["state"] {
  return stateOf(window, today);
}

export function windowsFor(stop: string, months: string[]): PermitWindow[] {
  return PERMIT_WINDOWS.filter(
    (window) => window.stop === stop && window.hikeMonths.some((month) => months.includes(month)),
  );
}
