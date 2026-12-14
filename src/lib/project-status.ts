/** Tailwind classes for a project status badge, picked from the status text. */
export function projectStatusTone(status: string) {
  const value = status.trim().toLowerCase();
  // Match whole-word starts so "incomplete", "inactive" or "abandoned" don't pick up the wrong tone.
  if (/\b(cancel|abandon|terminat)/.test(value)) return "border-red-200 bg-red-50 text-red-700";
  if (/\b(hold|on-hold|suspend|delay)/.test(value)) return "border-amber-200 bg-amber-50 text-amber-800";
  if (/\b(complete|closed|done|handed)/.test(value)) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (/\b(ongoing|in progress|progress|active|open)/.test(value)) return "border-[#BFD5EE] bg-[#EAF2FC] text-[#254C77]";
  return "border-border bg-muted text-muted-foreground";
}
