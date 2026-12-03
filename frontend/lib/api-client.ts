import { useAuthStore } from "@/store/authStore";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

const getToken = (): string | null => useAuthStore.getState().token;

// One field problem sent by the backend's validate() middleware
export interface ApiFieldError {
  field: string; // e.g. "variants.0.sku" (the "body." prefix is removed)
  message: string;
}

// Thrown for every failed request. `message` is ready to show in a toast;
// `errors` keeps the field details so a form can mark the exact inputs.
export class ApiError extends Error {
  status: number;
  errors: ApiFieldError[];
  // Checkout 409: which items changed (removed, price_changed, ...)
  issues: unknown[];

  constructor(
    message: string,
    status: number,
    errors: ApiFieldError[] = [],
    issues: unknown[] = []
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
    this.issues = issues;
  }
}

// "body.variants.0.sku" -> "variants.0.sku"
const cleanField = (field: unknown): string =>
  typeof field === "string" ? field.replace(/^(body|query|params)\.?/, "") : "";

const readFieldErrors = (data: any): ApiFieldError[] =>
  Array.isArray(data?.errors)
    ? data.errors
        .filter((e: any) => e && typeof e.message === "string")
        .map((e: any) => ({ field: cleanField(e.field), message: e.message }))
    : [];

// The field messages themselves are more useful than "Validation failed".
// At most 3 different messages, so the toast stays readable.
const buildMessage = (
  data: any,
  errors: ApiFieldError[],
  status: number
): string => {
  if (errors.length > 0) {
    const messages = [...new Set(errors.map((e) => e.message))];
    const shown = messages.slice(0, 3).join(" • ");
    return messages.length > 3 ? `${shown} (+${messages.length - 3})` : shown;
  }
  return typeof data?.message === "string" && data.message
    ? data.message
    : `Request failed (${status})`;
};

export const apiClient = async (
  endpoint: string,
  options: RequestInit = {}
) => {
  const token = getToken();

  // FormData (uploads) needs the browser to set its own Content-Type
  const isFormData =
    typeof FormData !== "undefined" && options.body instanceof FormData;

  const headers = {
    ...(!isFormData && { "Content-Type": "application/json" }),
    ...(token && { Authorization: `Bearer ${token}` }),
    ...options.headers,
  };

  let response: Response;
  try {
    response = await fetch(`${API_URL}${endpoint}`, { ...options, headers });
  } catch {
    // Network down, server offline, CORS blocked...
    throw new ApiError(
      "Cannot reach the server. Please check your connection.",
      0
    );
  }

  // The body may not be JSON (proxy error page, empty response...)
  let data: any = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    // Expired / invalid token: log out, but only if a token was actually sent
    if (response.status === 401 && token) {
      useAuthStore.getState().logout();

      if (typeof window !== "undefined") {
        const pathSegments = window.location.pathname.split("/");
        const locales = ["ar", "en", "fr"];
        const currentLocale = locales.includes(pathSegments[1])
          ? pathSegments[1]
          : "ar";
        window.location.href = `/${currentLocale}/login`;
      }
    }

    const errors = readFieldErrors(data);
    throw new ApiError(
      buildMessage(data, errors, response.status),
      response.status,
      errors,
      Array.isArray(data?.issues) ? data.issues : []
    );
  }

  return data;
};
