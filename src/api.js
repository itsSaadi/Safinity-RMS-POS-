import { choiceSignature, flattenChoices } from './utils/choices'

const API = (import.meta.env.VITE_API_URL || 'https://rms-api.unfoldpk.com/api/v1').replace(/\/$/, '')
const REFRESH_KEY = 'orra.pos.refresh'
const BRANCH_KEY = 'orra.pos.branch'
const CART_KEY = 'orra.pos.cart'
const USER_KEY = 'orra.pos.user'
const DESK_KEY = 'orra.pos.desk'
const BRANCHES_KEY = 'orra.pos.branches'
const ORDERS_KEY = 'orra.pos.orders'
const READ_KEY = 'orra.pos.reads'

let accessToken = null
let accessExpiresAt = 0
let refreshPromise = null

export function can(user, permission) {
  if (!user) return false
  if (user.role === 'SUPER_ADMIN') return true
  return Boolean(user.permissions?.includes(permission))
}

export function isBranchManager(user) {
  return String(user?.baseRoleKey || '').toUpperCase() === 'BRANCH_MANAGER'
}

/** Managers / admins — e.g. History pay. Cashiers and order-takers are excluded. */
export function isManagerLevel(user) {
  if (!user) return false
  const role = String(user.role || '').toUpperCase()
  if (role === 'SUPER_ADMIN' || role === 'RESTAURANT_ADMIN') return true
  const key = String(user.baseRoleKey || '').toUpperCase()
  if (key === 'CASHIER' || key === 'TAB_ORDER_TAKER' || key === 'WAITER' || key === 'RIDER') return false
  if (key === 'BRANCH_MANAGER' || key.includes('MANAGER') || key.includes('ADMIN')) return true
  const name = String(user.roleName || user.role_name || user.baseRoleName || '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase()
  if (!name) return false
  if (name.includes('cashier') || name.includes('order taker') || name === 'waiter') return false
  return /\bmanager\b|\badmin\b/.test(name)
}

/** Counter staff. Restaurant admins and super admins keep full date filters. */
export function isCashier(user) {
  if (!user) return false
  const role = String(user.role || user.role_name || '').toUpperCase()
  if (role === 'SUPER_ADMIN' || role === 'RESTAURANT_ADMIN') return false
  return true
}

/** Cashier must get an admin PIN before reducing or deleting an item on an existing order. */
export function needsItemReduceApproval(user) {
  if (!user) return false
  if (user.requiresItemReduceApproval) return true
  const key = String(user.baseRoleKey || '').toUpperCase()
  if (key === 'CASHIER' || key === 'TAB_ORDER_TAKER') return true
  const name = String(user.roleName || user.role_name || user.baseRoleName || '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase()
  return name === 'cashier' || name === 'tab order taker'
}

export function getRefreshToken() {
  return sessionStorage.getItem(REFRESH_KEY)
}

export function getStoredBranchId() {
  return sessionStorage.getItem(BRANCH_KEY) || ''
}

export function setStoredBranchId(id) {
  if (id) sessionStorage.setItem(BRANCH_KEY, String(id))
  else sessionStorage.removeItem(BRANCH_KEY)
}

export function getStoredUser() {
  try {
    return JSON.parse(sessionStorage.getItem(USER_KEY) || 'null')
  } catch {
    return null
  }
}

export function getStoredCart() {
  try {
    return JSON.parse(sessionStorage.getItem(CART_KEY) || 'null')
  } catch {
    return null
  }
}

export function setStoredCart(cart) {
  sessionStorage.setItem(CART_KEY, JSON.stringify(cart))
}

export function getStoredDesk(branchId) {
  if (!branchId) return null
  try {
    const all = JSON.parse(sessionStorage.getItem(DESK_KEY) || '{}')
    const row = all[String(branchId)]
    return row && typeof row === 'object' ? row : null
  } catch {
    return null
  }
}

export function setStoredDesk(branchId, data) {
  if (!branchId) return
  try {
    const all = JSON.parse(sessionStorage.getItem(DESK_KEY) || '{}')
    all[String(branchId)] = { ...data, savedAt: Date.now() }
    sessionStorage.setItem(DESK_KEY, JSON.stringify(all))
  } catch {
    // Ignore quota / serialization issues; live state still works.
  }
}

export function clearStoredDesk(branchId) {
  if (!branchId) {
    sessionStorage.removeItem(DESK_KEY)
    return
  }
  try {
    const all = JSON.parse(sessionStorage.getItem(DESK_KEY) || '{}')
    delete all[String(branchId)]
    sessionStorage.setItem(DESK_KEY, JSON.stringify(all))
  } catch {
    sessionStorage.removeItem(DESK_KEY)
  }
}

function readJson(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}

function writeJson(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    // The tab still works if storage is full.
  }
}

export function rememberUser(person) {
  if (person) sessionStorage.setItem(USER_KEY, JSON.stringify(person))
}

export function getStoredBranches() {
  return readJson(BRANCHES_KEY)
}

export function setStoredBranches(list) {
  writeJson(BRANCHES_KEY, { savedAt: Date.now(), list })
}

export function getStoredOrders(branchId) {
  if (!branchId) return null
  const all = readJson(ORDERS_KEY) || {}
  return all[String(branchId)] || null
}

export function setStoredOrders(branchId, orders) {
  if (!branchId) return
  const all = readJson(ORDERS_KEY) || {}
  all[String(branchId)] = { savedAt: Date.now(), orders }
  writeJson(ORDERS_KEY, all)
}

export function getStoredRead(key) {
  const all = readJson(READ_KEY) || {}
  return all[key] || null
}

export function setStoredRead(key, data) {
  const all = readJson(READ_KEY) || {}
  all[key] = { savedAt: Date.now(), data }
  writeJson(READ_KEY, all)
}

function setSession(bundle) {
  accessToken = bundle.accessToken || bundle.token || null
  accessExpiresAt = Date.now() + (Number(bundle.expiresIn) || 900) * 1000
  if (bundle.refreshToken) sessionStorage.setItem(REFRESH_KEY, bundle.refreshToken)
  if (bundle.user) sessionStorage.setItem(USER_KEY, JSON.stringify(bundle.user))
}

function clearSession() {
  accessToken = null
  accessExpiresAt = 0
  sessionStorage.removeItem(REFRESH_KEY)
  sessionStorage.removeItem(USER_KEY)
  sessionStorage.removeItem(DESK_KEY)
  sessionStorage.removeItem(BRANCHES_KEY)
  sessionStorage.removeItem(ORDERS_KEY)
  sessionStorage.removeItem(READ_KEY)
}

const inflightGet = new Map()
const recentGet = new Map()
let netFails = 0

export function serverIsPaused() {
  return netFails >= 2
}

export function resetServerPause() {
  netFails = 0
}

export function clearGetCache() {
  recentGet.clear()
}

function offlineError(message = 'Server is not reachable') {
  return Object.assign(new Error(message), { status: 0 })
}

function unwrap(json) {
  if (json && typeof json === 'object' && 'data' in json) {
    const data = json.data
    // Keep list meta (e.g. businessDay on GET /orders) without breaking array callers.
    if (data != null && typeof data === 'object' && json.meta != null) {
      try {
        Object.defineProperty(data, 'meta', { value: json.meta, enumerable: false, configurable: true })
      } catch {
        data.meta = json.meta
      }
    }
    return data
  }
  return json
}

export function responseMeta(payload) {
  if (!payload || typeof payload !== 'object') return null
  return payload.meta || null
}

function errorMessage(json, fallback) {
  return json?.message || json?.error || fallback
}

async function parse(response) {
  const json = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(errorMessage(json, 'Request failed'))
    error.status = response.status
    error.errors = json.errors || []
    throw error
  }
  return unwrap(json)
}

export async function login(email, password) {
  const response = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const data = await parse(response)
  setSession(data)
  return data.user
}

export async function refreshSession() {
  const refreshToken = getRefreshToken()
  if (!refreshToken) throw new Error('No refresh token')
  if (netFails >= 2) throw offlineError()
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(`${API}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        })
        const data = await parse(response)
        setSession(data)
        netFails = 0
        return data.user
      } catch (error) {
        if (error.status === 401 || error.status === 403) clearSession()
        throw error.status != null && error.status !== 0 ? error : offlineError(error.message)
      } finally {
        refreshPromise = null
      }
    })()
  }
  return refreshPromise
}

export async function changePassword({ currentPassword, newPassword }) {
  if (!accessToken && getRefreshToken()) await refreshSession()
  if (!accessToken) throw Object.assign(new Error('Session expired'), { status: 401 })
  const response = await fetch(`${API}/auth/change-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  })
  const data = await parse(response)
  clearSession()
  return data
}

export async function logout() {
  const refreshToken = getRefreshToken()
  try {
    await fetch(`${API}/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    })
  } catch {
    // Ignore network logout failures; local session still clears.
  }
  clearSession()
}

export async function fetchMe() {
  return api('/auth/me')
}

export async function fetchBranches(params = {}) {
  const query = new URLSearchParams({ isActive: 'true' })
  Object.entries(params).forEach(([key, value]) => {
    if (value != null && value !== '') query.set(key, String(value))
  })
  return api(`/branches?${query}`)
}

export async function fetchCatalog(branchId, restaurantId) {
  const query = new URLSearchParams({ branchId: String(branchId) })
  if (restaurantId) query.set('restaurantId', String(restaurantId))
  return api(`/menu/catalog?${query}`)
}

function branchQuery(branchId, restaurantId, extra = {}) {
  const query = new URLSearchParams({ branchId: String(branchId), isActive: 'true', ...extra })
  if (restaurantId) query.set('restaurantId', String(restaurantId))
  return query
}

export function asList(payload) {
  if (Array.isArray(payload)) return payload
  if (!payload || typeof payload !== 'object') return []
  if (Array.isArray(payload.items)) return payload.items
  if (Array.isArray(payload.data)) return payload.data
  if (Array.isArray(payload.results)) return payload.results
  if (Array.isArray(payload.rows)) return payload.rows
  return []
}

export function objectIdOrNull(value) {
  const id = String(value ?? '').trim()
  return /^[a-f\d]{24}$/i.test(id) ? id : null
}

export function paymentKindFromName(name = '') {
  const key = String(name || '').trim().toUpperCase()
  if (!key) return ''
  if (/PAY.?LATER|LATER|UNPAID/.test(key)) return 'later'
  if (/CREDIT|ACCOUNT/.test(key)) return 'credit'
  if (/MIX/.test(key)) return 'mixed'
  if (/EASY/.test(key)) return 'easypaisa'
  if (/JAZZ/.test(key)) return 'jazzcash'
  if (/CARD|VISA|MASTER|DEBIT/.test(key)) return 'card'
  if (/CASH/.test(key)) return 'cash'
  return 'cash'
}

const TABLE_HOLD_STATUSES = new Set(['PENDING', 'RECEIVED', 'PREPARING'])

export function isTableLocked(table, { orders = [], allowTableId = '' } = {}) {
  if (!table) return true
  if (allowTableId && String(table.id) === String(allowTableId)) return false
  const status = String(table.status || 'AVAILABLE').toUpperCase()
  if (status === 'OCCUPIED' || status === 'RESERVED' || status === 'OUT_OF_SERVICE') return true
  return orders.some((order) => {
    if (String(order.tableId || '') !== String(table.id)) return false
    const apiStatus = String(order.apiStatus || '').toUpperCase()
    if (apiStatus === 'CANCELLED' || apiStatus === 'READY' || apiStatus === 'DISPATCHED') return false
    if (TABLE_HOLD_STATUSES.has(apiStatus)) return true
    const prep = String(order.prepStatus || '').toLowerCase()
    return prep === 'new' || prep === 'received' || prep === 'preparing'
  })
}

export async function fetchTables(branchId, restaurantId, { fresh = false } = {}) {
  return api(`/tables?${branchQuery(branchId, restaurantId)}`, { fresh })
}

export async function fetchWaiters(branchId, restaurantId) {
  return api(`/waiters?${branchQuery(branchId, restaurantId)}`)
}

export async function fetchRiders(branchId, restaurantId) {
  return api(`/riders?${branchQuery(branchId, restaurantId)}`)
}

export async function fetchPaymentTypes(branchId, restaurantId) {
  return api(`/payment-types?${branchQuery(branchId, restaurantId)}`)
}

export async function fetchExpenses({ branchId, from, to, search, category, limit = 100 } = {}) {
  const query = new URLSearchParams({ branchId: String(branchId), isActive: 'true', limit: String(limit) })
  if (from) query.set('from', from)
  if (to) query.set('to', to)
  if (search) query.set('search', search)
  if (category) query.set('category', category)
  return api(`/expenses?${query}`)
}

export async function createExpense(body) {
  return api('/expenses', { method: 'POST', body: JSON.stringify(body) })
}

export async function updateExpense(id, body) {
  return api(`/expenses/${id}`, { method: 'PATCH', body: JSON.stringify(body) })
}

export function fetchCashClosingSummary(branchId) {
  const query = new URLSearchParams({ branchId: String(branchId) })
  return api(`/cash-closings/summary?${query}`, { fresh: true })
}

export function setCashOpeningFloat(body) {
  return api('/cash-closings/opening-float', { method: 'PUT', body: JSON.stringify(body) })
}

export function postCashClosing(body) {
  return api('/cash-closings', { method: 'POST', body: JSON.stringify(body) })
}

export function fetchCurrentShift(branchId) {
  const query = new URLSearchParams({ branchId: String(branchId) })
  return api(`/shifts/current?${query}`, { fresh: true })
}

export function openCashierShift(body) {
  return api('/shifts/open', { method: 'POST', body: JSON.stringify(body) })
}

export function fetchShiftCloseSummary(shiftId) {
  return api(`/shifts/${shiftId}/close-summary`, { fresh: true })
}

export function closeCashierShift(shiftId, body) {
  return api(`/shifts/${shiftId}/close`, { method: 'POST', body: JSON.stringify(body) })
}

export function fetchCashClosings({ branchId, from, to, page, limit } = {}) {
  const query = new URLSearchParams({ branchId: String(branchId) })
  if (from) query.set('from', from)
  if (to) query.set('to', to)
  if (page) query.set('page', String(page))
  if (limit) query.set('limit', String(limit))
  return api(`/cash-closings?${query}`)
}

export function fetchCashClosing(id) {
  return api(`/cash-closings/${id}`)
}

export async function deleteExpense(id) {
  return api(`/expenses/${id}`, { method: 'DELETE' })
}

/** Branch sales for the current / last-completed business day (from/to ignored by API). */
export async function fetchSalesReport({ branchId, shift } = {}) {
  const query = new URLSearchParams({ branchId: String(branchId) })
  if (shift) query.set('shift', String(shift))
  return api(`/reports/sales?${query}`)
}

/** Menu consumed for the current / last-completed business day (from/to ignored by API). */
export async function fetchMenuConsumed({ branchId, shift } = {}) {
  const query = new URLSearchParams({ branchId: String(branchId) })
  if (shift) query.set('shift', String(shift))
  return api(`/reports/menu-consumed?${query}`)
}

export async function fetchDeliveryCharges(branchId, restaurantId) {
  return api(`/delivery-charges?${branchQuery(branchId, restaurantId)}`)
}

export async function quoteDeliveryCharge({ branchId, distanceKm, lat, lng } = {}) {
  const query = new URLSearchParams({ branchId: String(branchId) })
  if (distanceKm != null && distanceKm !== '') query.set('distanceKm', String(distanceKm))
  if (lat != null && lat !== '') query.set('lat', String(lat))
  if (lng != null && lng !== '') query.set('lng', String(lng))
  return api(`/delivery-charges/quote?${query}`)
}

export function mapDeliveryCharges(rows = []) {
  return asList(rows)
    .map((row) => ({
      id: String(row.id),
      radiusKm: Number(row.radiusKm) || 0,
      charge: Number(row.charge) || 0,
      label: row.label || `Up to ${row.radiusKm} km`,
      isActive: row.isActive !== false,
    }))
    .filter((row) => row.isActive)
    .sort((a, b) => a.radiusKm - b.radiusKm)
}

export async function fetchCustomers({ restaurantId, search = '', isActive = true } = {}) {
  const query = new URLSearchParams()
  if (restaurantId) query.set('restaurantId', String(restaurantId))
  if (search) query.set('search', search)
  if (isActive != null) query.set('isActive', String(isActive))
  return api(`/customers?${query}`)
}

export async function createCustomer(body) {
  return api('/customers', { method: 'POST', body: JSON.stringify(body) })
}

export async function updateCustomer(id, body) {
  return api(`/customers/${id}`, { method: 'PATCH', body: JSON.stringify(body) })
}

export async function createOrder(body) {
  return api('/orders', { method: 'POST', body: JSON.stringify(body) })
}

export function fetchPrintSettingsByMac(branchId, mac) {
  const query = new URLSearchParams({ mac: String(mac || '') })
  return api(`/branches/${encodeURIComponent(branchId)}/print-settings/by-mac?${query}`, { fresh: true })
}

export function fetchBranchPrintSettings(branchId) {
  return api(`/branches/${encodeURIComponent(branchId)}/print-settings`, { fresh: true })
}

export function saveBranchPrintSettings(branchId, body) {
  return api(`/branches/${encodeURIComponent(branchId)}/print-settings`, {
    method: 'PUT',
    body: JSON.stringify(body),
  })
}

export function fetchMenuCategories({ branchId, restaurantId } = {}) {
  const query = new URLSearchParams({
    branchId: String(branchId),
    isActive: 'true',
    limit: '200',
  })
  if (restaurantId) query.set('restaurantId', String(restaurantId))
  return api(`/menu/categories?${query}`, { fresh: true })
}

export async function fetchOrders(params = {}) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value != null && value !== '') query.set(key, String(value))
  })
  return api(`/orders?${query}`)
}

/** External Tab / Web / Mobile tickets waiting for accept or reject. */
export async function fetchPendingOrders({ branchId, restaurantId, page, limit = 50 } = {}) {
  const query = new URLSearchParams({ branchId: String(branchId), limit: String(limit) })
  if (restaurantId) query.set('restaurantId', String(restaurantId))
  if (page) query.set('page', String(page))
  return api(`/orders/pending?${query}`, { fresh: true })
}

export async function fetchDiscounts({ branchId, isActive = true, search, page, limit = 100 } = {}) {
  const query = new URLSearchParams({ branchId: String(branchId), limit: String(limit) })
  if (isActive != null && isActive !== '') query.set('isActive', String(isActive))
  if (search) query.set('search', String(search))
  if (page) query.set('page', String(page))
  return api(`/discounts?${query}`, { fresh: true })
}

export async function fetchVouchers({ branchId, isActive = true, search, page, limit = 100 } = {}) {
  const query = new URLSearchParams({ branchId: String(branchId), limit: String(limit) })
  if (isActive != null && isActive !== '') query.set('isActive', String(isActive))
  if (search) query.set('search', String(search))
  if (page) query.set('page', String(page))
  return api(`/vouchers?${query}`, { fresh: true })
}

export async function reviewPendingOrder(id, { action, reason } = {}) {
  return api(`/orders/${id}/review`, {
    method: 'POST',
    body: JSON.stringify({
      action,
      ...(action === 'reject' ? { reason: String(reason || '').trim() } : {}),
    }),
  })
}

/** Cashier accepts or rejects Tab lines added after the original order was accepted. */
export async function reviewPendingItems(id, { action, reason, pendingItemIds } = {}) {
  return api(`/orders/${id}/pending-items/review`, {
    method: 'POST',
    body: JSON.stringify({
      action,
      ...(action === 'reject' ? { reason: String(reason || '').trim() } : {}),
      ...(pendingItemIds?.length ? { pendingItemIds: pendingItemIds.map(String) } : {}),
    }),
  })
}

export function isPendingItemAdd(order) {
  if (!order?.hasPendingItems) return false
  return String(order.apiStatus || order.status || '').toUpperCase() !== 'PENDING'
}

export function pendingBoardKey(order) {
  if (!order?.id) return ''
  if (!isPendingItemAdd(order)) return `new:${order.id}`
  const ids = (order.pendingItems || []).map((item) => String(item.id || '')).filter(Boolean).sort().join(',')
  return `adds:${order.id}:${ids || 'waiting'}`
}

/** Every order in a createdAt range. Pages until a short page, capped at 20 pages. */
export async function fetchOrdersInRange({ branchId, restaurantId, from, to, limit = 100 } = {}) {
  const rows = []
  for (let page = 1; page <= 20; page += 1) {
    const payload = await fetchOrders({ branchId, restaurantId, from, to, page, limit })
    const list = asList(payload)
    rows.push(...list)
    if (list.length < limit) break
  }
  return rows
}

export async function fetchOrder(id) {
  return api(`/orders/${id}`)
}

export async function updateOrder(id, body) {
  return api(`/orders/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export async function updateOrderStatus(id, status) {
  return api(`/orders/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  })
}

/** Paid and handed off. Today's list hides these while online. */
export function isPackedOrder(order) {
  if (!order) return false
  const status = String(order.apiStatus || '').toUpperCase()
  const prep = String(order.prepStatus || '').toLowerCase()
  const paid = String(order.paymentStatus || '').toLowerCase() === 'paid'
  const dispatched = status === 'DISPATCHED' || prep === 'dispatched'
  const cancelled = status === 'CANCELLED' || prep === 'cancelled'
  return !cancelled && paid && dispatched
}

/**
 * Today's board drops cancelled + completed (paid and dispatched).
 * Unpaid from a prior shift do not carry over — after close Today is empty
 * and those tickets are paid from Order History (from/to).
 */
export function isClosedOnToday(order) {
  if (!order) return true
  const status = String(order.apiStatus || '').toUpperCase()
  const prep = String(order.prepStatus || '').toLowerCase()
  const paid = String(order.paymentStatus || '').toLowerCase() === 'paid'
  const dispatched = status === 'DISPATCHED' || prep === 'dispatched'
  const cancelled = status === 'CANCELLED' || prep === 'cancelled'
  return cancelled || (paid && dispatched)
}

/** Editable until paid or cancelled (dispatched unpaid tickets can still be fixed). */
export function canEditOrder(order) {
  if (!order) return false
  const payment = String(order.paymentStatus || '').toLowerCase()
  const status = String(order.apiStatus || '').toUpperCase()
  const prep = String(order.prepStatus || '').toLowerCase()
  if (payment === 'paid') return false
  if (status === 'CANCELLED' || prep === 'cancelled') return false
  return true
}

/** POS staff who can create/update orders may open the editor. */
export function canUserEditOrder(user, order) {
  if (!canEditOrder(order)) return false
  if (!user) return false
  if (user.role === 'SUPER_ADMIN') return true
  return can(user, 'order:update') || can(user, 'order:create')
}

export async function payOrder(id, body) {
  return api(`/orders/${id}/pay`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function cancelOrder(id, body = {}) {
  return api(`/orders/${id}/cancel`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function authorizeItemReduce({ email, password }) {
  return api('/orders/authorize-item-reduce', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

/** Branch kitchen board / multi-stage flow. Missing flag defaults to on. */
export function branchUsesKitchen(branch) {
  if (!branch) return true
  const raw = branch.isKitchen ?? branch.kitchenEnabled ?? branch.useKitchen ?? branch.hasKitchen
  if (raw === undefined || raw === null || raw === '') return true
  if (raw === 0 || raw === '0' || raw === false || raw === 'false') return false
  return Boolean(raw)
}

export function apiStatusToPrep(status = '') {
  const key = String(status || '').toUpperCase()
  if (key === 'READY') return 'ready'
  if (key === 'PREPARING') return 'preparing'
  if (key === 'DISPATCHED') return 'dispatched'
  if (key === 'CANCELLED') return 'cancelled'
  return 'received'
}

export function prepToApiStatus(prep = '') {
  const key = String(prep || '').toLowerCase()
  if (key === 'ready') return 'READY'
  if (key === 'preparing') return 'PREPARING'
  if (key === 'dispatched') return 'DISPATCHED'
  if (key === 'cancelled') return 'CANCELLED'
  return 'RECEIVED'
}

function mapOrderItem(item, orderId, index, prefix = 'item') {
  const choiceMap = {}
  for (const choice of item.choices || []) {
    if (!choice.choiceGroupId || !choice.choiceId) continue
    const key = String(choice.choiceGroupId)
    const picked = Array.isArray(choiceMap[key]) ? choiceMap[key] : []
    choiceMap[key] = [...picked, String(choice.choiceId)]
  }
  return {
    id: String(item.id || item._id || `${orderId}-${prefix}-${index}`),
    productId: String(item.menuItemId || item.productId || ''),
    name: item.name || 'Item',
    qty: Number(item.quantity ?? item.qty) || 1,
    station: item.station || item.kitchenName || '',
    unitPrice: Number(item.unitPrice) || 0,
    variationId: item.variationId ? String(item.variationId) : null,
    variation: item.variationName || item.variation || null,
    choiceMap,
    choices: (item.choices || []).map((choice) => (typeof choice === 'string' ? choice : choice.name)).filter(Boolean),
    choiceDetails: (item.choices || []).map((choice) => (
      typeof choice === 'string'
        ? { name: choice, price: 0 }
        : { name: choice.name, price: Number(choice.unitPrice) || 0 }
    )).filter((choice) => choice.name),
    addons: [],
    instructions: item.notes || item.instructions || '',
    categoryId: item.categoryId ? String(item.categoryId._id || item.categoryId.id || item.categoryId) : '',
    categoryName: item.categoryName || '',
    ready: Boolean(item.ready),
  }
}

export function mapOrder(row, extras = {}) {
  if (!row) return null
  const id = String(row.id || row._id)
  const total = Number(row.total) || 0
  const amountPaid = Number(row.amountPaid) || 0
  const paymentStatus = String(row.paymentStatus || 'UNPAID').toLowerCase()
  const apiStatus = String(row.status || 'PENDING').toUpperCase()
  const prepStatus = apiStatusToPrep(row.status)
  const cancelled = apiStatus === 'CANCELLED' || prepStatus === 'cancelled'
  const dispatched = apiStatus === 'DISPATCHED' || prepStatus === 'dispatched'
  const isOngoing = row.isOngoing != null
    ? Boolean(row.isOngoing)
    : !cancelled && !(paymentStatus === 'paid' && dispatched)
  const ongoingLabel = row.ongoingLabel != null
    ? (row.ongoingLabel || null)
    : (isOngoing ? 'Ongoing order' : null)
  const address = row.deliveryAddress || {}
  const noteLines = String(row.notes || '').split('\n')
  const guestLine = noteLines.find((line) => /^Guest:\s+\S/i.test(line))
  const guestName = guestLine ? guestLine.replace(/^Guest:\s+/i, '').trim() : ''
  const nestedCustomer = row.customer && typeof row.customer === 'object' ? row.customer : null
  return {
    id,
    orderNumber: row.orderNumber || '',
    createdAt: row.createdAt ? new Date(row.createdAt).getTime() : Date.now(),
    customer: extras.customer || row.customerName || nestedCustomer?.name || nestedCustomer?.fullName || guestName || '',
    customerId: row.customerId ? String(row.customerId) : (nestedCustomer?.id ? String(nestedCustomer.id) : ''),
    phone: address.phone || extras.phone || nestedCustomer?.phone || '',
    type: normalizeOrderTypeCode(row.orderType || 'DINE_IN'),
    source: row.source || extras.source || 'POS',
    table: row.tableName || '',
    tableId: row.tableId ? String(row.tableId) : '',
    waiter: row.waiterName || '',
    waiterId: row.waiterId ? String(row.waiterId) : '',
    rider: row.riderName || '',
    riderId: row.riderId ? String(row.riderId) : '',
    address: address.line1 || address.address || address.fullAddress || address.street || extras.address || '',
    deliveryAddress: address,
    addressLat: address.lat ?? '',
    addressLng: address.lng ?? '',
    externalRef: address.notes || '',
    paymentStatus,
    isOngoing,
    ongoingLabel,
    isEdited: Boolean(row.isEdited ?? extras.isEdited),
    lifecycle: row.lifecycle || (cancelled ? 'CANCELLED' : isOngoing ? 'ONGOING' : 'COMPLETED'),
    paymentMethod: paymentKindFromName(row.paymentTypeName),
    paymentTypeId: row.paymentTypeId ? String(row.paymentTypeId) : '',
    paymentTypeName: row.paymentTypeName || '',
    cashAmount: 0,
    cardAmount: 0,
    received: amountPaid,
    balance: Math.max(0, total - amountPaid),
    amount: total,
    amountReturn: Number(row.amountReturn) || 0,
    prepStatus,
    apiStatus,
    taxInclusive: Boolean(row.taxInclusive),
    taxPercent: Number(row.taxPercent) || 0,
    taxAmount: Number(row.taxAmount) || 0,
    subtotal: Number(row.subtotal) || 0,
    discountAmount: Number(row.discountAmount) || 0,
    discountPercent: Number(row.discountPercent) || 0,
    discountId: row.discountId ? String(row.discountId) : '',
    discountName: row.discountName || '',
    voucherId: row.voucherId ? String(row.voucherId) : '',
    voucherCode: row.voucherCode || '',
    voucherName: row.voucherName || '',
    serviceCharge: Number(row.serviceCharge) || 0,
    deliveryCharge: Number(row.deliveryCharge) || 0,
    deliveryDistanceKm: row.deliveryDistanceKm == null || row.deliveryDistanceKm === '' ? '' : Number(row.deliveryDistanceKm),
    deliveryRadiusKm: row.deliveryRadiusKm == null || row.deliveryRadiusKm === '' ? '' : Number(row.deliveryRadiusKm),
    deliveryRadiusChargeId: row.deliveryRadiusChargeId ? String(row.deliveryRadiusChargeId) : '',
    notes: row.notes || '',
    items: (row.items || []).map((item, index) => mapOrderItem(item, id, index)),
    pendingItems: (row.pendingItems || []).map((item, index) => mapOrderItem(item, id, index, 'pending')),
    hasPendingItems: Boolean(row.hasPendingItems) || (row.pendingItems || []).length > 0,
  }
}

export function buildOrderItemsPayload(lines = []) {
  const rows = []
  for (const line of lines) {
    const qty = Math.max(1, Number(line.qty) || 1)
    const signature = [
      line.productId,
      line.variationId || '',
      line.instructions || '',
      choiceSignature(line.choiceMap, line.choiceGroups),
    ].join('~')
    const same = rows.find((row) => row.signature === signature)
    if (same) same.qty += qty
    else rows.push({ signature, line, qty })
  }
  return rows.map(({ line, qty }) => ({
    menuItemId: String(line.productId),
    variationId: line.variationId ? String(line.variationId) : null,
    quantity: qty,
    notes: line.instructions || '',
    choices: flattenChoices(line.choiceMap, line.choiceGroups),
  }))
}

export function formatFloorLabel(value = '') {
  const raw = String(value || '').trim().replace(/\s+/g, ' ')
  if (!raw) return 'Main Floor'
  if (/^main(\s+floor)?$/i.test(raw)) return 'Main Floor'
  // "Floor 1" / "1" → Floor 1
  const numbered = raw.match(/^(?:floor\s+)?(\d+[a-z]?)$/i)
  if (numbered) return `Floor ${numbered[1]}`
  // "Floor Ground" (old prefix) → "Ground Floor"
  const prefixed = raw.match(/^floor\s+(.+)$/i)
  if (prefixed && !/\bfloor\b/i.test(prefixed[1])) {
    return `${prefixed[1]} Floor`
  }
  // Already ends with / contains Floor — keep (no "Floor Ground Floor").
  if (/\bfloor\b/i.test(raw)) {
    return raw.replace(/\bfloor\b/gi, 'Floor')
  }
  // Named levels: Floor at the end → "Ground Floor"
  return `${raw} Floor`
}

export function mapTables(rows = []) {
  return asList(rows).map((row) => ({
    id: String(row.id),
    label: row.name || row.code || 'Table',
    code: row.code || '',
    capacity: Number(row.capacity) || 0,
    status: String(row.status || 'AVAILABLE').toUpperCase(),
    floor: formatFloorLabel(row.floor),
  }))
}

export function groupTablesByFloor(tables = []) {
  const groups = new Map()
  for (const table of tables) {
    const floor = formatFloorLabel(table.floor)
    if (!groups.has(floor)) groups.set(floor, [])
    groups.get(floor).push(table)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => {
      if (a === 'Main floor') return -1
      if (b === 'Main floor') return 1
      return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    })
    .map(([floor, items]) => ({
      floor,
      tables: items.slice().sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true })),
    }))
}

export function mapWaiters(rows = []) {
  return asList(rows).map((row) => ({
    id: String(row.id),
    label: row.name || row.employeeCode || 'Waiter',
    phone: row.phone || '',
  }))
}

export function mapRiders(rows = []) {
  return asList(rows).map((row) => ({
    id: String(row.id),
    name: row.name || row.employeeCode || 'Rider',
    phone: row.phone || '',
    vehicle: [row.vehicleType, row.vehicleNumber].filter(Boolean).join(' · '),
    status: row.isActive === false ? 'out' : 'free',
  }))
}

export function mapPaymentTypes(rows = []) {
  return asList(rows).map((row) => ({
    id: String(row.id),
    label: row.name || 'Payment',
    kind: paymentKindFromName(row.name),
    tax: Number(row.tax) || 0,
    sortOrder: Number(row.sortOrder) || 0,
    walletNumbers: (Array.isArray(row.walletNumbers) ? row.walletNumbers : [])
      .map((item) => String(item || '').trim())
      .filter(Boolean),
  })).sort((a, b) => a.sortOrder - b.sortOrder)
}

export async function probeNetwork() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
  if (netFails >= 2) return false
  if (!hasSession() && !accessToken) return true
  if (!accessToken) {
    try {
      await refreshSession()
      return true
    } catch {
      return false
    }
  }
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 4000)
  try {
    const response = await fetch(`${API}/auth/me`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (response.status > 0) netFails = 0
    return response.status > 0
  } catch {
    netFails += 1
    return false
  } finally {
    window.clearTimeout(timer)
  }
}

async function send(path, options) {
  if (!accessToken || Date.now() > accessExpiresAt - 30_000) {
    if (getRefreshToken()) await refreshSession()
  }
  if (!accessToken) throw Object.assign(new Error('Session expired'), { status: 401 })

  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    Authorization: `Bearer ${accessToken}`,
    ...(options.headers || {}),
  }
  let response
  try {
    response = await fetch(`${API}${path}`, { method: options.method, body: options.body, headers })
  } catch (error) {
    throw offlineError(error.message)
  }
  if (response.status === 401 && getRefreshToken()) {
    await refreshSession()
    try {
      response = await fetch(`${API}${path}`, {
        method: options.method,
        body: options.body,
        headers: { ...headers, Authorization: `Bearer ${accessToken}` },
      })
    } catch (error) {
      throw offlineError(error.message)
    }
  }
  return parse(response)
}

export async function api(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase()
  const key = `${method} ${path}`
  if (method === 'GET' && !options.fresh) {
    const live = inflightGet.get(key)
    if (live) return live
    const recent = recentGet.get(key)
    if (recent && Date.now() - recent.at < 3000) return recent.value
  }
  if (netFails >= 2 && !options.bypassPause) throw offlineError()

  const run = (async () => {
    try {
      const data = await send(path, options)
      netFails = 0
      if (method === 'GET') recentGet.set(key, { at: Date.now(), value: data })
      return data
    } catch (error) {
      if (error.status == null || error.status === 0) netFails += 1
      throw error
    }
  })()

  if (method === 'GET') {
    inflightGet.set(key, run)
    run.finally(() => inflightGet.delete(key)).catch(() => {})
  }
  return run
}

export function hasSession() {
  return Boolean(getRefreshToken())
}

export function channelFromOrderCode(code = '') {
  const key = String(code || '').toUpperCase().replace(/[\s-]+/g, '_')
  if (key === 'TAKE_AWAY' || key === 'TAKEAWAY') return 'takeaway'
  if (key === 'DELIVERY') return 'delivery'
  if (key === 'FOOD_PANDA' || key === 'FOODPANDA') return 'foodpanda'
  if (key === 'BITES' || key === 'BITE') return 'bite'
  if (key === 'DINE_IN' || key === 'DINEIN') return 'dine-in'
  if (['dine-in', 'takeaway', 'delivery', 'foodpanda', 'bite'].includes(code)) return code
  return 'dine-in'
}

export function normalizeOrderTypeCode(value = '') {
  const channel = channelFromOrderCode(value)
  const byChannel = {
    'dine-in': 'DINE_IN',
    takeaway: 'TAKE_AWAY',
    delivery: 'DELIVERY',
    foodpanda: 'FOOD_PANDA',
    bite: 'BITES',
  }
  const raw = String(value || '').toUpperCase().replace(/[\s-]+/g, '_')
  if (raw === 'FOODPANDA') return 'FOOD_PANDA'
  if (raw === 'BITE') return 'BITES'
  if (['DINE_IN', 'TAKE_AWAY', 'DELIVERY', 'FOOD_PANDA', 'BITES'].includes(raw)) return raw
  return byChannel[channel] || 'DINE_IN'
}

export function mapRestaurantOrderTypes(rows = []) {
  const list = Array.isArray(rows) ? rows : []
  return list.map((row) => {
    const code = normalizeOrderTypeCode(row.code || row.id || '')
    return {
      id: String(row.id ?? code),
      code,
      label: row.name || code.replace(/_/g, ' '),
      channel: channelFromOrderCode(code),
    }
  }).filter((row) => row.code)
}

export function channelPrice(prices, orderType) {
  if (!prices || typeof prices !== 'object') return Number(prices) || 0
  const channel = channelFromOrderCode(orderType)
  if (channel === 'takeaway') return Number(prices.takeAway ?? prices.takeaway ?? prices.dineIn) || 0
  if (channel === 'delivery' || channel === 'foodpanda' || channel === 'bite') {
    return Number(prices.delivery ?? prices.dineIn) || 0
  }
  return Number(prices.dineIn ?? prices.takeAway ?? prices.delivery) || 0
}

export function mapCatalog(categories = [], orderType = 'DINE_IN') {
  const cats = [{ id: 'all', name: 'All' }]
  const products = []
  let index = 0

  for (const category of categories) {
    const categoryId = String(category.id)
    cats.push({
      id: categoryId,
      name: category.name || 'Menu',
      image: category.imageUrl || category.image || '',
    })

    for (const item of category.items || []) {
      const base = channelPrice(item.prices, orderType)
      const variations = (item.variations || []).map((row) => ({
        id: String(row.id),
        name: row.name,
        price: channelPrice(row.prices, orderType) - base,
        choiceGroups: mapGroups(row.choiceGroups, orderType, `var:${row.id}`),
      }))
      const choiceGroups = mapGroups(item.choiceGroups, orderType, 'item')
      const dealChoices = (item.dealItems || []).flatMap((deal, dealIndex) => {
        const own = deal.choiceGroups || []
        const fromVariation = deal.variation?.choiceGroups || []
        const seen = new Set(own.map((group) => String(group.id)))
        const merged = [
          ...own,
          ...fromVariation.filter((group) => !seen.has(String(group.id))),
        ]
        return mapGroups(
          merged,
          orderType,
          `deal:${dealIndex}:${deal.id || deal.menuItemId || dealIndex}`,
          deal.name || '',
        )
      })
      products.push({
        id: String(item.id),
        code: item.sku || item.code || `MI-${item.id}`,
        name: item.name,
        category: categoryId,
        categoryName: category.name || 'Menu',
        price: base,
        prices: item.prices || {},
        station: item.kitchenName || item.station || '',
        available: item.isActive !== false && item.status !== 'inactive',
        popular: Boolean(item.isFavorite) || index < 6,
        featured: index === 0,
        description: item.description || item.ingredient || '',
        image: catalogImage(item),
        isDeal: Boolean(item.isDeal),
        dealItems: item.dealItems || [],
        variations,
        choiceGroups: [...choiceGroups, ...dealChoices],
        addons: [],
      })
      index += 1
    }
  }

  return { categories: cats, products }
}

function catalogImage(row) {
  const raw = String(row?.imageUrl || row?.image || '').trim()
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw) || raw.startsWith('data:') || raw.startsWith('blob:')) return raw
  const origin = (import.meta.env.VITE_API_URL || 'https://rms-api.unfoldpk.com/api/v1')
    .replace(/\/api\/v1\/?$/, '')
    .replace(/\/$/, '')
  return raw.startsWith('/') ? `${origin}${raw}` : `${origin}/uploads/${raw.replace(/^\/+/, '')}`
}

function mapGroups(groups = [], orderType, scope = 'item', owner = '') {
  return (groups || []).map((group, index) => ({
    id: String(group.id),
    instanceKey: `${scope}:${index}@@${group.id}`,
    owner,
    name: group.name,
    required: Number(group.minChoices) > 0,
    minChoices: Number(group.minChoices) || 0,
    maxChoices: Number(group.maxChoices) || 1,
    options: (group.choices || []).map((choice) => ({
      id: String(choice.id),
      name: choice.name,
      price: channelPrice(choice.prices, orderType),
      image: choice.imageUrl || choice.image || '',
    })),
  }))
}

// Back-compat aliases used by older mock code paths.
export function getToken() {
  return accessToken || getRefreshToken()
}

export function setToken(token) {
  if (!token) clearSession()
}
