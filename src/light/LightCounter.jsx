import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { channelFromOrderCode } from '../api'
import { usePos } from '../context/PosContext'
import { OfflineBar } from '../components/OfflineToggle'
import { kitchenAdditions, preparePrintWindow } from '../utils/printInvoice'
import { armKitchenPrintWindow, printPlacedOrder } from '../printing/printOrder'
import { usesQzTray } from '../printing/printSettings'
import { BranchClosed, useBranchGate } from '../components/BranchHours'
import OpenShiftCard from '../components/OpenShiftCard'
import ModuleLoader from '../components/ui/ModuleLoader'
import CategoryChips from './CategoryChips'
import LightDialogs from './dialogs'
import { buildLine, needsChoices } from './line'
import OrderPanel from './OrderPanel'
import ProductGrid from './ProductGrid'
import SearchBar from './SearchBar'
import './theme.css'
import TopBar from './TopBar'

export default function LightCounter() {
  const navigate = useNavigate()
  const { products, productById, addLine, updateLine, setQty, removeLine, toast, cart, cancelEditOrder, menuLoading, placeOrder, user, branchLabel, branchId, shiftRequired, currentShift, editingOrder, tables, kitchenEnabled } = usePos()
  const openingOrder = useRef(false)
  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState(null)
  const [reduceRequest, setReduceRequest] = useState(null)
  const [editor, setEditor] = useState(null)
  const [payMethod, setPayMethod] = useState('cash')
  const branchGate = useBranchGate()

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return products.filter((product) => {
      const inCategory = category === 'all' || product.category === category
      const matches = !q || product.name.toLowerCase().includes(q) || product.code.toLowerCase().includes(q)
      return inCategory && matches
    })
  }, [category, products, query])

  const openDialog = (name) => setDialog(name)
  const close = () => {
    setDialog(null)
    setEditor(null)
    setReduceRequest(null)
  }

  const resetTicketUi = () => {
    setEditor(null)
    setDialog(null)
    setPayMethod('cash')
    setQuery('')
    setCategory('all')
  }

  const addProduct = (product) => {
    if (branchGate.closed) return
    if (!product?.available) {
      toast(`${product?.name || 'That dish'} is sold out`, 'warn')
      return
    }
    if (needsChoices(product)) {
      setEditor({ product, line: null })
      setDialog('item')
      return
    }
    addLine(buildLine(product))
  }

  const submitSearch = () => {
    const q = query.trim().toLowerCase()
    if (!q) return
    const exact = visible.filter((product) => product.code.toLowerCase() === q || product.name.toLowerCase() === q)
    const pick = exact[0] || (visible.length === 1 ? visible[0] : null)
    if (!pick) return
    addProduct(pick)
    setQuery('')
  }

  const editLine = (line) => {
    const product = productById(line.productId)
    if (!product) return
    setEditor({ product, line })
    setDialog('item')
  }

  return (
    <div className="pos-light flex h-dvh min-h-0 flex-col">
      <TopBar
        onHome={() => navigate('/')}
        onOrders={() => navigate('/orders')}
        onKitchen={() => navigate('/kitchen')}
        onMore={() => navigate('/more')}
        onBell={() => openDialog('bell')}
      />
      <OfflineBar />
      {shiftRequired && !currentShift ? (
        <div className="grid min-h-0 flex-1 place-items-center px-4">
          <OpenShiftCard />
        </div>
      ) : (
      <div className="flex min-h-0 flex-1 flex-col gap-3 px-3 pb-3 lg:flex-row">
        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          {branchGate.closed ? (
            <BranchClosed gate={branchGate} />
          ) : (
            <>
              <SearchBar query={query} onQuery={setQuery} onSubmit={submitSearch} />
              <div className="mt-2">
                <CategoryChips active={category} onChange={setCategory} />
              </div>
              <div className="mt-2 min-h-0 flex-1 overflow-y-auto pr-1">
                {menuLoading ? (
                  <ModuleLoader variant="panel" size="lg" bordered className="h-full min-h-[240px]" label="Loading menu" />
                ) : (
                  <ProductGrid products={visible} onAdd={addProduct} />
                )}
              </div>
            </>
          )}
        </section>
        <OrderPanel
          payMethod={payMethod}
          onEdit={editLine}
          onCustomer={() => openDialog('customer')}
          onTable={() => openDialog('table')}
          onWaiter={() => openDialog('waiter')}
          onRider={() => openDialog('rider')}
          onPrint={async () => {
            if (openingOrder.current) return
            if (!cart.lines.length) {
              toast('Add a dish to start the order', 'warn')
              return
            }
            const channel = channelFromOrderCode(cart.orderType)
            if (channel === 'dine-in' && !cart.tableId) {
              openDialog('table')
              return
            }
            if (['delivery', 'foodpanda', 'bite'].includes(channel) && !String(cart.address || '').trim()) {
              openDialog('customer')
              return
            }
            if ((channel === 'foodpanda' || channel === 'bite') && !String(cart.externalRef || '').trim()) {
              toast('Add the platform order number', 'warn')
              return
            }
            const printCtx = {
              user,
              branchLabel,
              restaurant: user?.restaurant || {},
              productById,
              toast,
              branchId: branchId || user?.branch?.id,
              kitchenEnabled,
              printSlips: 'kitchen',
            }
            const selectedTable = tables.find((table) => table.id === cart.tableId)
            const cartLines = cart.lines.map((line) => ({ ...line }))
            const editing = Boolean(editingOrder?.id)
            // Capture before save — edit open-order prints only newly added / changed lines.
            const kitchenItems = editing ? kitchenAdditions(cartLines) : cartLines
            const printKitchen = kitchenItems.length > 0
            const qz = usesQzTray(user)
            let kitchenWin = null
            if (printKitchen && !qz) {
              try {
                kitchenWin = preparePrintWindow()
                armKitchenPrintWindow(kitchenWin)
              } catch (error) {
                toast(error.message || 'Allow pop-ups to print invoices', 'bad')
                return
              }
            }
            openingOrder.current = true
            try {
              const order = await placeOrder({
                method: 'later',
                status: 'unpaid',
                received: 0,
                print: false,
              })
              if (printKitchen) {
                const ticket = {
                  ...order,
                  customer: order.customer || cart.customer,
                  table: order.table || selectedTable?.label || '',
                  waiter: order.waiter || cart.waiter,
                  notes: order.notes || cart.notes,
                  kitchenItems,
                }
                void printPlacedOrder(ticket, printCtx)
              }
              resetTicketUi()
            } catch (error) {
              kitchenWin?.close()
              toast(error.message || 'Could not send the order', 'bad')
            } finally {
              openingOrder.current = false
            }
          }}
          onNote={() => openDialog('note')}
          onDiscount={() => openDialog('discount')}
          onClear={() => (cart.lines.length ? openDialog('clear') : toast('Nothing to clear'))}
          onPayNow={() => {
            const channel = channelFromOrderCode(cart.orderType)
            if (channel === 'dine-in' && !cart.tableId) {
              openDialog('table')
              return
            }
            if (['delivery', 'foodpanda', 'bite'].includes(channel) && !String(cart.address || '').trim()) {
              openDialog('customer')
              return
            }
            if ((channel === 'foodpanda' || channel === 'bite') && !String(cart.externalRef || '').trim()) {
              toast('Add the platform order number', 'warn')
              return
            }
            if (!cart.lines.length) {
              toast('Add a dish to start the order', 'warn')
              return
            }
            if (payMethod === 'later') setPayMethod('cash')
            openDialog('pay')
          }}
          onPayLater={() => {
            const channel = channelFromOrderCode(cart.orderType)
            if (channel === 'dine-in' && !cart.tableId) {
              openDialog('table')
              return
            }
            if (['delivery', 'foodpanda', 'bite'].includes(channel) && !String(cart.address || '').trim()) {
              openDialog('customer')
              return
            }
            if ((channel === 'foodpanda' || channel === 'bite') && !String(cart.externalRef || '').trim()) {
              toast('Add the platform order number', 'warn')
              return
            }
            if (!cart.lines.length) {
              toast('Add a dish to start the order', 'warn')
              return
            }
            // Place order = paid now — same payment dialog as Complete order.
            if (payMethod === 'later') setPayMethod('cash')
            openDialog('pay')
          }}
          onReduce={(request) => {
            setReduceRequest(request)
            openDialog('reduce')
          }}
          onCancelEdit={() => {
            cancelEditOrder()
            resetTicketUi()
            toast('Edit cancelled')
          }}
        />
      </div>
      )}
      <LightDialogs
        dialog={dialog}
        close={close}
        openDialog={openDialog}
        editor={editor}
        payMethod={payMethod}
        setPayMethod={setPayMethod}
        onAdd={addLine}
        onUpdate={updateLine}
        reduceRequest={reduceRequest}
        onReduceApproved={() => {
          const request = reduceRequest
          if (!request?.line) return
          if (request.qty <= 0) removeLine(request.line.id)
          else setQty(request.line.id, request.qty)
        }}
      />
    </div>
  )
}
