import { useEffect, useMemo, useState } from 'react'
import { boxWorkspace, useBoxWorkspace } from '../../boxStore'
import { Button, StatusPill } from '../../library'
import { occupiedCupIds, pairBlockReason, planPacking } from '../../domain/box/matching'
import type { BoxSaveError, PackOutcome } from '../../domain/box/storage'
import type { Pairing } from '../../domain/box/types'
import { rowTime } from '../../core/workspace'

function newRequestId() {
  return 'req-' + crypto.randomUUID()
}

export default function PackingPanel() {
  const { cups, orders, boxes, ledger } = useBoxWorkspace()
  const [requestId, setRequestId] = useState(newRequestId)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'good' | 'warn'; text: string } | null>(null)
  const [lastOutcome, setLastOutcome] = useState<PackOutcome | null>(null)

  // 手工配盒
  const [manualOrder, setManualOrder] = useState('')
  const [cupA, setCupA] = useState('')
  const [cupB, setCupB] = useState('')

  const occupied = useMemo(() => occupiedCupIds(boxes), [boxes])
  const freeCups = useMemo(() => cups.filter(cup => !cup.broken && !occupied.has(cup.id))
    .slice().sort((a, b) => a.measured - b.measured), [cups, occupied])
  const cupById = useMemo(() => new Map(cups.map(cup => [cup.id, cup])), [cups])
  const orderById = useMemo(() => new Map(orders.map(order => [order.id, order])), [orders])

  const madeByOrder = useMemo(() => {
    const map = new Map<string, number>()
    for (const box of boxes) {
      if (box.slots.every(slot => !slot.damaged)) map.set(box.orderId, (map.get(box.orderId) ?? 0) + 1)
    }
    return map
  }, [boxes])

  // 已装的完整盒数计入进度；求解只面向仍有缺口的订单，避免给已配齐订单超配
  const remainingOrders = useMemo(() => orders
    .map(order => ({ ...order, boxesWanted: Math.max(0, order.boxesWanted - (madeByOrder.get(order.id) ?? 0)) }))
    .filter(order => order.boxesWanted > 0), [orders, madeByOrder])
  const plan = useMemo(() => planPacking(cups, remainingOrders, occupied), [cups, remainingOrders, occupied])

  useEffect(() => {
    if (!manualOrder && orders[0]) setManualOrder(orders[0].id)
  }, [orders, manualOrder])

  async function submit(pairings: Pairing[], id: string) {
    setBusy(true)
    setFeedback(null)
    try {
      const outcome = await boxWorkspace.pack(id, pairings)
      setLastOutcome(outcome)
      setFeedback({ tone: outcome.ok ? 'good' : 'warn', text: outcome.message + (outcome.idempotent ? '（幂等重试）' : '') })
      if (outcome.ok && !outcome.idempotent) setRequestId(newRequestId())
    } catch (error) {
      // 保存失败：台账没有任何记录，requestId 保持不变，点重试即同一请求
      setFeedback({ tone: 'warn', text: (error as BoxSaveError).message + '（请求 ' + id.slice(0, 12) + ' 保留，重试不会重复占杯）' })
    } finally {
      setBusy(false)
    }
  }

  const manualReason = manualOrder && cupA && cupB
    ? pairBlockReason(cupById.get(cupA)!, cupById.get(cupB)!, orderById.get(manualOrder)!)
    : ''

  return <div className="work-grid">
    <section className="panel">
      <div className="actions"><h2>推荐配盒方案</h2>
        {plan.degraded ? <StatusPill tone="warn">搜索超预算·贪心兜底</StatusPill> : <StatusPill tone="good">全局最优</StatusPill>}
      </div>
      <p className="muted">未装盒的杯可任意重排；主目标是配齐订单数最多{plan.completedOrders > 0 ? `，本轮还可配齐 ${plan.completedOrders} 个订单、共 ${plan.boxCount} 盒` : '，当前没有可成盒的配对'}。已装完整盒数计入订单进度，方案只面向仍有缺口的订单。</p>
      {remainingOrders.length === 0 && <div className="empty">全部订单都已配齐；报损补杯请前往「礼盒与补杯」。</div>}
      {remainingOrders.length > 0 && !plan.pairings.length && <div className="empty">当前没有满足剩余订单条件的杯对，请先在「烧后杯与订单」登记或调整区间。</div>}
      <ol className="pair-list">
        {plan.pairings.map((pair) => {
          const order = orderById.get(pair.orderId)
          const a = cupById.get(pair.cupA)
          const b = cupById.get(pair.cupB)
          if (!order || !a || !b) return null
          const gap = Math.abs(a.measured - b.measured)
          const made = madeByOrder.get(order.id) ?? 0
          return <li key={`${pair.cupA}-${pair.cupB}-${pair.orderId}`} className="pair-row">
            <div className="pair-head"><strong>{order.name}</strong>
              <StatusPill tone={made >= order.boxesWanted ? 'good' : 'neutral'}>{made}/{order.boxesWanted} 盒</StatusPill>
              <StatusPill tone={gap <= order.diffLimit ? 'good' : 'warn'}>杯间差 {gap} / 限 {order.diffLimit} mL</StatusPill>
            </div>
            <div className="pair-cups">
              <span>{a.name} <b>{a.measured} mL</b></span>
              <span className="pair-plus">＋</span>
              <span>{b.name} <b>{b.measured} mL</b></span>
            </div>
            <small className="muted">区间 {order.minMl}–{order.maxMl} mL · 标定 {a.nominal}/{b.nominal} mL</small>
          </li>
        })}
      </ol>
      <div className="actions action-row">
        <Button primary disabled={busy || !plan.pairings.length}
          onClick={() => submit(plan.pairings, requestId)}>
          {busy ? '提交中…' : `按方案装 ${plan.pairings.length} 盒`}
        </Button>
        <Button onClick={() => setRequestId(newRequestId())} disabled={busy}>换新请求号</Button>
        <small className="muted">当前请求号 {requestId.slice(0, 18)}…（保存失败后保持不变，重试安全）</small>
      </div>
      {feedback && <p className="feedback" role="alert" data-tone={feedback.tone}>{feedback.text}</p>}
      {lastOutcome?.skipped.length ? <div className="skip-box">
        <h3>被拦下的配对（未占杯）</h3>
        <ul>{lastOutcome.skipped.map((row, i) => <li key={i}>{cupById.get(row.pairing.cupA)?.name} ＋ {cupById.get(row.pairing.cupB)?.name}：{row.reason}</li>)}</ul>
      </div> : null}
    </section>

    <div className="result-stack">
      <section className="panel">
        <h2>手工指定配盒</h2>
        <div className="form-grid">
          <label className="field"><span>订单</span>
            <select value={manualOrder} onChange={e => setManualOrder(e.target.value)}>
              {orders.map(order => {
                const remaining = Math.max(0, order.boxesWanted - (madeByOrder.get(order.id) ?? 0))
                return <option key={order.id} value={order.id}>{order.name}（{order.minMl}–{order.maxMl} mL，差限 {order.diffLimit}，缺口 {remaining} 盒）</option>
              })}
            </select>
          </label>
          <label className="field"><span>第一只杯</span>
            <select value={cupA} onChange={e => setCupA(e.target.value)}>
              <option value="">请选择</option>
              {freeCups.map(cup => <option key={cup.id} value={cup.id}>{cup.name} · {cup.measured} mL</option>)}
            </select>
          </label>
          <label className="field"><span>第二只杯</span>
            <select value={cupB} onChange={e => setCupB(e.target.value)}>
              <option value="">请选择</option>
              {freeCups.map(cup => <option key={cup.id} value={cup.id}>{cup.name} · {cup.measured} mL</option>)}
            </select>
          </label>
        </div>
        {manualReason && <p className="feedback" role="alert">{manualReason}</p>}
        {!manualReason && cupA && cupB && manualOrder && <p className="rule-ok">符合规则：两杯均在订单区间内，杯间差 {Math.abs(cupById.get(cupA)!.measured - cupById.get(cupB)!.measured)} mL 未超限。</p>}
        <div className="actions action-row">
          <Button primary disabled={busy || !manualOrder || !cupA || !cupB || !!manualReason}
            onClick={() => submit([{ orderId: manualOrder, cupA, cupB }], newRequestId())}>装这一盒</Button>
        </div>
      </section>

      <section className="panel">
        <h2>装盒请求台账</h2>
        <p className="muted">每次成功装盒/补杯按请求号留档；同一请求号重复提交直接复用结果，不重复占杯。</p>
        {!ledger.length && <div className="empty">暂无台账，成功装盒后会出现在这里。</div>}
        <ul className="ledger-list">
          {ledger.slice(0, 8).map(entry => <li key={entry.requestId}>
            <StatusPill tone={entry.kind === 'pack' ? 'good' : 'neutral'}>{entry.kind === 'pack' ? '装盒' : '补杯'}</StatusPill>
            <code>{entry.requestId.slice(0, 18)}…</code>
            <small>{rowTime(entry.at)} · {entry.boxIds.length} 盒</small>
          </li>)}
        </ul>
      </section>
    </div>
  </div>
}
