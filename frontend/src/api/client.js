const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:1234/api/v1";

/** How long GET responses stay fresh when switching routes (ms). */
const CACHE_TTL_MS = 60_000;

const responseCache = new Map();
const inflight = new Map();

export function getToken() {
  return localStorage.getItem("intakeflow_token");
}

export function setToken(token) {
  localStorage.setItem("intakeflow_token", token);
}

export function clearToken() {
  localStorage.removeItem("intakeflow_token");
  clearApiCache();
}

export function clearApiCache() {
  responseCache.clear();
  inflight.clear();
}

function cacheKey(path, method) {
  return `${method}:${path}`;
}

function readCache(key) {
  const entry = responseCache.get(key);
  if (!entry) return undefined;
  if (entry.expires <= Date.now()) {
    responseCache.delete(key);
    return undefined;
  }
  return entry.data;
}

function writeCache(key, data) {
  responseCache.set(key, { data, expires: Date.now() + CACHE_TTL_MS });
}

/** Drop cached GETs so the next visit hits the API again. */
function invalidateAfterMutation() {
  // Creates/updates/deletes can affect many lists (dashboard, clients, requests…).
  // Clear everything so the next route load gets fresh data.
  clearApiCache();
}

export async function apiFetch(path, options = {}) {
  const { skipCache = false, ...rest } = options;
  const method = (rest.method || "GET").toUpperCase();
  const headers = {
    ...(rest.headers || {}),
  };

  // Don't force JSON Content-Type for FormData (file uploads later)
  if (!(rest.body instanceof FormData)) {
    headers["Content-Type"] = headers["Content-Type"] || "application/json";
  }

  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const key = cacheKey(path, "GET");
  const canUseCache = method === "GET" && !skipCache;

  if (canUseCache) {
    const cached = readCache(key);
    if (cached !== undefined) {
      return cached;
    }
    const pending = inflight.get(key);
    if (pending) {
      return pending;
    }
  }

  const run = (async () => {
    const res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      method,
      headers,
    });

    if (res.status === 401) {
      clearToken();
      throw new Error("Unauthorized");
    }

    if (!res.ok) {
      let detail = "Request failed";
      try {
        const data = await res.json();
        detail = data.detail || JSON.stringify(data);
      } catch (_) {}
      throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
    }

    if (res.status === 204) {
      if (method !== "GET") invalidateAfterMutation();
      return null;
    }

    const data = await res.json();

    if (canUseCache) {
      writeCache(key, data);
    } else if (method !== "GET") {
      invalidateAfterMutation();
    }

    return data;
  })();

  if (canUseCache) {
    inflight.set(key, run);
    try {
      return await run;
    } finally {
      inflight.delete(key);
    }
  }

  return run;
}

export async function fetchFileBlob(fileId) {
  const token = getToken();
  const res = await fetch(`${API_BASE}/files/${fileId}/download`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error("Could not open file");
  }
  return res.blob();
}

export async function downloadFile(fileId, filename) {
  const token = getToken();
  const res = await fetch(`${API_BASE}/files/${fileId}/download`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error("Could not download file");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
