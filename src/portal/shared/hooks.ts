import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiFailure } from "../api";
export function useResource<T>(path: string | null, token?: string) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(!!path),
    [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((r) => r + 1), []);
  useEffect(() => {
    setData(null);
    setError("");
    if (!path) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    api<T>(path, { token, signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [path, token, revision]);
  return { data, error, loading, refresh };
}
export function useAction() {
  const lock = useRef(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [retryUntil, setRetryUntil] = useState(0), [retryAfter, setRetryAfter] = useState(0);
  useEffect(() => {
    const update = () => setRetryAfter(Math.max(0, Math.ceil((retryUntil - Date.now()) / 1000)));
    update();
    if (!retryUntil) return;
    const interval = window.setInterval(() => {
      update();
      if (Date.now() >= retryUntil) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [retryUntil]);
  const run = async (task: () => Promise<void>, success = "") => {
    if (lock.current || Date.now() < retryUntil) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
      setNotice(success);
    } catch (e) {
      if (e instanceof ApiFailure && e.retryAfter) setRetryUntil(Date.now() + e.retryAfter * 1000);
      setError(
        (e as Error).message,
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { busy, error: error && retryAfter ? `${error} (${retryAfter}s)` : error, retryAfter, notice, run, setError, setNotice };
}
