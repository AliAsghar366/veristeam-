export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");
export const API_BASE = `${API_URL}/api/v1`;
export const WS_URL = API_BASE.replace(/^http/, "ws") + "/ws";
