"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Search, Users, ShieldCheck, LoaderCircle, Pencil, UserRound, X, Check, UserPlus, RefreshCw, UserCheck, UserX, Clock3, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useStaffSession } from "@/lib/staff-session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter,
  SheetHeader, SheetTitle,
} from "@/components/ui/sheet";

type StaffRole = { id: string; name: string };
type StaffAccount = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: "ACTIVE" | "SUSPENDED" | "DEACTIVATED" | "PENDING_SETUP" | string;
  createdAt: string;
  updatedAt: string;
  roles: Array<{ role: StaffRole }>;
};
type StaffInvitation = { id: string; email: string; status: string; };
type StaffFilter = "ALL" | "ACTIVE" | "SUSPENDED" | "DEACTIVATED" | "PENDING_SETUP";
type MetricPeriod = "7 days" | "30 days" | "12 months" | "All time";
type AvailableRole = {
  id: string;
  name: string;
  description?: string | null;
  permissions: Array<{ permission: { name: string } }>;
};
type ApiPayload<T> = T & { message?: string };

const API = "/api/v1/staff";
const roleLabel = (name: string) => name.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
const dateLabel = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));

export default function UsersPage() {
  const { request, staff: currentStaff } = useStaffSession();
  const canManageStaff = currentStaff?.permissions?.includes("staff.manage") === true;
  const [accounts, setAccounts] = useState<StaffAccount[]>([]);
  const [roles, setRoles] = useState<AvailableRole[]>([]);
  const [invitations, setInvitations] = useState<StaffInvitation[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRoleIds, setInviteRoleIds] = useState<string[]>([]);
  const [inviteSaving, setInviteSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StaffFilter>("ALL");
  const [metricPeriod, setMetricPeriod] = useState<MetricPeriod>("7 days");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [selectedStaff, setSelectedStaff] = useState<StaffAccount | null>(null);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await request(`${API}/accounts`);
      const payload = await response.json().catch(() => ({})) as ApiPayload<{ staff?: StaffAccount[] }>;
      if (!response.ok) throw new Error(payload.message || "Unable to load staff accounts.");
      setAccounts(payload.staff ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load staff accounts.");
    } finally {
      setLoading(false);
    }
  }, [request]);

  const loadInvitations = useCallback(async () => {
    try {
      const response = await request(API + "/invitations");
      const payload = await response.json().catch(() => ({})) as ApiPayload<{ invitations?: StaffInvitation[] }>;
      if (!response.ok) throw new Error(payload.message || "Unable to load invitations.");
      setInvitations(payload.invitations ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to load invitations."); }
  }, [request]);

  const loadRoles = useCallback(async () => {
    if (!canManageStaff) return;
    try {
      const response = await request(`${API}/roles`);
      const payload = await response.json().catch(() => ({})) as ApiPayload<{ roles?: AvailableRole[] }>;
      if (!response.ok) throw new Error(payload.message || "Unable to load available roles.");
      setRoles(payload.roles ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load available roles.");
    }
  }, [canManageStaff, request]);

  useEffect(() => { void loadAccounts(); }, [loadAccounts]);
  useEffect(() => { void loadInvitations(); }, [loadInvitations]);
  useEffect(() => { void loadRoles(); }, [loadRoles]);

  const filteredAccounts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return accounts.filter((account) => {
      const matchesStatus = statusFilter === "ALL" || account.status === statusFilter;
      const matchesSearch = !term || [account.firstName, account.lastName, account.email, ...account.roles.map(({ role }) => role.name)]
        .join(" ").toLowerCase().includes(term);
      return matchesStatus && matchesSearch;
    });
  }, [accounts, search, statusFilter]);

  const permissionNames = useMemo(() => {
    const selected = roles.filter((role) => selectedRoleIds.includes(role.id));
    return Array.from(new Set(selected.flatMap((role) =>
      role.permissions.map(({ permission }) => permission.name),
    ))).sort();
  }, [roles, selectedRoleIds]);

  function openRoleEditor(account: StaffAccount) {
    setSelectedStaff(account);
    setSelectedRoleIds(account.roles.map(({ role }) => role.id));
    setError("");
    setSuccess("");
    setDrawerOpen(true);
  }

  function toggleRole(roleId: string, checked: boolean) {
    setSelectedRoleIds((current) => checked
      ? [...current, roleId]
      : current.filter((id) => id !== roleId));
  }

  async function saveRoles() {
    if (!selectedStaff || selectedRoleIds.length === 0) {
      setError("A staff member must have at least one role.");
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await request(`${API}/accounts/${selectedStaff.id}/roles`, {
        method: "PATCH",
        body: JSON.stringify({ roleIds: selectedRoleIds }),
      });
      const payload = await response.json().catch(() => ({})) as ApiPayload<{ staff?: StaffAccount }>;
      if (!response.ok) throw new Error(payload.message || "Unable to update staff roles.");
      if (payload.staff) {
        setAccounts((current) => current.map((account) => account.id === payload.staff!.id ? payload.staff! : account));
      } else {
        await loadAccounts();
      }
      setSuccess(`Access updated for ${selectedStaff.email}.`);
      setDrawerOpen(false);
      setSelectedStaff(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update staff roles.");
    } finally {
      setSaving(false);
    }
  }

  const periodStart = metricPeriod === "All time" ? null : new Date();
  if (periodStart) periodStart.setDate(periodStart.getDate() - (metricPeriod === "7 days" ? 7 : metricPeriod === "30 days" ? 30 : 365));
  const inSelectedPeriod = (date: string) => !periodStart || new Date(date) >= periodStart;
  const periodAccounts = accounts.filter((account) => inSelectedPeriod(account.createdAt));
  const periodInvitations = invitations.filter((invitation) => inSelectedPeriod(invitation.createdAt));
  const activeCount = periodAccounts.filter((account) => account.status === "ACTIVE").length;
  const suspendedCount = periodAccounts.filter((account) => account.status === "SUSPENDED").length;
  const deactivatedCount = periodAccounts.filter((account) => account.status === "DEACTIVATED").length;
  const pendingSetupCount = periodAccounts.filter((account) => account.status === "PENDING_SETUP").length;
  const pendingInvitationCount = periodInvitations.filter((invitation) => invitation.status === "PENDING").length;
  const periodLabel = metricPeriod === "All time" ? "all time" : "created in last " + metricPeriod;
  const staffMetricCards = [
    { key: "ALL" as const, label: "Total staff", value: periodAccounts.length, detail: "staff accounts " + periodLabel, note: "Directory overview", icon: <Users size={17} />, tone: "neutral" },
    { key: "ACTIVE" as const, label: "Active staff", value: activeCount, detail: "active accounts " + periodLabel, note: "Active access", icon: <UserCheck size={17} />, tone: "positive" },
    { key: "SUSPENDED" as const, label: "Suspended staff", value: suspendedCount, detail: "suspended accounts " + periodLabel, note: suspendedCount > 0 ? "Needs review" : "None in period", icon: <UserX size={17} />, tone: suspendedCount > 0 ? "warning" : "neutral" },
    { key: "INVITATIONS" as const, label: "Pending invitations", value: pendingInvitationCount, detail: "pending invitations " + periodLabel, note: pendingInvitationCount > 0 ? "Awaiting action" : "All caught up", icon: <Clock3 size={17} />, tone: pendingInvitationCount > 0 ? "warning" : "positive" },
  ];

  async function createInvitation() {
    if (!inviteEmail.trim() || inviteRoleIds.length === 0) { setError("Enter an email address and select at least one role."); return; }
    setInviteSaving(true); setError(""); setSuccess("");
    try {
      const response = await request(API + "/invitations", { method: "POST", body: JSON.stringify({ email: inviteEmail.trim(), roleIds: inviteRoleIds }) });
      const payload = await response.json().catch(() => ({})) as ApiPayload<{ invitation?: StaffInvitation }>;
      if (!response.ok) throw new Error(payload.message || "Unable to send staff invitation.");
      setSuccess("Invitation queued for " + inviteEmail.trim() + ".");
      setInviteEmail(""); setInviteRoleIds([]); setInviteOpen(false);
      await loadInvitations();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to send staff invitation."); }
    finally { setInviteSaving(false); }
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 pb-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <ShieldCheck className="size-4" /> Settings <span>/</span> Users and roles
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Staff directory</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage staff accounts, roles and access to ClickClickBuy operations.</p>
        </div>
        <div className="flex items-center gap-2">
          {canManageStaff && <Button onClick={() => { setInviteRoleIds([]); setInviteEmail(""); setInviteOpen(true); }}><UserPlus className="size-4" />Invite staff</Button>}
          <Button variant="outline" onClick={() => { void loadAccounts(); void loadInvitations(); }} disabled={loading}>
            {loading ? <LoaderCircle className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Refresh
          </Button>
        </div>
      </div>

      {error && <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><span>{error}</span><button type="button" aria-label="Dismiss error" onClick={() => setError("")}><X className="size-4" /></button></div>}
      {success && <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"><span className="flex items-center gap-2"><Check className="size-4" />{success}</span><button type="button" aria-label="Dismiss success" onClick={() => setSuccess("")}><X className="size-4" /></button></div>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {staffMetricCards.map((metric) => {
          const tone = metric.tone === "positive" ? "bg-emerald-500/10 text-emerald-600" : metric.tone === "warning" ? "bg-amber-500/10 text-amber-600" : "bg-muted/70 text-muted-foreground";
          return <article key={metric.key} className="group min-w-0 rounded-2xl bg-card p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-5">
            <div className="flex items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted/70 text-muted-foreground">{metric.icon}</span><span className="truncate text-xs font-semibold tracking-wide text-muted-foreground">{metric.label}</span></div>
              <DropdownMenu><DropdownMenuTrigger asChild><button type="button" aria-label={"Change " + metric.label + " time range"} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><MoreHorizontal size={18}/></button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-44 rounded-xl border-0 p-1.5 shadow-xl"><DropdownMenuLabel className="px-2 py-2 text-[11px] text-muted-foreground">Compare period</DropdownMenuLabel>{(["7 days", "30 days", "12 months", "All time"] as const).map((option) => <DropdownMenuItem key={option} onSelect={() => setMetricPeriod(option)} className="cursor-pointer rounded-lg text-xs">{metricPeriod === option ? "✓ " : ""}{option === "7 days" ? "Last 7 days" : option === "30 days" ? "Last 30 days" : option === "12 months" ? "Last 12 months" : "All time"}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>
            </div>
            <div className="mt-4 flex items-end justify-between gap-2"><p className="text-3xl font-bold tracking-tight tabular-nums">{metric.value.toLocaleString()}</p><span className={`mb-1 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold ${tone}`}>{metric.note}</span></div>
            <p className="mt-2 text-[11px] text-muted-foreground">{metric.detail} · {metricPeriod === "7 days" ? "Last 7 days" : metricPeriod === "30 days" ? "Last 30 days" : metricPeriod === "12 months" ? "Last 12 months" : "All time"}</p>
          </article>;
        })}
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="font-semibold">Team members</h2><p className="mt-1 text-xs text-muted-foreground">Staff accounts created through the invitation process.</p></div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end">
            <div className="relative w-full sm:w-80"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Search staff, email or role…" aria-label="Search staff" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
            <div className="flex flex-wrap items-center gap-1.5" aria-label="Filter staff by account status">
              {(["ALL", "ACTIVE", "SUSPENDED", "DEACTIVATED", "PENDING_SETUP"] as const).map((status) => {
                const count = status === "ALL" ? accounts.length : accounts.filter((account) => account.status === status).length;
                return <button key={status} type="button" aria-pressed={statusFilter === status} onClick={() => setStatusFilter(status)} className={`rounded-full px-3 py-1.5 text-[11px] font-medium transition-colors ${statusFilter === status ? "bg-foreground text-background" : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"}`}>{status === "ALL" ? "All staff" : roleLabel(status)} <span className="ml-1 tabular-nums opacity-70">{count}</span></button>;
              })}
            </div>
          </div>
        </div>
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Loading staff accounts…</div>
        ) : filteredAccounts.length === 0 ? (
          <div className="p-12 text-center"><UserRound className="mx-auto size-8 text-muted-foreground" /><p className="mt-3 font-medium">No staff accounts found</p><p className="mt-1 text-sm text-muted-foreground">{search || statusFilter !== "ALL" ? "Try a different search or account status filter." : "Accepted staff invitations will appear here."}</p></div>
        ) : (
          <div className="divide-y">
            {filteredAccounts.map((account) => (
              <div key={account.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">{(account.firstName?.[0] || account.email[0]).toUpperCase()}{(account.lastName?.[0] || "").toUpperCase()}</div>
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium">{[account.firstName, account.lastName].filter(Boolean).join(" ") || "Staff member"}</p>
                    <p className="break-all text-sm text-muted-foreground">{account.email}</p>
                    <div className="flex flex-wrap items-center gap-2"><div className="flex flex-wrap gap-1.5">{account.roles.map(({ role }) => <Badge key={role.id} variant="secondary">{roleLabel(role.name)}</Badge>)}</div><span className="text-xs text-muted-foreground">· Joined {dateLabel(account.createdAt)}</span></div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant="outline" className={account.status === "ACTIVE" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : account.status === "SUSPENDED" ? "border-amber-500/30 bg-amber-500/10 text-amber-400" : "border-muted-foreground/30 bg-muted text-muted-foreground"}>{roleLabel(account.status)}</Badge>
                  {canManageStaff && <Button size="sm" variant="outline" onClick={() => openRoleEditor(account)}><Pencil className="size-3.5" />Edit access</Button>}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="border-t px-4 py-3 text-xs text-muted-foreground">Showing {filteredAccounts.length} of {accounts.length} staff accounts{statusFilter !== "ALL" ? ` · ${roleLabel(statusFilter)} filter` : ""}{deactivatedCount + pendingSetupCount > 0 ? ` · ${deactivatedCount} deactivated · ${pendingSetupCount} pending setup` : ""}</div>
      </section>

      <Sheet open={inviteOpen} onOpenChange={setInviteOpen}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-lg">
          <SheetHeader className="border-b px-6 py-5 pr-14">
            <SheetTitle>Invite a team member</SheetTitle>
            <SheetDescription>Send a secure invitation email and choose the access they will receive.</SheetDescription>
          </SheetHeader>
          <div className="space-y-5 p-6">
            <div className="space-y-2">
              <label htmlFor="staff-invite-email" className="text-sm font-medium">Work email</label>
              <Input id="staff-invite-email" type="email" autoComplete="email" placeholder="name@company.com" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} />
            </div>
            <div className="space-y-2">
              <div><h3 className="text-sm font-semibold">Assign roles</h3><p className="text-xs text-muted-foreground">Choose the responsibilities for this team member.</p></div>
              <div className="max-h-[48vh] space-y-1 overflow-y-auto rounded-lg border p-2">
                {roles.map((role) => <label key={role.id} className="flex cursor-pointer items-start gap-3 rounded-md p-3 hover:bg-muted/60">
                  <Checkbox checked={inviteRoleIds.includes(role.id)} onCheckedChange={(checked) => setInviteRoleIds((current) => checked ? [...current, role.id] : current.filter((id) => id !== role.id))} />
                  <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{roleLabel(role.name)}</span>{role.description && <span className="mt-0.5 block text-xs text-muted-foreground">{role.description}</span>}</span>
                </label>)}
                {roles.length === 0 && <p className="p-3 text-sm text-muted-foreground">No roles are available for your account to delegate.</p>}
              </div>
              {inviteRoleIds.length === 0 && <p className="text-xs text-muted-foreground">Select at least one role to continue.</p>}
            </div>
          </div>
          <SheetFooter className="sticky bottom-0 mt-auto flex-row justify-end border-t bg-background px-6 py-4">
            <SheetClose asChild><Button type="button" variant="outline" disabled={inviteSaving}>Cancel</Button></SheetClose>
            <Button type="button" onClick={() => void createInvitation()} disabled={inviteSaving || !inviteEmail.trim() || inviteRoleIds.length === 0 || !canManageStaff}>
              {inviteSaving ? <><LoaderCircle className="size-4 animate-spin" />Sending…</> : "Send invitation"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-xl">
          <SheetHeader className="border-b px-6 py-5 pr-14">
            <SheetTitle>Edit staff access</SheetTitle>
            <SheetDescription>Update the roles assigned to this staff account. Changes take effect on their next authenticated request.</SheetDescription>
          </SheetHeader>
          {selectedStaff && (
            <>
              <div className="space-y-5 p-6">
                <div className="rounded-lg bg-muted/60 p-4">
                  <p className="font-medium">{[selectedStaff.firstName, selectedStaff.lastName].filter(Boolean).join(" ") || "Staff member"}</p>
                  <p className="mt-1 break-all text-sm text-muted-foreground">{selectedStaff.email}</p>
                  <div className="mt-2"><Badge variant="outline" className={selectedStaff.status === "ACTIVE" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : selectedStaff.status === "SUSPENDED" ? "border-amber-500/30 bg-amber-500/10 text-amber-400" : "border-muted-foreground/30 bg-muted text-muted-foreground"}>{roleLabel(selectedStaff.status)}</Badge></div>
                </div>
                <div className="space-y-2">
                  <div><h3 className="text-sm font-semibold">Assigned roles</h3><p className="text-xs text-muted-foreground">Select the responsibilities this staff member should have.</p></div>
                  {roles.length === 0 ? (
                    <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">No additional roles are available for your account to delegate.</p>
                  ) : (
                    <div className="max-h-[42vh] space-y-1 overflow-y-auto rounded-lg border p-2">
                      {roles.map((role) => (
                        <label key={role.id} className="flex cursor-pointer items-start gap-3 rounded-md p-3 hover:bg-muted/60">
                          <Checkbox checked={selectedRoleIds.includes(role.id)} onCheckedChange={(checked) => toggleRole(role.id, checked === true)} />
                          <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{roleLabel(role.name)}</span>{role.description && <span className="mt-0.5 block text-xs text-muted-foreground">{role.description}</span>}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {selectedRoleIds.length === 0 && <p className="text-xs text-destructive">At least one role must remain assigned.</p>}
                </div>
                <div className="space-y-2 rounded-lg border p-4">
                  <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Effective permissions</h3><Badge variant="secondary">{permissionNames.length}</Badge></div>
                  {permissionNames.length ? <div className="flex flex-wrap gap-1.5">{permissionNames.map((permission) => <Badge key={permission} variant="outline">{permission}</Badge>)}</div> : <p className="text-xs text-muted-foreground">Select a role to preview its permissions.</p>}
                </div>
              </div>
              <SheetFooter className="sticky bottom-0 mt-auto flex-row justify-end border-t bg-background px-6 py-4">
                <SheetClose asChild><Button type="button" variant="outline" disabled={saving}>Cancel</Button></SheetClose>
                <Button type="button" onClick={() => void saveRoles()} disabled={saving || selectedRoleIds.length === 0 || !canManageStaff}>
                  {saving ? <><LoaderCircle className="size-4 animate-spin" />Saving…</> : "Save changes"}
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
