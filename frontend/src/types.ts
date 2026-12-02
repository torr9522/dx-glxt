export interface AuthState {
  setup_required: boolean
  authenticated: boolean
  username?: string
  csrf_token?: string
}

export interface Panel { id: string; name: string; software: string; ownership: string; notes: string; is_demo: boolean }
export interface Host { id: string; name: string; address: string; region: string; provider: string; aliases: string; role: string; notes: string; is_demo: boolean }
export interface IpIdentity { id: string; ip_address: string; server_name: string; created_at: string; updated_at: string }
export interface Endpoint { id: string; host_id?: string; host_name?: string; normalized_ip?: string | null; port: number | null; protocol: string | null; purpose: string; service_name: string; panel_id?: string | null; panel_name?: string | null; notes: string; status: string; split_mode?: 'ai' | 'full_proxy' | null; is_demo: boolean; host?: { id: string; name: string; address: string; region: string; provider?: string; aliases?: string; role: string; notes?: string }; panel?: { id: string; name: string; software?: string } | null }
export interface Connection { id: string; upstream_endpoint_id: string; downstream_endpoint_id: string; upstream_label?: string; downstream_label?: string; panel_id?: string | null; panel_name?: string | null; panel?: { id: string; name: string } | null; forward_type: string; description: string; verification_status: string; is_demo: boolean }
export interface Route { id: string; name: string; notes: string; status: string; connection_ids: string[]; connection_labels: string[]; is_demo: boolean }
export interface Person { id: string; name: string; notes: string; is_demo: boolean }
export interface Assignment { id: string; person_id: string; person_name: string; endpoint_id: string; endpoint_label: string; route_id?: string | null; route_name?: string | null; notes: string; is_demo: boolean }

export interface TreeEdge { connection: Connection; node: TreeNode }
export interface TreeNode { endpoint: Endpoint; shared: boolean; cycle: boolean; depth_limited: boolean; children: TreeEdge[] }
export interface SearchContext {
  focus: Endpoint
  upstream: TreeNode
  downstream: TreeNode
  assignments: Array<{ id: string; person: { id: string; name: string }; endpoint_id: string; route?: { id: string; name: string } | null; notes: string; direct: boolean }>
  graph: { nodes: Endpoint[]; edges: Connection[] }
  limits: { max_depth: number; max_paths: number; upstream_truncated: boolean; downstream_truncated: boolean; graph_truncated: boolean }
}
export interface SearchResult {
  query: string
  matches: Array<{ type: string; id: string; label: string; detail: string }>
  contexts: SearchContext[]
  truncated: boolean
  max_contexts: number
}

export interface BusinessRouteStep {
  id: string
  position: number
  role: 'entry' | 'ix' | 'landing' | 'other'
  role_label: string
  label: string
  host_id?: string | null
  endpoint_id?: string | null
  address: string
  normalized_ip: string | null
  domain: string
  port: number | null
  protocol_type: string
  transport: string | null
  panel_id?: string | null
  panel_name: string
  aliases: string
  notes: string
  asset_linked: boolean
}

export interface BusinessRouteSplitOutput {
  id: string
  position: number
  landing_position: number | null
  label: string
  host_id?: string | null
  endpoint_id?: string | null
  address: string
  normalized_ip: string | null
  domain: string
  port: number | null
  protocol_type: string
  transport: string | null
  panel_id?: string | null
  panel_name: string
  aliases: string
  notes: string
  asset_linked: boolean
}

export interface BusinessRoute {
  id: string
  name: string
  status: 'active' | 'standby' | 'inactive'
  expires_on: string | null
  tags: string[]
  source: string
  split_mode: 'ai' | 'full_proxy' | null
  notes: string
  extra: Record<string, string>
  sort_order: number
  steps: BusinessRouteStep[]
  split_outputs: BusinessRouteSplitOutput[]
  people: Array<{ id: string; name: string; notes: string }>
  path_summary: string
  is_demo: boolean
  created_at: string | null
  updated_at: string | null
}

export interface BusinessRouteSplitOutputInput {
  landing_position: number | null
  label: string
  host_id?: string | null
  endpoint_id?: string | null
  address: string
  domain: string
  port: number | null
  protocol_type: string
  transport: string | null
  panel_id?: string | null
  panel_name: string
  aliases: string
  notes: string
}

export interface BusinessRouteStepInput {
  role: BusinessRouteStep['role']
  label: string
  host_id?: string | null
  endpoint_id?: string | null
  address: string
  domain: string
  port: number | null
  protocol_type: string
  transport: string | null
  panel_id?: string | null
  panel_name: string
  aliases: string
  notes: string
}

export interface BusinessRoutePayload {
  name: string
  status: BusinessRoute['status']
  expires_on: string | null
  tags: string[]
  source: string
  split_mode: BusinessRoute['split_mode']
  notes: string
  extra: Record<string, string>
  person_ids: string[]
  new_person_names: string[]
  steps: BusinessRouteStepInput[]
  split_outputs: BusinessRouteSplitOutputInput[]
}

export interface BusinessRouteSearchResult {
  query: string
  total: number
  truncated: boolean
  results: Array<{
    route: BusinessRoute
    hits: Array<{ field: string; value: string; step_id: string | null }>
  }>
}

export interface AccountingMerchant {
  id: string
  name: string
  resource_count: number
  created_at: string
  updated_at: string
}

export type ExpirationStatus = 'expired' | 'today' | 'within_7_days' | 'future' | 'unrecorded'

export interface AccountingResource {
  id: string
  name: string
  merchant_id: string | null
  merchant_name: string
  acquisition_method: string
  address: string
  contact: string
  domain: string
  purchase_amount: string | null
  estimated_cny: string | null
  currency: string
  billing_cycle: string
  purchase_date: string | null
  expires_on: string | null
  compute_spec: string
  disk_spec: string
  server_location: string
  traffic_spec: string
  notes: string
  sort_order: number
  expiration_status: ExpirationStatus
  days_until_expiry: number | null
  resource_view: 'overview' | 'expired'
  has_password: boolean
  created_at: string
  updated_at: string
  renewal_url: string
  account: string
}

export interface AccountingOverviewData {
  total: number
  due_within_7_days: number
  expired: number
  alerts: AccountingResource[]
  timezone: string
}

export interface AccountingRenewalPreview {
  resource_id: string
  billing_cycle: string
  business_date: string
  original_expires_on: string | null
  new_purchase_date: string
  new_expires_on: string
  basis: 'current_expiry' | 'business_today'
}
