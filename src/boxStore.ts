import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { boxWorkspace } from './domain/box/storage'
import type { BoxState } from './domain/box/types'

const boxStore = createStore(() => ({ state: boxWorkspace.state() }))
boxWorkspace.subscribe(() => boxStore.setState({ state: boxWorkspace.state() }))

export function useBoxWorkspace(): BoxState {
  return useStore(boxStore).state
}

export { boxWorkspace }
