import type { AuthState, BusinessRoute, BusinessRouteSearchResult, BusinessRouteStep } from './types'

type UnknownRecord = Record<string, unknown>

function record(value: unknown, label: string): UnknownRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError(`${label}格式不正确`)
  return value as UnknownRecord
}

function string(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new TypeError(`${label}格式不正确`)
  return value
}

function nullableString(value: unknown, label: string): string | null {
  if (value === null) return null
  return string(value, label)
}

function stringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) throw new TypeError(`${label}格式不正确`)
  return value
}

function routeStep(value: unknown): BusinessRouteStep {
  const item = record(value, '线路节点')
  string(item.id, '节点 ID')
  if (typeof item.position !== 'number') throw new TypeError('节点顺序格式不正确')
  if (!['entry', 'ix', 'landing', 'exit', 'other'].includes(string(item.role, '节点角色'))) throw new TypeError('节点角色格式不正确')
  for (const key of ['role_label', 'label', 'address', 'domain', 'protocol_type', 'panel_name', 'aliases', 'notes'] as const) string(item[key], `节点 ${key}`)
  nullableString(item.normalized_ip, '节点规范 IP')
  if (item.port !== null && typeof item.port !== 'number') throw new TypeError('节点端口格式不正确')
  nullableString(item.transport, '节点传输方式')
  for (const key of ['host_id', 'endpoint_id', 'panel_id'] as const) {
    if (item[key] !== undefined) nullableString(item[key], `节点 ${key}`)
  }
  if (typeof item.asset_linked !== 'boolean') throw new TypeError('节点资产标记格式不正确')
  return item as unknown as BusinessRouteStep
}

function splitOutput(value: unknown): void {
  const item = record(value, '分流出口')
  string(item.id, '分流出口 ID')
  if (typeof item.position !== 'number') throw new TypeError('分流出口顺序格式不正确')
  if (item.landing_position !== null && typeof item.landing_position !== 'number') throw new TypeError('分流出口归属格式不正确')
  for (const key of ['label', 'address', 'domain', 'protocol_type', 'panel_name', 'aliases', 'notes'] as const) string(item[key], `分流出口 ${key}`)
  nullableString(item.normalized_ip, '分流出口规范 IP')
  if (item.port !== null && typeof item.port !== 'number') throw new TypeError('分流出口端口格式不正确')
  nullableString(item.transport, '分流出口传输方式')
  for (const key of ['host_id', 'endpoint_id', 'panel_id'] as const) {
    if (item[key] !== undefined) nullableString(item[key], `分流出口 ${key}`)
  }
  if (typeof item.asset_linked !== 'boolean') throw new TypeError('分流出口资产标记格式不正确')
}

function businessRoute(value: unknown): BusinessRoute {
  const item = record(value, '业务线路')
  for (const key of ['id', 'name', 'source', 'notes', 'path_summary'] as const) string(item[key], `线路 ${key}`)
  if (!['active', 'standby', 'inactive'].includes(string(item.status, '线路状态'))) throw new TypeError('线路状态格式不正确')
  nullableString(item.expires_on, '线路到期时间')
  nullableString(item.split_mode, '线路分流模式')
  nullableString(item.created_at, '线路创建时间')
  nullableString(item.updated_at, '线路更新时间')
  stringArray(item.tags, '线路标签')
  const extra = record(item.extra, '线路补充信息')
  if (!Object.values(extra).every((entry) => typeof entry === 'string')) throw new TypeError('线路补充信息格式不正确')
  if (typeof item.sort_order !== 'number') throw new TypeError('线路添加顺序格式不正确')
  if (!Array.isArray(item.steps)) throw new TypeError('线路节点格式不正确')
  item.steps.forEach(routeStep)
  if (!Array.isArray(item.split_outputs)) throw new TypeError('分流出口格式不正确')
  item.split_outputs.forEach(splitOutput)
  if (!Array.isArray(item.people)) throw new TypeError('线路使用者格式不正确')
  item.people.forEach((value) => {
    const person = record(value, '线路使用者')
    string(person.id, '使用者 ID')
    string(person.name, '使用者名称')
    string(person.notes, '使用者备注')
  })
  if (typeof item.is_demo !== 'boolean') throw new TypeError('线路 DEMO 标记格式不正确')
  return item as unknown as BusinessRoute
}

export function parseAuthState(value: unknown): AuthState {
  const item = record(value, '认证状态')
  if (typeof item.authenticated !== 'boolean' || typeof item.setup_required !== 'boolean') throw new TypeError('认证状态格式不正确')
  if (item.username !== undefined) string(item.username, '用户名')
  if (item.csrf_token !== undefined) string(item.csrf_token, 'CSRF Token')
  if (item.authenticated && (!item.username || !item.csrf_token)) throw new TypeError('已登录认证状态缺少必要字段')
  return item as unknown as AuthState
}

export function parseBusinessRoutes(value: unknown): BusinessRoute[] {
  if (!Array.isArray(value)) throw new TypeError('线路列表格式不正确')
  return value.map(businessRoute)
}

export function parseBusinessRouteSearchResult(value: unknown): BusinessRouteSearchResult {
  const item = record(value, '线路搜索结果')
  string(item.query, '搜索词')
  if (typeof item.total !== 'number' || typeof item.truncated !== 'boolean' || !Array.isArray(item.results)) throw new TypeError('线路搜索结果格式不正确')
  item.results.forEach((value) => {
    const result = record(value, '线路搜索项')
    businessRoute(result.route)
    if (!Array.isArray(result.hits)) throw new TypeError('线路搜索命中格式不正确')
    result.hits.forEach((value) => {
      const hit = record(value, '线路搜索命中')
      string(hit.field, '命中字段')
      string(hit.value, '命中内容')
      nullableString(hit.step_id, '命中节点')
    })
  })
  return item as unknown as BusinessRouteSearchResult
}
