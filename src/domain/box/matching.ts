import type { FiredCup, GiftOrder, MatchPlan, Pairing } from './types'

/** 单只杯能否进入该订单：实测容量必须落在订单容量范围内（含边界） */
export function cupInRange(cup: FiredCup, order: GiftOrder): boolean {
  return !cup.broken && cup.measured >= order.minMl && cup.measured <= order.maxMl
}

/** 两杯能否配成一盒：两杯都在订单容量范围内，且杯间差不超限（含边界） */
export function canPair(a: FiredCup, b: FiredCup, order: GiftOrder): boolean {
  if (a.id === b.id || a.broken || b.broken) return false
  if (!cupInRange(a, order) || !cupInRange(b, order)) return false
  return Math.abs(a.measured - b.measured) <= order.diffLimit
}

/** 配对失败原因（页面提示用），成功返回空串 */
export function pairBlockReason(a: FiredCup, b: FiredCup, order: GiftOrder): string {
  if (a.id === b.id) return '不能用同一只杯配盒。'
  if (a.broken || b.broken) return '报损杯不能入盒。'
  const out = [a, b].filter(cup => !cupInRange(cup, order))
  if (out.length) return `${out.map(cup => cup.name).join('、')} 不在订单容量 ${order.minMl}–${order.maxMl} mL 内。`
  const gap = Math.abs(a.measured - b.measured)
  if (gap > order.diffLimit) return `杯间差 ${gap} mL 超过限值 ${order.diffLimit} mL。`
  return ''
}

type SearchNode = { completed: number; boxes: number; pairs: Pairing[] }
type Edge = { orderIndex: number; mate: number }

const NODE_BUDGET = 200000

/**
 * 求出配齐订单数最多的配法（未装盒的杯子可任意重排）。
 * 主目标：配齐（盒数达到 boxesWanted）的订单数最多；
 * 平局时总盒数最多，再平局取杯间差更小的配法，保证结果稳定可解释。
 * 分支定界 + 记忆化；搜索超预算时降级为贪心，并在结果里标注 degraded。
 */
export function planPacking(cups: FiredCup[], ordersInput: GiftOrder[], occupied: ReadonlySet<string>): MatchPlan {
  const available = cups.filter(cup => !cup.broken && !occupied.has(cup.id))
  const n = available.length
  const greedy = greedyFallback(available, ordersInput)
  if (n < 2 || !ordersInput.length) return { ...greedy, degraded: false }
  if (n > 30) return { ...greedy, degraded: true }

  // 可选杯少的订单先搜，让 counts 更快达到上限、提升记忆化命中率
  const orders = ordersInput.slice().sort((a, b) =>
    available.filter(c => cupInRange(c, a)).length - available.filter(c => cupInRange(c, b)).length)

  const measuredById = new Map(available.map(cup => [cup.id, cup.measured]))
  const fullMask = (1 << n) - 1
  const memo = new Map<string, SearchNode>()
  let nodes = 0
  let exhausted = true

  // 每个杯下标 -> 可与它成盒的（订单, 搭档杯）边，搭档杯下标均大于当前杯
  const edgesFrom: Edge[][] = available.map((cup, i) => {
    const edges: Edge[] = []
    for (let o = 0; o < orders.length; o++) {
      const order = orders[o]!
      if (!cupInRange(cup, order)) continue
      for (let j = i + 1; j < n; j++) {
        const mate = available[j]!
        if (canPair(cup, mate, order)) edges.push({ orderIndex: o, mate: j })
      }
    }
    return edges
  })

  function key(mask: number, counts: number[]): string {
    return mask.toString(36) + '|' + counts.join(',')
  }

  function better(candidate: SearchNode, current: SearchNode): boolean {
    if (candidate.completed !== current.completed) return candidate.completed > current.completed
    if (candidate.boxes !== current.boxes) return candidate.boxes > current.boxes
    return totalDiff(candidate.pairs, measuredById) < totalDiff(current.pairs, measuredById)
  }

  function upperBound(mask: number, counts: number[]): { completed: number; boxes: number } {
    // 在 counts 状态下，理论上最多还能完成多少个订单、最多还能加多少盒
    const freeCups = popCount(mask)
    let completable = 0
    let potentialBoxes = 0
    for (let o = 0; o < orders.length; o++) {
      const room = orders[o]!.boxesWanted - counts[o]!
      if (room <= 0) continue
      potentialBoxes += room
      if (room > 0) completable++
    }
    potentialBoxes = Math.min(potentialBoxes, Math.floor(freeCups / 2))
    return { completed: completable, boxes: potentialBoxes }
  }

  function solve(mask: number, counts: number[]): SearchNode {
    if (++nodes > NODE_BUDGET) { exhausted = false; return { completed: 0, boxes: 0, pairs: [] } }
    const cacheKey = key(mask, counts)
    const hit = memo.get(cacheKey)
    if (hit) return hit

    const doneNow = orders.reduce((sum, order, o) =>
      sum + (order.boxesWanted > 0 && counts[o]! >= order.boxesWanted ? 1 : 0), 0)
    let best: SearchNode = { completed: doneNow, boxes: 0, pairs: [] }

    if (mask !== 0) {
      const first = lowestBitIndex(mask)
      const firstBit = 1 << first

      // 分支一：下标最小的可用杯本轮不入盒
      const skip = solve(mask ^ firstBit, counts)
      if (better(skip, best)) best = { ...skip, pairs: skip.pairs.slice() }

      // 分支二：它与任意兼容杯、仍缺盒的订单配对
      for (const edge of edgesFrom[first]!) {
        const o = edge.orderIndex
        if (counts[o]! >= orders[o]!.boxesWanted) continue
        const mateBit = 1 << edge.mate
        if ((mask & mateBit) === 0) continue
        const nextCounts = counts.slice()
        nextCounts[o] = nextCounts[o]! + 1
        // 定界剪枝：这条分支的理论天花板超不过当前最优就不展开
        const bound = upperBound(mask ^ firstBit ^ mateBit, nextCounts)
        const willComplete = nextCounts[o] === orders[o]!.boxesWanted && counts[o]! < orders[o]!.boxesWanted
        const ceilingCompleted = doneNow + (willComplete ? 1 : 0) + bound.completed
        if (ceilingCompleted < best.completed) continue
        if (ceilingCompleted === best.completed && 1 + bound.boxes <= best.boxes) continue

        const rest = solve(mask ^ firstBit ^ mateBit, nextCounts)
        if (!exhausted) break
        const candidate: SearchNode = {
          completed: rest.completed,
          boxes: rest.boxes + 1,
          pairs: [{ orderId: orders[o]!.id, cupA: available[first]!.id, cupB: available[edge.mate]!.id }, ...rest.pairs],
        }
        if (better(candidate, best)) best = candidate
      }
    }

    memo.set(cacheKey, best)
    return best
  }

  const result = solve(fullMask, orders.map(() => 0))
  if (!exhausted) return { ...greedy, degraded: true }
  return { pairings: result.pairs, completedOrders: result.completed, boxCount: result.boxes, degraded: false }
}

function popCount(mask: number): number {
  let count = 0
  while (mask) { mask &= mask - 1; count++ }
  return count
}

function lowestBitIndex(mask: number): number {
  return Math.log2(mask & -mask)
}

function totalDiff(pairs: Pairing[], measuredById: Map<string, number>): number {
  return pairs.reduce((sum, pair) => {
    const a = measuredById.get(pair.cupA)
    const b = measuredById.get(pair.cupB)
    return sum + (a !== undefined && b !== undefined ? Math.abs(a - b) : 0)
  }, 0)
}

/** 超预算兜底：按订单宽松度从紧到松，依次贪心取杯间差最小的一对 */
function greedyFallback(cups: FiredCup[], orders: GiftOrder[]): MatchPlan {
  const pool = cups.filter(cup => !cup.broken)
  const used = new Set<string>()
  const pairs: Pairing[] = []
  const ranked = orders.map(order => ({
    order,
    eligible: pool.filter(cup => cupInRange(cup, order)).length,
  })).sort((a, b) => a.eligible - b.eligible)

  for (const { order } of ranked) {
    let made = 0
    while (made < order.boxesWanted) {
      const candidates = pool.filter(cup => !used.has(cup.id) && cupInRange(cup, order))
        .sort((a, b) => a.measured - b.measured)
      let choice: [FiredCup, FiredCup] | undefined
      let smallest = Infinity
      for (let i = 0; i < candidates.length; i++) {
        for (let j = i + 1; j < candidates.length; j++) {
          const gap = candidates[j]!.measured - candidates[i]!.measured
          if (gap <= order.diffLimit && gap < smallest) {
            smallest = gap
            choice = [candidates[i]!, candidates[j]!]
          }
        }
      }
      if (!choice) break
      used.add(choice[0].id)
      used.add(choice[1].id)
      pairs.push({ orderId: order.id, cupA: choice[0].id, cupB: choice[1].id })
      made++
    }
  }
  const counts = new Map(orders.map(order => [order.id, 0]))
  for (const pair of pairs) counts.set(pair.orderId, (counts.get(pair.orderId) ?? 0) + 1)
  const completedOrders = orders.filter(order => (counts.get(order.id) ?? 0) >= order.boxesWanted).length
  return { pairings: pairs, completedOrders, boxCount: pairs.length, degraded: true }
}

/** 当前已被盒子占用的杯（报损待补的槽位不再占用原杯） */
export function occupiedCupIds(boxes: { slots: { cupId: string; damaged: boolean }[] }[]): Set<string> {
  const ids = new Set<string>()
  for (const box of boxes) {
    for (const slot of box.slots) {
      if (!slot.damaged) ids.add(slot.cupId)
    }
  }
  return ids
}
