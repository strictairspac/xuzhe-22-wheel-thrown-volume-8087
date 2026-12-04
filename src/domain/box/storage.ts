import config from '../../../brief.json'
import { seedBoxState } from './seed'
import { canPair, occupiedCupIds } from './matching'
import type { BoxState, FiredCup, GiftBox, GiftOrder, LedgerEntry, Pairing } from './types'

const STORAGE_KEY = `${config.slug}:box-workspace:v1`
const LOCK_NAME = `${config.slug}:box-workspace:lock`

export class BoxSaveError extends Error {}

export type PackOutcome = {
  requestId: string
  ok: boolean
  idempotent: boolean
  message: string
  createdBoxIds: string[]
  accepted: Pairing[]
  skipped: { pairing: Pairing; reason: string }[]
}

export type ReplaceOutcome = {
  requestId: string
  ok: boolean
  idempotent: boolean
  message: string
  boxId: string
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function normalizeCup(raw: any): FiredCup | undefined {
  if (!raw || typeof raw.id !== 'string' || typeof raw.name !== 'string') return
  if (!isFiniteNumber(raw.measured) || !isFiniteNumber(raw.nominal)) return
  return { id: raw.id, name: raw.name, measured: raw.measured, nominal: raw.nominal, note: String(raw.note ?? ''), broken: Boolean(raw.broken) }
}

function normalizeOrder(raw: any): GiftOrder | undefined {
  if (!raw || typeof raw.id !== 'string' || typeof raw.name !== 'string') return
  const { minMl, maxMl, diffLimit, boxesWanted } = raw
  if (![minMl, maxMl, diffLimit, boxesWanted].every(isFiniteNumber)) return
  return { id: raw.id, name: raw.name, minMl, maxMl, diffLimit, boxesWanted, note: String(raw.note ?? '') }
}

function normalizeBox(raw: any): GiftBox | undefined {
  if (!raw || typeof raw.id !== 'string' || typeof raw.orderId !== 'string' || typeof raw.at !== 'string') return
  if (!Array.isArray(raw.slots) || raw.slots.length !== 2) return
  const slots = raw.slots.map((slot: any) => slot && typeof slot.cupId === 'string'
    ? { cupId: slot.cupId, damaged: Boolean(slot.damaged) }
    : undefined)
  if (slots.some((slot: unknown) => !slot)) return
  const replacements = Array.isArray(raw.replacements) ? raw.replacements.filter((row: any) =>
    row && typeof row.at === 'string' && typeof row.removedCupId === 'string' && typeof row.addedCupId === 'string' && typeof row.requestId === 'string') : []
  return { id: raw.id, orderId: raw.orderId, at: raw.at, slots: slots as GiftBox['slots'], replacements }
}

function normalizeLedger(raw: any): LedgerEntry | undefined {
  if (!raw || typeof raw.requestId !== 'string' || typeof raw.at !== 'string') return
  if (raw.kind !== 'pack' && raw.kind !== 'replace') return
  if (!Array.isArray(raw.boxIds) || raw.boxIds.some((id: unknown) => typeof id !== 'string')) return
  return { requestId: raw.requestId, at: raw.at, kind: raw.kind, boxIds: raw.boxIds }
}

function normalize(raw: unknown): BoxState | undefined {
  if (!raw || typeof raw !== 'object') return
  const data = raw as Record<string, unknown>
  if (!Array.isArray(data.cups) || !Array.isArray(data.orders) || !Array.isArray(data.boxes) || !Array.isArray(data.ledger)) return
  const cups = data.cups.map(normalizeCup)
  const orders = data.orders.map(normalizeOrder)
  const boxes = data.boxes.map(normalizeBox)
  const ledger = data.ledger.map(normalizeLedger)
  if (cups.some(v => !v) || orders.some(v => !v) || boxes.some(v => !v) || ledger.some(v => !v)) return
  return { cups: cups as FiredCup[], orders: orders as GiftOrder[], boxes: boxes as GiftBox[], ledger: ledger as LedgerEntry[], failNextSave: Boolean(data.failNextSave) }
}

function readFromStorage(): BoxState {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    return normalize(raw) ?? structuredClone(seedBoxState)
  } catch {
    return structuredClone(seedBoxState)
  }
}

function rawWrite(state: BoxState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

let current: BoxState = readFromStorage()
const observers = new Set<() => void>()

// 跨标签页：任一标签页落库后，其余标签页从 storage 事件刷新内存
globalThis.addEventListener?.('storage', (event: StorageEvent) => {
  if (event.key !== STORAGE_KEY) return
  current = readFromStorage()
  for (const refresh of observers) refresh()
})

type MutationOutput<T> = { result: T; next?: BoxState; error?: string }

/**
 * 全量写操作都走同一把 Web Lock：两个标签页同时提交装盒时，
 * 后到的提交在锁内重新读取最新状态，看到已被占用的杯，绝不重复占用。
 */
async function withLock<T>(label: string, mutate: (draft: BoxState) => MutationOutput<T>): Promise<T> {
  const job = async (): Promise<T> => {
    const fresh = readFromStorage()
    // 演示故障：只消费故障开关（无业务更改落库），本次业务写入直接失败；
    // 台账未写入任何条目，重试时同一 requestId 只会生效一次。
    if (fresh.failNextSave) {
      const cleared = { ...fresh, failNextSave: false }
      rawWrite(cleared)
      current = cleared
      for (const refresh of observers) refresh()
      throw new BoxSaveError('模拟保存失败：本次更改未落库，也未占用任何杯，请直接重试。')
    }
    const draft = structuredClone(fresh)
    const output = mutate(draft)
    if (output.error || !output.next) return output.result
    rawWrite(output.next)
    current = output.next
    for (const refresh of observers) refresh()
    return output.result
  }
  if (typeof navigator !== 'undefined' && globalThis.navigator?.locks?.request) {
    return globalThis.navigator.locks.request(LOCK_NAME, { mode: 'exclusive' }, job)
  }
  console.warn(`[${label}] 当前环境不支持 Web Locks，已退化为单标签页串行处理。`)
  return job()
}

function fail<T = never>(message: string): MutationOutput<T> {
  return { result: message as T, error: message }
}

export const boxWorkspace = {
  state: () => current,
  subscribe(refresh: () => void) {
    observers.add(refresh)
    return () => { observers.delete(refresh) }
  },

  setFailureArmed(armed: boolean): Promise<void> {
    return withLock('故障开关', draft => ({ result: undefined, next: { ...draft, failNextSave: armed } }))
  },

  saveCup(cup: FiredCup): Promise<string> {
    return withLock('保存烧后杯', draft => {
      const trimmed = { ...cup, name: cup.name.trim(), note: cup.note.trim() }
      if (!trimmed.name) return fail('请填写杯号。')
      if (!(trimmed.measured > 0) || !(trimmed.nominal > 0)) return fail('实测容量与标定容量都必须大于零。')
      const duplicate = draft.cups.some(other => other.id !== trimmed.id && other.name === trimmed.name)
      if (duplicate) return fail('已存在同名烧后杯，请更换杯号。')
      const referenced = draft.boxes.some(box => box.slots.some(slot => slot.cupId === trimmed.id))
      if (referenced && trimmed.id) {
        const before = draft.cups.find(item => item.id === trimmed.id)
        if (before && (before.measured !== trimmed.measured || before.nominal !== trimmed.nominal || before.broken !== trimmed.broken)) {
          return fail('该杯已在礼盒中，不能改容量或报损状态；需要更换请走报损补杯。')
        }
      }
      const next = trimmed.id
        ? { ...draft, cups: draft.cups.map(item => item.id === trimmed.id ? trimmed : item) }
        : { ...draft, cups: [...draft.cups, { ...trimmed, id: crypto.randomUUID() }] }
      return { result: '', next }
    })
  },

  removeCup(id: string): Promise<string> {
    return withLock('删除烧后杯', draft => {
      const referenced = draft.boxes.some(box => box.slots.some(slot => slot.cupId === id))
      if (referenced) return fail('该杯已进入礼盒（含报损留档），不能删除；未入盒的杯才可删除。')
      return { result: '', next: { ...draft, cups: draft.cups.filter(cup => cup.id !== id) } }
    })
  },

  saveOrder(order: GiftOrder): Promise<string> {
    return withLock('保存订单', draft => {
      const trimmed = { ...order, name: order.name.trim(), note: order.note.trim() }
      if (!trimmed.name) return fail('请填写订单号。')
      if (!(trimmed.minMl > 0) || !(trimmed.maxMl >= trimmed.minMl)) return fail('容量区间需为正数，且上限不小于下限。')
      if (!(trimmed.diffLimit >= 0)) return fail('杯间差限值不能为负。')
      if (!(Number.isInteger(trimmed.boxesWanted) && trimmed.boxesWanted >= 1)) return fail('盒数需为不小于 1 的整数。')
      const duplicate = draft.orders.some(other => other.id !== trimmed.id && other.name === trimmed.name)
      if (duplicate) return fail('已存在同名订单。')
      const next = trimmed.id
        ? { ...draft, orders: draft.orders.map(item => item.id === trimmed.id ? trimmed : item) }
        : { ...draft, orders: [...draft.orders, { ...trimmed, id: crypto.randomUUID() }] }
      return { result: '', next }
    })
  },

  removeOrder(id: string): Promise<string> {
    return withLock('删除订单', draft => {
      if (draft.boxes.some(box => box.orderId === id)) return fail('该订单已有礼盒，不能删除。')
      return { result: '', next: { ...draft, orders: draft.orders.filter(order => order.id !== id) } }
    })
  },

  /**
   * 按方案提交装盒。requestId 由页面生成并在重试间保持不变：
   * 同一 requestId 只生效一次，保存失败后重试不会重复占杯。
   */
  pack(requestId: string, pairings: Pairing[]): Promise<PackOutcome> {
    return withLock<PackOutcome>('提交装盒', draft => {
      const prior = draft.ledger.find(entry => entry.requestId === requestId)
      if (prior) {
        return {
          result: {
            requestId, ok: true, idempotent: true,
            message: '该装盒请求已处理过，本次重试直接复用结果，未重复占用任何杯。',
            createdBoxIds: prior.boxIds, accepted: pairings, skipped: [],
          },
        }
      }
      const cupById = new Map(draft.cups.map(cup => [cup.id, cup]))
      const orderById = new Map(draft.orders.map(order => [order.id, order]))
      const occupied = occupiedCupIds(draft.boxes)
      const claimed = new Set<string>()
      const accepted: Pairing[] = []
      const skipped: PackOutcome['skipped'] = []

      for (const pairing of pairings) {
        const reject = (reason: string) => skipped.push({ pairing, reason })
        const order = orderById.get(pairing.orderId)
        const cupA = cupById.get(pairing.cupA)
        const cupB = cupById.get(pairing.cupB)
        if (!order) { reject('订单已不存在。'); continue }
        if (!cupA || !cupB) { reject('配对中的杯已不存在。'); continue }
        if (occupied.has(cupA.id) || occupied.has(cupB.id)) { reject('配对中的杯已被其他礼盒占用。'); continue }
        if (claimed.has(cupA.id) || claimed.has(cupB.id)) { reject('同一次提交里一只杯只能出现一次。'); continue }
        if (!canPair(cupA, cupB, order)) {
          const gap = Math.abs(cupA.measured - cupB.measured)
          const reason = cupA.broken || cupB.broken ? '配对中含报损杯。'
            : cupA.measured < order.minMl || cupA.measured > order.maxMl || cupB.measured < order.minMl || cupB.measured > order.maxMl
              ? `实测容量不在订单区间 ${order.minMl}–${order.maxMl} mL 内。`
              : `杯间差 ${gap} mL 超过限值 ${order.diffLimit} mL。`
          reject(reason)
          continue
        }
        accepted.push(pairing)
        claimed.add(cupA.id)
        claimed.add(cupB.id)
      }

      if (!accepted.length) {
        return { result: { requestId, ok: false, idempotent: false, message: '没有可装盒的配对，未做任何更改。', createdBoxIds: [], accepted: [], skipped }, error: '全部配对未通过校验。' }
      }
      const now = new Date().toISOString()
      const newBoxes: GiftBox[] = accepted.map(pairing => ({
        id: crypto.randomUUID(),
        orderId: pairing.orderId,
        at: now,
        slots: [{ cupId: pairing.cupA, damaged: false }, { cupId: pairing.cupB, damaged: false }],
        replacements: [],
      }))
      const entry: LedgerEntry = { requestId, at: now, kind: 'pack', boxIds: newBoxes.map(box => box.id) }
      const next: BoxState = { ...draft, boxes: [...draft.boxes, ...newBoxes], ledger: [entry, ...draft.ledger] }
      return {
        result: {
          requestId, ok: true, idempotent: false,
          message: `已装成 ${newBoxes.length} 盒${skipped.length ? `，${skipped.length} 组配对被拦下` : ''}。`,
          createdBoxIds: entry.boxIds, accepted, skipped,
        },
        next,
      }
    })
  },

  /** 报损：杯标记破损；若它正在盒中，对应槽位转为待补，好杯与盒子都保留 */
  reportDamage(cupId: string): Promise<string> {
    return withLock('杯报损', draft => {
      const cup = draft.cups.find(item => item.id === cupId)
      if (!cup) return fail('该杯已不存在。')
      if (cup.broken) return { result: '', next: draft }
      const cups = draft.cups.map(item => item.id === cupId ? { ...item, broken: true } : item)
      const boxes = draft.boxes.map(box => ({
        ...box,
        slots: box.slots.map(slot => slot.cupId === cupId && !slot.damaged ? { ...slot, damaged: true } : slot) as GiftBox['slots'],
      }))
      return { result: '', next: { ...draft, cups, boxes } }
    })
  },

  /** 补杯：只替换盒里报损的那只槽位，好杯留在原盒；同样按 requestId 幂等 */
  replace(requestId: string, boxId: string, brokenCupId: string, newCupId: string): Promise<ReplaceOutcome> {
    return withLock<ReplaceOutcome>('报损补杯', draft => {
      const prior = draft.ledger.find(entry => entry.requestId === requestId)
      if (prior) {
        return { result: { requestId, ok: true, idempotent: true, boxId: prior.boxIds[0] ?? boxId, message: '该补杯请求已处理过，重试未重复占杯。' } }
      }
      const reject = (message: string): MutationOutput<ReplaceOutcome> => ({
        result: { requestId, ok: false, idempotent: false, boxId, message }, error: message,
      })
      const box = draft.boxes.find(item => item.id === boxId)
      if (!box) return reject('礼盒已不存在。')
      const slotIndex = box.slots.findIndex(slot => slot.cupId === brokenCupId && slot.damaged)
      if (slotIndex < 0) return reject('该盒没有这只杯的待补槽位。')
      const replacement = draft.cups.find(cup => cup.id === newCupId)
      if (!replacement) return reject('补入的杯不存在。')
      if (replacement.broken) return reject('报损杯不能补入礼盒。')
      const order = draft.orders.find(item => item.id === box.orderId)
      if (!order) return reject('对应订单已不存在。')
      if (replacement.measured < order.minMl || replacement.measured > order.maxMl) {
        return reject(`补入杯实测 ${replacement.measured} mL 不在订单区间 ${order.minMl}–${order.maxMl} mL 内。`)
      }
      const occupied = occupiedCupIds(draft.boxes)
      if (occupied.has(replacement.id)) return reject('补入的杯已在其他礼盒中。')
      const goodSlot = box.slots.find((_, index) => index !== slotIndex)!
      const goodCup = draft.cups.find(cup => cup.id === goodSlot.cupId)
      if (goodCup && Math.abs(goodCup.measured - replacement.measured) > order.diffLimit) {
        return reject(`与盒中好杯的杯间差 ${Math.abs(goodCup.measured - replacement.measured)} mL 超过限值 ${order.diffLimit} mL。`)
      }
      const now = new Date().toISOString()
      const boxes = draft.boxes.map(item => {
        if (item.id !== boxId) return item
        const slots = item.slots.map((slot, index) => index === slotIndex ? { cupId: replacement.id, damaged: false } : slot) as GiftBox['slots']
        return { ...item, slots, replacements: [...item.replacements, { at: now, removedCupId: brokenCupId, addedCupId: replacement.id, requestId }] }
      })
      const entry: LedgerEntry = { requestId, at: now, kind: 'replace', boxIds: [boxId] }
      return {
        result: { requestId, ok: true, idempotent: false, boxId, message: `已用 ${replacement.name} 补入该盒，好杯保留在原盒。` },
        next: { ...draft, boxes, ledger: [entry, ...draft.ledger] },
      }
    })
  },
}
