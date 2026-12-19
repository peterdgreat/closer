export function chooseMembership<T extends { family_id: string; role: string }>(rows: T[], requested?: string) {
  return rows.find(row => row.family_id === requested) ?? rows.find(row => row.role === "parent") ?? rows[0];
}
