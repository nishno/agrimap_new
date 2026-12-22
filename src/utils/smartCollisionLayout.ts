import { useCallback, useEffect, useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

export type SmartAnchorSlot =
  | 'top-right'
  | 'below-header-right'
  | 'mid-right'
  | 'bottom-right'
  | 'top-left'
  | 'mid-left'
  | 'bottom-left'
  | 'outer-right-mid';

export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface SmartPlacementResult {
  slot: SmartAnchorSlot;
  side: 'left' | 'right';
  /** Coordinates relative to the container's top-left corner */
  top: number;
  left: number;
  overlapArea: number;
}

const INTERACTIVE_SELECTOR =
  'button, a[href], input, select, textarea, [role="button"], [role="menuitem"], [tabindex]:not([tabindex="-1"])';

export function computeRectOverlapArea(a: RectLike, b: RectLike, padding = 0): number {
  const xOverlap = Math.max(0, Math.min(a.right, b.right + padding) - Math.max(a.left, b.left - padding));
  if (xOverlap <= 0) return 0;
  const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom + padding) - Math.max(a.top, b.top - padding));
  return xOverlap * yOverlap;
}

function computeViewportClipArea(rect: RectLike, margin = 6): number {
  if (typeof window === 'undefined') return 0;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const visibleLeft = Math.max(margin, rect.left);
  const visibleTop = Math.max(margin, rect.top);
  const visibleRight = Math.min(vw - margin, rect.right);
  const visibleBottom = Math.min(vh - margin, rect.bottom);
  const visibleW = Math.max(0, visibleRight - visibleLeft);
  const visibleH = Math.max(0, visibleBottom - visibleTop);
  const totalArea = Math.max(1, rect.width * rect.height);
  return Math.max(0, totalArea - visibleW * visibleH);
}

function isElementVisiblyInteractive(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.closest('[data-smart-ignore="true"]')) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
    return false;
  }
  const opacity = parseFloat(style.opacity || '1');
  if (Number.isFinite(opacity) && opacity < 0.05) return false;
  const rect = el.getBoundingClientRect();
  return rect.width >= 6 && rect.height >= 6;
}

export function collectInteractiveObstacleRects(containerEl: HTMLElement, excludeEl: HTMLElement): RectLike[] {
  const obstacles: RectLike[] = [];
  const nodes = containerEl.querySelectorAll(INTERACTIVE_SELECTOR);
  nodes.forEach((node) => {
    if (excludeEl.contains(node) || node.contains(excludeEl)) return;
    if (!isElementVisiblyInteractive(node)) return;
    const r = node.getBoundingClientRect();
    obstacles.push({
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    });
  });
  return obstacles;
}

const DEFAULT_SLOT_ORDER: SmartAnchorSlot[] = [
  'top-right',
  'below-header-right',
  'mid-right',
  'bottom-right',
  'outer-right-mid',
  'top-left',
  'mid-left',
  'bottom-left',
];

export function findBestNonOverlappingSlot(
  overlayEl: HTMLElement,
  containerEl: HTMLElement,
  preferredOrder: SmartAnchorSlot[] = DEFAULT_SLOT_ORDER
): SmartPlacementResult {
  const containerRect = containerEl.getBoundingClientRect();
  const ow = Math.max(overlayEl.offsetWidth || overlayEl.getBoundingClientRect().width || 36, 28);
  const oh = Math.max(overlayEl.offsetHeight || overlayEl.getBoundingClientRect().height || 96, 36);
  const cw = Math.max(containerRect.width, ow + 16);
  const ch = Math.max(containerRect.height, oh + 16);
  const inset = 10;

  const obstacles = collectInteractiveObstacleRects(containerEl, overlayEl);

  const clampTop = (val: number) => Math.max(inset, Math.min(Math.max(inset, ch - oh - inset), Math.round(val)));
  const clampLeft = (val: number) => Math.max(inset, Math.min(Math.max(inset, cw - ow - inset), Math.round(val)));

  const buildCandidate = (slot: SmartAnchorSlot): { left: number; top: number; side: 'left' | 'right' } => {
    switch (slot) {
      case 'top-right':
        return { left: clampLeft(cw - ow - inset), top: clampTop(inset), side: 'right' };
      case 'below-header-right':
        return { left: clampLeft(cw - ow - inset), top: clampTop(Math.min(64, Math.max(48, ch * 0.22))), side: 'right' };
      case 'mid-right':
        return { left: clampLeft(cw - ow - inset), top: clampTop((ch - oh) / 2), side: 'right' };
      case 'bottom-right':
        return { left: clampLeft(cw - ow - inset), top: clampTop(ch - oh - inset), side: 'right' };
      case 'outer-right-mid':
        return { left: Math.round(cw - ow * 0.45), top: clampTop((ch - oh) / 2), side: 'right' };
      case 'top-left':
        return { left: clampLeft(inset), top: clampTop(inset), side: 'left' };
      case 'mid-left':
        return { left: clampLeft(inset), top: clampTop((ch - oh) / 2), side: 'left' };
      case 'bottom-left':
        return { left: clampLeft(inset), top: clampTop(ch - oh - inset), side: 'left' };
    }
  };

  let best: SmartPlacementResult | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let i = 0; i < preferredOrder.length; i++) {
    const slot = preferredOrder[i];
    const pos = buildCandidate(slot);
    const projected: RectLike = {
      left: containerRect.left + pos.left,
      top: containerRect.top + pos.top,
      right: containerRect.left + pos.left + ow,
      bottom: containerRect.top + pos.top + oh,
      width: ow,
      height: oh,
    };

    let overlapArea = 0;
    for (const obs of obstacles) {
      overlapArea += computeRectOverlapArea(projected, obs, 6);
    }

    const clipArea = computeViewportClipArea(projected, 6);
    // Small tie-breaking penalty by preference order so top-right wins when everything is free
    const score = overlapArea * 12 + clipArea * 25 + i * 0.5;

    if (score < bestScore) {
      bestScore = score;
      best = {
        slot,
        side: pos.side,
        top: pos.top,
        left: pos.left,
        overlapArea,
      };
    }

    if (overlapArea === 0 && clipArea === 0) {
      return {
        slot,
        side: pos.side,
        top: pos.top,
        left: pos.left,
        overlapArea: 0,
      };
    }
  }

  return (
    best || {
      slot: 'top-right',
      side: 'right',
      top: inset,
      left: Math.max(inset, cw - ow - inset),
      overlapArea: 0,
    }
  );
}

export function computeSafeDropdownPlacement(
  triggerRect: DOMRect,
  menuWidth = 200,
  menuHeight = 250,
  preferredSide: 'left' | 'right' = 'left'
): { vertical: 'down' | 'up'; horizontal: 'left' | 'right' } {
  if (typeof window === 'undefined') {
    return { vertical: 'down', horizontal: preferredSide };
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const spaceBelow = vh - triggerRect.bottom;
  const spaceAbove = triggerRect.top;
  const vertical: 'down' | 'up' = spaceBelow >= menuHeight + 12 || spaceBelow >= spaceAbove ? 'down' : 'up';

  const spaceLeft = triggerRect.right;
  const spaceRight = vw - triggerRect.left;

  let horizontal: 'left' | 'right' = preferredSide;
  if (preferredSide === 'left' && spaceLeft < menuWidth + 12 && spaceRight > spaceLeft) {
    horizontal = 'right';
  } else if (preferredSide === 'right' && spaceRight < menuWidth + 12 && spaceLeft > spaceRight) {
    horizontal = 'left';
  }

  return { vertical, horizontal };
}

export function useSmartAnchorPosition(
  overlayRef: RefObject<HTMLElement | null>,
  containerRef: RefObject<HTMLElement | null>,
  deps: ReadonlyArray<unknown> = [],
  preferredOrder: SmartAnchorSlot[] = DEFAULT_SLOT_ORDER
): {
  placement: SmartPlacementResult | null;
  style: CSSProperties;
  recalculate: () => void;
} {
  const [placement, setPlacement] = useState<SmartPlacementResult | null>(null);

  const recalculate = useCallback(() => {
    const overlayEl = overlayRef.current;
    const containerEl = containerRef.current;
    if (!overlayEl || !containerEl) return;
    const next = findBestNonOverlappingSlot(overlayEl, containerEl, preferredOrder);
    setPlacement((prev) => {
      if (
        prev &&
        prev.slot === next.slot &&
        Math.abs(prev.top - next.top) <= 1 &&
        Math.abs(prev.left - next.left) <= 1
      ) {
        return prev;
      }
      return next;
    });
  }, [overlayRef, containerRef, preferredOrder]);

  useLayoutEffect(() => {
    recalculate();
    const raf = window.requestAnimationFrame(recalculate);
    return () => window.cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recalculate, ...deps]);

  useEffect(() => {
    const containerEl = containerRef.current;
    if (!containerEl) return;

    let rafId: number | null = null;
    const schedule = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        recalculate();
      });
    };

    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    resizeObserver?.observe(containerEl);

    const mutationObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(schedule)
        : null;
    mutationObserver?.observe(containerEl, { childList: true, subtree: true });

    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [containerRef, recalculate]);

  const style: CSSProperties = placement
    ? {
        top: `${placement.top}px`,
        left: `${placement.left}px`,
        right: 'auto',
        bottom: 'auto',
      }
    : {
        top: '10px',
        right: '10px',
      };

  return { placement, style, recalculate };
}
