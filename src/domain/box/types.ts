/** 烧后杯：实测容量与对应标定都登记在册 */
export type FiredCup = {
  id: string
  /** 杯号/名称 */
  name: string
  /** 实测容量（烧后量杯测得，mL） */
  measured: number
  /** 对应标定容量（器型标定值，mL） */
  nominal: number
  note: string
  /** true 表示已报损，报损杯不得再入盒 */
  broken: boolean
}

/** 双杯礼盒订单：每个订单需要若干盒，每盒两只同规格的杯 */
export type GiftOrder = {
  id: string
  /** 订单号 */
  name: string
  /** 订单容量下限（含，mL），两杯实测都必须落在区间内 */
  minMl: number
  /** 订单容量上限（含，mL） */
  maxMl: number
  /** 同盒两杯实测容量之差上限（含，mL） */
  diffLimit: number
  /** 需要配成的盒数（每盒两只） */
  boxesWanted: number
  note: string
}

export type BoxSlot = {
  cupId: string
  /** 该杯已报损、等待补杯时为 true，槽位保留在原盒 */
  damaged: boolean
}

/** 礼盒：一盒两杯，槽位保留报损痕迹，补杯只换破的那只 */
export type GiftBox = {
  id: string
  orderId: string
  /** 配盒时间 */
  at: string
  /** 长度恒为 2，槽位顺序即杯在盒中的位置 */
  slots: [BoxSlot, BoxSlot]
  /** 补杯履历，每次报损补杯留一条 */
  replacements: ReplacementRecord[]
}

export type ReplacementRecord = {
  at: string
  removedCupId: string
  addedCupId: string
  requestId: string
}

/** 求解器给出的单盒配法 */
export type Pairing = { orderId: string; cupA: string; cupB: string }

/** 一份配盒方案 */
export type MatchPlan = {
  pairings: Pairing[]
  /** 本方案配齐的订单数（盒数达到 boxesWanted 即算配齐） */
  completedOrders: number
  /** 本方案总盒数 */
  boxCount: number
  /** 是否因搜索上限触发了降级（贪心兜底） */
  degraded: boolean
}

/** 装盒提交的幂等台账记录 */
export type LedgerEntry = {
  requestId: string
  at: string
  kind: 'pack' | 'replace'
  /** 成功后落地的盒/补杯结果，重试同一 requestId 直接复用 */
  boxIds: string[]
}

export type BoxState = {
  cups: FiredCup[]
  orders: GiftOrder[]
  boxes: GiftBox[]
  ledger: LedgerEntry[]
  /** 演示用：下一次保存强制失败，用于验证失败重试不重复占杯 */
  failNextSave: boolean
}
