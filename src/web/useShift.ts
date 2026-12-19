import { useEffect, useRef, useState } from "react";
import type { ShiftView } from "../api/handler.js";
import type { Command } from "../domain/commands.js";

export type Role = "A" | "B" | "desk";
type Submission = Command & { role: Role };
interface ResponseBody {
  shift?: ShiftView;
  now: number;
  error?: string;
  replay?: boolean;
  requestId?: string;
}

const query = new URLSearchParams(location.search);
const requestedRole = query.get("role");
const initialRole = requestedRole === "desk" || requestedRole === "B" ? requestedRole : "A";

export function shiftLink(id: string, role: Role) {
  return "/?shift=" + encodeURIComponent(id) + "&role=" + role;
}

function pendingKey(id: string) {
  return "pending:" + id;
}

export type CommandTrace = { id: string; outcome: string; version: number };

export function useShift(onTrace: (trace: CommandTrace | undefined) => void) {
  const [role, setRole] = useState<Role>(initialRole);
  const [shift, setShift] = useState<ShiftView>();
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [attemptedSite, setAttemptedSite] = useState<string>();
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now);
  const [pending, setPending] = useState<Submission | null>(() =>
    JSON.parse(sessionStorage.getItem(pendingKey(query.get("shift") ?? "")) ?? "null"),
  );
  const offset = useRef(0);
  const running = useRef(false);

  async function send(id: string | null, command?: Submission) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setOffline(false);
    setError("");
    const path = id ? "/api/shifts/" + encodeURIComponent(id) : "/api/shifts";
    try {
      if (id && command) {
        setPending(command);
        sessionStorage.setItem(pendingKey(id), JSON.stringify(command));
      }
      const response = await fetch(path + (command ? "/commands" : ""), {
        method: command || !id ? "POST" : "GET",
        headers: { "Content-Type": "application/json" },
        ...(command ? { body: JSON.stringify(command) } : {}),
        signal: AbortSignal.timeout(command ? 30_000 : 125_000),
      });
      if (response.status >= 500) throw new Error("Service unavailable");
      const result: ResponseBody = await response.json();
      if (!result.shift && !result.error) throw new Error("Invalid response");
      if (id && (command || response.status === 404)) {
        sessionStorage.removeItem(pendingKey(id));
        setPending(null);
      }
      if (result.shift) {
        if (!id) onTrace(undefined);
        if (result.requestId) {
          onTrace({
            id: result.requestId,
            outcome: result.error ?? (result.replay ? "replay" : "accepted"),
            version: result.shift.version,
          });
        }
        if (command?.action === "hold") {
          setAttemptedSite(result.shift.shelters.find((site) => site.id === command.shelterId)?.name);
        }
        setShift(result.shift);
        offset.current = result.now - Date.now();
        setNow(result.now);
        if (!id) history.replaceState(null, "", shiftLink(result.shift.id, role) + location.hash);
      }
      setError(result.error ?? (result.replay ? "replayed" : ""));
    } catch {
      setOffline(true);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    void send(query.get("shift"));
    const timer = setInterval(() => setNow(Date.now() + offset.current), 1000);
    return () => clearInterval(timer);
  }, []);

  function select(next: Role) {
    if (!shift) return;
    history.replaceState(null, "", shiftLink(shift.id, next));
    setRole(next);
    void send(shift.id);
  }

  return {
    role,
    shift,
    now,
    busy,
    error,
    offline,
    pending,
    select,
    attemptedSite,
    clearNotice: () => setError(""),
    refresh: () => send(shift?.id ?? query.get("shift"), pending ?? undefined),
    start: () => send(null),
    submit: (cmd: Command) => shift && send(shift.id, { ...cmd, role }),
  };
}
