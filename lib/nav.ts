// Tiny browser-side hand-off: the Essay evidence panel asks Prospects to open a list tab.
// Works whether Prospects is already on screen (event) or about to mount (pending value).
export type ListTab = "ai-draftday" | "human";

let pending: ListTab | null = null;
const EVENT = "draftday:tab";

export function requestTab(tab: ListTab) {
  pending = tab;
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENT, { detail: tab }));
}

/** Read and clear the pending tab (for a component that is mounting). */
export function takeTab(): ListTab | null {
  const t = pending;
  pending = null;
  return t;
}

export function onTabRequest(fn: (tab: ListTab) => void): () => void {
  const h = (e: Event) => {
    pending = null;
    fn((e as CustomEvent<ListTab>).detail);
  };
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}
