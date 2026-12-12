"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { z } from "zod";
import {
  AlertCircle, Check, Clock3, LoaderCircle, MailPlus, RefreshCw,
  ShieldCheck, UserPlus, X, Search, ChevronLeft, ChevronRight, MoreHorizontal,
} from "lucide-react";
import { useStaffSession } from "@/lib/staff-session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const invitationSchema = z.object({
  email: z.string().trim().email("Enter a valid work email address."),
  roleIds: z.array(z.string().uuid()).min(1, "Select at least one staff role."),
  expiresInDays: z.number().int().min(1).max(30),
});

type Role = {
  id: string;
  name: string;
  description?: string | null;
  permissions: Array<{ permission: { name: string } }>;
};
type Invitation = {
  id: string;
  email: string;
  status: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED" | string;
  expiresAt: string;
  acceptedAt?: string | null;
  createdAt: string;
  roles: Array<{ role: { id: string; name: string } }>;
  createdBy?: { firstName?: string | null; lastName?: string | null; email?: string };
};
type ApiPayload<T> = T & { message?: string };
type MetricPeriod = "7 days" | "30 days" | "12 months" | "All time";

const API = "/api/v1/staff";
const dateTime = (value: string) => new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium", timeStyle: "short",
}).format(new Date(value));
const roleLabel = (name: string) => name.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());

export default function StaffInvitationsPage() {
  const { request, staff } = useStaffSession();
  const canManageStaff = staff?.permissions?.includes("staff.manage") === true;
  const [roles, setRoles] = useState<Role[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [email, setEmail] = useState("");
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"PENDING" | "ALL" | "ACCEPTED" | "EXPIRED" | "REVOKED">("PENDING");
  const [page, setPage] = useState(1);
  const [metricPeriod, setMetricPeriod] = useState<MetricPeriod>("7 days");
  const pageSize = 30;

  useEffect(() => {
    if (!success && !error) return;
    const timeout = window.setTimeout(() => {
      setSuccess("");
      setError("");
    }, 6000);
    return () => window.clearTimeout(timeout);
  }, [success, error]);


  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [roleResponse, invitationResponse] = await Promise.all([
        request(`${API}/roles`),
        request(`${API}/invitations`),
      ]);
      const rolePayload = await roleResponse.json().catch(() => ({})) as ApiPayload<{ roles?: Role[] }>;
      const invitationPayload = await invitationResponse.json().catch(() => ({})) as ApiPayload<{ invitations?: Invitation[] }>;
      if (!roleResponse.ok) throw new Error(rolePayload.message || "Unable to load staff roles.");
      if (!invitationResponse.ok) throw new Error(invitationPayload.message || "Unable to load invitations.");
      setRoles(rolePayload.roles ?? []);
      setInvitations(invitationPayload.invitations ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load staff invitations.");
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { void loadData(); }, [loadData]);

  const selectedRoleDetails = useMemo(
    () => roles.filter((role) => selectedRoles.includes(role.id)),
    [roles, selectedRoles],
  );
  const permissionNames = useMemo(
    () => Array.from(new Set(selectedRoleDetails.flatMap((role) =>
      role.permissions.map(({ permission }) => permission.name),
    ))).sort(),
    [selectedRoleDetails],
  );

  function toggleRole(id: string, checked: boolean) {
    setSelectedRoles((current) => checked
      ? [...current, id]
      : current.filter((roleId) => roleId !== id));
    setFieldError("");
  }

  async function createInvitation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuccess("");
    setError("");
    const parsed = invitationSchema.safeParse({ email, roleIds: selectedRoles, expiresInDays });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? "Check the invitation details.");
      return;
    }
    setSending(true);
    try {
      const response = await request(`${API}/invitations`, {
        method: "POST",
        body: JSON.stringify(parsed.data),
      });
      const payload = await response.json().catch(() => ({})) as ApiPayload<{ invitation?: Invitation }>;
      if (!response.ok) throw new Error(payload.message || "Unable to send the invitation.");
      setEmail("");
      setSelectedRoles([]);
      setExpiresInDays(7);
      setFieldError("");
      setSuccess(`Invitation created for ${parsed.data.email}. The invitation email has been queued for delivery.`);
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to send the invitation.");
    } finally {
      setSending(false);
    }
  }

  async function invitationAction(invitation: Invitation, action: "resend" | "revoke") {
    setBusyId(invitation.id);
    setError("");
    setSuccess("");
    try {
      const response = await request(
        action === "resend"
          ? `${API}/invitations/${invitation.id}/resend`
          : `${API}/invitations/${invitation.id}`,
        { method: action === "resend" ? "POST" : "DELETE" },
      );
      const payload = await response.json().catch(() => ({})) as ApiPayload<{ invitation?: Invitation }>;
      if (!response.ok) throw new Error(payload.message || `Unable to ${action} invitation.`);
      setSuccess(action === "resend"
        ? `A new invitation email has been queued for ${invitation.email}.`
        : `The invitation for ${invitation.email} has been revoked.`);
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Unable to ${action} invitation.`);
    } finally {
      setBusyId(null);
    }
  }

  const periodStart = metricPeriod === "All time" ? null : new Date();
  if (periodStart) periodStart.setDate(periodStart.getDate() - (metricPeriod === "7 days" ? 7 : metricPeriod === "30 days" ? 30 : 365));
  const periodInvitations = invitations.filter((item) => !periodStart || new Date(item.createdAt) >= periodStart);
  const pendingCount = periodInvitations.filter((item) => item.status === "PENDING").length;
  const acceptedCount = periodInvitations.filter((item) => item.status === "ACCEPTED").length;
  const closedCount = periodInvitations.filter((item) => item.status === "EXPIRED" || item.status === "REVOKED").length;
  const periodLabel = metricPeriod === "All time" ? "all time" : "created in last " + metricPeriod;
  const filteredInvitations = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return invitations.filter((item) =>
      (statusFilter === "ALL" || item.status === statusFilter) &&
      (!normalizedSearch || item.email.toLowerCase().includes(normalizedSearch)),
    );
  }, [invitations, search, statusFilter]);
  const pageCount = Math.max(1, Math.ceil(filteredInvitations.length / pageSize));
  const visibleInvitations = filteredInvitations.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(1); }, [search, statusFilter]);


  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 pb-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <ShieldCheck className="size-4" /> <Link href="/users" className="transition-colors hover:text-foreground">Settings</Link> <span>/</span> <Link href="/users" className="transition-colors hover:text-foreground">Staff directory</Link> <span>/</span> Staff invitations
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Staff invitations</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Invite team members, assign their access and manage outstanding invitations.
          </p>
        </div>
        <Button variant="outline" onClick={() => void loadData()} disabled={loading}>
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {error && <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><span className="flex items-start gap-2"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</span><button type="button" aria-label="Dismiss error" onClick={() => setError("")}><X className="size-4" /></button></div>}
      {success && <div role="status" className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"><span className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0" />{success}</span><button type="button" aria-label="Dismiss success message" onClick={() => setSuccess("")}><X className="size-4" /></button></div>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {([
          { label: "Total invitations", value: periodInvitations.length, detail: "invitations " + periodLabel, icon: <MailPlus size={17}/>, tone: "neutral" },
          { label: "Pending", value: pendingCount, detail: "awaiting acceptance " + periodLabel, icon: <Clock3 size={17}/>, tone: pendingCount > 0 ? "warning" : "positive" },
          { label: "Accepted", value: acceptedCount, detail: "accepted invitations " + periodLabel, icon: <Check size={17}/>, tone: "positive" },
          { label: "Expired / revoked", value: closedCount, detail: "closed invitations " + periodLabel, icon: <X size={17}/>, tone: closedCount > 0 ? "warning" : "neutral" },
        ]).map((metric) => {
          const tone = metric.tone === "positive" ? "bg-emerald-500/10 text-emerald-600" : metric.tone === "warning" ? "bg-amber-500/10 text-amber-600" : "bg-muted/70 text-muted-foreground";
          return <article key={metric.label} className="group min-w-0 rounded-2xl bg-card p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-5">
            <div className="flex items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted/70 text-muted-foreground">{metric.icon}</span><span className="truncate text-xs font-semibold tracking-wide text-muted-foreground">{metric.label}</span></div>
              <DropdownMenu><DropdownMenuTrigger asChild><button type="button" aria-label={"Change " + metric.label + " time range"} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><MoreHorizontal size={18}/></button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-44 rounded-xl border-0 p-1.5 shadow-xl"><DropdownMenuLabel className="px-2 py-2 text-[11px] text-muted-foreground">Compare period</DropdownMenuLabel>{(["7 days", "30 days", "12 months", "All time"] as const).map((option) => <DropdownMenuItem key={option} onSelect={() => setMetricPeriod(option)} className="cursor-pointer rounded-lg text-xs">{metricPeriod === option ? "✓ " : ""}{option === "7 days" ? "Last 7 days" : option === "30 days" ? "Last 30 days" : option === "12 months" ? "Last 12 months" : "All time"}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>
            </div>
            <div className="mt-4 flex items-end justify-between gap-2"><p className="text-3xl font-bold tracking-tight tabular-nums">{metric.value.toLocaleString()}</p><span className={`mb-1 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold ${tone}`}>{metric.tone === "warning" ? "Needs attention" : metric.tone === "positive" ? "On track" : "Overview"}</span></div>
            <p className="mt-2 text-[11px] text-muted-foreground">{metric.detail} · {metricPeriod === "7 days" ? "Last 7 days" : metricPeriod === "30 days" ? "Last 30 days" : metricPeriod === "12 months" ? "Last 12 months" : "All time"}</p>
          </article>;
        })}
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
        <section className="min-w-0 overflow-hidden rounded-xl bg-card shadow-sm transition-shadow duration-200 hover:shadow-md">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <div>
              <h2 className="font-semibold">Invitation history</h2>
              <p className="mt-1 text-xs text-muted-foreground">Track status and manage invitations already sent.</p>
            </div>
            <Badge variant="secondary">{filteredInvitations.length} {filteredInvitations.length === 1 ? "record" : "records"}</Badge>
          </div>
          <div className="space-y-3 bg-muted/20 p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Search invitations by email" placeholder="Search by email…" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" />
            </div>
            <div className="flex flex-wrap gap-2">
              {(["ALL", "PENDING", "ACCEPTED", "EXPIRED", "REVOKED"] as const).map((status) => (
                <Button key={status} size="sm" variant={statusFilter === status ? "default" : "outline"} className={statusFilter === status ? "border-orange-600 bg-orange-600 text-white hover:bg-orange-700" : ""} onClick={() => setStatusFilter(status)}>
                  {status === "ALL" ? "All history" : status === "PENDING" ? "Pending" : roleLabel(status)}
                </Button>
              ))}
            </div>
          </div>
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Loading invitations…</div>
          ) : filteredInvitations.length === 0 ? (
            <div className="p-10 text-center">
              <MailPlus className="mx-auto size-8 text-muted-foreground" />
              <p className="mt-3 font-medium">No invitations yet</p>
              <p className="mt-1 text-sm text-muted-foreground">Try another search or status filter, or send a new staff invitation.</p>
            </div>
          ) : (
            <div className="space-y-1 p-2">
              {visibleInvitations.map((invitation) => {
                const pending = invitation.status === "PENDING";
                const inviter = [invitation.createdBy?.firstName, invitation.createdBy?.lastName].filter(Boolean).join(" ") || invitation.createdBy?.email || "Administrator";
                return (
                  <div key={invitation.id} className="flex flex-col gap-3 rounded-lg px-3 py-4 transition-colors duration-200 hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2"><p className="break-all text-sm font-medium">{invitation.email}</p><Badge variant="outline" className={invitation.status === "PENDING" ? "border-amber-500/30 bg-amber-500/10 text-amber-400" : invitation.status === "ACCEPTED" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : "border-muted-foreground/30 bg-muted text-muted-foreground"}>{roleLabel(invitation.status)}</Badge></div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {invitation.roles.map(({ role }) => <Badge key={role.id} variant="secondary">{roleLabel(role.name)}</Badge>)}
                      </div>
                      <p className="text-xs text-muted-foreground">Invited by {inviter} · Sent {dateTime(invitation.createdAt)}</p>
                      <p className="flex items-center gap-1 text-xs text-muted-foreground"><Clock3 className="size-3.5" />{pending ? `Expires ${dateTime(invitation.expiresAt)}` : invitation.acceptedAt ? `Accepted ${dateTime(invitation.acceptedAt)}` : `Updated ${dateTime(invitation.expiresAt)}`}</p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {pending && (
                        <>
                          <Button size="sm" variant="outline" disabled={busyId === invitation.id} onClick={() => void invitationAction(invitation, "resend")}>
                            {busyId === invitation.id ? <LoaderCircle className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Resend
                          </Button>
                          <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" disabled={busyId === invitation.id} onClick={() => {
                            if (window.confirm(`Revoke the invitation sent to ${invitation.email}?`)) void invitationAction(invitation, "revoke");
                          }}>
                            <X className="size-3.5" /> Revoke
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {!loading && filteredInvitations.length > 0 && (
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <p className="text-xs text-muted-foreground">
                Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filteredInvitations.length)} of {filteredInvitations.length}
              </p>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft className="size-4" />Previous</Button>
                <span className="text-xs text-muted-foreground">Page {page} of {pageCount}</span>
                <Button size="sm" variant="outline" disabled={page >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Next<ChevronRight className="size-4" /></Button>
              </div>
            </div>
          )}
        </section>

        <aside className="rounded-xl bg-card shadow-sm transition-shadow duration-200 hover:shadow-md">
          <div className="px-5 py-4">
            <div className="flex items-center gap-2">
              <div className="flex size-9 items-center justify-center rounded-lg bg-orange-600 text-white"><UserPlus className="size-5" /></div>
              <div>
                <h2 className="font-semibold">Invite a team member</h2>
                <p className="text-xs text-muted-foreground">Assign access before sending the invitation.</p>
              </div>
            </div>
          </div>
          <form onSubmit={createInvitation} className="space-y-4 p-5" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="staff-invite-email" className="text-sm font-medium">Work email</label>
              <Input id="staff-invite-email" type="email" autoComplete="email" placeholder="name@company.com" value={email} onChange={(event) => { setEmail(event.target.value); setFieldError(""); }} aria-invalid={Boolean(fieldError && fieldError.includes("email"))} />
            </div>

            <div className="space-y-2">
              <div>
                <p className="text-sm font-medium">Staff role</p>
                <p className="text-xs text-muted-foreground">Select one or more roles for this team member.</p>
              </div>
              {!canManageStaff ? (
                <p className="rounded-md bg-muted p-3 text-xs text-muted-foreground">Your account can view invitation history but does not have permission to invite or manage staff.</p>
              ) : roles.length === 0 ? (
                <p className="rounded-md bg-muted p-3 text-xs text-muted-foreground">No delegable staff roles are available to your account.</p>
              ) : (
                <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-2">
                  {roles.map((role) => (
                    <label key={role.id} className="flex cursor-pointer items-start gap-3 rounded-md p-2.5 hover:bg-muted/70">
                      <Checkbox checked={selectedRoles.includes(role.id)} onCheckedChange={(checked) => toggleRole(role.id, checked === true)} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{roleLabel(role.name)}</span>
                        {role.description && <span className="mt-0.5 block text-xs text-muted-foreground">{role.description}</span>}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {selectedRoles.length > 0 && (
              <div className="space-y-2 rounded-lg bg-muted/60 p-3">
                <p className="text-xs font-semibold">Permission summary · {permissionNames.length} permissions</p>
                <div className="flex flex-wrap gap-1.5">
                  {permissionNames.map((permission) => <Badge key={permission} variant="outline">{permission}</Badge>)}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="staff-invite-expiry" className="text-sm font-medium">Invitation expires after</label>
              <select id="staff-invite-expiry" value={expiresInDays} onChange={(event) => setExpiresInDays(Number(event.target.value))} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {[1, 3, 7, 14, 30].map((days) => <option key={days} value={days}>{days} {days === 1 ? "day" : "days"}</option>)}
              </select>
              <p className="text-xs text-muted-foreground">The invitation link becomes invalid after this period.</p>
            </div>

            {fieldError && <p role="alert" className="text-xs font-medium text-destructive">{fieldError}</p>}
            <Button type="submit" className="w-full bg-orange-600 text-white hover:bg-orange-700" disabled={!canManageStaff || sending || roles.length === 0}>
              {sending ? <><LoaderCircle className="size-4 animate-spin" /> Sending invitation…</> : <><MailPlus className="size-4" /> Send invitation</>}
            </Button>
            <p className="text-center text-xs text-muted-foreground">Invited by {staff?.firstName || staff?.email || "your account"}. The staff member will create their own password. Invitation emails are queued for delivery.</p>
          </form>
        </aside>
      </div>
    </div>
  );
}
