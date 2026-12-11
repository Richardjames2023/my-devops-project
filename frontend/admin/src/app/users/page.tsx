"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Search, Users, ShieldCheck, LoaderCircle, Pencil, UserRound, X, Check } from "lucide-react";
import { useStaffSession } from "@/lib/staff-session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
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
type AvailableRole = {
  id: string;
  name: string;
  description?: string | null;
  permissions: Array<{ permission: { name: string } }>;
};
type ApiPayload<T> = T & { message?: string };

const API = "/api/v1/staff";
const roleLabel = (name: string) => name.replace(/_/g, " ").toLowerCase().replace(/\\b\\w/g, (letter) => letter.toUpperCase());
const dateLabel = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));

export default function UsersPage() {
  const { request, staff: currentStaff } = useStaffSession();
  const canManageStaff = currentStaff?.permissions?.includes("staff.manage") === true;
  const [accounts, setAccounts] = useState<StaffAccount[]>([]);
  const [roles, setRoles] = useState<AvailableRole[]>([]);
  const [search, setSearch] = useState("");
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
  useEffect(() => { void loadRoles(); }, [loadRoles]);

  const filteredAccounts = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return accounts;
    return accounts.filter((account) =>
      [account.firstName, account.lastName, account.email, ...account.roles.map(({ role }) => role.name)]
        .join(" ").toLowerCase().includes(term),
    );
  }, [accounts, search]);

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

  const activeCount = accounts.filter((account) => account.status === "ACTIVE").length;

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
        <Button variant="outline" onClick={() => void loadAccounts()} disabled={loading}>
          {loading ? <LoaderCircle className="size-4 animate-spin" /> : <Users className="size-4" />} Refresh
        </Button>
      </div>

      {error && <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><span>{error}</span><button type="button" aria-label="Dismiss error" onClick={() => setError("")}><X className="size-4" /></button></div>}
      {success && <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"><span className="flex items-center gap-2"><Check className="size-4" />{success}</span><button type="button" aria-label="Dismiss success" onClick={() => setSuccess("")}><X className="size-4" /></button></div>}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Total staff</p><p className="mt-1 text-2xl font-semibold tabular-nums">{accounts.length}</p></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Active</p><p className="mt-1 text-2xl font-semibold tabular-nums">{activeCount}</p></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Other statuses</p><p className="mt-1 text-2xl font-semibold tabular-nums">{accounts.length - activeCount}</p></div>
      </div>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="font-semibold">Team members</h2><p className="mt-1 text-xs text-muted-foreground">Staff accounts created through the invitation process.</p></div>
          <div className="relative w-full sm:max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Search staff, email or role…" aria-label="Search staff" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
        </div>
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Loading staff accounts…</div>
        ) : filteredAccounts.length === 0 ? (
          <div className="p-12 text-center"><UserRound className="mx-auto size-8 text-muted-foreground" /><p className="mt-3 font-medium">No staff accounts found</p><p className="mt-1 text-sm text-muted-foreground">{search ? "Try a different search." : "Accepted staff invitations will appear here."}</p></div>
        ) : (
          <div className="divide-y">
            {filteredAccounts.map((account) => (
              <div key={account.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">{(account.firstName?.[0] || account.email[0]).toUpperCase()}{(account.lastName?.[0] || "").toUpperCase()}</div>
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium">{[account.firstName, account.lastName].filter(Boolean).join(" ") || "Staff member"}</p>
                    <p className="break-all text-sm text-muted-foreground">{account.email}</p>
                    <div className="flex flex-wrap gap-1.5">{account.roles.map(({ role }) => <Badge key={role.id} variant="secondary">{roleLabel(role.name)}</Badge>)}</div>
                    <p className="text-xs text-muted-foreground">Joined {dateLabel(account.createdAt)}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant={account.status === "ACTIVE" ? "default" : "outline"}>{roleLabel(account.status)}</Badge>
                  {canManageStaff && <Button size="sm" variant="outline" onClick={() => openRoleEditor(account)}><Pencil className="size-3.5" />Edit access</Button>}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="border-t px-4 py-3 text-xs text-muted-foreground">Showing {filteredAccounts.length} of {accounts.length} staff accounts</div>
      </section>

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
                  <div className="mt-2"><Badge variant={selectedStaff.status === "ACTIVE" ? "default" : "outline"}>{roleLabel(selectedStaff.status)}</Badge></div>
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
