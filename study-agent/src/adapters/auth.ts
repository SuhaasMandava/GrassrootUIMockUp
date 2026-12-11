// Dev shell only. Grassroot replaces this with its session lookup.
export async function getCurrentUser() {
  return { id: "dev-user", name: "Suhaas" };
}
