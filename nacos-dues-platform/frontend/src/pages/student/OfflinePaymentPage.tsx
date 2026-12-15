import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Clock, Landmark, MessageCircle, Ticket, X, XCircle } from "lucide-react";
import { api, getApiErrorMessage } from "../../lib/api";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Input, Select } from "../../components/ui/Input";
import { Badge } from "../../components/ui/Badge";
import { EmptyState } from "../../components/ui/EmptyState";
import { Skeleton } from "../../components/ui/Skeleton";
import { formatNaira, OfflineContact, OfflineOptions, OfflinePaymentClaim } from "../../types";

const STATUS_STYLE: Record<string, string> = {
  PENDING: "bg-warn-50 text-warn-700 border-warn-100",
  APPROVED: "bg-success-50 text-success-700 border-success-100",
  REJECTED: "bg-danger-50 text-danger-700 border-danger-100",
};

interface TicketResult {
  claim: OfflinePaymentClaim;
  contact: OfflineContact;
}

function ticketReference(claim: OfflinePaymentClaim): string {
  return claim.ticketNumber ?? claim.id.slice(0, 8).toUpperCase();
}

function whatsappHref(contact: OfflineContact, claim: OfflinePaymentClaim, matricNumber: string): string | null {
  if (!contact.whatsapp) return null;
  const text = [
    `Hello ${contact.role},`,
    `I paid ${claim.dues.title} (${claim.dues.session.name}) offline.`,
    `My matric number is ${matricNumber}.`,
    `Ticket: ${ticketReference(claim)}.`,
    "I am sending my evidence of payment.",
  ].join(" ");
  return `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(text)}`;
}

export default function OfflinePaymentPage() {
  const qc = useQueryClient();
  const [sessionId, setSessionId] = useState("");
  const [duesId, setDuesId] = useState("");
  const [notes, setNotes] = useState("");
  const [ticket, setTicket] = useState<TicketResult | null>(null);

  const {
    data: options,
    isLoading: optionsLoading,
    isError: optionsError,
    error: optionsErrorValue,
  } = useQuery({
    queryKey: ["offline-options"],
    queryFn: async () => (await api.get<OfflineOptions>("/offline-payments/options")).data,
  });

  const { data: claims, isLoading: claimsLoading } = useQuery({
    queryKey: ["offline-claims"],
    queryFn: async () => (await api.get<{ claims: OfflinePaymentClaim[] }>("/offline-payments/me")).data.claims,
  });

  useEffect(() => {
    if (!options) return;
    if (options.sessions.some((session) => session.id === sessionId)) return;
    const next =
      options.sessions.find((session) => session.isCurrent && session.dues.some((dues) => dues.claimable)) ??
      options.sessions.find((session) => session.dues.some((dues) => dues.claimable)) ??
      options.sessions[0];
    setSessionId(next?.id ?? "");
    setDuesId(next?.dues.find((dues) => dues.claimable)?.id ?? "");
  }, [options, sessionId]);

  useEffect(() => {
    if (!options) return;
    const session = options.sessions.find((item) => item.id === sessionId);
    if (!session) return;
    const selected = session.dues.find((dues) => dues.id === duesId);
    if (!selected || !selected.claimable) {
      setDuesId(session.dues.find((dues) => dues.claimable)?.id ?? "");
    }
  }, [options, sessionId, duesId]);

  const submit = useMutation({
    mutationFn: async () =>
      (
        await api.post<TicketResult>("/offline-payments", {
          sessionId,
          duesId,
          notes: notes || undefined,
        })
      ).data,
    onSuccess: (result) => {
      setTicket(result);
      setNotes("");
      setDuesId("");
      qc.invalidateQueries({ queryKey: ["offline-options"] });
      qc.invalidateQueries({ queryKey: ["offline-claims"] });
    },
  });

  const selectedSession = options?.sessions.find((session) => session.id === sessionId);
  const selectedDues = selectedSession?.dues.find((dues) => dues.id === duesId);
  const canSubmit = Boolean(options && selectedDues?.claimable && sessionId && duesId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Bank / Transfer Payment</h1>
        <p className="text-sm text-ink-500 mt-1">
          Open a ticket for dues you paid at the bank or by transfer. You will then send your evidence to the treasurer or
          financial secretary on WhatsApp. A finance officer screens it before your receipt is issued.
        </p>
      </div>

      <Card className="bg-accent-50 border-accent-100">
        <div className="flex items-start gap-3">
          <MessageCircle className="h-5 w-5 text-accent-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-ink-800">This page creates a ticket, not a payment</p>
            <p className="text-xs text-ink-600 mt-1">
              Select the session and the exact dues you paid. After submitting, send your bank slip or transfer evidence on
              WhatsApp to the contact shown.
            </p>
          </div>
        </div>
      </Card>

      {optionsError && (
        <Card className="bg-danger-50 border-danger-100">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-danger-600 shrink-0 mt-0.5" />
            <p className="text-sm text-danger-800">{getApiErrorMessage(optionsErrorValue)}</p>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Open a payment ticket</CardTitle>
          <CardDescription>Your matric number identifies the ticket. The amount comes from the dues you select.</CardDescription>
        </CardHeader>

        {optionsLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : !options || options.sessions.length === 0 ? (
          <EmptyState
            icon={<Landmark className="h-6 w-6" />}
            title="No dues available"
            description="There are no active dues for your record yet. Check back after the executive publishes them."
          />
        ) : (
          <>
            <div className="grid sm:grid-cols-2 gap-3">
              <Input label="Matric number" value={options.student.matricNumber} readOnly />
              <Input label="Student name" value={options.student.fullName} readOnly />
              <Select
                label="Session you want the receipt for"
                value={sessionId}
                onChange={(e) => {
                  const nextSessionId = e.target.value;
                  setSessionId(nextSessionId);
                  const nextSession = options.sessions.find((session) => session.id === nextSessionId);
                  setDuesId(nextSession?.dues.find((dues) => dues.claimable)?.id ?? "");
                }}
              >
                {options.sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.name}
                    {session.isCurrent ? " (current)" : ""}
                  </option>
                ))}
              </Select>
              <Select label="Dues you paid offline" value={duesId} onChange={(e) => setDuesId(e.target.value)}>
                <option value="">Select dues</option>
                {selectedSession?.dues.map((dues) => (
                  <option key={dues.id} value={dues.id} disabled={!dues.claimable}>
                    {dues.title} · {formatNaira(dues.amountKobo)}
                    {dues.alreadyPaid ? " · already paid" : dues.pendingClaim ? " · ticket pending" : ""}
                  </option>
                ))}
              </Select>
            </div>

            {selectedDues && (
              <div className="mt-3 rounded-lg border border-ink-100 bg-ink-50 px-4 py-3">
                <p className="text-sm font-medium text-ink-800">
                  {selectedDues.title} · {formatNaira(selectedDues.amountKobo)}
                </p>
                <p className="text-xs text-ink-500 mt-0.5">
                  {selectedSession?.name} · {selectedDues.scopeLabel}
                </p>
                <p className="text-xs text-ink-600 mt-2">{selectedDues.contact.instruction}</p>
              </div>
            )}

            <div className="mt-3">
              <Input
                label="Note for the screening officer (optional)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. paid at the bursary on Monday"
              />
            </div>

            {selectedSession && !selectedSession.dues.some((dues) => dues.claimable) && (
              <p className="text-sm text-warn-700 mt-3">
                Every dues in this session is already paid or has a pending ticket. Choose another session.
              </p>
            )}

            {submit.isError && <p className="text-sm text-danger-600 mt-3">{getApiErrorMessage(submit.error)}</p>}

            <div className="mt-4">
              <Button onClick={() => submit.mutate()} isLoading={submit.isPending} disabled={!canSubmit}>
                <Ticket className="h-4 w-4" /> Create ticket
              </Button>
            </div>
          </>
        )}
      </Card>

      <Card className="!p-0 overflow-hidden">
        <CardHeader className="px-5 pt-5">
          <CardTitle>Your tickets</CardTitle>
          <CardDescription>Every offline-payment ticket you have opened.</CardDescription>
        </CardHeader>
        {claimsLoading ? (
          <div className="p-5 space-y-2">
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : !claims || claims.length === 0 ? (
          <EmptyState icon={<Landmark className="h-6 w-6" />} title="No tickets yet" description="Tickets you open will appear here." />
        ) : (
          <div className="divide-y divide-ink-50">
            {claims.map((claim) => {
              const href = claim.contact ? whatsappHref(claim.contact, claim, options?.student.matricNumber ?? "") : null;
              return (
                <div key={claim.id} className="px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-ink-800">
                      {ticketReference(claim)} <span className="text-ink-400 font-normal">· {claim.dues.title}</span>
                    </p>
                    <p className="text-xs text-ink-500 mt-0.5">
                      {claim.dues.session.name} · {formatNaira(claim.amountKobo)} · opened{" "}
                      {new Date(claim.submittedAt).toLocaleDateString()}
                    </p>
                    {claim.status === "PENDING" && claim.contact && (
                      <p className="text-xs text-ink-600 mt-1.5">
                        {claim.contact.instruction}
                        {href && (
                          <a href={href} target="_blank" rel="noreferrer" className="text-accent-700 font-medium ml-1 hover:underline">
                            Send on WhatsApp
                          </a>
                        )}
                      </p>
                    )}
                    {claim.reviewNotes && <p className="text-xs text-ink-500 mt-1">Reviewer: {claim.reviewNotes}</p>}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <Badge className={STATUS_STYLE[claim.status]}>
                      {claim.status === "PENDING" ? <Clock className="h-3 w-3" /> : claim.status === "APPROVED" ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                      {claim.status}
                    </Badge>
                    {claim.status === "APPROVED" && !claim.transaction?.receipt && (
                      <span className="text-xs text-ink-400">Awaiting receipt</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {ticket && (
        <TicketModal
          result={ticket}
          matricNumber={options?.student.matricNumber ?? ""}
          onClose={() => setTicket(null)}
        />
      )}
    </div>
  );
}

function TicketModal({
  result,
  matricNumber,
  onClose,
}: {
  result: TicketResult;
  matricNumber: string;
  onClose: () => void;
}) {
  const { claim, contact } = result;
  const href = whatsappHref(contact, claim, matricNumber);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/50 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-full bg-success-50 p-2">
              <CheckCircle2 className="h-5 w-5 text-success-600" />
            </div>
            <div>
              <h2 className="font-display text-xl font-semibold text-ink-900">Ticket created</h2>
              <p className="text-sm text-ink-500 mt-1">Keep this ticket number. Quote it when you send your evidence.</p>
            </div>
          </div>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-700" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-ink-100 bg-ink-50 px-4 py-3">
          <p className="text-xs uppercase tracking-wide text-ink-400">Ticket number</p>
          <p className="font-mono text-lg font-semibold text-ink-900">{ticketReference(claim)}</p>
          <p className="text-xs text-ink-500 mt-1">
            {claim.dues.title} · {claim.dues.session.name} · {formatNaira(claim.amountKobo)}
          </p>
        </div>

        <div className="mt-4 rounded-xl border border-accent-100 bg-accent-50 px-4 py-3">
          <div className="flex items-start gap-3">
            <MessageCircle className="h-5 w-5 text-accent-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-ink-800">Send your evidence on WhatsApp</p>
              <p className="text-sm text-ink-600 mt-1">{contact.instruction}</p>
              {contact.name && <p className="text-xs text-ink-500 mt-1">Contact person: {contact.name}</p>}
            </div>
          </div>
          {href ? (
            <a href={href} target="_blank" rel="noreferrer" className="mt-3 inline-block">
              <Button size="sm">
                <MessageCircle className="h-4 w-4" /> Send evidence on WhatsApp
              </Button>
            </a>
          ) : (
            <p className="text-xs text-ink-500 mt-2">
              Ask the {contact.bodyName} secretariat for the {contact.role}'s WhatsApp number if you do not have it.
            </p>
          )}
        </div>

        <p className="text-xs text-ink-500 mt-4">
          Your ticket is pending. After the payment is screened and cleared, your receipt will be issued by an authorised
          administrator.
        </p>

        <div className="mt-5 flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
