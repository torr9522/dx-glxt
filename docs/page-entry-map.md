# DX-GLXT page entry map

Updated: 2026-11-24

DX-GLXT has four authenticated top-level pages. Dialogs and expanded rows stay inside their owning page; there is no standalone editor route.

## `/routes` - 线路总览

Entry: desktop sidebar or mobile bottom navigation `线路总览`.

- Click a route row: expands the ordered route detail in place.
- `编辑`: replaces that expanded detail with the business route form; cancel returns to the same expanded route.
- `关系图`: opens the Cytoscape dialog; close returns to the same route and page state.
- Graph `编辑整条线路`: closes the graph and opens the same expanded business route form.
- `新建线路`: owns the business route creation flow.

Compatibility entry: `/search?q=...` redirects to `/routes?q=...`. It does not render a separate legacy search page.

## `/manage` - 数据管理

Entry: desktop sidebar or mobile bottom navigation `数据管理`.

Purpose: auxiliary maintenance for global panels, hosts, endpoints, explicit connections, legacy route relations, people and assignments.

- Category buttons update `?kind=` without leaving the page.
- `新增...` and row edit icons open a category-specific modal.
- Closing a modal returns to the same category.

The old `建立线路` wizard was removed from this page because it duplicated the business route workflow while writing through the legacy Connection/Route path. Its backend API and database compatibility remain intact.

## `/backup` - 备份恢复

Entry: desktop sidebar or mobile bottom navigation `备份恢复`.

Purpose: manage two clearly separated areas: line JSON/snapshots and accounting SQLite backups. Restoring either system never overwrites the other database. No unrelated route editor opens from this page.

## `/accounting` - 资源总览

Entry: desktop grouped sidebar `记账系统 / 资源总览` or mobile bottom navigation `记账`.

- `按服务器 / 按商家` uses the shared `ViewToggle` component and one Resource dataset.
- `新增资源` and row edit actions open a dedicated modal.
- Merchant management is a dedicated modal; referenced merchants cannot be deleted.
- Due alerts focus and expand the matching resource.

## Grouped navigation

- `线路系统` owns `/routes` and `/manage` and can collapse on desktop.
- `记账系统` owns `/accounting` and can collapse on desktop.
- `/backup` remains a global entry outside both systems.

## Redirects and removed UI

- `/` redirects to clean `/routes` without a query.
- Unknown paths redirect to clean `/routes`.
- The unreferenced legacy `SearchView`, `ContextCard` and `RelationTree` component chain was removed. Current business-route search remains in `RouteOverview`.
- The old `RouteWizard` component was removed from the frontend. No database table, API path or import compatibility logic was deleted.
