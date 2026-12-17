// API URL: use an environment value in production, or the local server in development.
export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:5000";

// This helper sends every backend request and adds the saved login token.
export async function api(path, method = "GET", body) {
  const response = await fetch(`${API_URL}/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${localStorage.getItem("token") ?? ""}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Something went wrong");
  }
  return data;
}
