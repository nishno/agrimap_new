import React, { useEffect } from 'react';
import { computeRectOverlapArea, type RectLike } from '../utils/smartCollisionLayout';

const INTERACTIVE_QUERY = 'button, a[href], input, select, [role="button"]';

/**
 * Lightweight app-wide collision guard.
 * Automatically detects compact floating/overlay buttons or micro-toolbars
 * inside cards, modals, and panels that overlap underlying interactive controls,
 * and translates them cleanly to a nearby free spot inside their container/viewport.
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

      const zIndex = parseInt(style.zIndex || '0', 10);
      const explicitlyOptedIn = el.dataset.smartAvoidCollision === 'true';
      if (!explicitlyOptedIn && (!Number.isFinite(zIndex) || zIndex < 20)) return false;

      const rect = el.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return false;
      // Only guard compact floating controls/buttons/mini-bars (never full dialogs, sheets, or drawers)
      if (!explicitlyOptedIn && (rect.width > 240 || rect.height > 120)) return false;
      if (rect.width > window.innerWidth * 0.65 || rect.height > window.innerHeight * 0.5) return false;

      // Must itself be interactive or contain interactive button(s)
      const isInteractive = el.matches(INTERACTIVE_QUERY) || Boolean(el.querySelector(INTERACTIVE_QUERY));
      return isInteractive;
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
      // Clean up detached shifted elements
      shiftedElements.forEach((el) => {
        if (!el.isConnected) shiftedElements.delete(el);
      });

      const candidates = document.querySelectorAll<HTMLElement>(
        '[data-smart-avoid-collision="true"], [class*="absolute"][class*="z-20"], [class*="absolute"][class*="z-30"], [class*="absolute"][class*="z-40"]'
      );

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
          const st = window.getComputedStyle(node);
          if (st.display === 'none' || st.visibility === 'hidden' || st.pointerEvents === 'none') return;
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
          // Keep inside container and viewport with 4px margin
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

        // Try clean non-overlapping candidate translations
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
          [0, containerRect.height - baseRect.height - (baseRect.top - containerRect.top) - 10],
          [containerRect.left + 10 - baseRect.left, 0],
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
      }, 120);
    };

    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', schedule, { passive: true });

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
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
