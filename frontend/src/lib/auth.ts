export const API = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const TOKEN_KEY = "biomechanics:auth-token";

export type FitnessLevel = "beginner" | "intermediate" | "advanced";
export type TrainingGoal = "technique" | "strength" | "mobility" | "hypertrophy";

export type UserRole = "user" | "admin";

export type User = {
  id: string;
  email: string;
  full_name: string;
  height_cm: number | null;
  weight_kg: number | null;
  fitness_level: FitnessLevel;
  training_goal: TrainingGoal;
  injury_notes: string | null;
  profile_completed: boolean;
  role: UserRole;
  created_at: string;
};

export type AuthResponse = {
  access_token: string;
  token_type: "bearer";
  user: User;
};

export const fitnessLevelLabels: Record<FitnessLevel, string> = {
  beginner: "Người mới",
  intermediate: "Trung cấp",
  advanced: "Nâng cao",
};

export const fitnessLevelLabelsEn: Record<FitnessLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

export const trainingGoalLabels: Record<TrainingGoal, string> = {
  technique: "Chuẩn hóa kỹ thuật",
  strength: "Tăng sức mạnh",
  mobility: "Linh hoạt khớp",
  hypertrophy: "Phát triển cơ bắp",
};

export const trainingGoalLabelsEn: Record<TrainingGoal, string> = {
  technique: "Form & Technique",
  strength: "Max Strength",
  mobility: "Joint Mobility",
  hypertrophy: "Muscle Hypertrophy",
};

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string) {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {}
}

export function clearStoredToken() {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

export function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getStoredToken();
  return {
    ...(extra || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export function mediaUrlWithToken(url: string, mediaToken?: string | null): string {
  const sep = url.includes("?") ? "&" : "?";
  if (mediaToken) {
    return `${url}${sep}ticket=${encodeURIComponent(mediaToken)}`;
  }
  const token = getStoredToken();
  if (!token) return url;
  return `${url}${sep}token=${encodeURIComponent(token)}`;
}

async function parseError(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.detail === "string" && data.detail) return data.detail;
  } catch {}
  return fallback;
}

export async function fetchCurrentUser(): Promise<User | null> {
  const token = getStoredToken();
  if (!token) return null;
  try {
    const res = await fetch(`${API}/api/v1/auth/me`, { headers: authHeaders() });
    if (res.status === 401) {
      clearStoredToken();
      return null;
    }
    if (!res.ok) return null;
    return (await res.json()) as User;
  } catch {
    return null;
  }
}

export async function loginUser(email: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${API}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(await parseError(res, "Đăng nhập không thành công."));
  const data = (await res.json()) as AuthResponse;
  setStoredToken(data.access_token);
  return data;
}

export async function registerUser(payload: {
  email: string;
  password: string;
  full_name: string;
  height_cm?: number | null;
  weight_kg?: number | null;
  fitness_level?: FitnessLevel;
  training_goal?: TrainingGoal;
  injury_notes?: string | null;
}): Promise<AuthResponse> {
  const res = await fetch(`${API}/api/v1/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, "Đăng ký không thành công."));
  const data = (await res.json()) as AuthResponse;
  setStoredToken(data.access_token);
  return data;
}

export async function updateProfile(payload: {
  full_name?: string;
  height_cm?: number | null;
  weight_kg?: number | null;
  fitness_level?: FitnessLevel;
  training_goal?: TrainingGoal;
  injury_notes?: string | null;
  profile_completed?: boolean;
}): Promise<User> {
  const res = await apiFetch("/api/v1/auth/me", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, "Không thể cập nhật hồ sơ."));
  return (await res.json()) as User;
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const url = path.startsWith("http") ? path : `${API}${path}`;
  const headers = new Headers(init.headers || {});
  const token = getStoredToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const res = await fetch(url, {
    ...init,
    headers,
    cache: "no-store",
  });
  if (res.status === 401 && typeof window !== "undefined") {
    clearStoredToken();
    const loc = window.location.pathname;
    if (loc !== "/login" && loc !== "/register" && loc !== "/") {
      window.location.replace(`/login?next=${encodeURIComponent(loc)}`);
    }
  }
  return res;
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const res = await apiFetch("/api/v1/auth/change-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
  if (!res.ok) throw new Error(await parseError(res, "Không thể đổi mật khẩu."));
}

export async function logoutUser(): Promise<void> {
  const token = getStoredToken();
  if (token) {
    try {
      await fetch(`${API}/api/v1/auth/logout`, { method: "POST", headers: authHeaders() });
    } catch {}
  }
  clearStoredToken();
}
