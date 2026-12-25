/** Bounds for the editable detection settings. Import free so client code can share them. */
export const LIMITS = {
  bruteForceThreshold: { min: 3, max: 50 },
  bruteForceWindowMin: { min: 5, max: 60 },
  alertDedupeHours: { min: 1, max: 24 },
  autoBlockThreshold: { min: 3, max: 50 },
} as const;
