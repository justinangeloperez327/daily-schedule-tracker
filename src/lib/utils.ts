import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** One or two capital letters for an avatar: "Maria Santos" -> "MS", "guest" -> "G". */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

/** Capitalise words typed all in lowercase ("eyad" -> "Eyad"). Display only; stored data is unchanged. */
export function displayPersonName(value: string) {
  return value.replace(/\b[a-z][a-z'-]*\b/g, (word) => word[0].toUpperCase() + word.slice(1));
}
