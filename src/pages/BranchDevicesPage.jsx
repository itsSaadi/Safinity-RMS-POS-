import { useEffect, useMemo, useState } from 'react'
import { Printer, Plus, Trash2, X } from 'lucide-react'
import { asList, fetchBranchPrintSettings, fetchMenuCategories, saveBranchPrintSettings } from '../api'
import { usePos } from '../context/PosContext'
import { rememberPrintSettings } from '../printing/printSettings'
import { connectQz, listSystemPrinters, readTerminalMac } from '../printing/qz'
import { normalizeMac } from '../printing/printSettings'
import DeskHeader from '../components/layout/DeskHeader'
import EmptyNote from '../components/EmptyNote'
import ModuleLoader, { BusySpinner } from '../components/ui/ModuleLoader'

function tempId() {
  return `tmp-${Math.random().toString(36).slice(2, 10)}`
}

function keepId(id) {
  const value = String(id || '').trim()
  if (!value || value.startsWith('tmp-')) return tempId()
  return value
}

function draftFromApi(payload) {
  const source = payload || {}
  return {
    kotItemFontSize: source.kotItemFontSize === 'large' ? 'large' : 'small',
    kotSelectionType: source.kotSelectionType === 'item' ? 'item' : 'category',
    printMultiplePrinters: Boolean(source.printMultiplePrinters),
    stickerPrinting: Boolean(source.stickerPrinting),
    useQzTray: Boolean(source.useQzTray),
    separateKotsOnSinglePrinter: Boolean(source.separateKotsOnSinglePrinter),
    devices: (source.devices || []).map((device, index) => ({
      id: keepId(device.id),
      name: String(device.name || `Counter ${index + 1}`),
      macAddress: String(device.macAddress || ''),
      customerReceiptPrinter: String(device.customerReceiptPrinter || ''),
      masterKotPrinter: String(device.masterKotPrinter || ''),
      kotPrinters: (device.kotPrinters || []).map((printer, printerIndex) => ({
        id: keepId(printer.id),
        name: String(printer.name || `KOT Printer ${printerIndex + 1}`),
        categoryIds: (printer.categoryIds || []).map((id) => String(id)).filter(Boolean),
      })),
    })),
  }
}

function toPayload(draft) {
  const idOrOmit = (id) => {
    const value = String(id || '').trim()
    if (!value || value.startsWith('tmp-')) return undefined
    return value
  }
  return {
    kotItemFontSize: draft.kotItemFontSize === 'large' ? 'large' : 'small',
    kotSelectionType: draft.kotSelectionType === 'item' ? 'item' : 'category',
    printMultiplePrinters: Boolean(draft.printMultiplePrinters),
    stickerPrinting: Boolean(draft.stickerPrinting),
    useQzTray: Boolean(draft.useQzTray),
    separateKotsOnSinglePrinter: Boolean(draft.separateKotsOnSinglePrinter),
    devices: draft.devices.map((device) => {
      const row = {
        name: device.name.trim() || 'Counter',
        macAddress: device.macAddress.trim(),
        customerReceiptPrinter: device.customerReceiptPrinter.trim(),
        masterKotPrinter: device.masterKotPrinter.trim(),
        kotPrinters: device.kotPrinters.map((printer) => {
          const next = {
            name: printer.name.trim() || 'KOT Printer',
            categoryIds: printer.categoryIds.map(String).filter((id) => /^[a-f\d]{24}$/i.test(id)),
          }
          const id = idOrOmit(printer.id)
          if (id) next.id = id
          return next
        }),
      }
      const id = idOrOmit(device.id)
      if (id) row.id = id
      return row
    }),
  }
}

function duplicateMac(devices) {
  const seen = new Set()
  for (const device of devices) {
    const mac = device.macAddress.trim().toLowerCase()
    if (!mac) continue
    if (seen.has(mac)) return true
    seen.add(mac)
  }
  return false
}

function mapCategories(payload) {
  return asList(payload)
    .map((row) => ({
      id: String(row.id || row._id || ''),
      name: row.name || 'Category',
    }))
    .filter((row) => row.id)
}

const fieldClass = 'h-9 w-full rounded-xl border border-[#e2e8f0] bg-white px-3 text-sm font-semibold text-[#0f172a] outline-none placeholder:font-medium placeholder:text-[#94a3b8] disabled:bg-[#f8fafc] disabled:text-[#64748b]'

export default function BranchDevicesPage() {
  const { toast, branchId, branchLabel, user } = usePos()
  const canEdit = Boolean(user)
  const restaurantId = user?.restaurantId || user?.restaurant?.id || ''
  const [draft, setDraft] = useState(() => draftFromApi(null))
  const [categories, setCategories] = useState([])
  const [categoryNote, setCategoryNote] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [apiMissing, setApiMissing] = useState(false)
  const [modal, setModal] = useState(null)
  const [printers, setPrinters] = useState([])
  const [printerNote, setPrinterNote] = useState('')
  const [printersLoading, setPrintersLoading] = useState(false)
  const [terminalMac, setTerminalMac] = useState('')

  const load = () => {
    if (!branchId) {
      setLoading(false)
      return
    }
    setLoading(true)
    fetchBranchPrintSettings(branchId)
      .then((row) => {
        const next = draftFromApi(row)
        setDraft(next)
        setApiMissing(false)
        rememberPrintSettings(next)
      })
      .catch((error) => {
        if (error.status === 404) {
          setApiMissing(true)
          setDraft((current) => (current.devices.length ? current : draftFromApi(null)))
          return
        }
        toast(error.message || 'Could not load print settings', 'bad')
      })
      .finally(() => setLoading(false))

    fetchMenuCategories({ branchId, restaurantId })
      .then((row) => {
        setCategories(mapCategories(row))
        setCategoryNote('')
      })
      .catch((error) => {
        setCategories([])
        setCategoryNote(error.message || 'Could not load categories')
      })
  }

  const loadPrinters = () => {
    setPrintersLoading(true)
    setPrinterNote('')
    listSystemPrinters()
      .then(async (result) => {
        setPrinters(result.names)
        setPrinterNote(result.fromDevice
          ? ''
          : (result.message || 'Allow this site in the QZ Tray popup, then refresh printers'))
        if (!result.fromDevice) return
        try {
          const qz = await connectQz()
          const mac = await readTerminalMac(qz)
          if (mac) setTerminalMac(mac)
        } catch {
          // Printer list can still be used if the MAC lookup is refused.
        }
      })
      .finally(() => setPrintersLoading(false))
  }

  useEffect(() => { load() }, [branchId])
  useEffect(() => { if (branchId) loadPrinters() }, [branchId])

  const patch = (partial) => {
    if (!canEdit) return
    setDraft((current) => ({ ...current, ...partial }))
  }

  const updateDevice = (id, partial) => {
    if (!canEdit) return
    setDraft((current) => ({
      ...current,
      devices: current.devices.map((device) => (device.id === id ? { ...device, ...partial } : device)),
    }))
  }

  const addDevice = () => {
    if (!canEdit) return
    setDraft((current) => ({
      ...current,
      devices: [
        ...current.devices,
        {
          id: tempId(),
          name: `Counter ${current.devices.length + 1}`,
          macAddress: terminalMac || '',
          customerReceiptPrinter: '',
          masterKotPrinter: '',
          kotPrinters: [],
        },
      ],
    }))
  }

  const removeDevice = (id) => {
    if (!canEdit) return
    setDraft((current) => ({ ...current, devices: current.devices.filter((device) => device.id !== id) }))
  }

  const openKot = (device, printerId) => {
    const printers = device.kotPrinters.map((printer) => ({ ...printer, categoryIds: [...printer.categoryIds] }))
    const seeded = printers.length
      ? printers
      : [{ id: tempId(), name: 'KOT Printer 1', categoryIds: [] }]
    setModal({
      deviceId: device.id,
      printers: seeded,
      selectedId: printerId || seeded[0].id,
      query: '',
    })
  }

  const saveKot = () => {
    if (!modal || !canEdit) return
    const printers = modal.printers.map((printer) => ({
      ...printer,
      name: printer.name.trim() || 'KOT Printer',
      categoryIds: [...printer.categoryIds],
    }))
    updateDevice(modal.deviceId, { kotPrinters: printers })
    setModal(null)
    toast('KOT printers updated — click Save settings to persist')
  }

  const save = async () => {
    if (!canEdit || saving || loading || !branchId) return
    if (duplicateMac(draft.devices)) {
      toast('Each device MAC address must be unique in this branch', 'bad')
      return
    }
    if (apiMissing) {
      toast('Print settings API is not ready', 'warn')
      return
    }
    setSaving(true)
    try {
      const saved = await saveBranchPrintSettings(branchId, toPayload(draft))
      const next = draftFromApi(saved)
      setDraft(next)
      rememberPrintSettings(next)
      toast('Print settings saved')
    } catch (error) {
      if (error.status === 404) {
        setApiMissing(true)
        toast('Print settings API is not ready', 'warn')
      } else {
        toast(error.message || 'Could not save print settings', 'bad')
      }
    } finally {
      setSaving(false)
    }
  }

  if (!branchId) {
    return (
      <div className="h-full overflow-y-auto px-4 py-4 md:px-6">
        <DeskHeader compact kicker="More" title="Printer settings" />
        <p className="mt-4 text-sm font-semibold text-[#64748b]">Select a branch</p>
      </div>
    )
  }

  return (
    <div className="h-full overflow-y-auto px-4 py-3 pb-24 md:px-6">
      <DeskHeader
        compact
        kicker="More"
        title="Printer settings"
        action={(
          <div className="flex items-center gap-2">
            <button type="button" onClick={load} className="h-8 rounded-full border border-[#e2e8f0] bg-white px-3 text-xs font-semibold text-[#334155]">
              Refresh
            </button>
            <button
              type="button"
              disabled={!canEdit || loading || saving}
              onClick={save}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand px-3 text-xs font-bold text-white disabled:opacity-40"
            >
              {saving ? <><BusySpinner /> Save settings</> : 'Save settings'}
            </button>
          </div>
        )}
      />

      {apiMissing && (
        <p className="mx-auto mt-3 max-w-5xl rounded-xl border border-[#fde68a] bg-[#fffbeb] px-3 py-2 text-xs font-semibold text-[#92400e]">
          Print settings are not available from the server yet. Your draft stays on this screen.
        </p>
      )}
      {loading && <ModuleLoader variant="panel" size="md" label="Loading devices" className="mx-auto mt-3 max-w-5xl" />}

      {!loading && (
        <div className="mx-auto mt-3 flex max-w-5xl flex-col gap-3">
          <section className="rounded-2xl border border-[#e2e8f0] bg-white p-3">
            <h2 className="text-sm font-semibold text-[#0f172a]">Device settings</h2>
            <label className="mt-3 block text-[11px] font-semibold text-[#64748b]">
              Branch
              <input value={branchLabel || 'Branch'} readOnly className={`${fieldClass} mt-1`} />
            </label>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Segment
                label="KOT item font size"
                value={draft.kotItemFontSize}
                disabled={!canEdit}
                options={[{ id: 'small', label: 'Small' }, { id: 'large', label: 'Large' }]}
                onChange={(kotItemFontSize) => patch({ kotItemFontSize })}
              />
              <Segment
                label="KOT selection type"
                value={draft.kotSelectionType}
                disabled={!canEdit}
                options={[{ id: 'category', label: 'Category-Wise' }, { id: 'item', label: 'Item-Wise' }]}
                onChange={(kotSelectionType) => patch({ kotSelectionType })}
              />
            </div>
            <div className="mt-3 grid gap-2">
              <Toggle label="Print in multiple printers" hint="Print to multiple printers at once" checked={draft.printMultiplePrinters} disabled={!canEdit} onChange={(printMultiplePrinters) => patch({ printMultiplePrinters })} />
              <Toggle label="Sticker printing" hint="Recommended label size 58mm × 37mm" checked={draft.stickerPrinting} disabled={!canEdit} onChange={(stickerPrinting) => patch({ stickerPrinting })} />
              <Toggle label="Use QZ Tray" hint="On sends a silent print through QZ Tray. Off uses the browser print dialog." checked={draft.useQzTray} disabled={!canEdit} onChange={(useQzTray) => patch({ useQzTray })} />
              <p className="text-[11px] text-[#64748b]">
                QZ Tray asks every time until this laptop trusts the site. Download
                {' '}
                <a href="/override.crt" download="override.crt" className="font-bold text-[#0f172a]">override.crt</a>
                , copy it into C:\Program Files\QZ Tray, then exit and reopen QZ Tray. Until that file is there, leave Remember this decision unchecked and click Allow.
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-[#e2e8f0] bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#0f172a]">Devices</h2>
                <p className="mt-0.5 text-[11px] text-[#64748b]">
                  Map each POS terminal (MAC) to receipt and KOT printers.
                  {terminalMac ? ` This computer is ${terminalMac}.` : ''}
                </p>
                <p className="mt-1 text-[11px] font-semibold text-[#64748b]">
                  {printersLoading ? (
                    <span className="inline-flex items-center gap-2">
                      <ModuleLoader variant="inline" label="Looking for printers" />
                      <span className="sr-only">Looking for printers</span>
                    </span>
                  ) : (
                    printerNote || `${printers.length} printer${printers.length === 1 ? '' : 's'} on this computer`
                  )}
                  <button type="button" onClick={loadPrinters} className="ml-2 font-bold text-[#0f172a]">Refresh printers</button>
                </p>
              </div>
              <button type="button" disabled={!canEdit} onClick={addDevice} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand px-3 text-xs font-bold text-white disabled:opacity-40">
                <Plus size={13} />
                Add new device
              </button>
            </div>
            <div className="mt-3">
              <Toggle
                label="Separate KOTs on a single printer"
                hint="Split tickets even when they route to the same physical printer"
                checked={draft.separateKotsOnSinglePrinter}
                disabled={!canEdit}
                onChange={(separateKotsOnSinglePrinter) => patch({ separateKotsOnSinglePrinter })}
              />
            </div>
            {draft.devices.length === 0 ? (
              <EmptyNote emoji="🖨️" title="No devices" className="mt-3 rounded-xl bg-[#f8fafc]" />
            ) : (
              <div className="mt-3 grid gap-2">
                {draft.devices.map((device) => (
                  <article key={device.id} className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3">
                    <div className="flex items-center gap-2">
                      <input
                        value={device.name}
                        disabled={!canEdit}
                        aria-label="Device name"
                        onChange={(event) => updateDevice(device.id, { name: event.target.value })}
                        className={fieldClass}
                      />
                      <button type="button" disabled={!canEdit} onClick={() => removeDevice(device.id)} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#fecdd3] bg-white text-[#be123c] disabled:opacity-40" aria-label="Remove device">
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      <label className="block text-[11px] font-semibold text-[#64748b]">
                        MAC address
                        <input value={device.macAddress} disabled={!canEdit} placeholder="Device MAC / machine id" aria-label="MAC address" onChange={(event) => updateDevice(device.id, { macAddress: event.target.value })} className={`${fieldClass} mt-1`} />
                        {terminalMac && normalizeMac(device.macAddress) !== normalizeMac(terminalMac) ? (
                          <button type="button" disabled={!canEdit} onClick={() => updateDevice(device.id, { macAddress: terminalMac })} className="mt-1 text-left text-[11px] font-bold text-[#0f172a] disabled:opacity-40">
                            Use this computer
                          </button>
                        ) : null}
                      </label>
                      <PrinterSelect label="Customer receipt" value={device.customerReceiptPrinter} printers={printers} disabled={!canEdit} onChange={(customerReceiptPrinter) => updateDevice(device.id, { customerReceiptPrinter })} />
                      <PrinterSelect label="Fallback kitchen printer" value={device.masterKotPrinter} printers={printers} disabled={!canEdit} onChange={(masterKotPrinter) => updateDevice(device.id, { masterKotPrinter })} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {device.kotPrinters.map((printer) => (
                        <button
                          key={printer.id}
                          type="button"
                          onClick={() => openKot(device, printer.id)}
                          className="inline-flex h-7 items-center gap-1 rounded-full border border-[#e2e8f0] bg-white px-2.5 text-[11px] font-semibold text-[#0f172a]"
                        >
                          <Printer size={12} />
                          {printer.name || 'KOT Printer'} · {printer.categoryIds.length} categories
                        </button>
                      ))}
                      <button type="button" disabled={!canEdit} onClick={() => openKot(device)} className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-[#cbd5e1] px-2.5 text-[11px] font-semibold text-[#334155] disabled:opacity-40">
                        <Plus size={12} />
                        Add KOT Printer
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {modal && (
        <KotModal
          modal={modal}
          setModal={setModal}
          printers={printers}
          categories={categories}
          categoryNote={categoryNote}
          selection={draft.kotSelectionType}
          canEdit={canEdit}
          onSave={saveKot}
        />
      )}
    </div>
  )
}

function Segment({ label, value, options, disabled, onChange }) {
  return (
    <div>
      <p className="text-[11px] font-semibold text-[#64748b]">{label}</p>
      <div className="mt-1 inline-flex rounded-full border border-[#e2e8f0] bg-[#f8fafc] p-0.5">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            disabled={disabled}
            onClick={() => onChange(option.id)}
            className={`h-8 rounded-full px-3 text-xs font-semibold disabled:opacity-50 ${value === option.id ? 'bg-brand text-white' : 'text-[#475569]'}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function Toggle({ label, hint, checked, disabled, onChange }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#e2e8f0] bg-white px-3 py-2 text-left disabled:opacity-60"
    >
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-[#0f172a]">{label}</span>
        {hint && <span className="mt-0.5 block text-[11px] leading-4 text-[#64748b]">{hint}</span>}
      </span>
      <span className={`relative h-6 w-10 shrink-0 rounded-full ${checked ? 'bg-brand' : 'bg-[#cbd5e1]'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white ${checked ? 'left-4' : 'left-0.5'}`} />
      </span>
    </button>
  )
}

function PrinterSelect({ label, value, printers, disabled, onChange }) {
  const options = value && !printers.includes(value) ? [value, ...printers] : printers
  return (
    <label className="block text-[11px] font-semibold text-[#64748b]">
      {label}
      <select
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        className={`${fieldClass} mt-1`}
      >
        <option value="">Select a printer</option>
        {options.map((name) => (
          <option key={name} value={name}>{name}</option>
        ))}
      </select>
    </label>
  )
}

function KotModal({ modal, setModal, printers, categories, categoryNote, selection, canEdit, onSave }) {
  const selected = modal.printers.find((printer) => printer.id === modal.selectedId) || modal.printers[0]
  const query = modal.query.trim().toLowerCase()
  const visible = categories.filter((category) => category.name.toLowerCase().includes(query))

  const ownerOf = (categoryId) => modal.printers.find((printer) => printer.id !== selected?.id && printer.categoryIds.includes(categoryId))

  const lockedIds = useMemo(() => {
    const ids = new Set()
    for (const printer of modal.printers) {
      if (printer.id === selected?.id) continue
      for (const id of printer.categoryIds) ids.add(id)
    }
    return ids
  }, [modal.printers, selected?.id])

  const selectable = categories.filter((category) => !lockedIds.has(category.id))
  const selectedIds = new Set(selected?.categoryIds || [])
  const allSelected = selectable.length > 0 && selectable.every((category) => selectedIds.has(category.id))
  const allAssigned = categories.length > 0 && categories.every((category) => selectedIds.has(category.id) || lockedIds.has(category.id))

  const patchPrinters = (printers, extra = {}) => setModal((current) => ({ ...current, ...extra, printers }))

  const patchSelected = (partial) => {
    patchPrinters(modal.printers.map((printer) => (printer.id === selected.id ? { ...printer, ...partial } : printer)))
  }

  const toggleCategory = (categoryId) => {
    if (!canEdit || lockedIds.has(categoryId)) return
    const next = selectedIds.has(categoryId)
      ? selected.categoryIds.filter((id) => id !== categoryId)
      : [...selected.categoryIds, categoryId]
    patchSelected({ categoryIds: next })
  }

  const toggleAll = () => {
    if (!canEdit) return
    patchSelected({ categoryIds: allSelected ? [] : selectable.map((category) => category.id) })
  }

  const addPrinter = () => {
    if (!canEdit) return
    const printer = { id: tempId(), name: `KOT Printer ${modal.printers.length + 1}`, categoryIds: [] }
    patchPrinters([...modal.printers, printer], { selectedId: printer.id })
  }

  const removePrinter = () => {
    if (!canEdit || modal.printers.length < 2) return
    const printers = modal.printers.filter((printer) => printer.id !== selected.id)
    patchPrinters(printers, { selectedId: printers[0].id })
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-brand/40 p-4">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-[#e2e8f0] px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-[#0f172a]">KOT printers</h2>
            <span className="rounded-full bg-[#f1f5f9] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#475569]">
              {selection === 'item' ? 'Item-wise' : 'Category-wise'}
            </span>
          </div>
          <button type="button" onClick={() => setModal(null)} className="grid h-8 w-8 place-items-center rounded-full text-[#64748b]" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="grid min-h-0 flex-1 md:grid-cols-[240px_1fr]">
          <div className="flex min-h-0 flex-col border-b border-[#e2e8f0] md:border-b-0 md:border-r">
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {modal.printers.map((printer) => (
                <button
                  key={printer.id}
                  type="button"
                  onClick={() => setModal((current) => ({ ...current, selectedId: printer.id }))}
                  className={`mb-1 flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left ${printer.id === selected?.id ? 'bg-brand text-white' : 'bg-[#f8fafc] text-[#0f172a]'}`}
                >
                  <span className="min-w-0 truncate text-sm font-semibold">{printer.name || 'KOT Printer'}</span>
                  <span className={`shrink-0 rounded-full px-1.5 text-[10px] font-bold ${printer.id === selected?.id ? 'bg-white/15' : 'bg-white text-[#475569]'}`}>
                    {printer.categoryIds.length}
                  </span>
                </button>
              ))}
            </div>
            <button type="button" disabled={!canEdit} onClick={addPrinter} className="m-2 inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-dashed border-[#cbd5e1] text-xs font-semibold text-[#334155] disabled:opacity-40">
              <Plus size={13} />
              Add new Printer
            </button>
          </div>
          {selected && (
            <div className="flex min-h-0 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto p-3">
                <PrinterSelect
                  label="Printer"
                  value={selected.name === 'KOT Printer' || selected.name.startsWith('KOT Printer ') ? '' : selected.name}
                  printers={printers}
                  disabled={!canEdit}
                  onChange={(name) => patchSelected({ name })}
                />
                <input
                  value={modal.query}
                  onChange={(event) => setModal((current) => ({ ...current, query: event.target.value }))}
                  placeholder="Search categories"
                  className={`${fieldClass} mt-3`}
                />
                {categoryNote && <p className="mt-2 text-xs font-semibold text-[#b45309]">{categoryNote}</p>}
                {allAssigned && <p className="mt-2 text-xs font-semibold text-[#047857]">All categories are assigned to a printer</p>}
                <div className="mt-2 flex items-center justify-between gap-2">
                  <button type="button" disabled={!canEdit || !selectable.length} onClick={toggleAll} className="text-xs font-semibold text-[#0f172a] disabled:opacity-40">
                    Select All Categories
                  </button>
                  <span className="text-[11px] font-semibold text-[#64748b]">{selected.categoryIds.length} selected</span>
                </div>
                <div className="mt-2 space-y-1">
                  {visible.map((category) => {
                    const owner = ownerOf(category.id)
                    const checked = selectedIds.has(category.id)
                    return (
                      <label key={category.id} className={`flex items-center gap-2 rounded-xl px-2 py-1.5 ${owner ? 'opacity-50' : 'hover:bg-[#f8fafc]'}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!canEdit || Boolean(owner)}
                          onChange={() => toggleCategory(category.id)}
                        />
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#e2e8f0] text-[11px] font-bold text-[#0f172a]">
                          {(category.name || '?').slice(0, 1).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[#0f172a]">{category.name}</span>
                        {owner && <span className="shrink-0 text-[11px] font-semibold text-[#64748b]">{owner.name || 'KOT Printer'}</span>}
                      </label>
                    )
                  })}
                  {!visible.length && <EmptyNote emoji="🗂️" title="No categories" className="py-6" />}
                </div>
              </div>
              {modal.printers.length > 1 && (
                <button type="button" disabled={!canEdit} onClick={removePrinter} className="mx-3 mb-2 h-8 rounded-xl text-xs font-semibold text-[#be123c] disabled:opacity-40">
                  Remove this printer
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-[#e2e8f0] px-4 py-3">
          <button type="button" onClick={() => setModal(null)} className="h-9 rounded-full border border-[#e2e8f0] px-3 text-xs font-semibold text-[#334155]">
            Cancel
          </button>
          <button type="button" disabled={!canEdit} onClick={onSave} className="h-9 rounded-full bg-brand px-3 text-xs font-bold text-white disabled:opacity-40">
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
