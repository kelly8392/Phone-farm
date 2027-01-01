/**
 * GeeLark Cloud Phone API client.
 *
 * This module deliberately accepts the token at call time. Callers must obtain
 * it from OS-protected credential storage and must never log or persist it in
 * plaintext. Only the official cloud-phone API host is accepted.
 */
export type GeeLarkPhone = {
  id: string;
  name?: string;
  mobileType?: string;
  openStatus?: number;
  status?: number | string;
  [key: string]: unknown;
};

export type GeeLarkResult<T> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; code?: number };

type ApiEnvelope<T> = { code?: number; msg?: string; data?: T };

const API_BASE = "https://openapi.geelark.com";
const REQUEST_TIMEOUT_MS = 15_000;

export class GeeLarkClient {
  constructor(private readonly token: string) {
    if (!token || token.trim().length < 12 || token.length > 4096) {
      throw new Error("A valid GeeLark Bearer Token is required.");
    }
  }

  private async post<T>(path: string, body: Record<string, unknown>): Promise<GeeLarkResult<T>> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(API_BASE + path, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
          traceId: crypto.randomUUID()
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      if (!response.ok) return { ok: false, error: `GeeLark API returned HTTP ${response.status}.` };
      const payload = await response.json() as ApiEnvelope<T>;
      if (payload.code !== 0) {
        return {
          ok: false,
          error: typeof payload.msg === "string" ? payload.msg.slice(0, 300) : "GeeLark rejected the request.",
          ...(typeof payload.code === "number" ? { code: payload.code } : {})
        };
      }
      return { ok: true, data: payload.data as T, message: payload.msg };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error && error.name === "AbortError"
          ? "GeeLark request timed out."
          : "Could not reach GeeLark. Check the network connection."
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  async listPhones(page = 1, pageSize = 100): Promise<GeeLarkResult<{ items: GeeLarkPhone[]; total: number }>> {
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      return { ok: false, error: "Invalid GeeLark pagination. Page size must be between 1 and 100." };
    }
    return this.post("/open/v1/phone/list", { page, pageSize });
  }

  async startPhones(ids: string[]): Promise<GeeLarkResult<unknown>> {
    const valid = this.validateIds(ids, 200);
    if (!valid.ok) return valid;
    return this.post("/open/v1/phone/start", { ids: valid.ids });
  }

  async stopPhones(ids: string[]): Promise<GeeLarkResult<unknown>> {
    const valid = this.validateIds(ids, 200);
    if (!valid.ok) return valid;
    return this.post("/open/v1/phone/stop", { ids: valid.ids });
  }

  async queryPhones(ids: string[]): Promise<GeeLarkResult<unknown>> {
    const valid = this.validateIds(ids, 100);
    if (!valid.ok) return valid;
    return this.post("/open/v1/phone/status", { ids: valid.ids });
  }

  private validateIds(ids: string[], max: number): { ok: true; ids: string[] } | { ok: false; error: string } {
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > max ||
      !ids.every((id) => typeof id === "string" && /^[A-Za-z0-9_-]{4,128}$/.test(id))) {
      return { ok: false, error: `Select between 1 and ${max} valid GeeLark phone IDs.` };
    }
    return { ok: true, ids: [...new Set(ids)] };
  }
}
