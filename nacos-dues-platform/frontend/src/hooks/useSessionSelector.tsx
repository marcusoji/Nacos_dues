import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";

interface AcademicSession {
  id: string;
  name: string;
  isCurrent: boolean;
}

/**
 * Shared across every admin analytics page: loads all sessions, defaults
 * the selection to whichever is marked current, and renders a small native
 * <select> the caller can drop into its header. Centralizing this avoids
 * six copies of the same "which session am I looking at" state.
 */
export function useSessionSelector() {
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);

  const { data: sessions } = useQuery({
    queryKey: ["sessions"],
    queryFn: async () => (await api.get<{ sessions: AcademicSession[] }>("/dues/sessions")).data.sessions,
  });

  useEffect(() => {
    if (!sessionId && sessions && sessions.length > 0) {
      setSessionId(sessions.find((s) => s.isCurrent)?.id ?? sessions[0].id);
    }
  }, [sessions, sessionId]);

  function SessionSelector() {
    if (!sessions || sessions.length === 0) return null;
    return (
      <select
        value={sessionId ?? ""}
        onChange={(e) => setSessionId(e.target.value)}
        className="text-sm rounded-lg border border-ink-200 px-3 py-2 bg-white text-ink-700 focus:outline-none focus:ring-2 focus:ring-accent-100 focus:border-accent-500"
      >
        {sessions.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name} {s.isCurrent ? "(current)" : ""}
          </option>
        ))}
      </select>
    );
  }

  return { sessionId, sessions, SessionSelector };
}
