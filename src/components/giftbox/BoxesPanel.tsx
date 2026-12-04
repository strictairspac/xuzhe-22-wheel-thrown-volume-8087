import { useMemo, useState } from 'react'
import { boxWorkspace, useBoxWorkspace } from '../../boxStore'
import { Button, StatusPill } from '../../library'
import type { BoxSaveError } from '../../domain/box/storage'
import { occupiedCupIds } from '../../domain/box/matching'
import { numberLabel, rowTime } from '../../core/workspace'

export default function BoxesPanel() {
  const { cups, orders, boxes } = useBoxWorkspace()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [picking, setPicking] = useState<{ boxId: string; brokenCupId: string; requestId: string; choice: string } | null>(null)
  const cupById = useMemo(() => new Map(cups.map(cup => [cup.id, cup])), [cups])
  const orderById = useMemo(() => new Map(orders.map(order => [order.id, order])), [orders])
  const occupied = useMemo(() => occupiedCupIds(boxes), [boxes])

  async function guard(action: () => Promise<string | object>) {
    setBusy(true)
    setError('')
    try {
      const message = await action()
      if (typeof message === 'string' && message) setError(message)
    } catch (failure) {
      setError((failure as BoxSaveError).message)
    } finally {
      setBusy(false)
    }
  }

  function startReplace(boxId: string, brokenCupId: string) {
    setError('')
    setPicking({ boxId, brokenCupId, requestId: 'req-' + crypto.randomUUID(), choice: '' })
  }

  async function confirmReplace() {
    if (!picking) return
    await guard(async () => {
      const outcome = await boxWorkspace.replace(picking.requestId, picking.boxId, picking.brokenCupId, picking.choice)
      if (outcome.ok) setPicking(null)
      return outcome.message
    })
  }
  if (!boxes.length) return <section className="empty">还没有装成的礼盒，先到「配盒台」生成方案并装盒。</section>

  return <div className="result-stack">
    {boxes.slice().reverse().map(box => {
      const order = orderById.get(box.orderId)
      const waiting = box.slots.some(slot => slot.damaged)
      return <section className="panel gift-box-card" key={box.id}>
        <div className="pair-head">
          <h2>{order?.name ?? '已删除订单'} 的礼盒</h2>
          {waiting ? <StatusPill tone="warn">待补杯</StatusPill> : <StatusPill tone="good">完整</StatusPill>}
          <small className="muted">装盒于 {rowTime(box.at)}</small>
        </div>
        {order && <small className="muted">订单区间 {order.minMl}–{order.maxMl} mL · 杯间差限 {order.diffLimit} mL</small>}
        <div className="slot-grid">
          {box.slots.map((slot, index) => {
            const cup = cupById.get(slot.cupId)
            return <div className={'slot-card' + (slot.damaged ? ' damaged' : '')} key={slot.cupId + index}>
              <h3>槽位 {index + 1}{slot.damaged && ' · 报损待补'}</h3>
              {cup ? <>
                <p className="slot-name">{cup.name}</p>
                <p>实测 <b>{numberLabel(cup.measured)} mL</b> · 标定 {numberLabel(cup.nominal)} mL</p>
                {slot.damaged
                  ? <StatusPill tone="warn">已报损，好杯留在原盒</StatusPill>
                  : <Button className="small-button" disabled={busy} onClick={() => guard(() => boxWorkspace.reportDamage(cup.id))}>登记报损</Button>}
              </> : <p className="feedback">杯档案缺失（{slot.cupId}）</p>}
            </div>
          })}
        </div>

        {picking && waiting && box.id === picking.boxId && (() => {
          const brokenCup = cupById.get(picking.brokenCupId)
          const goodSlot = box.slots.find(slot => !slot.damaged)
          const goodCup = goodSlot ? cupById.get(goodSlot.cupId) : undefined
          const candidates = cups.filter(cup => !cup.broken && !occupied.has(cup.id))
          return <div className="replace-picker">
            <h3>补入新杯（只换报损的 {brokenCup?.name ?? '该杯'}，请求号 {picking.requestId.slice(0, 14)}…）</h3>
            <label className="field"><span>选择补入杯</span>
              <select value={picking.choice} onChange={e => setPicking({ ...picking, choice: e.target.value })}>
                <option value="">请选择未占用的完好杯</option>
                {candidates.map(cup => {
                  const inRange = order ? cup.measured >= order.minMl && cup.measured <= order.maxMl : true
                  const gapOk = order && goodCup ? Math.abs(goodCup.measured - cup.measured) <= order.diffLimit : true
                  return <option key={cup.id} value={cup.id} disabled={!inRange || !gapOk}>
                    {cup.name} · {cup.measured} mL{!inRange ? '（超出订单区间）' : !gapOk ? '（与好杯杯间差超限）' : ''}
                  </option>
                })}
              </select>
            </label>
            <div className="actions action-row">
              <Button primary disabled={busy || !picking.choice} onClick={confirmReplace}>{busy ? '提交中…' : '确认补杯'}</Button>
              <Button onClick={() => setPicking(null)}>取消</Button>
            </div>
          </div>
        })()}

        {waiting && !picking && <div className="actions action-row">
          {box.slots.filter(slot => slot.damaged).map(slot =>
            <Button key={slot.cupId} primary disabled={busy} onClick={() => startReplace(box.id, slot.cupId)}>为 {cupById.get(slot.cupId)?.name ?? '报损槽位'} 补杯</Button>)}
        </div>}

        {box.replacements.length > 0 && <div className="replace-history">
          <h3>补杯履历</h3>
          <ul>{box.replacements.map((row, i) => <li key={i}>
            {rowTime(row.at)}：{cupById.get(row.removedCupId)?.name ?? row.removedCupId}（报损）→ {cupById.get(row.addedCupId)?.name ?? row.addedCupId}
            <code>{row.requestId.slice(0, 14)}…</code>
          </li>)}</ul>
        </div>}
      </section>
    })}
    {error && <p className="feedback" role="alert">{error}</p>}
  </div>
}
