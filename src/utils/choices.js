export function choiceIds(value) {
  if (value == null || value === '') return []
  const list = Array.isArray(value) ? value : [value]
  return [...new Set(list.map((id) => String(id)).filter(Boolean))]
}

/** Keep repeats. Two deal items can pick the same choice. */
function choiceList(value) {
  if (value == null || value === '') return []
  const list = Array.isArray(value) ? value : [value]
  return list.map((id) => String(id)).filter(Boolean)
}

export function stateKey(group) {
  return group?.instanceKey || group?.id
}

/** Instance keys look like `deal:0:abc:1@@<groupId>`. A plain id is returned as-is. */
export function groupIdFromInstance(key) {
  const raw = String(key || '')
  const mark = raw.lastIndexOf('@@')
  return mark === -1 ? raw : raw.slice(mark + 2)
}

export function lineGroups(product, variation) {
  return [...(product?.choiceGroups || []), ...((variation?.choiceGroups) || [])]
}

/** How many options this group allows, and how many must be picked. */
export function groupLimits(group) {
  const min = Math.max(0, Number(group?.minChoices) || 0)
  const rawMax = Number(group?.maxChoices)
  const max = Number.isFinite(rawMax) && rawMax > 0 ? Math.max(rawMax, min || rawMax) : Math.max(1, min || 1)
  // A max above 1 with no minimum still means the cashier must pick that many.
  const required = min > 0 ? min : (max > 1 ? max : 0)
  return { min: required, max }
}

export function choiceHint(group) {
  const { min, max } = groupLimits(group)
  if (min > 0 && min === max) return `Select ${max} choice${max === 1 ? '' : 's'}.`
  if (min > 0 && max > min) return `Select at least ${min} and up to ${max} choices.`
  if (max > 1) return `Select up to ${max} choices.`
  return 'Optional.'
}

export function toggleGroupChoice(map, group, optionId) {
  const key = stateKey(group)
  const { max } = groupLimits(group)
  const selected = choiceIds(map?.[key])
  const id = String(optionId)
  if (selected.includes(id)) {
    return { ...map, [key]: selected.filter((item) => item !== id) }
  }
  if (max <= 1) return { ...map, [key]: [id] }
  if (selected.length >= max) return { ...map, [key]: [...selected.slice(1), id] }
  return { ...map, [key]: [...selected, id] }
}

/** True when a size or a required choice group is still empty. */
export function requiredFieldsOpen(product, variationId, groups, map) {
  if ((product?.variations || []).length > 0 && !variationId) return true
  return Boolean(choiceGroupError(groups, map))
}

export function choiceGroupError(groups, map) {
  for (const group of groups || []) {
    const { min, max } = groupLimits(group)
    const count = choiceIds(map?.[stateKey(group)]).length
    const label = group.owner ? `${group.owner} · ${group.name}` : group.name
    if (count < min) {
      return min === max ? `Select ${min} for ${label}` : `Select at least ${min} for ${label}`
    }
    if (count > max) return `Select at most ${max} for ${label}`
  }
  return ''
}

/**
 * Put saved choices back on each deal-item copy of a group.
 * Orders only store the real group id, so copies are filled in screen order.
 */
export function hydrateChoiceMap(groups, storedMap = {}) {
  const list = groups || []
  const keys = new Set(list.map((group) => stateKey(group)))
  const incoming = storedMap || {}
  const incomingKeys = Object.keys(incoming)
  if (incomingKeys.length && incomingKeys.every((key) => keys.has(key))) return { ...incoming }

  const queues = new Map()
  for (const [key, value] of Object.entries(incoming)) {
    const groupId = groupIdFromInstance(key)
    if (!queues.has(groupId)) queues.set(groupId, [])
    queues.get(groupId).push(...choiceList(value))
  }

  const byGroup = new Map()
  for (const group of list) {
    const id = String(group.id)
    if (!byGroup.has(id)) byGroup.set(id, [])
    byGroup.get(id).push(group)
  }

  const result = {}
  for (const [groupId, instances] of byGroup) {
    const queue = [...(queues.get(groupId) || [])]
    if (!queue.length) continue
    const buckets = instances.map(() => [])
    for (let pass = 0; pass < 2 && queue.length; pass += 1) {
      for (const [index, group] of instances.entries()) {
        if (!queue.length) break
        const { min, max } = groupLimits(group)
        const target = pass === 0 ? Math.min(min, max) : max
        const room = target - buckets[index].length
        if (room > 0) buckets[index].push(...queue.splice(0, room))
      }
    }
    if (queue.length) buckets[buckets.length - 1].push(...queue)
    instances.forEach((group, index) => {
      if (buckets[index].length) result[stateKey(group)] = buckets[index]
    })
  }
  return result
}

export function flattenChoices(choiceMap, groups) {
  const emit = (choiceGroupId, value) => choiceIds(value).map((choiceId) => ({
    choiceId,
    choiceGroupId: String(groupIdFromInstance(choiceGroupId)),
  }))
  if (groups?.length) {
    const seen = new Set()
    const ordered = groups.flatMap((group) => {
      const key = stateKey(group)
      seen.add(key)
      return emit(group.id, choiceMap?.[key])
    })
    const rest = Object.entries(choiceMap || {})
      .filter(([key]) => !seen.has(key))
      .flatMap(([key, value]) => emit(key, value))
    return [...ordered, ...rest]
  }
  return Object.entries(choiceMap || {}).flatMap(([key, value]) => emit(key, value))
}

export function choiceSignature(choiceMap, groups) {
  return flattenChoices(choiceMap, groups)
    .map((choice) => `${choice.choiceGroupId}:${choice.choiceId}`)
    .join('|')
}
