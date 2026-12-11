import { getAuthHeaders } from "../lib/auth";

// 本地/同源：不设 VITE_MOBILE_API_URL、VITE_API_URL → API_BASE 为空 → 请求走相对路径 /api/...（Vite proxy 或 nginx 反代），无跨域。
// 仅前后端分离部署时再设 VITE_API_URL 等。
const API_BASE =
  import.meta.env.VITE_MOBILE_API_URL ||
  import.meta.env.VITE_API_URL ||
  "";

function apiUrl(path: string) {
  if (!path.startsWith("/")) path = `/${path}`;
  return API_BASE ? `${API_BASE}${path}` : path;
}

export type MobileSessionStatus =
  | "WAITING"
  | "UPLOADED"
  | "PROCESSING"
  | "RECEIVING"
  | "STORING"
  | "SUBMITTING"
  | "EXTRACTING"
  | "DONE"
  | "FAILED"
  | "EXPIRED"
  | "UNKNOWN";

export interface CreateSessionResp {
  sessionId: string;
  token: string;
  expiresIn: number; // seconds
}

export interface RefreshTokenResp {
  token: string;
  expiresIn: number; // seconds
}

export interface SessionStatusResp {
  status: MobileSessionStatus;
  fileName?: string;

  // ✅ 建议后端直接返回 extracted（结构同 /api/extract 的 json.data.extracted）
  extracted?: any;
  s3Key?: string | null;
  organizationId?: string | null;
  party_mismatch_warning?: string | null;

  // 可选：失败原因
  error?: string;
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function authedFetch(input: RequestInfo, init: RequestInit = {}, retry = true) {
  const headers = await getAuthHeaders();
  const res = await fetch(input, { ...init, headers: { ...(init.headers || {}), ...headers } });

  // Supabase session 可能在页面刚加载时尚未就绪，偶发 401：重试一次通常即可
  if (res.status === 401 && retry) {
    await sleep(250);
    const headers2 = await getAuthHeaders();
    return fetch(input, { ...init, headers: { ...(init.headers || {}), ...headers2 } });
  }

  return res;
}

export async function createMobileUploadSession() {
  const res = await authedFetch(apiUrl(`/api/mobile-upload/sessions`), {
    method: "POST",
  });
  if (!res.ok) {
    const text = await res.text();
    const err: any = new Error(text || 'Failed to create mobile upload session');
    err.status = res.status;
    throw err;
  }

  const json = await res.json();

  return {
    sessionId: json?.data?.sessionId,
    token: json?.data?.token,
    expiresInSec: json?.data?.sessionExpiresInSec,
  };
}

export async function refreshMobileUploadToken(sessionId: string) {
  const res = await authedFetch(
    apiUrl(`/api/mobile-upload/sessions/${encodeURIComponent(sessionId)}/refresh-token`),
    {
      method: "POST",
    }
  );
  if (!res.ok) {
    const text = await res.text();
    const err: any = new Error(text || 'Failed to refresh mobile upload token');
    err.status = res.status;
    throw err;
  }

  const json = await res.json();
  return {
    token: json?.data?.token,
    expiresInSec: json?.data?.sessionExpiresInSec,
  };
}

export async function getMobileUploadSessionStatus(sessionId: string) {
  const res = await authedFetch(
    apiUrl(`/api/mobile-upload/sessions/${encodeURIComponent(sessionId)}/status`)
  );
  if (!res.ok) {
    const text = await res.text();
    const err: any = new Error(text || "Failed to get mobile upload session status");
    err.status = res.status;
    throw err;
  }

  const json = await res.json();
  console.log("[poll status raw]:", json?.data ?? json);

  return {
    // ✅ 改这里：读 data.status（你后端现在就是这么返回的）
    status: (json?.data?.status || "UNKNOWN") as MobileSessionStatus,

    // ✅ 直接读 extracted（你后端也返回了 extracted）
    extracted: json?.data?.extracted ?? json?.data?.result?.extracted ?? null,

    fileUrl: json?.data?.fileUrl || null,
    s3Key: json?.data?.s3Key || json?.data?.result?.uploaded_files?.[0]?.s3_key || null,
    organizationId: json?.data?.organizationId ?? null,
    party_mismatch_warning: json?.data?.result?.party_mismatch_warning ?? json?.data?.party_mismatch_warning ?? null,
    error: json?.data?.error || null,
  };
}

