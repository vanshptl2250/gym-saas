import { useEffect, useRef, useState } from 'react';

const CONTROL_HOVER_SELECTOR = [
  '.theme-switch-btn',
  '.filter-pill',
  '.tab-btn',
  '.lp-workflow-tab',
  '.cobalt-switch',
  '.lp-nav-links a',
  '.lp-nav-trigger',
  '.lp-mega-item',
  '.lp-menu-btn',
  '.nav-link',
  '.mobile-bottom-btn',
  '.popover-actions button',
  '.sa-nav-btn',
  '.sa-popover-item',
  '.sa-avatar-chip',
  '.sa-search-hit',
  '.icon-bell-btn',
  '.sa-icon-btn',
].join(', ');

const SPOTLIGHT_SURFACE_SELECTOR = [
  '.lp-bento-cell',
  '.lp-plan-card',
  '.lp-lab-card',
  '.lp-contact-card',
  '.lp-final-cta-card',
  '.lp-preview-subcard',
  '.lp-hero-photo-stage',
  '.kpi-card',
  '.card',
  '.sa-plan-card',
  '.sa-quick-actions-bar',
  '.sa-activity-row',
  '.auth-hero',
  '.auth-hero-logo-stage',
  '.lp-nav-links a',
  '.lp-nav-trigger',
  '.lp-mega-item',
  '.nav-link',
  '.sa-nav-btn',
  '.sa-popover-item',
  '.filter-pill',
  '.theme-switch-btn',
].join(', ');

/**
 * Renders a hardware-composited trailing cursor spotlight & interactive halo
 * for fine-pointer devices when reduced motion is not requested.
 */
export function CursorReactiveLayer() {
  const [enabled, setEnabled] = useState(false);
  const orbRef = useRef<HTMLDivElement>(null);
  const haloRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;

    const pointerMq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncAvailability = () => {
      setEnabled(pointerMq.matches && !motionMq.matches);
    };
    syncAvailability();

    pointerMq.addEventListener('change', syncAvailability);
    motionMq.addEventListener('change', syncAvailability);
    return () => {
      pointerMq.removeEventListener('change', syncAvailability);
      motionMq.removeEventListener('change', syncAvailability);
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;

    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.35;
    let orbX = targetX;
    let orbY = targetY;
    let haloX = targetX;
    let haloY = targetY;
    let visible = false;
    let overControl = false;
    let pressed = false;
    let pendingEventTarget: Element | null = null;
    let activeSurface: HTMLElement | null = null;
    let rafId = 0;

    const clearSurfaceGlow = (el: HTMLElement | null) => {
      if (!el) return;
      el.removeAttribute('data-cursor-active');
    };

    const scheduleFrame = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(tick);
    };

    const tick = () => {
      rafId = 0;

      // Batch DOM read before DOM writes to prevent layout thrashing
      const hoveredSurface =
        pendingEventTarget && pendingEventTarget.isConnected
          ? pendingEventTarget.closest<HTMLElement>(SPOTLIGHT_SURFACE_SELECTOR)
          : null;
      const surfaceRect = hoveredSurface ? hoveredSurface.getBoundingClientRect() : null;

      orbX += (targetX - orbX) * 0.14;
      orbY += (targetY - orbY) * 0.14;
      haloX += (targetX - haloX) * 0.28;
      haloY += (targetY - haloY) * 0.28;

      const orbEl = orbRef.current;
      const haloEl = haloRef.current;

      if (orbEl) {
        orbEl.style.transform = `translate3d(${orbX.toFixed(1)}px, ${orbY.toFixed(1)}px, 0) translate(-50%, -50%)`;
        orbEl.classList.toggle('is-visible', visible);
        orbEl.classList.toggle('is-hover-control', visible && overControl);
      }

      if (haloEl) {
        haloEl.style.transform = `translate3d(${haloX.toFixed(1)}px, ${haloY.toFixed(1)}px, 0) translate(-50%, -50%) scale(${pressed ? 0.84 : overControl ? 1.48 : 1})`;
        haloEl.classList.toggle('is-visible', visible);
        haloEl.classList.toggle('is-hover-control', visible && overControl);
      }

      if (activeSurface && activeSurface !== hoveredSurface) {
        clearSurfaceGlow(activeSurface);
      }
      if (visible && hoveredSurface && surfaceRect) {
        hoveredSurface.style.setProperty('--gx', `${Math.round(targetX - surfaceRect.left)}px`);
        hoveredSurface.style.setProperty('--gy', `${Math.round(targetY - surfaceRect.top)}px`);
        hoveredSurface.setAttribute('data-cursor-active', 'true');
        activeSurface = hoveredSurface;
      } else {
        clearSurfaceGlow(activeSurface);
        activeSurface = null;
      }

      const settled =
        Math.abs(targetX - orbX) < 0.35 &&
        Math.abs(targetY - orbY) < 0.35 &&
        Math.abs(targetX - haloX) < 0.35 &&
        Math.abs(targetY - haloY) < 0.35;

      if (visible && !settled) {
        scheduleFrame();
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') {
        return;
      }
      targetX = event.clientX;
      targetY = event.clientY;
      visible = true;
      pendingEventTarget = event.target instanceof Element ? event.target : null;
      overControl = Boolean(pendingEventTarget?.closest(CONTROL_HOVER_SELECTOR));
      scheduleFrame();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') {
        return;
      }
      pressed = true;
      scheduleFrame();
    };

    const onPointerUp = () => {
      if (!pressed) return;
      pressed = false;
      scheduleFrame();
    };

    const onPointerLeave = () => {
      visible = false;
      pressed = false;
      overControl = false;
      pendingEventTarget = null;
      clearSurfaceGlow(activeSurface);
      activeSurface = null;
      scheduleFrame();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    document.documentElement.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('blur', onPointerLeave);

    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      clearSurfaceGlow(activeSurface);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('blur', onPointerLeave);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div className="cursor-fx-layer no-print" aria-hidden="true">
      <div ref={orbRef} className="cursor-fx-glow" />
      <div ref={haloRef} className="cursor-fx-halo" />
    </div>
  );
}
