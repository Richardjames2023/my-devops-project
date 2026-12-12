# Admin Dashboard, RBAC, and Personalization Roadmap

**Status:** Planning document — read-only assessment and proposed implementation sequence  
**Scope:** The separate ClickClickBuy admin application in `frontend/admin`, plus the backend staff identity and authorization system  
**Implementation status:** The frontend-first dashboard expansion is approved. The current stage is limited to navigation and page-layout work in `frontend/admin`; backend integration, database changes, and RBAC implementation remain deferred until the frontend layouts are reviewed and approved.

## 1. Purpose

This document records the intended direction for the ClickClickBuy admin dashboard and provides a staged roadmap for delivering it safely.

The agreed product direction is:

1. **Custom roles:** administrators can define and maintain staff roles rather than being limited to a fixed set of predefined job roles.
2. **Role permissions plus individual overrides:** a staff member receives permissions through assigned roles, with the ability to grant or deny individual permissions for that staff member.
3. **Personalized dashboard:** navigation and dashboard widgets reflect the staff member's effective permissions and role, while allowing appropriate personal preferences.

The admin dashboard is a separate application. It must not be confused with the customer storefront in `frontend/client` or customer-facing routes that happen to contain the word “admin”.

## 2. Existing architecture and verified starting point

The following is the existing foundation identified in the repository's staff identity implementation and setup documentation. It should be reused rather than replaced.

### 2.1 Separate staff identity

The backend has separate customer and staff identity/session models:

- `StaffAccount` and `StaffRefreshToken` are used for staff identity and sessions.
- Customer identity remains separate.
- A customer and a staff member may use the same email address because the identity systems have independent records and credentials.
- Staff invitation and role assignment records already exist.

Staff authentication routes include:

- `POST /api/v1/staff-auth/login`
- `POST /api/v1/staff-auth/refresh`
- `POST /api/v1/staff-auth/accept-invitation`
- `GET /api/v1/staff-auth/me`

The staff identity setup documentation describes current-permission loading from PostgreSQL on protected requests. This is important: the frontend must not be treated as the security boundary.

### 2.2 Existing role and permission foundation

The Prisma schema already contains:

- `Role`
- `Permission`
- `RolePermission`
- `StaffAccountRole`
- `StaffInvitationRole`

The permission catalogue is seeded in `backend/prisma/seed.ts`. Existing permission areas include staff, users, products, categories, inventory, orders, coupons, promotions, payments, fulfillment, deliveries, returns, refunds, warranty, reports, settings, audit logs, and customer support chat.

Existing seeded role examples include:

- `BUSINESS_OWNER`
- `INVENTORY_MANAGER`
- `ORDER_OPERATOR`
- `SUPPORT_STAFF`
- `DELIVERY_AGENT`
- `DELIVERY_ZONE_MANAGER`

The seed process has additive/upsert behavior. Any future role-management work must be designed so that routine seeding does not unexpectedly erase administrator changes to custom roles or permission assignments.

**Important schema gap:** the inspected schema has role-to-permission assignments, but no individual staff permission grant/deny model was identified. Individual overrides therefore require an explicit design and migration; they must not be assumed to exist already.

### 2.3 Existing staff administration APIs

The staff routes currently document and expose operations for:

- Listing assignable roles.
- Listing staff accounts and invitations.
- Creating, resending, and revoking invitations.
- Updating the roles assigned to a staff account.
- Updating a staff account's status.

The existing staff routes protect these operations with staff permissions such as `staff.read` and `staff.manage`.

**Current capability gap:** no custom-role create, edit, archive/delete, or role-permission management endpoints were identified in the inspected routes. No individual permission override endpoints were identified either.

### 2.4 Separate admin frontend

The admin application lives in `frontend/admin`. The customer storefront lives in `frontend/client`; these are separate applications and must remain distinct.

The inspected admin frontend has an existing overview page, shared navigation components, and feature pages such as products, users, and payments. The current navigation and overview contain static/demo-oriented elements. Permission-aware navigation, personalized widget configuration, and a complete integration with the staff authorization context still need to be assessed and implemented.

This roadmap does not assume that every existing admin screen is already connected to a production backend API.

## 3. Target authorization model

### 3.1 Effective permissions

The proposed effective-permission calculation is:

1. An inactive, suspended, or deactivated staff account receives no operational permissions.
2. Start with the union of permissions granted by the staff member's assigned roles.
3. Apply individual staff permission overrides.
4. An explicit individual **DENY** takes precedence over role grants and individual grants.
5. An explicit individual **GRANT** adds a permission unless the same permission is explicitly denied.
6. If there is no individual override, the role-derived result applies.

The backend must calculate and enforce this result. The frontend may use the effective permission list to shape the experience, but hiding a menu item or blocking a page in the browser is not authorization.

The precise precedence rules, including conflict handling and whether a deny can be overridden, must be confirmed during the design review before implementation.

### 3.2 Individual override data model

A likely model is a staff-permission override record associated with:

- The staff account receiving the override.
- The permission being overridden.
- An effect such as `GRANT` or `DENY`.
- The staff account that made the change.
- Creation and update timestamps.
- An optional reason or change note, if approved.

A uniqueness constraint should prevent multiple conflicting override rows for the same staff-account/permission pair. Changes should be transactional and auditable.

This is a proposed design, not an existing schema declaration. The exact model and migration must be reviewed against the current Prisma schema and database conventions before coding.

### 3.3 Custom role lifecycle

The role-management experience should support, subject to the final policy:

- Creating a role with a unique name and description.
- Assigning permissions from the centrally managed permission catalogue.
- Editing a role's description and permission set.
- Assigning a role to staff through the existing staff-management workflow.
- Archiving or deleting a role only when safe, with checks for staff assignments and pending invitations.
- Showing where a role is currently assigned before changes are confirmed.

A role's permission set should be managed through explicit backend operations and audit records. The frontend must not write role or permission data directly to the database.

### 3.4 Protected roles and owner safeguards

The existing implementation has special safeguards around `BUSINESS_OWNER`, including restrictions on who can delegate it and protection for the last active business owner.

The proposed direction is to retain equivalent safeguards when custom role management is introduced. A review must decide whether `BUSINESS_OWNER` is a protected system role that cannot be renamed, deleted, or stripped of critical permissions, and which operations remain owner-only.

Do not weaken the existing last-owner protections or role-delegation limits as part of this work.

### 3.5 Customer roles must remain separate

The `Role` model is also related to customer role assignments. Any changes to role management, seed behavior, role deletion, or role constraints must account for those existing relations and must not break customer authentication or customer authorization.

## 4. Personalized admin experience

### 4.1 Permission-aware navigation

The sidebar should be generated from a central navigation definition that maps each navigation item to one or more required permissions.

Examples:

- Products and categories: product/category read permissions.
- Inventory and warehouse: inventory and fulfillment permissions.
- Orders: order read/manage permissions.
- Deliveries: delivery permissions.
- Returns, refunds, and warranty: their corresponding read/manage permissions.
- Customers and support: user and chat permissions.
- Staff and roles: staff administration permissions.
- Reports and audit logs: their corresponding read permissions.
- Settings: settings permissions.

These are illustrative mappings. The final mapping must be checked against the actual pages, APIs, and permission catalogue rather than inferred from labels alone.

A user must not see navigation entries for modules they cannot access. Direct URL access must also be guarded, and backend endpoints must independently enforce authorization.

### 4.2 Dashboard widgets

The overview should become a permission-aware dashboard:

- Only show data the staff member is authorized to read.
- Avoid requesting restricted data merely to hide it after the response arrives.
- Select useful default widgets based on the staff member's roles and effective permissions.
- Allow approved personal layout preferences, such as widget visibility and ordering.
- Provide safe empty states when a staff member has no access to a widget's data.
- Keep business-critical alerts visible to the appropriate authorized staff.

Widget visibility is not a substitute for API authorization. Every data endpoint must enforce its own permission checks.

### 4.3 Personal preferences versus authorization

Personal preferences may control presentation (for example, widget order, compact mode, or preferred landing page). They must never grant access to a module or data set.

Authorization changes must take effect even if the browser still has an older navigation or dashboard preference cached.

## 5. Backend and frontend responsibilities

### Backend

The backend remains the source of truth for:

- Staff identity and account status.
- Role definitions and role-permission assignments.
- Individual permission overrides.
- Effective permission calculation.
- Authorization on every protected API operation.
- Role delegation and owner safeguards.
- Audit history for sensitive authorization changes.

The staff “me” response should be reviewed to determine whether it already returns all information the admin client needs, including effective permissions. Extend it only if the existing contract is insufficient.

### Frontend admin

The separate `frontend/admin` application is responsible for:

- Staff login/session integration using the staff-auth API.
- Loading the authenticated staff profile and effective permissions.
- Permission-aware sidebar and route guards.
- Custom role and permission administration screens.
- Staff-level permission override screens.
- Personalized dashboard widgets and preferences.
- Clear access-denied and session-expired states.

The frontend should consume backend contracts; it should not recreate authorization rules as an independent source of truth.

## 6. Proposed implementation roadmap

The phases below are ordered so the complete frontend experience is designed and reviewed before backend integration or authorization implementation. The current approval covers Phase 0 only; later phases require a separate go-ahead.

### Phase 0 — Frontend-first dashboard expansion (current priority)

This phase comes before backend integration and before the RBAC implementation phases below. The admin application is not yet connected to the backend. Build and review the complete frontend experience first, using static presentation data only where a page needs sample content.

**Scope and sequence:**

1. Preserve the existing ClickClickBuy admin dashboard's overall design, layout, typography, spacing, colors, and component language.
2. Expand the sidebar to include all navigation groups and entries from the agreed reference screenshots:
   - Operations: Overview, Scan and receive, Orders and picking, Point of sale.
   - Inventory: Low stock, Locations, Adjust and write off, Transfers, Stock Tick, Movement history, Labels.
   - Purchasing: Purchase orders, Suppliers.
   - Catalogue: Products and stock, Categories, Option groups, Filters, Images.
   - Pricing: Promotions, Bulk prices.
   - Shipping: Shipping readiness, Courier categories, Boxes.
   - Customers: Customers, Cancellations and returns, Wholesale enquiries.
   - Business: Reports, Import CSV, Export CSV, Activity history.
   - Settings: Users and roles, Warehouses, Sample data.
3. Build the navigation links and route structure so every entry has a clear destination. Do not invent backend behavior or connect APIs in this phase.
4. Implement each page layout incrementally from the user's supplied reference for that page. Translate the reference into the existing ClickClickBuy design rather than copying another product's visual design.
5. Use clearly temporary static presentation data only when needed to make a layout reviewable. Keep it separate from real application data and future API integration.
6. Review desktop, collapsed-sidebar, and mobile behavior; verify active navigation states, scrolling, spacing, and visual consistency.
7. Preserve the existing overview dashboard layout. Do not redesign it to accommodate the new modules.

**Explicit exclusions:** no backend API integration, Prisma/schema/database changes, permission enforcement, RBAC implementation, or production data wiring during this phase.

**Exit criteria:** every agreed navigation entry is present and navigable; the sidebar fits the existing design; each requested page layout has been reviewed against its reference; the existing overview layout remains intact; and the user approves the completed frontend before backend integration begins.

### Phase 0 — Complete the read-only audit and agree on design

- Inspect the actual authorization and authentication middleware.
- Trace how effective staff permissions are loaded and checked.
- Review the complete staff controller/service behavior and current tests.
- Inspect the admin frontend's current API client, environment configuration, authentication flow, layout, routes, and data fetching.
- Map every existing admin page to its required backend endpoint and permission.
- Confirm which screens are static/demo-only and which are already integrated.
- Agree on protected-role policy, override precedence, role lifecycle, and audit requirements.

**Exit criteria:** a verified current-state map, agreed permission matrix, API gap list, and approved schema/API design. No application code changes in this phase.

### Phase 1 — Authorization foundation and permission catalogue

- Confirm the permission catalogue and naming conventions.
- Identify missing permissions from real admin actions and backend endpoints.
- Ensure permission checks are applied at the backend service/route boundary.
- Preserve current staff identity separation, role delegation restrictions, and last-owner safeguards.
- Define safe behavior for unknown, removed, or deprecated permissions.
- Review seed behavior so it does not overwrite administrator-managed customizations.

**Exit criteria:** an approved permission catalogue and tested authorization foundation.

### Phase 2 — Custom role management

- Design and implement role create, read, update, and safe archive/delete operations.
- Implement role-permission assignment management.
- Enforce unique role names and protected-role restrictions.
- Prevent unsafe deletion or modification when staff accounts or pending invitations depend on a role.
- Enforce the existing role-delegation policy for role assignment.
- Record role and permission changes in the audit log.
- Add unit and PostgreSQL integration tests.

**Exit criteria:** authorized administrators can manage custom roles without bypassing existing safeguards or corrupting customer role behavior.

### Phase 3 — Individual staff permission overrides

- Add the reviewed Prisma model and migration for per-staff permission overrides.
- Implement read/create/update/remove override APIs.
- Enforce the agreed GRANT/DENY precedence in one backend authorization service.
- Validate that administrators can only grant or deny permissions they are authorized to delegate.
- Audit every override change with actor, target, permission, effect, and timestamp.
- Test role changes, override changes, conflicting inputs, account suspension, and immediate permission revocation.

**Exit criteria:** effective permissions are deterministic, auditable, and enforced by the backend.

### Phase 4 — Staff administration integration

- Extend staff administration screens to show assigned roles and individual overrides.
- Integrate role assignment with the existing invitation and staff-account workflows.
- Display effective permissions clearly, including whether each permission comes from a role or an individual override.
- Provide confirmation and impact information before sensitive changes.
- Preserve invitation security, token handling, delegation rules, and last-owner safeguards.

**Exit criteria:** authorized staff administrators can manage staff access through a single coherent workflow.

### Phase 5 — Admin authentication and permission context

- Connect `frontend/admin` to the existing staff-auth endpoints.
- Load staff profile, account status, roles, and effective permissions.
- Handle refresh, logout, expired sessions, and unauthorized responses consistently.
- Ensure customer tokens cannot authenticate to the staff application.
- Keep secrets and sensitive tokens out of unsafe browser storage, URLs, logs, and analytics.
- Add frontend tests for staff session and permission state.

**Exit criteria:** the admin application uses staff identity and current backend authorization state.

### Phase 6 — Permission-aware navigation and route protection

- Replace static navigation assumptions with a central permission-aware navigation map.
- Guard pages and nested routes based on effective permissions.
- Provide clear access-denied and unavailable states.
- Ensure direct URL navigation cannot expose restricted data.
- Test users with different role combinations and individual overrides.

**Exit criteria:** each admin route and navigation item reflects the backend permission model.

### Phase 7 — Personalized dashboard and widgets

- Identify the useful dashboard metrics and their authoritative backend endpoints.
- Map every widget to the permissions required for its data.
- Implement role-aware default widget sets.
- Add personal widget ordering/visibility preferences where approved.
- Keep preferences separate from authorization.
- Test partial-access users and users whose permissions change during a session.

**Exit criteria:** staff see a useful dashboard without receiving data they are not authorized to access.

### Phase 8 — Connect and complete admin modules

- Audit each existing module in `frontend/admin`.
- Connect products, users/customers, payments, inventory, orders, fulfillment, deliveries, returns, refunds, warranty, support, reports, settings, staff, and audit logs to the appropriate existing backend APIs.
- Identify genuine backend gaps before proposing new endpoints.
- Keep scope limited to confirmed requirements; do not duplicate existing backend functionality.
- Add loading, empty, error, and permission-denied states.

**Exit criteria:** agreed admin modules use real backend data and enforce their corresponding permissions.

### Phase 9 — Security, regression, and release readiness

- Run backend unit and PostgreSQL integration tests.
- Run frontend unit/component tests and end-to-end staff access scenarios.
- Test privilege escalation attempts, direct API calls, stale sessions, revoked permissions, suspended staff, and last-owner safeguards.
- Verify audit coverage for role and permission changes.
- Run type checks, lint, and production builds for the affected applications.
- Review migrations and deployment/rollback procedures.
- Document operational steps for managing roles and recovering access safely.

**Exit criteria:** security and regression checks pass, migration/deployment steps are reviewed, and the admin dashboard is ready for controlled release.

## 7. Core acceptance criteria

The work is not complete until all of the following are true:

- Staff authentication remains separate from customer authentication.
- Backend authorization is authoritative for every protected operation.
- A staff member's effective permissions are the predictable result of assigned roles and individual overrides.
- Explicit deny behavior is consistent and tested.
- Custom role changes cannot bypass delegation rules or protected-owner safeguards.
- The last active business owner cannot be accidentally removed or disabled.
- Customer role assignments and customer authorization continue to work.
- Permission changes take effect without relying on a user clearing browser storage or signing in again, subject to the existing backend session behavior.
- Navigation, routes, and widgets do not expose restricted information.
- Personal dashboard preferences cannot grant permissions.
- Sensitive role and permission changes are auditable.
- Tests cover both allowed and denied access paths.

## 8. Decisions to confirm before implementation

These decisions should be settled during Phase 0:

1. **Protected system roles:** should `BUSINESS_OWNER` be immutable and protected from deletion or critical permission removal, with other roles fully customizable?
2. **Override precedence:** confirm that explicit DENY wins over all role grants and individual grants.
3. **Delegation:** should a staff administrator only be able to grant individual permissions that they personally hold, consistent with the existing role-delegation rule?
4. **Role deletion:** should roles with current staff assignments or pending invitations be archived rather than deleted?
5. **Dashboard preferences:** should widget visibility/order be personal preferences only, or should owners also be able to publish default dashboard layouts by role?
6. **Audit retention and visibility:** confirm which authorization changes must be logged and which staff can view those records.

No assumptions on these points should be silently converted into implementation behavior.

## 9. Working and change-management approach

- Work on the existing repository and the correct separate admin application: `frontend/admin`.
- Inspect existing code and API contracts before adding anything.
- Reuse existing staff identity, permission, invitation, audit, and session foundations wherever they already meet the requirement.
- Do not duplicate existing backend features or create speculative endpoints.
- Keep the planning/audit phase read-only until the design is agreed.
- Make implementation changes in focused branches/commits and provide a reviewable pull request for local testing.
- Do not merge changes without explicit approval.
- Preserve any existing local modifications and untracked files. Reconcile and push those local changes deliberately in a separate, reviewed step; do not reset, overwrite, or silently bundle them with this roadmap document.

## 10. Immediate next step

Complete Phase 0 by expanding the sidebar and building the individual admin page layouts from the user's references, preserving the existing dashboard design. Do not connect backend APIs or begin RBAC during this stage. After the frontend layouts are reviewed and approved, proceed to the read-only backend authorization audit and confirm the remaining RBAC decisions before implementation.
