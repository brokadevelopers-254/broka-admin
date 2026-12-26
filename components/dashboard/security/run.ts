"use client";

export type Notify = (message: string, tone?: "success" | "danger" | "info") => void;

/**
 * Runs a sensitive mutation and, when the API answers REAUTH_REQUIRED, parks
 * the action until the step-up dialog succeeds, then replays it once.
 */
export type RunAction = <T>(
  action: () => Promise<T>,
  onSuccess: (result: T) => void,
  label: string,
) => Promise<void>;
