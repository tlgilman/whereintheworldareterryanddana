// Pin and label colors for hike difficulty. Mixed ratings take the harder tier.

export type DifficultyTier = "easy" | "moderate" | "hard" | "unknown";

export type DifficultyStyle = {
  tier: DifficultyTier;
  background: string;
  color: string;
  label: string;
};

const STYLES: Record<DifficultyTier, DifficultyStyle> = {
  easy: { tier: "easy", background: "#166534", color: "#ffffff", label: "Easy" },
  moderate: { tier: "moderate", background: "#facc15", color: "#111111", label: "Moderate" },
  hard: { tier: "hard", background: "#f97316", color: "#111111", label: "Strenuous" },
  unknown: { tier: "unknown", background: "#4b5563", color: "#ffffff", label: "Not listed" },
};

/** Card text sits on white, so moderate and strenuous use darker ink than the pins. */
export const DIFFICULTY_LABEL_COLOR: Record<DifficultyTier, string> = {
  easy: "#166534",
  moderate: "#854d0e",
  hard: "#9a3412",
  unknown: "#4b5563",
};

export function difficultyTier(value: unknown): DifficultyTier {
  const text = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!text) return "unknown";
  if (text.includes("strenuous") || text.includes("hard")) return "hard";
  if (text.includes("moderate") || text.includes("medium")) return "moderate";
  if (text.includes("easy")) return "easy";
  return "unknown";
}

export function difficultyStyle(value: unknown): DifficultyStyle {
  return STYLES[difficultyTier(value)];
}
