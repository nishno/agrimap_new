import React, { useEffect } from 'react';
import { computeRectOverlapArea, type RectLike } from '../utils/smartCollisionLayout';

const INTERACTIVE_QUERY = 'button, a[href], input, select, [role="button"]';

/**
 * Ultra-lightweight collision guard.
 * Only inspects elements explicitly marked with `data-smart-avoid-collision="true"`
 * and debounces layout reads so tablets never suffer O(N^2) MutationObserver layout thrashing.
 */
export const SmartCollisionGuard: React.FC = () => {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    let timerId: number | null = null;
    let rafId: number | null = null;
    const shiftedElements = new Set<HTMLElement>();

    const isEligibleOverlay = (el: HTMLElement): boolean => {
      if (el.dataset.smartFloating === 'self') return false;
      if (el.dataset.smartIgnore === 'true') return false;
      if (el.closest('.leaflet-container, header, nav, aside, [role="tooltip"]')) return false;

      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
        return false;
      }
      if (style.position !== 'absolute' && style.position !== 'fixed') return false;

      const rect = el.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return false;
      if (rect.width > window.innerWidth * 0.65 || rect.height > window.innerHeight * 0.5) return false;

      return el.matches(INTERACTIVE_QUERY) || Boolean(el.querySelector(INTERACTIVE_QUERY));
    };

    const getBaseRect = (el: HTMLElement): DOMRect => {
      const prevShiftX = parseFloat(el.dataset.smartShiftX || '0');
      const prevShiftY = parseFloat(el.dataset.smartShiftY || '0');
      const current = el.getBoundingClientRect();
      if (prevShiftX === 0 && prevShiftY === 0) return current;
      return new DOMRect(
        current.left - prevShiftX,
        current.top - prevShiftY,
        current.width,
        current.height
      );
    };

    const applyShift = (el: HTMLElement, dx: number, dy: number) => {
      if (dx === 0 && dy === 0) {
        if (el.dataset.smartShifted === 'true') {
          el.style.translate = '';
          delete el.dataset.smartShifted;
          delete el.dataset.smartShiftX;
          delete el.dataset.smartShiftY;
          shiftedElements.delete(el);
        }
        return;
      }
      el.style.translate = `${Math.round(dx)}px ${Math.round(dy)}px`;
      el.dataset.smartShifted = 'true';
      el.dataset.smartShiftX = String(Math.round(dx));
      el.dataset.smartShiftY = String(Math.round(dy));
      shiftedElements.add(el);
    };

    const resolveCollisions = () => {
      shiftedElements.forEach((el) => {
        if (!el.isConnected) shiftedElements.delete(el);
      });

      const candidates = document.querySelectorAll<HTMLElement>('[data-smart-avoid-collision="true"]');
      if (candidates.length === 0) return;

      candidates.forEach((el) => {
        if (!isEligibleOverlay(el)) return;
        const container = el.offsetParent instanceof HTMLElement ? el.offsetParent : el.parentElement;
        if (!container || container === document.body) return;

        const containerRect = container.getBoundingClientRect();
        if (containerRect.width < 80 || containerRect.height < 60) return;

        const baseRect = getBaseRect(el);
        const obstacles: RectLike[] = [];
        const interactiveNodes = container.querySelectorAll(INTERACTIVE_QUERY);

        interactiveNodes.forEach((node) => {
          if (!(node instanceof HTMLElement)) return;
          if (el.contains(node) || node.contains(el)) return;
          if (node.closest('[data-smart-ignore="true"], [data-smart-floating="self"]')) return;
          const r = node.getBoundingClientRect();
          if (r.width < 8 || r.height < 8) return;
          obstacles.push({
            left: r.left,
            top: r.top,
            right: r.right,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
          });
        });

        const measureOverlap = (dx: number, dy: number): number => {
          const testRect: RectLike = {
            left: baseRect.left + dx,
            top: baseRect.top + dy,
            right: baseRect.right + dx,
            bottom: baseRect.bottom + dy,
            width: baseRect.width,
            height: baseRect.height,
          };
          if (
            testRect.left < Math.max(4, containerRect.left + 4) ||
            testRect.right > Math.min(window.innerWidth - 4, containerRect.right - 4) ||
            testRect.top < Math.max(4, containerRect.top + 4) ||
            testRect.bottom > Math.min(window.innerHeight - 4, containerRect.bottom - 4)
          ) {
            return Number.POSITIVE_INFINITY;
          }
          let total = 0;
          for (const obs of obstacles) {
            total += computeRectOverlapArea(testRect, obs, 4);
          }
          return total;
        };

        const currentOverlap = measureOverlap(0, 0);
        if (currentOverlap <= 16) {
          applyShift(el, 0, 0);
          return;
        }

        const stepX = baseRect.width + 10;
        const stepY = baseRect.height + 10;
        const deltas: Array<[number, number]> = [
          [0, stepY],
          [0, 44],
          [-stepX, 0],
          [stepX, 0],
          [0, -stepY],
          [-stepX, stepY],
          [stepX, stepY],
        ];

        let bestDx = 0;
        let bestDy = 0;
        let bestOverlap = currentOverlap;

        for (const [dx, dy] of deltas) {
          const ov = measureOverlap(dx, dy);
          if (ov < bestOverlap) {
            bestOverlap = ov;
            bestDx = dx;
            bestDy = dy;
            if (ov === 0) break;
          }
        }

        if (bestOverlap < currentOverlap) {
          applyShift(el, bestDx, bestDy);
        }
      });
    };

    const schedule = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          resolveCollisions();
        });
      }, 320);
    };

    schedule();
    window.addEventListener('resize', schedule, { passive: true });
    window.addEventListener('orientationchange', schedule, { passive: true });

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      shiftedElements.forEach((el) => {
        el.style.translate = '';
        delete el.dataset.smartShifted;
        delete el.dataset.smartShiftX;
        delete el.dataset.smartShiftY;
      });
      shiftedElements.clear();
    };
  }, []);

  return null;
};

export default SmartCollisionGuard;
