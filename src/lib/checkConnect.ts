type Check = {
  identity: () => Promise<string | undefined>;
  assignment: (id: string) => Promise<{
    user_id: string; access_role: string; enabled: boolean;
  } | null>;
};

export async function checkConnect(expected: string | undefined, api: Check) {
  if (!expected) return "denied";
  try {
    const id = await api.identity();
    if (!id || id !== expected) return "denied";
    const row = await api.assignment(id);
    if (!row || row.user_id !== id || row.enabled !== true ||
        row.access_role !== "administrator") return "denied";
    return "allowed";
  } catch {
    return "unavailable";
  }
}
