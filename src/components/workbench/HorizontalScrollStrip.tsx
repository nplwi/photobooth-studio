import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { soundEngine } from '../../utils/soundEffects';

interface HorizontalScrollStripProps {
  children: React.ReactNode;
  ariaLabel: string;
  /** Scroll distance in px when clicking left/right chevron buttons */
  stepPx?: number;
  /** Disable pointer click-and-drag panning (e.g., when child items use HTML5 drag-and-drop) */
  disableDragPan?: boolean;
  className?: string;
}

/**
 * Reusable PC-friendly horizontal scroll container featuring:
 * - Visible subtle hairline scrollbar
 * - Mouse-wheel vertical-to-horizontal scroll translation
 * - Optional click-and-drag panning with click-threshold protection
 * - Crisp left/right chevron navigation buttons synced to scroll bounds
 */
export function HorizontalScrollStrip({
  children,
  ariaLabel,
  stepPx = 220,
  disableDragPan = false,
  className = '',
}: HorizontalScrollStripProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startScrollLeft: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startScrollLeft: 0,
  });

  const updateScrollBounds = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(maxScroll - el.scrollLeft > 2);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    updateScrollBounds();

    const ro = new ResizeObserver(() => {
      updateScrollBounds();
    });
    ro.observe(el);

    // Also observe children resizing/mounting
    const mo = new MutationObserver(() => {
      updateScrollBounds();
    });
    mo.observe(el, { childList: true, subtree: true });

    // Non-passive wheel listener so vertical mouse wheel translates cleanly to horizontal scroll
    const handleWheel = (e: WheelEvent) => {
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 1) return;

      // Prefer native horizontal delta if present (trackpad), else translate vertical wheel
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (delta === 0) return;

      const atLeftEdge = el.scrollLeft <= 0 && delta < 0;
      const atRightEdge = el.scrollLeft >= maxScroll - 1 && delta > 0;

      // Only consume the wheel event if we can actually scroll horizontally in that direction,
      // so the parent Darkroom column can still scroll vertically once at either edge.
      if (!atLeftEdge && !atRightEdge) {
        e.preventDefault();
        el.scrollLeft += delta;
        updateScrollBounds();
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      ro.disconnect();
      mo.disconnect();
      el.removeEventListener('wheel', handleWheel);
    };
  }, [updateScrollBounds]);

  const scrollByStep = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    soundEngine.playSwitchClick();
    el.scrollBy({
      left: direction * stepPx,
      behavior: 'smooth',
    });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (disableDragPan || e.button !== 0) return;
    const el = scrollerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 2) return;

    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active) return;
    const el = scrollerRef.current;
    if (!el) return;

    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) > 6) {
      drag.moved = true;
      setIsDragging(true);
    }
    if (drag.moved) {
      e.preventDefault();
      el.scrollLeft = drag.startScrollLeft - dx;
      updateScrollBounds();
    }
  };

  const endDrag = () => {
    if (dragStateRef.current.active) {
      dragStateRef.current.active = false;
      setIsDragging(false);
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    // Prevent accidental card selection when finishing a horizontal pan drag
    if (dragStateRef.current.moved) {
      e.preventDefault();
      e.stopPropagation();
      dragStateRef.current.moved = false;
    }
  };

  const hasOverflow = canScrollLeft || canScrollRight;

  return (
    <div className={`relative min-w-0 w-full ${className}`}>
      <div className="flex items-stretch gap-1.5 min-w-0">
        {/* Left Chevron Control */}
        {hasOverflow && (
          <button
            type="button"
            aria-label={`Scroll ${ariaLabel} left`}
            disabled={!canScrollLeft}
            onClick={() => scrollByStep(-1)}
            className="btn-tactile shrink-0 w-7 mb-2 border border-[#D6D1C4] bg-[#FAF8F4] hover:border-[#181816] hover:bg-[#181816] hover:text-[#F5F2EB] disabled:opacity-30 disabled:hover:bg-[#FAF8F4] disabled:hover:text-[#181816] disabled:hover:border-[#D6D1C4] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors pointer-events-auto"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Horizontal Scrollable Track */}
        <div
          ref={scrollerRef}
          role="region"
          aria-label={ariaLabel}
          onScroll={updateScrollBounds}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={endDrag}
          onMouseLeave={endDrag}
          onClickCapture={handleClickCapture}
          className={`studio-hscroll flex-1 min-w-0 overflow-x-auto overflow-y-hidden pb-2 select-none ${
            !disableDragPan && hasOverflow
              ? isDragging
                ? 'cursor-grabbing'
                : 'cursor-grab'
              : ''
          }`}
        >
          <div className="flex items-stretch gap-2 w-max">{children}</div>
        </div>

        {/* Right Chevron Control */}
        {hasOverflow && (
          <button
            type="button"
            aria-label={`Scroll ${ariaLabel} right`}
            disabled={!canScrollRight}
            onClick={() => scrollByStep(1)}
            className="btn-tactile shrink-0 w-7 mb-2 border border-[#D6D1C4] bg-[#FAF8F4] hover:border-[#181816] hover:bg-[#181816] hover:text-[#F5F2EB] disabled:opacity-30 disabled:hover:bg-[#FAF8F4] disabled:hover:text-[#181816] disabled:hover:border-[#D6D1C4] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors pointer-events-auto"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
