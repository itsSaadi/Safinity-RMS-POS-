import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { OPENING_FLOAT, seedExpenses } from '../data/seed'
import {
  apiStatusToPrep,
  asList,
  branchUsesKitchen,
  buildOrderItemsPayload,
  can,
  canEditOrder,
  canUserEditOrder,
  cancelOrder as cancelOrderApi,
  channelFromOrderCode,
  isClosedOnToday,
  objectIdOrNull,
  clearStoredDesk,
  createCustomer,
  updateCustomer,
  createOrder,
  fetchBranches,
  fetchCatalog,
  fetchCurrentShift,
  fetchCustomers,
  fetchDeliveryCharges,
  fetchDiscounts,
  fetchMe,
  fetchOrders,
  fetchPaymentTypes,
  fetchVouchers,
  fetchRiders,
  fetchTables,
  fetchWaiters,
  clearGetCache,
  getStoredBranchId,
  getStoredBranches,
  getStoredCart,
  getStoredDesk,
  getStoredOrders,
  getStoredUser,
  hasSession,
  login,
  logout,
  openCashierShift as openCashierShiftApi,
  closeCashierShift as closeCashierShiftApi,
  mapCatalog,
  mapDeliveryCharges,
  mapOrder,
  mapPaymentTypes,
  mapRestaurantOrderTypes,
  mapRiders,
  mapTables,
  mapWaiters,
  normalizeOrderTypeCode,
  payOrder as payOrderApi,
  prepToApiStatus,
  probeNetwork,
  quoteDeliveryCharge,
  rememberUser,
  resetServerPause,
  responseMeta,
  serverIsPaused,
  setStoredBranchId,
  setStoredBranches,
  setStoredCart,
  setStoredDesk,
  setStoredOrders,
  updateOrder as updateOrderApi,
  updateOrderStatus,
} from '../api'
import { PAYMENT_METHODS as FALLBACK_PAYMENT_METHODS } from '../data/catalog'
import { isLocalOrderId, isNetworkError, overlayOrderPatches, pendingForBranch, readManualOffline, readOfflineQueue, readOrderPatches, writeManualOffline, writeOfflineQueue, writeOrderPatches } from '../offlineQueue'
import { hydrateChoiceMap, lineGroups } from '../utils/choices'
import { closedCartMessage, isTodayBoardOpen, readBranchGate } from '../utils/branchHours'
import { orderLabel, uid } from '../utils/format'
import { computePromoDiscount, mapPromos, voucherAvailable } from '../utils/promos'
import { itemSignature } from '../utils/printInvoice'
import { printPlacedOrder } from '../printing/printOrder'
import { watchPrintSettings } from '../printing/printSettings'

const PosContext = createContext(null)

function shiftRecordId(shift) {
  const id = shift?.id || shift?._id
  return id ? String(id) : ''
}

function initialShiftSnapshot() {
  const branch = getStoredUser()?.branch
  if (!branch?.isShift) return { isShift: false, currentShift: null }
  return { isShift: true, currentShift: branch.currentShift || null }
}

const emptyCart = {
  lines: [],
  orderType: 'TAKE_AWAY',
  paymentTypeId: '',
  tableId: '',
  waiterId: '',
  waiter: '',
  zoneId: '',
  customerId: '',
  customer: '',
  phone: '',
  email: '',
  address: '',
  addressLat: '',
  addressLng: '',
  deliveryDistanceKm: '',
  deliveryRadiusKm: '',
  deliveryRadiusChargeId: '',
  rider: '',
  riderId: '',
  externalRef: '',
  notes: '',
  discount: 0,
  discountId: '',
  voucherId: '',
  quote: null,
}

function cartNoteText(notes = '') {
  return String(notes || '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/^Guest:\s+/i.test(line) && !/^Ref:\s+/i.test(line) && !/^\[payment\]/i.test(line))
    .join('\n')
    .trim()
}

const fallbackPaymentTypes = FALLBACK_PAYMENT_METHODS.map((item) => ({
  ...item,
  kind: item.id,
  code: item.id,
}))

const fallbackOrderTypes = mapRestaurantOrderTypes([
  { id: 1, code: 'DINE_IN', name: 'Dine In' },
  { id: 2, code: 'TAKE_AWAY', name: 'Take Away' },
  { id: 3, code: 'DELIVERY', name: 'Delivery' },
  { id: 4, code: 'FOOD_PANDA', name: 'Foodpanda' },
  { id: 5, code: 'BITES', name: 'Bites' },
])

function readCart() {
  const stored = getStoredCart()
  if (!stored || typeof stored !== 'object') return { ...emptyCart }
  const lines = Array.isArray(stored.lines) ? stored.lines : []
  // Empty ticket: never restore a prior table/customer/waiter/etc.
  if (!lines.length) return { ...emptyCart }
  return {
    ...emptyCart,
    ...stored,
    orderType: normalizeOrderTypeCode(stored.orderType || emptyCart.orderType),
    lines,
  }
}

function freshCart(overrides = {}) {
  return { ...emptyCart, ...overrides }
}

async function resolveSessionUser(seed) {
  try {
    const me = await fetchMe()
    return me.user || me
  } catch {
    return seed
  }
}

const DELIVERY_CHANNELS = new Set(['delivery', 'foodpanda', 'bite'])

export function cartCharges(cart, fees = {}) {
  const channel = channelFromOrderCode(cart?.orderType)
  const deliveryLike = DELIVERY_CHANNELS.has(channel)
  const service = cart?.serviceCharge == null || cart?.serviceCharge === ''
    ? Math.max(0, Number(fees.serviceFee) || 0)
    : Math.max(0, Number(cart.serviceCharge) || 0)
  let delivery = 0
  if (deliveryLike) {
    if (cart?.deliveryCharge != null && cart?.deliveryCharge !== '') {
      delivery = Math.max(0, Number(cart.deliveryCharge) || 0)
    } else if (!fees.hasTiers) {
      delivery = Math.max(0, Number(fees.deliveryFee) || 0)
    }
  }
  return { service, delivery }
}

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100
}

export function resolveTaxPercent(paymentType, { cashTaxPercent = 0, cardTaxPercent = 0, method } = {}) {
  const kind = String(paymentType?.kind || method || '').toLowerCase()
  const typeTax = Number(paymentType?.tax)
  const typeRate = Number.isFinite(typeTax) && typeTax > 0 ? typeTax : 0
  const cashRate = Math.max(0, Number(cashTaxPercent) || 0)
  const cardRate = Math.max(0, Number(cardTaxPercent) || 0)
  // Cash and card follow the branch rates. Other methods use their own payment-type rate.
  if (kind === 'card') return cardRate || typeRate
  if (kind === 'cash' || kind === 'later' || !kind) return cashRate || typeRate
  return typeRate || cashRate
}

export function summarize(cart, taxPercent = 0, taxInclusive = false, fees = {}) {
  const count = cart.lines.reduce((sum, line) => sum + line.qty, 0)
  const subtotal = roundMoney(cart.lines.reduce((sum, line) => sum + line.unitPrice * line.qty, 0))
  const discount = Math.min(subtotal, roundMoney(Math.max(0, Number(cart.discount) || 0)))
  const { service, delivery } = cartCharges(cart, fees)
  const afterDiscount = roundMoney(Math.max(0, subtotal - discount))
  const percent = Math.max(0, Number(taxPercent) || 0)
  const inclusive = Boolean(taxInclusive)
  // Exclusive: tax is added on top. Inclusive: tax is taken out of the same price.
  const tax = percent > 0
    ? (inclusive
      ? roundMoney((afterDiscount * percent) / (100 + percent))
      : roundMoney((afterDiscount * percent) / 100))
    : 0
  const total = inclusive
    ? roundMoney(afterDiscount + service + delivery)
    : roundMoney(afterDiscount + tax + service + delivery)
  return {
    subtotal,
    discount,
    service,
    delivery,
    tax,
    taxPercent: percent,
    taxInclusive: inclusive,
    total,
    count,
  }
}

function isOpenOrder(order) {
  return !isClosedOnToday(order)
}

function mergeOrderReadyFlags(incoming, previous = []) {
  const prevMap = new Map(previous.map((order) => [order.id, order]))
  return incoming.map((order) => {
    const old = prevMap.get(order.id)
    if (!old) return order
    // List endpoints often omit line items — keep the fuller copy we already have.
    const nextItems = order.items?.length ? order.items : (old.items || [])
    return {
      ...order,
      customer: order.customer || old.customer || '',
      phone: order.phone || old.phone || '',
      isEdited: Boolean(order.isEdited || old.isEdited),
      items: nextItems.map((item) => {
        const match = (old.items || []).find((row) => row.id === item.id)
        return match ? { ...item, ready: Boolean(match.ready) } : item
      }),
    }
  })
}

function readSeedDesk() {
  return getStoredDesk(getStoredBranchId())
}

export function PosProvider({ children }) {
  const seedDesk = useRef(readSeedDesk())
  const seedOrders = useRef(getStoredOrders(getStoredBranchId()))
  const seedBranches = useRef(getStoredBranches())
  const [theme, setTheme] = useState('light')
  const [user, setUser] = useState(() => getStoredUser())
  const [branchShift, setBranchShift] = useState(initialShiftSnapshot)
  const [booting, setBooting] = useState(() => hasSession() && !getStoredUser())
  const [deskError, setDeskError] = useState('')
  const [branches, setBranches] = useState(() => seedBranches.current?.list || [])
  const [branchId, setBranchId] = useState(getStoredBranchId())
  const [branchLabel, setBranchLabel] = useState(() => {
    const row = (seedBranches.current?.list || []).find((item) => String(item.id) === String(getStoredBranchId()))
    return row?.name || row?.label || ''
  })
  const [taxInclusive, setTaxInclusive] = useState(false)
  const [kitchenEnabled, setKitchenEnabled] = useState(() => branchUsesKitchen(getStoredUser()?.branch))
  const [cashTaxPercent, setCashTaxPercent] = useState(0)
  const [cardTaxPercent, setCardTaxPercent] = useState(0)
  const [deliveryFee, setDeliveryFee] = useState(0)
  const [serviceFee, setServiceFee] = useState(0)
  const [deliveryCharges, setDeliveryCharges] = useState(() => seedDesk.current?.deliveryCharges || [])
  const queueRef = useRef(readOfflineQueue())
  const patchRef = useRef(readOrderPatches())
  const ordersRef = useRef([])
  const historyRef = useRef([])
  const [offlineQueue, setOfflineQueue] = useState(queueRef.current)
  const [orderPatches, setOrderPatches] = useState(patchRef.current)
  const [manualOffline, setManualOfflineState] = useState(readManualOffline)
  const [networkOnline, setNetworkOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false))
  const [syncing, setSyncing] = useState(false)
  const manualRef = useRef(manualOffline)
  const onlineRef = useRef(networkOnline)
  const syncingRef = useRef(false)
  const syncQueueRef = useRef(async () => {})
  manualRef.current = manualOffline
  onlineRef.current = networkOnline
  const offline = manualOffline || !networkOnline

  const replaceQueue = (next) => {
    const value = typeof next === 'function' ? next(queueRef.current) : next
    queueRef.current = value
    writeOfflineQueue(value)
    setOfflineQueue(value)
    return value
  }

  const replacePatches = (next) => {
    const value = typeof next === 'function' ? next(patchRef.current) : next
    patchRef.current = value
    writeOrderPatches(value)
    setOrderPatches(value)
    return value
  }

  const [products, setProducts] = useState(() => (
    seedDesk.current?.catalog?.length
      ? mapCatalog(seedDesk.current.catalog, normalizeOrderTypeCode(readCart().orderType)).products
      : []
  ))
  const [categories, setCategories] = useState(() => (
    seedDesk.current?.catalog?.length
      ? mapCatalog(seedDesk.current.catalog, normalizeOrderTypeCode(readCart().orderType)).categories
      : [{ id: 'all', name: 'All' }]
  ))
  const [tables, setTables] = useState(() => seedDesk.current?.tables || [])
  const [waiters, setWaiters] = useState(() => seedDesk.current?.waiters || [])
  const [zones, setZones] = useState([])
  const [paymentTypes, setPaymentTypes] = useState(() => seedDesk.current?.paymentTypes?.length ? seedDesk.current.paymentTypes : fallbackPaymentTypes)
  const [discounts, setDiscounts] = useState(() => mapPromos(getStoredUser()?.branch?.discounts))
  const [vouchers, setVouchers] = useState(() => mapPromos(getStoredUser()?.branch?.vouchers).filter(voucherAvailable))
  const [cart, setCart] = useState(readCart)
  const [orders, setOrders] = useState(() => {
    if (!isTodayBoardOpen(getStoredUser()?.branch)) return []
    return overlayOrderPatches(seedOrders.current?.orders || [], readOrderPatches(), getStoredBranchId()).filter(isOpenOrder)
  })
  const [history, setHistory] = useState(() => overlayOrderPatches(seedOrders.current?.orders || [], readOrderPatches(), getStoredBranchId()))
  ordersRef.current = orders
  historyRef.current = history

  const knownOrder = (orderId) => (
    ordersRef.current.find((row) => row.id === orderId)
    || historyRef.current.find((row) => row.id === orderId)
    || patchRef.current.find((row) => row.orderId === orderId)?.order
    || null
  )

  const saveOrderPatch = (orderId, change) => {
    replacePatches((current) => {
      const prev = current.find((row) => row.orderId === orderId) || { orderId, branchId }
      const next = {
        ...prev,
        ...change,
        orderId,
        branchId: change.branchId || prev.branchId || branchId,
        at: Date.now(),
        error: '',
      }
      if (change.cancel) {
        next.status = ''
        next.pay = null
      }
      if (change.order) next.order = { ...change.order, id: orderId, pendingSync: true }
      return [...current.filter((row) => row.orderId !== orderId), next]
    })
  }

  const [ordersLoading, setOrdersLoading] = useState(false)
  const [expenses, setExpenses] = useState(seedExpenses)
  const [riders, setRiders] = useState(() => seedDesk.current?.riders || [])
  const [recentIds, setRecentIds] = useState([])
  const [toasts, setToasts] = useState([])
  const [closing, setClosing] = useState(null)
  const [collectingId, setCollectingId] = useState(null)
  const [editingOrder, setEditingOrder] = useState(null)
  const [menuLoading, setMenuLoading] = useState(false)
  const [lookupsLoading, setLookupsLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [rawCatalog, setRawCatalog] = useState(() => seedDesk.current?.catalog || [])

  useEffect(() => {
    document.documentElement.classList.remove('dark')
    sessionStorage.setItem('orra-theme', 'light')
  }, [theme])

  const printSessionRef = useRef({ user: null, branchId: '' })
  printSessionRef.current = { user, branchId }
  useEffect(() => watchPrintSettings(() => printSessionRef.current), [])

  useEffect(() => {
    setStoredCart(cart)
  }, [cart])

  const toast = (message, tone = 'ok') => {
    const text = String(message || '').trim()
    if (!text) return
    const id = uid('toast')
    // Replace same message so order-time toasts do not stack repeatedly.
    setToasts((current) => [...current.filter((item) => item.message !== text), { id, message: text, tone }])
    window.setTimeout(() => {
      setToasts((current) => current.filter((item) => item.id !== id))
    }, 2800)
  }

  const dismissToast = (id) => setToasts((current) => current.filter((item) => item.id !== id))

  const applyPromosFromBranch = (branch) => {
    const nextDiscounts = mapPromos(branch?.discounts)
    const nextVouchers = mapPromos(branch?.vouchers).filter(voucherAvailable)
    setDiscounts(nextDiscounts)
    setVouchers(nextVouchers)
    return { discounts: nextDiscounts, vouchers: nextVouchers }
  }

  const loadPromos = async (selectedBranchId = branchId, person = user) => {
    if (!selectedBranchId || !person) {
      setDiscounts([])
      setVouchers([])
      return { discounts: [], vouchers: [] }
    }
    const fromBranch = applyPromosFromBranch(person.branch)
    const canDiscount = can(person, 'discount:read') || person.role === 'SUPER_ADMIN'
    const canVoucher = can(person, 'voucher:read') || person.role === 'SUPER_ADMIN'
    if (!canDiscount && !canVoucher) return fromBranch
    try {
      const [discountPayload, voucherPayload] = await Promise.all([
        canDiscount ? fetchDiscounts({ branchId: selectedBranchId, isActive: true }).catch(() => null) : Promise.resolve(null),
        canVoucher ? fetchVouchers({ branchId: selectedBranchId, isActive: true }).catch(() => null) : Promise.resolve(null),
      ])
      const nextDiscounts = discountPayload != null ? mapPromos(asList(discountPayload)) : fromBranch.discounts
      const nextVouchers = voucherPayload != null
        ? mapPromos(asList(voucherPayload)).filter(voucherAvailable)
        : fromBranch.vouchers
      setDiscounts(nextDiscounts)
      setVouchers(nextVouchers)
      setUser((current) => {
        if (!current?.branch) return current
        if (current.branch.id && String(current.branch.id) !== String(selectedBranchId)) return current
        const updated = {
          ...current,
          branch: {
            ...current.branch,
            discounts: nextDiscounts,
            vouchers: nextVouchers,
          },
        }
        rememberUser(updated)
        return updated
      })
      return { discounts: nextDiscounts, vouchers: nextVouchers }
    } catch {
      return fromBranch
    }
  }

  const applyUser = (person) => {
    const next = {
      ...person,
      role_name: person.roleName || person.role_name || person.role || 'Staff',
      requiresItemReduceApproval: Boolean(person.requiresItemReduceApproval),
      permissions: person.permissions || [],
      restaurantId: person.restaurantId || person.restaurant?.id || null,
      restaurant: person.restaurant || null,
    }
    setUser(next)
    rememberUser(next)
    if (next.branch) setKitchenEnabled(branchUsesKitchen(next.branch))
    applyPromosFromBranch(next.branch)

    const enabled = mapRestaurantOrderTypes(next.restaurant?.orderTypes)
    if (enabled.length) {
      setCart((current) => {
        const stillValid = enabled.some((type) => type.code === normalizeOrderTypeCode(current.orderType))
        if (stillValid) {
          return { ...current, orderType: normalizeOrderTypeCode(current.orderType) }
        }
        return { ...current, orderType: enabled[0].code, tableId: '', waiterId: '', zoneId: '', rider: '', riderId: '', externalRef: '' }
      })
    }
    return next
  }

  const orderTypes = useMemo(() => {
    const fromRestaurant = mapRestaurantOrderTypes(user?.restaurant?.orderTypes)
    return fromRestaurant.length ? fromRestaurant : fallbackOrderTypes
  }, [user])

  const applyCatalogRows = (rows, orderType = cart.orderType) => {
    const list = Array.isArray(rows) ? rows : []
    setRawCatalog(list)
    const mapped = mapCatalog(list, normalizeOrderTypeCode(orderType))
    setCategories(mapped.categories)
    setProducts(mapped.products)
  }

  const applyLookups = ({ tables: nextTables = [], waiters: nextWaiters = [], riders: nextRiders = [], paymentTypes: nextPaymentTypes = [] }) => {
    const payments = nextPaymentTypes.length ? nextPaymentTypes : fallbackPaymentTypes
    setTables(nextTables)
    setWaiters(nextWaiters)
    setRiders(nextRiders)
    setPaymentTypes(payments)
    setCart((current) => {
      const matchedPayment = payments.find((type) => type.id === current.paymentTypeId || type.kind === current.paymentTypeId)
      return {
        ...current,
        paymentTypeId: objectIdOrNull(matchedPayment?.id) || '',
        tableId: nextTables.some((row) => row.id === current.tableId) ? current.tableId : '',
        waiterId: nextWaiters.some((row) => row.id === current.waiterId) ? current.waiterId : '',
        riderId: nextRiders.some((row) => row.id === current.riderId) ? current.riderId : '',
        rider: nextRiders.find((row) => row.id === current.riderId)?.name || current.rider || '',
      }
    })
  }

  const refreshTables = async () => {
    if (!branchId || !user) return tables
    const restaurantId = user.restaurantId || user.restaurant?.id
    const rows = await fetchTables(branchId, restaurantId, { fresh: true })
    const next = mapTables(rows)
    setTables(next)
    const cached = getStoredDesk(branchId)
    if (cached) setStoredDesk(branchId, { ...cached, tables: next })
    setCart((current) => (
      current.tableId && !next.some((row) => row.id === current.tableId)
        ? { ...current, tableId: '' }
        : current
    ))
    return next
  }

  const applyDeskCache = (cache, orderType = cart.orderType) => {
    if (!cache) return false
    applyCatalogRows(cache.catalog || [], orderType)
    applyLookups({
      tables: cache.tables || [],
      waiters: cache.waiters || [],
      riders: cache.riders || [],
      paymentTypes: cache.paymentTypes || [],
    })
    if (Array.isArray(cache.deliveryCharges)) setDeliveryCharges(cache.deliveryCharges)
    return true
  }

  const fetchDeskBundle = async (selectedBranchId, person = user) => {
    const restaurantId = person?.restaurantId || person?.restaurant?.id
    const canMenu = can(person, 'menu:read') || person?.role === 'SUPER_ADMIN'
    const canCharges = can(person, 'branch:read') || person?.role === 'SUPER_ADMIN'
    const [catalogPayload, tableRows, waiterRows, riderRows, paymentTypeRows, chargeRows] = await Promise.all([
      canMenu
        ? fetchCatalog(selectedBranchId, restaurantId).catch((error) => {
          if (error.status === 403) toast('No menu access for this account', 'bad')
          throw error
        })
        : Promise.resolve([]),
      fetchTables(selectedBranchId, restaurantId).catch(() => []),
      fetchWaiters(selectedBranchId, restaurantId).catch(() => []),
      fetchRiders(selectedBranchId, restaurantId).catch(() => []),
      fetchPaymentTypes(selectedBranchId, restaurantId).catch(() => []),
      canCharges
        ? fetchDeliveryCharges(selectedBranchId, restaurantId).catch(() => [])
        : Promise.resolve([]),
    ])

    const catalog = Array.isArray(catalogPayload)
      ? catalogPayload
      : catalogPayload?.categories || catalogPayload?.data || []
    const nextTables = mapTables(tableRows)
    const nextWaiters = mapWaiters(waiterRows)
    const nextRiders = mapRiders(riderRows)
    const nextPaymentTypes = mapPaymentTypes(paymentTypeRows)

    return {
      catalog,
      tables: nextTables,
      waiters: nextWaiters,
      riders: nextRiders,
      paymentTypes: nextPaymentTypes,
      deliveryCharges: mapDeliveryCharges(chargeRows),
    }
  }

  const loadBranchData = async (selectedBranchId, person = user, { force = false, orderType = cart.orderType } = {}) => {
    if (!selectedBranchId || !person) {
      setRawCatalog([])
      setProducts([])
      setCategories([{ id: 'all', name: 'All' }])
      applyLookups({ tables: [], waiters: [], riders: [], paymentTypes: [] })
      setDeliveryCharges([])
      return
    }

    if (!force) {
      const cached = getStoredDesk(selectedBranchId)
      if (cached?.savedAt) {
        applyDeskCache(cached, orderType)
        setDeskError('')
        if (!Array.isArray(cached.deliveryCharges) && (can(person, 'branch:read') || person?.role === 'SUPER_ADMIN')) {
          const restaurantId = person.restaurantId || person.restaurant?.id
          fetchDeliveryCharges(selectedBranchId, restaurantId)
            .then((rows) => {
              const deliveryCharges = mapDeliveryCharges(rows)
              setDeliveryCharges(deliveryCharges)
              setStoredDesk(selectedBranchId, { ...cached, deliveryCharges })
            })
            .catch(() => {})
        }
        return
      }
    }

    setMenuLoading(true)
    setLookupsLoading(true)
    try {
      const bundle = await fetchDeskBundle(selectedBranchId, person)
      applyCatalogRows(bundle.catalog, orderType)
      applyLookups(bundle)
      setDeliveryCharges(bundle.deliveryCharges || [])
      setStoredDesk(selectedBranchId, bundle)
      setDeskError('')
    } catch (error) {
      const cached = getStoredDesk(selectedBranchId)
      if (cached?.catalog) {
        applyDeskCache(cached, orderType)
        setDeskError(error.message || 'Using cached menu')
        return
      }
      setRawCatalog([])
      setProducts([])
      setCategories([{ id: 'all', name: 'All' }])
      setDeskError(error.message || 'Could not load desk data')
      throw error
    } finally {
      setMenuLoading(false)
      setLookupsLoading(false)
    }
  }

  const shiftStamp = useRef(0)

  const commitShift = (snapshot, selectedBranchId = branchId) => {
    shiftStamp.current += 1
    const next = {
      isShift: Boolean(snapshot?.isShift),
      currentShift: snapshot?.currentShift || null,
    }
    setBranchShift(next)
    setUser((person) => {
      if (!person?.branch) return person
      if (person.branch.id && selectedBranchId && String(person.branch.id) !== String(selectedBranchId)) return person
      const sameFlag = Boolean(person.branch.isShift) === next.isShift
      const sameId = shiftRecordId(person.branch.currentShift) === shiftRecordId(next.currentShift)
      if (sameFlag && sameId) return person
      const updated = {
        ...person,
        branch: {
          ...person.branch,
          isShift: next.isShift,
          currentShift: next.currentShift,
          ...(snapshot?.cashOpeningFloat != null ? { cashOpeningFloat: snapshot.cashOpeningFloat } : {}),
        },
      }
      rememberUser(updated)
      return updated
    })
    return next
  }

  const refreshShift = async () => {
    if (!branchId || !user) return branchShift
    if (!can(user, 'cash_closing:read') && !can(user, 'order:create')) return branchShift
    const data = await fetchCurrentShift(branchId)
    return commitShift({
      isShift: Boolean(data?.isShift),
      currentShift: data?.currentShift || null,
    })
  }

  const openShift = async ({ openingBalance, remarks }) => {
    if (!branchId) throw new Error('Select a branch')
    const amount = Math.max(0, Number(openingBalance) || 0)
    const shift = await openCashierShiftApi({
      branchId,
      openingBalance: amount,
      remarks: String(remarks || '').trim() || undefined,
    })
    return commitShift({
      isShift: true,
      currentShift: shift,
      cashOpeningFloat: amount,
    })
  }

  const closeShift = async ({ denominations, notes }) => {
    const id = shiftRecordId(branchShift?.currentShift)
    if (!id) throw new Error('No open shift')
    const result = await closeCashierShiftApi(id, {
      denominations,
      notes: String(notes || '').trim() || undefined,
    })
    const counted = result?.cashClosing?.counted
    commitShift({
      isShift: true,
      currentShift: null,
      ...(counted != null ? { cashOpeningFloat: counted } : {}),
    })
    return result
  }

  useEffect(() => {
    const branch = user?.branch
    if (!branch) return
    if (branchId && branch.id && String(branch.id) !== String(branchId)) return
    setBranchShift({
      isShift: Boolean(branch.isShift),
      currentShift: branch.currentShift || null,
    })
  }, [user?.branch?.isShift, user?.branch?.currentShift, user?.branch?.id, branchId])

  useEffect(() => {
    if (!branchId || !user) return undefined
    if (!can(user, 'cash_closing:read') && !can(user, 'order:create')) return undefined
    let stop = false
    const stamp = shiftStamp.current
    fetchCurrentShift(branchId)
      .then((data) => {
        if (stop || stamp !== shiftStamp.current) return
        commitShift({
          isShift: Boolean(data?.isShift),
          currentShift: data?.currentShift || null,
        })
      })
      .catch(() => {})
    return () => {
      stop = true
    }
  }, [branchId, user?.id])

  const applyBranchMeta = (branch) => {
    if (!branch) {
      setTaxInclusive(false)
      setKitchenEnabled(true)
      setCashTaxPercent(0)
      setCardTaxPercent(0)
      setDeliveryFee(0)
      setServiceFee(0)
      return
    }
    setTaxInclusive(Boolean(branch.taxInclusive))
    setKitchenEnabled(branchUsesKitchen(branch))
    setCashTaxPercent(Math.max(0, Number(branch.cashTaxPercent) || 0))
    setCardTaxPercent(Math.max(0, Number(branch.cardTaxPercent) || 0))
    setUser((current) => {
      if (!current?.branch) return current
      if (branch.id && current.branch.id && String(branch.id) !== String(current.branch.id)) return current
      const next = {
        ...current,
        branch: {
          ...current.branch,
          taxInclusive: Boolean(branch.taxInclusive),
          cashTaxPercent: Math.max(0, Number(branch.cashTaxPercent) || 0),
          cardTaxPercent: Math.max(0, Number(branch.cardTaxPercent) || 0),
          showBothPaymentInvoices: branch.showBothPaymentInvoices === true,
        },
      }
      rememberUser(next)
      return next
    })
    setDeliveryFee(Math.max(0, Number(branch.deliveryFee) || 0))
    setServiceFee(Math.max(0, Number(branch.serviceFee) || 0))
  }

  const upsertOrder = (mapped) => {
    if (!mapped) return null
    const boardOpen = isTodayBoardOpen(user?.branch)
    setOrders((current) => {
      const without = current.filter((row) => row.id !== mapped.id)
      if (!boardOpen || !isOpenOrder(mapped)) return without
      return [mapped, ...without].sort((a, b) => b.createdAt - a.createdAt)
    })
    setHistory((current) => {
      const without = current.filter((row) => row.id !== mapped.id)
      return [mapped, ...without].sort((a, b) => b.createdAt - a.createdAt)
    })
    return mapped
  }

  const ordersFetchedAt = useRef(
    seedOrders.current?.savedAt && getStoredBranchId()
      ? { [String(getStoredBranchId())]: seedOrders.current.savedAt }
      : {},
  )

  const paintOrders = (selectedBranchId, mapped, person = user) => {
    const boardOpen = isTodayBoardOpen(person?.branch)
    const pending = pendingForBranch(queueRef.current, selectedBranchId)
    const pendingIds = new Set(pending.map((order) => order.id))
    const local = overlayOrderPatches(mapped, patchRef.current, selectedBranchId)
    const all = [...pending, ...local.filter((order) => !pendingIds.has(order.id))]
    // After close: Today stays empty — unpaid are collected from Order History.
    const open = boardOpen
      ? [...pending.filter(isOpenOrder), ...local.filter((order) => isOpenOrder(order) && !pendingIds.has(order.id))]
      : []
    setOrders((current) => mergeOrderReadyFlags(open, boardOpen ? current : []))
    setHistory((current) => mergeOrderReadyFlags(all, current))
  }

  const applyBusinessDayMeta = (meta, person = user) => {
    const day = meta?.businessDay
    if (!day || !person?.branch) return person
    const acceptingOrders = day.acceptingOrders != null ? Boolean(day.acceptingOrders) : person.branch.acceptingOrders
    const next = {
      ...person,
      branch: {
        ...person.branch,
        acceptingOrders,
        businessDay: {
          ...(person.branch.businessDay || {}),
          ...day,
          acceptingOrders,
        },
      },
    }
    setUser((current) => {
      if (!current?.branch) return current
      if (current.branch.id && person.branch.id && String(current.branch.id) !== String(person.branch.id)) return current
      rememberUser(next)
      return { ...current, branch: next.branch }
    })
    return next
  }

  const loadOrders = async (selectedBranchId = branchId, person = user, { force = false, silent = false } = {}) => {
    if (!selectedBranchId || !person) {
      setOrders([])
      setHistory([])
      return
    }
    if (!can(person, 'order:read') && !can(person, 'kitchen:read')) {
      setOrders([])
      setHistory([])
      return
    }
    const cached = getStoredOrders(selectedBranchId)
    const hasCache = Boolean(cached?.orders)
    if (hasCache) paintOrders(selectedBranchId, cached.orders, person)
    const stamp = ordersFetchedAt.current[String(selectedBranchId)] || 0
    if (!force && hasCache && Date.now() - stamp < 20000) return
    if (!silent) setOrdersLoading(true)
    try {
      const payload = await fetchOrders({
        branchId: selectedBranchId,
        restaurantId: person.restaurantId || person.restaurant?.id || undefined,
        limit: 100,
      })
      const meta = responseMeta(payload)
      const nextPerson = meta?.businessDay ? applyBusinessDayMeta(meta, person) : person
      const rows = Array.isArray(payload)
        ? payload
        : payload?.items || payload?.data || payload?.results || []
      const mapped = rows.map((row) => mapOrder(row)).filter(Boolean)
      paintOrders(selectedBranchId, mapped, nextPerson)
      setStoredOrders(selectedBranchId, mapped)
      ordersFetchedAt.current[String(selectedBranchId)] = Date.now()
    } catch (error) {
      if (isNetworkError(error)) {
        setNetworkOnline(false)
        const pending = pendingForBranch(queueRef.current, selectedBranchId)
        if (pending.length) {
          const boardOpen = isTodayBoardOpen(person?.branch)
          if (boardOpen) {
            setOrders((current) => (current.length ? current : pending.filter(isOpenOrder)))
          } else {
            setOrders([])
          }
          setHistory((current) => {
            const ids = new Set(current.map((order) => order.id))
            return [...pending.filter((order) => !ids.has(order.id)), ...current]
          })
        } else if (!isTodayBoardOpen(person?.branch)) {
          setOrders([])
        }
      } else if (!silent && error.status !== 403) toast(error.message || 'Could not load orders', 'bad')
    } finally {
      if (!silent) setOrdersLoading(false)
    }
  }

  const refreshDesk = async () => {
    if (!branchId || !user) return
    resetServerPause()
    clearGetCache()
    setRefreshing(true)
    try {
      clearStoredDesk(branchId)
      const restaurantId = user.restaurantId || user.restaurant?.id
      const branchPayload = await fetchBranches(restaurantId ? { restaurantId } : {})
      const list = Array.isArray(branchPayload)
        ? branchPayload
        : branchPayload?.items || branchPayload?.data || branchPayload?.results || []
      if (list.length) {
        setBranches(list)
        setStoredBranches(list)
        const selected = list.find((row) => String(row.id) === String(branchId))
        if (selected) applyBranchMeta(selected)
      }
      await loadBranchData(branchId, user, { force: true, orderType: cart.orderType })
      await loadOrders(branchId, user, { force: true })
      await loadPromos(branchId, user)
      toast('Menu, lookups, and orders refreshed')
    } catch (error) {
      toast(error.message || 'Could not refresh', 'bad')
    } finally {
      setRefreshing(false)
    }
  }

  const searchCustomers = async (search = '') => {
    if (!user?.restaurantId) return []
    const payload = await fetchCustomers({ restaurantId: user.restaurantId, search })
    const rows = Array.isArray(payload) ? payload : payload?.items || payload?.data || payload?.results || []
    return rows.map((row) => ({
      id: String(row.id || row._id || ''),
      name: row.name || '',
      phone: row.phone || '',
      email: row.email || '',
      address: row.address || '',
    })).filter((row) => row.id && row.id !== 'undefined')
  }

  const addCustomer = async (body) => {
    if (!user?.restaurantId) throw new Error('Restaurant is required')
    const created = await createCustomer({
      restaurantId: user.restaurantId,
      name: body.name,
      phone: body.phone || undefined,
      email: body.email || undefined,
      address: body.address || undefined,
      notes: body.notes || undefined,
      isActive: true,
    })
    return {
      id: String(created.id),
      name: created.name || body.name,
      phone: created.phone || body.phone || '',
      email: created.email || body.email || '',
      address: created.address || body.address || '',
    }
  }

  const editCustomer = async (id, body) => {
    const updated = await updateCustomer(id, body)
    return {
      id: String(updated.id || id),
      name: updated.name || body.name || '',
      phone: updated.phone || body.phone || '',
      email: updated.email || body.email || '',
      address: updated.address || body.address || '',
    }
  }

  const loadDesk = async (seed) => {
    const person = seed?.restaurant?.orderTypes ? seed : await resolveSessionUser(seed)
    const nextUser = applyUser(person)
    setDeskError('')

    if (!can(nextUser, 'branch:read') && nextUser.role !== 'SUPER_ADMIN') {
      setBranches([])
      setDeskError('This account cannot read branches')
      return
    }

    const restaurantId = nextUser.restaurantId || nextUser.restaurant?.id
    const storedBranches = getStoredBranches()
    const branchesFresh = storedBranches?.list?.length && Date.now() - storedBranches.savedAt < 30 * 60 * 1000
    let list = storedBranches?.list || []
    if (!branchesFresh) {
      const branchPayload = await fetchBranches(restaurantId ? { restaurantId } : {})
      list = Array.isArray(branchPayload)
        ? branchPayload
        : branchPayload?.items || branchPayload?.data || branchPayload?.results || []
      setStoredBranches(list)
    }
    setBranches(list)

    const preferred = getStoredBranchId()
    const selected = list.find((row) => String(row.id) === String(preferred)) || list[0]
    if (!selected) {
      setBranchId('')
      setBranchLabel('')
      setProducts([])
      setDeskError('No active branch found')
      return
    }

    setBranchId(String(selected.id))
    setBranchLabel(selected.name || selected.label || 'Branch')
    setStoredBranchId(selected.id)
    applyBranchMeta(selected)

    const enabled = mapRestaurantOrderTypes(nextUser.restaurant?.orderTypes)
    const activeCode = enabled.some((type) => type.code === normalizeOrderTypeCode(cart.orderType))
      ? normalizeOrderTypeCode(cart.orderType)
      : (enabled[0]?.code || 'DINE_IN')

    if (!can(nextUser, 'menu:read') && nextUser.role !== 'SUPER_ADMIN') {
      setRawCatalog([])
      setProducts([])
      setCategories([{ id: 'all', name: 'All' }])
      setDeskError('This account cannot read the menu')
      await loadBranchData(selected.id, nextUser, { force: false, orderType: activeCode }).catch(() => {})
      await loadOrders(selected.id, nextUser).catch(() => {})
      await loadPromos(selected.id, nextUser).catch(() => {})
      return
    }

    await loadBranchData(selected.id, nextUser, { force: false, orderType: activeCode })
    await loadOrders(selected.id, nextUser)
    await loadPromos(selected.id, nextUser)
  }

  useEffect(() => {
    let stop = false
    const boot = async () => {
      if (!hasSession()) {
        if (!stop) setBooting(false)
        return
      }
      const cachedUser = getStoredUser()
      if (cachedUser && !stop) {
        applyUser(cachedUser)
        const selected = (getStoredBranches()?.list || []).find((row) => String(row.id) === String(getStoredBranchId()))
        if (selected) applyBranchMeta(selected)
        setBooting(false)
      }
      try {
        const me = await fetchMe()
        if (stop) return
        await loadDesk(me.user || me)
      } catch (error) {
        if (isNetworkError(error) && (cachedUser || getStoredUser())) {
          if (!stop) setDeskError('Server is not reachable. Showing saved data.')
          return
        }
        if (error.status === 401 || error.status === 403) {
          await logout()
          if (!stop) {
            setUser(null)
            setProducts([])
          }
        }
      } finally {
        if (!stop) setBooting(false)
      }
    }
    boot()
    return () => {
      stop = true
    }
  }, [])

  useEffect(() => {
    if (!rawCatalog.length) return
    const mapped = mapCatalog(rawCatalog, normalizeOrderTypeCode(cart.orderType))
    setCategories(mapped.categories)
    setProducts(mapped.products)
  }, [cart.orderType, rawCatalog])

  const signIn = async (email, password) => {
    resetServerPause()
    clearGetCache()
    const person = await login(email, password)
    clearStoredDesk()
    await loadDesk(person)
  }

  const signOut = async () => {
    await logout()
    clearStoredDesk()
    setUser(null)
    setBranches([])
    setBranchId('')
    setBranchLabel('')
    setTaxInclusive(false)
    setCashTaxPercent(0)
    setCardTaxPercent(0)
    setDeliveryFee(0)
    setServiceFee(0)
    setDeliveryCharges([])
    setRawCatalog([])
    setProducts([])
    setCategories([{ id: 'all', name: 'All' }])
    setTables([])
    setWaiters([])
    setRiders([])
    setPaymentTypes(fallbackPaymentTypes)
    setDiscounts([])
    setVouchers([])
    setOrders([])
    setHistory([])
    setEditingOrder(null)
    setCart(emptyCart)
    setStoredCart(emptyCart)
    setDeskError('')
  }

  const selectBranch = async (id) => {
    const branch = branches.find((row) => String(row.id) === String(id))
    if (!branch) return
    setBranchId(String(branch.id))
    setBranchLabel(branch.name || branch.label || 'Branch')
    setStoredBranchId(branch.id)
    applyBranchMeta(branch)
    await loadBranchData(branch.id, user, { force: false, orderType: cart.orderType })
    await loadOrders(branch.id, user)
    await loadPromos(branch.id, user)
  }

  const withCartPromo = (cartLike) => {
    const discountId = String(cartLike.discountId || '')
    const voucherId = String(cartLike.voucherId || '')
    if (!discountId && !voucherId) {
      return {
        ...cartLike,
        discountId: '',
        voucherId: '',
        discount: 0,
      }
    }
    const discount = discounts.find((row) => row.id === discountId) || null
    const voucher = vouchers.find((row) => row.id === voucherId) || null
    const subtotal = (cartLike.lines || []).reduce(
      (sum, line) => sum + (Number(line.unitPrice) || 0) * (Number(line.qty) || 0),
      0,
    )
    const promo = computePromoDiscount(subtotal, { discount, voucher })
    return {
      ...cartLike,
      discountId: discount?.id || '',
      voucherId: voucher?.id || '',
      discount: promo.totalOff,
    }
  }

  const updateCart = (patch) => setCart((current) => {
    const next = { ...current, ...patch, quote: null }
    if (patch.discountId !== undefined) next.discountId = String(patch.discountId || '')
    if (patch.voucherId !== undefined) next.voucherId = String(patch.voucherId || '')
    return withCartPromo(next)
  })

  const setOrderType = (typeOrCode) => {
    const match = typeof typeOrCode === 'object'
      ? typeOrCode
      : orderTypes.find((type) => type.code === normalizeOrderTypeCode(typeOrCode) || type.id === String(typeOrCode))
    const code = normalizeOrderTypeCode(match?.code || typeOrCode)
    const channel = channelFromOrderCode(code)
    updateCart({
      orderType: code,
      ...(channel !== 'dine-in' ? { tableId: '', waiterId: '' } : {}),
      ...(channel !== 'delivery' ? { zoneId: '', rider: '', riderId: '' } : {}),
      ...(!['foodpanda', 'bite'].includes(channel) ? { externalRef: '' } : {}),
    })
  }

  const refuseClosedCart = () => {
    const gate = readBranchGate(user?.branch)
    if (!gate.closed) return false
    toast(closedCartMessage(gate), 'warn')
    return true
  }

  const addLine = (line) => {
    if (refuseClosedCart()) return
    const key = `${itemSignature(line)}|${String(line.instructions || '').trim().toLowerCase()}`
    setCart((current) => {
      const match = current.lines.find((row) => (
        !row.fromOrder
        && `${itemSignature(row)}|${String(row.instructions || '').trim().toLowerCase()}` === key
      ))
      if (match) {
        return withCartPromo({
          ...current,
          quote: null,
          lines: current.lines.map((row) => (
            row.id === match.id
              ? { ...row, qty: Math.max(1, Number(row.qty) || 1) + Math.max(1, Number(line.qty) || 1) }
              : row
          )),
        })
      }
      return withCartPromo({ ...current, quote: null, lines: [...current.lines, { ...line, id: uid('line') }] })
    })
    setRecentIds((current) => [line.productId, ...current.filter((id) => id !== line.productId)].slice(0, 6))
    toast(`${line.name} added`)
  }

  const updateLine = (lineId, line) => {
    const existing = cart.lines.find((item) => item.id === lineId)
    if (existing && Number(line?.qty) > Number(existing.qty) && refuseClosedCart()) return
    setCart((current) => withCartPromo({
      ...current,
      quote: null,
      lines: current.lines.map((item) => (
        item.id === lineId
          ? { ...line, id: lineId, fromOrder: item.fromOrder, originalQty: item.originalQty, originalKey: item.originalKey }
          : item
      )),
    }))
    toast(`${line.name} updated`)
  }

  const setQty = (lineId, qty) => {
    const existing = cart.lines.find((item) => item.id === lineId)
    if (existing && qty > existing.qty && refuseClosedCart()) return
    setCart((current) => withCartPromo({
      ...current,
      quote: null,
      lines: current.lines.map((line) => (line.id === lineId ? { ...line, qty: Math.max(1, qty) } : line)),
    }))
  }

  const removeLine = (lineId) => {
    setCart((current) => withCartPromo({
      ...current,
      quote: null,
      lines: current.lines.filter((line) => line.id !== lineId),
    }))
  }

  const clearCart = () => {
    setEditingOrder(null)
    // After place/clear: wipe table, waiter, customer, rider, type, payment, notes — full new ticket.
    setCart(freshCart())
  }

  const cancelEditOrder = () => {
    setEditingOrder(null)
    setCart(freshCart())
  }

  const startEditOrder = (order) => {
    if (!order) return false
    if (order.offline || isLocalOrderId(order.id)) {
      toast('This order is waiting to send. It can be edited after it is online.', 'warn')
      return false
    }
    if (!canEditOrder(order)) {
      toast('This order can no longer be edited', 'warn')
      return false
    }
    if (!canUserEditOrder(user, order)) {
      toast('No permission to edit orders', 'bad')
      return false
    }
    const lines = (order.items || []).map((item) => {
      const qty = item.qty || 1
      const product = productById(item.productId)
      const variation = product?.variations?.find((row) => row.id === item.variationId) || null
      const groups = product ? lineGroups(product, variation) : []
      const choiceMap = groups.length ? hydrateChoiceMap(groups, item.choiceMap || {}) : (item.choiceMap || {})
      const line = {
        id: uid('line'),
        productId: item.productId,
        name: item.name,
        code: product?.code || '',
        image: product?.image || '',
        station: item.station || '',
        variationId: item.variationId || null,
        variation: item.variation || null,
        choiceMap,
        choiceGroups: groups.map((group) => ({
          id: group.id,
          instanceKey: group.instanceKey || group.id,
          name: group.name,
          owner: group.owner || '',
          minChoices: group.minChoices,
          maxChoices: group.maxChoices,
        })),
        choices: item.choices || [],
        addonIds: [],
        addons: item.addons || [],
        instructions: item.instructions || '',
        qty,
        unitPrice: item.unitPrice || 0,
      }
      return {
        ...line,
        fromOrder: true,
        originalQty: qty,
        originalKey: itemSignature(line),
      }
    })
    setEditingOrder({
      id: order.id,
      orderNumber: order.orderNumber || orderLabel(order),
      paymentStatus: order.paymentStatus,
      apiStatus: order.apiStatus,
      prepStatus: order.prepStatus,
      tableId: order.tableId || '',
    })
    setCart({
      ...emptyCart,
      lines,
      orderType: normalizeOrderTypeCode(order.type),
      paymentTypeId: order.paymentTypeId || '',
      tableId: order.tableId || '',
      waiterId: order.waiterId || '',
      waiter: order.waiter || '',
      customerId: order.customerId ? String(order.customerId) : '',
      customer: order.customer || '',
      phone: order.phone || '',
      address: order.address || '',
      rider: order.rider || '',
      riderId: order.riderId || '',
      externalRef: order.externalRef || '',
      notes: cartNoteText(order.notes),
      discount: Number(order.discountAmount) || 0,
      discountId: order.discountId || '',
      voucherId: order.voucherId || '',
      serviceCharge: Number(order.serviceCharge) > 0 ? Number(order.serviceCharge) : '',
      deliveryCharge: Number(order.deliveryCharge) > 0 ? Number(order.deliveryCharge) : '',
      deliveryDistanceKm: order.deliveryDistanceKm ?? '',
      deliveryRadiusKm: order.deliveryRadiusKm ?? '',
      deliveryRadiusChargeId: order.deliveryRadiusChargeId || '',
      addressLat: order.addressLat ?? '',
      addressLng: order.addressLng ?? '',
      quote: null,
    })
    toast(`Editing ${orderLabel(order)}`)
    return true
  }

  const buildCartOrderBody = (payment = {}) => {
    const orderType = normalizeOrderTypeCode(cart.orderType)
    const channel = channelFromOrderCode(orderType)
    const deliveryLike = DELIVERY_CHANNELS.has(channel)
    if (channel === 'dine-in' && !cart.tableId) throw new Error('Choose a table')
    if (deliveryLike && !String(cart.address || '').trim()) throw new Error('Add a delivery address')
    if (!cart.lines.length) throw new Error('Add at least one item')
    const fees = { serviceFee, deliveryFee, hasTiers: deliveryCharges.length > 0 }
    if (deliveryLike && fees.hasTiers && !objectIdOrNull(cart.deliveryRadiusChargeId)) {
      throw new Error('Choose a delivery charge')
    }

    const requestedId = payment.method === 'later'
      ? paymentTypes.find((type) => type.kind === 'later')?.id
      : (payment.paymentTypeId || cart.paymentTypeId)
    const paymentTypeId = objectIdOrNull(requestedId)
    const paymentType = paymentTypes.find((type) => type.id === paymentTypeId)
    const taxPercent = payment.taxPercent != null
      ? Number(payment.taxPercent)
      : resolveTaxPercent(paymentType, {
        cashTaxPercent,
        cardTaxPercent,
        method: payment.method || paymentType?.kind,
      })

    return {
      orderType,
      source: 'POS',
      tableId: objectIdOrNull(channel === 'dine-in' ? cart.tableId : null),
      waiterId: objectIdOrNull(cart.waiterId),
      customerId: objectIdOrNull(cart.customerId),
      riderId: objectIdOrNull(deliveryLike ? cart.riderId : null),
      paymentTypeId,
      notes: [
        // Keep guest/customer name on the ticket even when customerId is set (API has no customerName field).
        String(cart.customer || '').trim() ? `Guest: ${String(cart.customer).trim()}` : '',
        cart.externalRef && `Ref: ${cart.externalRef}`,
        String(cart.notes || '').trim(),
        payment.notes,
      ].filter(Boolean).join('\n') || undefined,
      ...(objectIdOrNull(cart.discountId) ? { discountId: objectIdOrNull(cart.discountId) } : {}),
      ...(objectIdOrNull(cart.voucherId) ? { voucherId: objectIdOrNull(cart.voucherId) } : {}),
      taxPercent,
      serviceCharge: cartCharges(cart, fees).service,
      deliveryCharge: deliveryLike ? cartCharges(cart, fees).delivery : 0,
      deliveryDistanceKm: deliveryLike && Number.isFinite(Number(cart.deliveryDistanceKm)) && cart.deliveryDistanceKm !== ''
        ? Number(cart.deliveryDistanceKm)
        : undefined,
      deliveryRadiusChargeId: deliveryLike ? (objectIdOrNull(cart.deliveryRadiusChargeId) || undefined) : undefined,
      deliveryAddress: deliveryLike
        ? {
          line1: String(cart.address).trim(),
          phone: cart.phone || undefined,
          notes: cart.externalRef || undefined,
          lat: Number.isFinite(Number(cart.addressLat)) && cart.addressLat !== '' ? Number(cart.addressLat) : undefined,
          lng: Number.isFinite(Number(cart.addressLng)) && cart.addressLng !== '' ? Number(cart.addressLng) : undefined,
        }
        : null,
      items: buildOrderItemsPayload(cart.lines),
    }
  }

  const pickDeliveryTier = (tier) => {
    if (!tier) return
    setCart((current) => ({
      ...current,
      quote: null,
      deliveryRadiusChargeId: tier.id,
      deliveryRadiusKm: tier.radiusKm,
      deliveryCharge: tier.charge,
    }))
  }

  const quoteDelivery = async ({ distanceKm, lat, lng } = {}) => {
    if (!branchId) return null
    const hasDistance = distanceKm !== '' && distanceKm != null && Number.isFinite(Number(distanceKm))
    const hasPin = lat !== '' && lat != null && lng !== '' && lng != null
    if (!hasDistance && !hasPin) {
      toast('Enter a distance or a map pin', 'warn')
      return null
    }
    try {
      const payload = await quoteDeliveryCharge({
        branchId,
        distanceKm: hasDistance ? Number(distanceKm) : undefined,
        lat: hasPin && !hasDistance ? lat : undefined,
        lng: hasPin && !hasDistance ? lng : undefined,
      })
      const quote = payload?.deliveryCharge != null ? payload : payload?.data
      if (!quote || quote.matched === false) {
        toast('This distance is outside the delivery range', 'warn')
        return null
      }
      setCart((current) => ({
        ...current,
        quote: null,
        deliveryCharge: Number(quote.deliveryCharge) || 0,
        deliveryDistanceKm: quote.deliveryDistanceKm ?? (hasDistance ? Number(distanceKm) : current.deliveryDistanceKm),
        deliveryRadiusKm: quote.deliveryRadiusKm ?? '',
        deliveryRadiusChargeId: quote.deliveryRadiusChargeId ? String(quote.deliveryRadiusChargeId) : '',
      }))
      return quote
    } catch (error) {
      toast(error.message || 'Could not quote delivery', 'bad')
      return null
    }
  }

  const markTableOccupied = (tableId) => {
    if (!tableId) return
    setTables((current) => current.map((table) => (
      table.id === tableId && table.status !== 'OUT_OF_SERVICE'
        ? { ...table, status: 'OCCUPIED' }
        : table
    )))
    setCart((current) => (
      current.tableId === tableId ? { ...current, tableId: '' } : current
    ))
  }

  const saveEditedOrder = async (payment = {}) => {
    if (!editingOrder?.id) throw new Error('No order is being edited')
    if (!user) throw new Error('Sign in first')
    if (!can(user, 'order:update') && !can(user, 'order:create') && user.role !== 'SUPER_ADMIN') {
      throw new Error('This account cannot edit orders')
    }
    const body = buildCartOrderBody(payment)
    const payNow = payment.method && payment.method !== 'later'
    if (payNow && !body.paymentTypeId) throw new Error('Choose a payment type')
    let updated
    try {
      updated = await updateOrderApi(editingOrder.id, body)
    } catch (error) {
      if (error?.status === 409 && /table/i.test(error.message || '')) {
        markTableOccupied(body.tableId)
        throw new Error(error.message || 'This table is already occupied and cannot take another dine-in order')
      }
      throw error
    }
    let mapped = mapOrder(updated, { customer: cart.customer, phone: cart.phone, address: cart.address, isEdited: true })
    mapped = { ...mapped, isEdited: true }

    if (!kitchenEnabled && mapped.apiStatus !== 'DISPATCHED' && mapped.prepStatus !== 'dispatched' && mapped.prepStatus !== 'cancelled') {
      try {
        const staged = await updateOrderStatus(mapped.id, 'DISPATCHED')
        mapped = mapOrder(staged, { customer: cart.customer, phone: cart.phone, address: cart.address, isEdited: true }) || {
          ...mapped,
          prepStatus: 'dispatched',
          apiStatus: 'DISPATCHED',
        }
        mapped = { ...mapped, isEdited: true }
      } catch {
        mapped = { ...mapped, prepStatus: 'dispatched', apiStatus: 'DISPATCHED', isEdited: true }
      }
    }

    if (payNow && mapped.paymentStatus !== 'paid') {
      if (!can(user, 'order:pay') && user.role !== 'SUPER_ADMIN') {
        upsertOrder(mapped)
        clearCart()
        toast('Order updated — no pay permission', 'warn')
        return mapped
      }
      const paymentTypeId = body.paymentTypeId
      if (!paymentTypeId) throw new Error('Choose a payment type')
      const amountPaid = Math.max(0, Number(payment.received != null ? payment.received : mapped.amount) || 0)
      if (amountPaid <= 0) throw new Error('Enter an amount paid')
      updated = await payOrderApi(mapped.id, {
        paymentTypeId,
        amountPaid,
        amountReturn: Math.max(0, Number(payment.change != null ? payment.change : amountPaid - mapped.amount) || 0),
        notes: payment.wallet || payment.txn || undefined,
      })
      mapped = mapOrder(updated, { customer: cart.customer, phone: cart.phone, address: cart.address, isEdited: true })
      mapped = { ...mapped, isEdited: true }
    }

    upsertOrder(mapped)
    clearCart()
    toast(payNow
      ? `Order ${mapped.orderNumber || orderLabel(mapped)} updated & paid`
      : `Order ${mapped.orderNumber || orderLabel(mapped)} updated`)
    if (payment.print !== false) {
      void printPlacedOrder(mapped, {
        user,
        branchLabel,
        restaurant: user?.restaurant || {},
        productById,
        toast,
        branchId,
        kitchenEnabled,
        printSlips: payment.skipKitchen ? 'customer' : 'both',
      })
    }
    return mapped
  }

  const placeOrder = async (payment = {}) => {
    if (editingOrder?.id) {
      return saveEditedOrder(payment)
    }
    if (!user) throw new Error('Sign in first')
    if (!branchId) throw new Error('Select a branch')
    if (branchShift?.isShift && !shiftRecordId(branchShift.currentShift)) {
      let snapshot = branchShift
      try {
        snapshot = await refreshShift()
      } catch {
        snapshot = branchShift
      }
      if (snapshot?.isShift && !shiftRecordId(snapshot.currentShift)) {
        throw new Error('Open a shift before placing orders')
      }
    }
    if (!can(user, 'order:create') && user.role !== 'SUPER_ADMIN') {
      throw new Error('This account cannot create orders')
    }
    const body = {
      branchId,
      restaurantId: objectIdOrNull(user.restaurantId || user.restaurant?.id) || undefined,
      ...buildCartOrderBody(payment),
    }
    const payNow = payment.method && payment.method !== 'later'
    if (payNow && !body.paymentTypeId) throw new Error('Choose a payment type')
    if (payNow) {
      const amountPaid = Math.max(0, Number(payment.received != null ? payment.received : 0) || 0)
      if (amountPaid <= 0) throw new Error('Enter an amount paid')
    }

    const queueOfflineOrder = (notice) => {
      const localId = `local:${uid('off')}`
      const fees = { serviceFee, deliveryFee, hasTiers: deliveryCharges.length > 0 }
      const totals = summarize(cart, body.taxPercent, taxInclusive, fees)
      const table = tables.find((item) => item.id === cart.tableId)
      const paymentType = paymentTypes.find((item) => item.id === body.paymentTypeId)
      const amountPaid = payNow ? Math.max(0, Number(payment.received) || totals.total) : 0
      const order = {
        id: localId,
        offline: true,
        syncError: '',
        orderNumber: `OFF-${String(Date.now()).slice(-5)}`,
        createdAt: Date.now(),
        customer: cart.customer || '',
        customerId: cart.customerId || '',
        phone: cart.phone || '',
        type: body.orderType,
        source: 'POS',
        table: table?.label || '',
        tableId: cart.tableId || '',
        waiter: cart.waiter || '',
        waiterId: cart.waiterId || '',
        rider: cart.rider || '',
        riderId: cart.riderId || '',
        address: cart.address || '',
        addressLat: cart.addressLat ?? '',
        addressLng: cart.addressLng ?? '',
        externalRef: cart.externalRef || '',
        paymentStatus: payNow ? 'paid' : 'unpaid',
        paymentMethod: payment.method || paymentType?.kind || '',
        paymentTypeId: body.paymentTypeId || '',
        paymentTypeName: paymentType?.label || '',
        received: amountPaid,
        balance: payNow ? 0 : totals.total,
        amount: totals.total,
        amountReturn: payNow ? Math.max(0, Number(payment.change) || 0) : 0,
        prepStatus: kitchenEnabled ? 'new' : 'dispatched',
        apiStatus: kitchenEnabled ? 'PENDING' : 'DISPATCHED',
        taxInclusive,
        taxPercent: body.taxPercent,
        taxAmount: totals.tax,
        subtotal: totals.subtotal,
        discountAmount: totals.discount,
        discountId: cart.discountId || '',
        discountName: discounts.find((row) => row.id === cart.discountId)?.name || '',
        voucherId: cart.voucherId || '',
        voucherCode: vouchers.find((row) => row.id === cart.voucherId)?.code || '',
        voucherName: vouchers.find((row) => row.id === cart.voucherId)?.name || '',
        serviceCharge: totals.service,
        deliveryCharge: totals.delivery,
        deliveryDistanceKm: body.deliveryDistanceKm ?? '',
        deliveryRadiusKm: cart.deliveryRadiusKm ?? '',
        deliveryRadiusChargeId: body.deliveryRadiusChargeId || '',
        notes: body.notes || '',
        items: cart.lines.map((line) => ({ ...line })),
      }
      replaceQueue((current) => [...current, {
        localId,
        branchId,
        createdAt: order.createdAt,
        status: 'PENDING',
        error: '',
        body: {
          ...body,
          notes: [body.notes, `Offline: ${localId}`].filter(Boolean).join('\n'),
        },
        pay: payNow ? {
          paymentTypeId: body.paymentTypeId,
          amountPaid,
          amountReturn: order.amountReturn,
          notes: payment.wallet || payment.txn || undefined,
        } : null,
        order,
      }])
      upsertOrder(order)
      if (order.tableId) {
        setTables((current) => current.map((item) => (
          item.id === order.tableId ? { ...item, status: 'OCCUPIED' } : item
        )))
      }
      clearCart()
      toast(notice)
      return order
    }

    if (offline) {
      return queueOfflineOrder('Saved on this device. It will send when you are back online.')
    }

    let created
    try {
      created = await createOrder(body)
    } catch (error) {
      if (isNetworkError(error)) {
        setNetworkOnline(false)
        onlineRef.current = false
        return queueOfflineOrder('Connection lost. Order saved on this device.')
      }
      if (error?.status === 409 && /table/i.test(error.message || '')) {
        markTableOccupied(body.tableId)
        throw new Error(error.message || 'This table is already occupied and cannot take another dine-in order')
      }
      throw error
    }
    let mapped = mapOrder(created, { customer: cart.customer, phone: cart.phone, address: cart.address })

    // No kitchen at this branch: skip prep stages and mark dispatched.
    if (!kitchenEnabled && mapped.apiStatus !== 'DISPATCHED' && mapped.prepStatus !== 'dispatched' && mapped.prepStatus !== 'cancelled') {
      try {
        const updated = await updateOrderStatus(mapped.id, 'DISPATCHED')
        mapped = mapOrder(updated, { customer: cart.customer, phone: cart.phone, address: cart.address }) || {
          ...mapped,
          prepStatus: 'dispatched',
          apiStatus: 'DISPATCHED',
        }
      } catch {
        mapped = { ...mapped, prepStatus: 'dispatched', apiStatus: 'DISPATCHED' }
      }
    }

    if (payNow) {
      if (!can(user, 'order:pay') && user.role !== 'SUPER_ADMIN') {
        upsertOrder(mapped)
        clearCart()
        toast('Order placed unpaid — no pay permission', 'warn')
        if (payment.print !== false) {
          void printPlacedOrder(mapped, {
            user,
            branchLabel,
            restaurant: user?.restaurant || {},
            productById,
            toast,
            branchId,
            kitchenEnabled,
          })
        }
        return mapped
      }
      if (!body.paymentTypeId) throw new Error('Choose a payment type')
      const amountPaid = Math.max(0, Number(payment.received != null ? payment.received : mapped.amount) || 0)
      if (amountPaid <= 0) throw new Error('Enter an amount paid')
      const paid = await payOrderApi(mapped.id, {
        paymentTypeId: body.paymentTypeId,
        amountPaid,
        amountReturn: Math.max(0, Number(payment.change != null ? payment.change : amountPaid - mapped.amount) || 0),
        notes: payment.wallet || payment.txn || undefined,
      })
      mapped = mapOrder(paid, { customer: cart.customer, phone: cart.phone, address: cart.address })
    }

    upsertOrder(mapped)
    if (mapped.tableId) {
      setTables((current) => current.map((table) => (
        table.id === mapped.tableId ? { ...table, status: 'OCCUPIED' } : table
      )))
    }
    clearCart()
    toast(payNow ? `Order ${mapped.orderNumber} paid` : `Order ${mapped.orderNumber} sent`)
    if (payment.print !== false) {
      void printPlacedOrder(mapped, {
        user,
        branchLabel,
        restaurant: user?.restaurant || {},
        productById,
        toast,
        branchId,
        kitchenEnabled,
      })
    }
    return mapped
  }

  const setPrepStatus = async (orderId, prepOrStatus) => {
    if (!orderId) return
    if (!can(user, 'order:update_status') && !can(user, 'kitchen:update')) {
      toast('No kitchen status permission', 'bad')
      return
    }
    const apiStatus = String(prepOrStatus || '').includes('_') || String(prepOrStatus || '').toUpperCase() === prepOrStatus
      ? String(prepOrStatus).toUpperCase()
      : prepToApiStatus(prepOrStatus)
    if (apiStatus === 'CANCELLED') {
      toast('Use cancel to void an order', 'warn')
      return
    }
    const prep = apiStatusToPrep(apiStatus)
    const stageStatus = () => {
      if (isLocalOrderId(orderId)) {
        replaceQueue((current) => current.map((item) => {
          if (item.localId !== orderId) return item
          const order = { ...item.order, prepStatus: prep, apiStatus }
          upsertOrder(order)
          return { ...item, status: apiStatus, order }
        }))
      } else {
        const base = knownOrder(orderId)
        if (!base) return
        const order = { ...base, prepStatus: prep, apiStatus, pendingSync: true }
        upsertOrder(order)
        saveOrderPatch(orderId, { status: apiStatus, order })
      }
      if (apiStatus === 'READY') {
        const tableId = knownOrder(orderId)?.tableId
        if (tableId) {
          setTables((current) => current.map((table) => (
            table.id === tableId ? { ...table, status: 'AVAILABLE' } : table
          )))
        }
      }
    }
    if (isLocalOrderId(orderId) || offline) {
      stageStatus()
      return
    }
    try {
      const updated = await updateOrderStatus(orderId, apiStatus)
      const mapped = mapOrder(updated)
      upsertOrder(mapped)
      if (mapped.tableId && apiStatus === 'READY') {
        setTables((current) => current.map((table) => (
          table.id === mapped.tableId ? { ...table, status: 'AVAILABLE' } : table
        )))
      }
    } catch (error) {
      if (isNetworkError(error)) {
        onlineRef.current = false
        setNetworkOnline(false)
        stageStatus()
        return
      }
      toast(error.message || 'Could not update status', 'bad')
    }
  }

  const setItemReady = (orderId, itemId, ready) => {
    const apply = (order) => (
      order.id !== orderId
        ? order
        : {
          ...order,
          items: (order.items || []).map((item) => (item.id === itemId ? { ...item, ready: Boolean(ready) } : item)),
        }
    )
    setOrders((current) => current.map(apply))
    setHistory((current) => current.map(apply))
    const patch = patchRef.current.find((row) => row.orderId === orderId)
    if (patch?.order) saveOrderPatch(orderId, { order: apply(patch.order) })
    const queued = queueRef.current.find((row) => row.localId === orderId)
    if (queued?.order) {
      replaceQueue((current) => current.map((item) => (
        item.localId === orderId ? { ...item, order: apply(item.order) } : item
      )))
    }
  }

  const startCollect = (orderId, snapshot) => {
    const current = snapshot?.id ? snapshot : knownOrder(orderId)
    if (current?.hasPendingItems) {
      toast('Accept or reject added items first', 'warn')
      return
    }
    if (snapshot?.id) upsertOrder(snapshot)
    setCollectingId(orderId)
  }
  const cancelCollect = () => setCollectingId(null)

  const settleOrder = async (orderId, payment = {}) => {
    if (!orderId) return null
    if (!can(user, 'order:pay') && user.role !== 'SUPER_ADMIN') {
      toast('No payment permission', 'bad')
      return null
    }
    const paymentTypeId = payment.paymentTypeId
    if (!paymentTypeId) {
      toast('Choose a payment type', 'bad')
      return null
    }
    const waiting = knownOrder(orderId)
    if (waiting?.hasPendingItems) {
      toast('Accept or reject added items first', 'warn')
      return null
    }
    const amountPaid = Math.max(0, Number(payment.received != null ? payment.received : payment.amountPaid) || 0)
    if (amountPaid <= 0) {
      toast('Enter an amount paid', 'bad')
      return null
    }
    const paymentType = paymentTypes.find((item) => item.id === paymentTypeId)
    const stagePay = () => {
      const base = knownOrder(orderId)
      if (!base) return null
      const order = {
        ...base,
        paymentStatus: 'paid',
        paymentTypeId,
        paymentTypeName: paymentType?.label || base.paymentTypeName,
        paymentMethod: payment.method || paymentType?.kind || base.paymentMethod,
        received: amountPaid,
        balance: 0,
        amountReturn: Math.max(0, Number(payment.change) || 0),
        pendingSync: !isLocalOrderId(orderId),
      }
      const pay = {
        paymentTypeId,
        amountPaid,
        amountReturn: order.amountReturn,
        notes: payment.notes || payment.wallet || payment.txn || undefined,
      }
      if (isLocalOrderId(orderId)) {
        replaceQueue((current) => current.map((item) => (
          item.localId === orderId ? { ...item, order, pay } : item
        )))
      } else {
        saveOrderPatch(orderId, { pay, order })
      }
      upsertOrder(order)
      setCollectingId(null)
      toast('Payment saved on this device. It will send when you are back online.')
      void printPlacedOrder(order, {
        user,
        branchLabel,
        restaurant: user?.restaurant || {},
        productById,
        toast,
        branchId,
        kitchenEnabled,
        printSlips: 'customer',
      })
      return order
    }
    if (isLocalOrderId(orderId) || offline) return stagePay()
    try {
      const existing = orders.find((row) => row.id === orderId) || history.find((row) => row.id === orderId)
      const paid = await payOrderApi(orderId, {
        paymentTypeId,
        amountPaid,
        amountReturn: Math.max(0, Number(payment.change != null ? payment.change : amountPaid - (existing?.amount || 0)) || 0),
        notes: payment.notes || payment.wallet || payment.txn || undefined,
      })
      const mapped = mapOrder(paid, {
        customer: existing?.customer,
        phone: existing?.phone,
        address: existing?.address,
      })
      const withChange = {
        ...mapped,
        amountReturn: Math.max(0, Number(payment.change != null ? payment.change : mapped.amountReturn) || 0),
        change: Math.max(0, Number(payment.change != null ? payment.change : mapped.amountReturn) || 0),
        received: amountPaid,
      }
      upsertOrder(withChange)
      setCollectingId(null)
      toast(`Payment recorded for ${mapped.orderNumber}`)
      void printPlacedOrder(withChange, {
        user,
        branchLabel,
        restaurant: user?.restaurant || {},
        productById,
        toast,
        branchId,
        kitchenEnabled,
        printSlips: 'customer',
      })
      return withChange
    } catch (error) {
      if (isNetworkError(error)) {
        onlineRef.current = false
        setNetworkOnline(false)
        return stagePay()
      }
      toast(error.message || 'Payment failed', 'bad')
      throw error
    }
  }

  const cancelOrder = async (orderId, reason = '') => {
    if (!orderId) return null
    if (!can(user, 'order:cancel') && user.role !== 'SUPER_ADMIN') {
      toast('No cancel permission', 'bad')
      return null
    }
    const stageCancel = () => {
      const base = knownOrder(orderId)
      const mapped = base
        ? { ...base, prepStatus: 'cancelled', apiStatus: 'CANCELLED', paymentStatus: 'cancelled', pendingSync: !isLocalOrderId(orderId) }
        : null
      if (isLocalOrderId(orderId)) {
        replaceQueue((current) => current.filter((item) => item.localId !== orderId))
      } else if (mapped) {
        saveOrderPatch(orderId, { cancel: { reason }, order: mapped })
      }
      if (mapped) upsertOrder(mapped)
      if (mapped?.tableId) {
        setTables((current) => current.map((table) => (
          table.id === mapped.tableId ? { ...table, status: 'AVAILABLE' } : table
        )))
      }
      toast(`Order ${mapped?.orderNumber || ''} cancelled`.trim())
      return mapped
    }
    if (isLocalOrderId(orderId) || offline) return stageCancel()
    try {
      const updated = await cancelOrderApi(orderId, { reason })
      const mapped = mapOrder(updated)
      upsertOrder(mapped)
      if (mapped.tableId) {
        setTables((current) => current.map((table) => (
          table.id === mapped.tableId ? { ...table, status: 'AVAILABLE' } : table
        )))
      }
      toast(`Order ${mapped.orderNumber} cancelled`)
      return mapped
    } catch (error) {
      if (isNetworkError(error)) {
        onlineRef.current = false
        setNetworkOnline(false)
        return stageCancel()
      }
      toast(error.message || 'Could not cancel', 'bad')
      throw error
    }
  }

  const addExpense = (expense) => {
    setExpenses((current) => [{ ...expense, id: uid('ex'), at: Date.now() }, ...current])
    toast('Expense recorded')
  }

  const setRiderStatus = (riderId, status) => {
    setRiders((current) => current.map((rider) => (rider.id === riderId ? { ...rider, status } : rider)))
  }

  const toastRef = useRef(toast)
  toastRef.current = toast

  syncQueueRef.current = async () => {
    if (syncingRef.current || manualRef.current) return
    const waiting = queueRef.current.filter((item) => item?.body && !item.error)
    const patches = patchRef.current.filter((item) => item?.orderId && !item.error && !isLocalOrderId(item.orderId))
    if (!waiting.length && !patches.length) return
    syncingRef.current = true
    setSyncing(true)
    let sent = 0
    try {
      for (const patch of patches) {
        if (manualRef.current || !onlineRef.current) break
        try {
          let latest = null
          if (patch.cancel) {
            latest = await cancelOrderApi(patch.orderId, { reason: patch.cancel.reason || '' })
          } else {
            if (patch.status) latest = await updateOrderStatus(patch.orderId, patch.status)
            if (patch.pay?.paymentTypeId) latest = await payOrderApi(patch.orderId, patch.pay)
          }
          const mapped = mapOrder(latest, { customer: patch.order?.customer, phone: patch.order?.phone })
          replacePatches((current) => current.filter((row) => row.orderId !== patch.orderId))
          if (mapped) upsertOrder({ ...mapped, pendingSync: false })
          sent += 1
        } catch (error) {
          if (isNetworkError(error)) {
            onlineRef.current = false
            setNetworkOnline(false)
            toastRef.current('Connection lost while sending saved changes', 'warn')
            break
          }
          const message = error.message || 'Could not send a saved change'
          replacePatches((current) => current.map((row) => (
            row.orderId === patch.orderId ? { ...row, error: message } : row
          )))
          toastRef.current(message, 'bad')
        }
      }
      if (!onlineRef.current || manualRef.current) return
      for (const item of waiting) {
        if (manualRef.current || !onlineRef.current) break
        try {
          let created = await createOrder(item.body)
          const createdId = created?.id || created?._id
          if (item.pay?.paymentTypeId && createdId) {
            created = await payOrderApi(createdId, item.pay)
          }
          const status = String(item.status || 'PENDING').toUpperCase()
          const currentId = created?.id || created?._id || createdId
          if (currentId && status && status !== 'PENDING' && status !== 'RECEIVED') {
            try {
              created = await updateOrderStatus(currentId, status)
            } catch {
              // The order is saved. Kitchen can move it if the status update did not land.
            }
          }
          const mapped = mapOrder(created, { customer: item.order?.customer, phone: item.order?.phone, address: item.order?.address })
          replaceQueue((current) => current.filter((row) => row.localId !== item.localId))
          setOrders((current) => {
            const without = current.filter((row) => row.id !== item.localId && row.id !== mapped?.id)
            if (mapped && isOpenOrder(mapped)) return [mapped, ...without].sort((a, b) => b.createdAt - a.createdAt)
            return without
          })
          setHistory((current) => {
            const without = current.filter((row) => row.id !== item.localId && row.id !== mapped?.id)
            return mapped ? [mapped, ...without].sort((a, b) => b.createdAt - a.createdAt) : without
          })
          sent += 1
        } catch (error) {
          if (isNetworkError(error)) {
            onlineRef.current = false
            setNetworkOnline(false)
            toastRef.current('Connection lost while sending saved orders', 'warn')
            break
          }
          const message = error.message || 'Could not send a saved order'
          replaceQueue((current) => current.map((row) => (
            row.localId === item.localId
              ? { ...row, error: message, order: { ...row.order, syncError: message } }
              : row
          )))
          const failed = queueRef.current.find((row) => row.localId === item.localId)
          if (failed?.order) upsertOrder(failed.order)
          toastRef.current(message, 'bad')
        }
      }
      if (sent) toastRef.current(sent === 1 ? '1 saved order sent' : `${sent} saved orders sent`)
    } finally {
      syncingRef.current = false
      setSyncing(false)
    }
  }

  useEffect(() => {
    if (!user) return undefined
    let stop = false
    let seen = false
    const check = async () => {
      const online = await probeNetwork()
      if (stop) return
      const was = onlineRef.current
      onlineRef.current = online
      setNetworkOnline(online)
      if (!seen) {
        seen = true
        if (!online) toastRef.current('No connection. New orders stay on this device.')
      } else if (was && !online) {
        toastRef.current('No connection. New orders stay on this device.')
      } else if (!was && online && !manualRef.current) {
        toastRef.current((queueRef.current.length || patchRef.current.length) ? 'Back online. Sending saved orders…' : 'Back online')
      }
      const pendingSync = queueRef.current.some((item) => item?.body && !item.error)
        || patchRef.current.some((item) => item?.orderId && !item.error)
      if (online && !manualRef.current && pendingSync) {
        syncQueueRef.current()
      }
    }
    const onOffline = () => {
      if (!onlineRef.current) return
      onlineRef.current = false
      setNetworkOnline(false)
      toastRef.current('No connection. New orders stay on this device.')
    }
    const onOnline = () => {
      resetServerPause()
      check()
    }
    check()
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    const id = window.setInterval(() => {
      if (serverIsPaused()) return
      check()
    }, 90000)
    return () => {
      stop = true
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.clearInterval(id)
    }
  }, [user])

  useEffect(() => {
    if (!branchId) return
    if (!isTodayBoardOpen(user?.branch)) {
      setOrders([])
      return
    }
    const pending = pendingForBranch(queueRef.current, branchId).filter(isOpenOrder)
    if (!pending.length) return
    setOrders((current) => {
      const ids = new Set(current.map((order) => order.id))
      const extra = pending.filter((order) => !ids.has(order.id))
      return extra.length ? [...extra, ...current].sort((a, b) => b.createdAt - a.createdAt) : current
    })
  }, [branchId, user?.branch?.acceptingOrders, user?.branch?.businessDay?.isAfterClose, user?.branch?.businessDay?.acceptingOrders])

  const retrySync = async () => {
    if (syncingRef.current) return
    resetServerPause()
    const online = await probeNetwork()
    onlineRef.current = online
    setNetworkOnline(online)
    if (!online) {
      toast('Still no connection. Saved orders will send when it returns.', 'warn')
      return
    }
    if (manualRef.current) {
      toast('Turn offline mode off to send saved orders.', 'warn')
      return
    }
    replaceQueue((current) => current.map((item) => ({ ...item, error: '', order: { ...item.order, syncError: '' } })))
    replacePatches((current) => current.map((item) => ({ ...item, error: '' })))
    if (queueRef.current.length || patchRef.current.length) {
      toast('Sending saved orders…')
      syncQueueRef.current()
    }
  }

  const toggleOffline = async () => {
    if (syncingRef.current) return
    if (manualRef.current) {
      manualRef.current = false
      setManualOfflineState(false)
      writeManualOffline(false)
      replaceQueue((current) => current.map((item) => ({ ...item, error: '', order: { ...item.order, syncError: '' } })))
      replacePatches((current) => current.map((item) => ({ ...item, error: '' })))
      resetServerPause()
      const online = await probeNetwork()
      onlineRef.current = online
      setNetworkOnline(online)
      if (!online) toast('Still no connection. Saved orders will send when it returns.', 'warn')
      else if (queueRef.current.length || patchRef.current.length) {
        toast('Back online. Sending saved orders…')
        syncQueueRef.current()
      } else toast('Online')
      return
    }
    if (!onlineRef.current) {
      resetServerPause()
      const online = await probeNetwork()
      onlineRef.current = online
      setNetworkOnline(online)
      if (!online) {
        toast('No connection yet. New orders stay on this device.', 'warn')
        return
      }
      const pendingSync = queueRef.current.some((item) => item?.body && !item.error)
        || patchRef.current.some((item) => item?.orderId && !item.error)
      toast(pendingSync ? 'Connection is back. Sending saved orders…' : 'Connection is back')
      if (pendingSync) syncQueueRef.current()
      return
    }
    manualRef.current = true
    setManualOfflineState(true)
    writeManualOffline(true)
    toast('Offline mode on. New orders stay on this device.')
  }

  const productById = (id) => products.find((product) => String(product.id) === String(id))
  const allowed = (permission) => can(user, permission)

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      user,
      booting,
      deskError,
      menuLoading,
      lookupsLoading,
      refreshing,
      refreshDesk,
      branches,
      branchId,
      branchLabel,
      taxInclusive,
      kitchenEnabled,
      cashTaxPercent,
      cardTaxPercent,
      deliveryFee,
      serviceFee,
      deliveryCharges,
      offline,
      networkOnline,
      manualOffline,
      offlineQueue,
      orderPatches,
      syncing,
      toggleOffline,
      retrySync,
      pickDeliveryTier,
      quoteDelivery,
      selectBranch,
      products,
      categories,
      tables,
      refreshTables,
      waiters,
      zones,
      paymentTypes,
      discounts,
      vouchers,
      orderTypes,
      productById,
      cart,
      updateCart,
      setOrderType,
      orderChannel: channelFromOrderCode(cart.orderType),
      addLine,
      updateLine,
      setQty,
      removeLine,
      clearCart,
      placeOrder,
      editingOrder,
      startEditOrder,
      cancelEditOrder,
      saveEditedOrder,
      canEditOrder: (order) => canUserEditOrder(user, order),
      searchCustomers,
      addCustomer,
      editCustomer,
      orders,
      history,
      ordersLoading,
      loadOrders,
      setPrepStatus,
      setItemReady,
      collectingId,
      startCollect,
      cancelCollect,
      settleOrder,
      cancelOrder,
      expenses,
      addExpense,
      riders,
      setRiderStatus,
      recentIds,
      toasts,
      dismissToast,
      toast,
      closing,
      setClosing,
      openingFloat: OPENING_FLOAT,
      signIn,
      signOut,
      can: allowed,
      shiftRequired: Boolean(branchShift?.isShift),
      currentShift: branchShift?.currentShift || null,
      refreshShift,
      openShift,
      closeShift,
    }),
    [theme, user, booting, deskError, menuLoading, lookupsLoading, refreshing, branches, branchId, branchLabel, taxInclusive, kitchenEnabled, cashTaxPercent, cardTaxPercent, deliveryFee, serviceFee, deliveryCharges, offline, networkOnline, manualOffline, offlineQueue, orderPatches, syncing, products, categories, tables, waiters, zones, paymentTypes, discounts, vouchers, orderTypes, cart, orders, history, ordersLoading, expenses, riders, recentIds, toasts, closing, collectingId, editingOrder, branchShift],
  )

  return <PosContext.Provider value={value}>{children}</PosContext.Provider>
}

export function usePos() {
  const context = useContext(PosContext)
  if (!context) throw new Error('usePos must be used inside PosProvider')
  return context
}
