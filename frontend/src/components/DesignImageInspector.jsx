import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Maximize2,
  Minimize2,
  Move,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { resolveMediaUrl } from '../utils/imageUrl.js';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 5;
const ZOOM_STEP = 0.35;

export const DesignImageInspector = ({
  referenceImages = [],
  renderImages = [],
  title = 'Visual Inspector',
  initialSlideIndex = 0,
}) => {
  const slides = useMemo(() => {
    const refs = (Array.isArray(referenceImages) ? referenceImages : [])
      .filter(Boolean)
      .slice(0, 3)
      .map((url, idx) => ({
        id: `ref-${idx}`,
        kind: 'REF',
        label: `Ref ${idx + 1}`,
        url,
      }));
    const renders = (Array.isArray(renderImages) ? renderImages : [])
      .filter(Boolean)
      .map((url, idx) => ({
        id: `render-${idx}`,
        kind: 'RENDER',
        label: `Render ${idx + 1}`,
        url,
      }));
    return [...refs, ...renders];
  }, [referenceImages, renderImages]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });

  const containerRef = useRef(null);
  const viewportRef = useRef(null);
  const imgRef = useRef(null);
  const dragStateRef = useRef({ active: false, startX: 0, startY: 0, originX: 0, originY: 0 });

  useEffect(() => {
    if (slides.length === 0) {
      setActiveIndex(0);
      return;
    }
    const clamped = Math.max(0, Math.min(slides.length - 1, Number(initialSlideIndex || 0)));
    setActiveIndex(clamped);
  }, [initialSlideIndex, slides.length]);

  const activeSlide = slides[activeIndex] || null;

  const resetToFit = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const zoomToActual100 = useCallback(() => {
    const vp = viewportRef.current;
    const imgEl = imgRef.current;
    if (vp && imgEl && imgEl.naturalWidth > 0 && imgEl.clientWidth > 0) {
      const ratio = imgEl.naturalWidth / imgEl.clientWidth;
      const targetZoom = Math.min(MAX_ZOOM, Math.max(1.5, Number(ratio.toFixed(2))));
      setZoom(targetZoom);
      setPan({ x: 0, y: 0 });
      return;
    }
    setZoom(2);
    setPan({ x: 0, y: 0 });
  }, []);

  const adjustZoom = useCallback((delta) => {
    setZoom((prev) => {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((prev + delta).toFixed(2))));
      if (next <= 1) {
        setPan({ x: 0, y: 0 });
      }
      return next;
    });
  }, []);

  const selectSlide = (idx) => {
    if (idx < 0 || idx >= slides.length) return;
    setActiveIndex(idx);
    resetToFit();
  };

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    const onKeyDown = (e) => {
      if (!isFullscreen) return;
      if (e.key === 'Escape') {
        setIsFullscreen(false);
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
      } else if (e.key === '+' || e.key === '=') {
        adjustZoom(ZOOM_STEP);
      } else if (e.key === '-') {
        adjustZoom(-ZOOM_STEP);
      } else if (e.key === '0') {
        resetToFit();
      } else if (e.key === 'ArrowRight' && slides.length > 1) {
        selectSlide((activeIndex + 1) % slides.length);
      } else if (e.key === 'ArrowLeft' && slides.length > 1) {
        selectSlide((activeIndex - 1 + slides.length) % slides.length);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, activeIndex, slides.length, adjustZoom, resetToFit]);

  const toggleFullscreen = async () => {
    const nextState = !isFullscreen;
    setIsFullscreen(nextState);
    if (nextState) {
      try {
        await containerRef.current?.requestFullscreen?.();
      } catch {
        // Fallback overlay fullscreen works cleanly without browser Fullscreen API
      }
    } else if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handlePointerDown = (e) => {
    if (!activeSlide) return;
    e.preventDefault();
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
    };
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore on synthetic events
    }
  };

  const handlePointerMove = (e) => {
    if (!dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    setPan({
      x: dragStateRef.current.originX + dx,
      y: dragStateRef.current.originY + dy,
    });
  };

  const handlePointerEnd = (e) => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleWheel = (e) => {
    if (!activeSlide) return;
    e.preventDefault();
    adjustZoom(e.deltaY < 0 ? 0.25 : -0.25);
  };

  if (slides.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 p-3 flex items-center justify-center gap-2 text-center">
        <ImageOff className="w-4 h-4 text-neutral-400 shrink-0" />
        <p className="text-xs font-medium text-neutral-700">No reference images (Brief-only)</p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[80] bg-neutral-950 text-white flex flex-col p-4 sm:p-6 gap-3'
          : 'rounded-xl border border-neutral-200 bg-neutral-50 overflow-hidden flex flex-col'
      }
    >
      {/* Inspector Controls Bar */}
      <div
        className={`px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 border-b ${
          isFullscreen ? 'border-neutral-800 bg-neutral-900 rounded-xl' : 'border-neutral-200 bg-white'
        }`}
      >
        <div className="flex items-center gap-2 text-xs min-w-0">
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
              activeSlide?.kind === 'RENDER'
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            {activeSlide?.label}
          </span>
          {isFullscreen && <span className="font-medium truncate text-neutral-200">{title}</span>}
          {naturalSize.width > 0 && (
            <span className={`font-mono text-[10px] ${isFullscreen ? 'text-neutral-400' : 'text-neutral-400'}`}>
              {naturalSize.width}×{naturalSize.height}px
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 text-[11px]">
          <button
            type="button"
            onClick={() => adjustZoom(-ZOOM_STEP)}
            disabled={zoom <= MIN_ZOOM}
            title="Zoom Out (-)"
            className={`px-2 py-1 rounded-lg border inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
              isFullscreen
                ? 'border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-white'
                : 'border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700'
            }`}
          >
            <ZoomOut className="w-3.5 h-3.5" />
            <span>-</span>
          </button>

          <span
            className={`px-2 py-1 font-mono font-semibold min-w-[52px] text-center ${
              isFullscreen ? 'text-amber-300' : 'text-neutral-800'
            }`}
          >
            {Math.round(zoom * 100)}%
          </span>

          <button
            type="button"
            onClick={() => adjustZoom(ZOOM_STEP)}
            disabled={zoom >= MAX_ZOOM}
            title="Zoom In (+)"
            className={`px-2 py-1 rounded-lg border inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
              isFullscreen
                ? 'border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-white'
                : 'border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700'
            }`}
          >
            <ZoomIn className="w-3.5 h-3.5" />
            <span>+</span>
          </button>

          <button
            type="button"
            onClick={resetToFit}
            title="Fit to viewport (0)"
            className={`px-2.5 py-1 rounded-lg border font-medium cursor-pointer ${
              zoom === 1 && pan.x === 0 && pan.y === 0
                ? 'bg-amber-700 text-white border-amber-700'
                : isFullscreen
                ? 'border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-neutral-200'
                : 'border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700'
            }`}
          >
            Fit
          </button>

          <button
            type="button"
            onClick={zoomToActual100}
            title="Inspect 100% (1:1 detail)"
            className={`px-2.5 py-1 rounded-lg border font-medium cursor-pointer ${
              zoom > 1.05
                ? 'bg-amber-700 text-white border-amber-700'
                : isFullscreen
                ? 'border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-neutral-200'
                : 'border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700'
            }`}
          >
            100%
          </button>

          <button
            type="button"
            onClick={resetToFit}
            title="Reset Pan & Zoom"
            className={`p-1.5 rounded-lg border cursor-pointer ${
              isFullscreen
                ? 'border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-neutral-200'
                : 'border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-600'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Open Fullscreen'}
            className={`px-2.5 py-1 rounded-lg border inline-flex items-center gap-1 font-medium cursor-pointer ${
              isFullscreen
                ? 'border-amber-500 bg-amber-600 hover:bg-amber-700 text-white'
                : 'border-neutral-200 bg-neutral-900 hover:bg-neutral-800 text-white'
            }`}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
          </button>
        </div>
      </div>

      {/* Interactive Zoom & Drag-to-Pan Viewport */}
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onWheel={handleWheel}
        onDoubleClick={() => {
          if (zoom > 1.05) resetToFit();
          else {
            setZoom(2.5);
            setPan({ x: 0, y: 0 });
          }
        }}
        className={`relative select-none overflow-hidden flex items-center justify-center touch-none ${
          isFullscreen ? 'flex-1 bg-neutral-900/80 rounded-xl border border-neutral-800' : 'h-[220px] sm:h-[260px] max-h-[340px] bg-white'
        } ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      >
        {activeSlide && (
          <img
            ref={imgRef}
            src={resolveMediaUrl(activeSlide.url)}
            alt={activeSlide.label}
            draggable={false}
            onLoad={(e) =>
              setNaturalSize({
                width: e.currentTarget.naturalWidth || 0,
                height: e.currentTarget.naturalHeight || 0,
              })
            }
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className={`max-h-full max-w-full object-contain pointer-events-none ${
              isDragging ? '' : 'transition-transform duration-150 ease-out'
            }`}
          />
        )}

        {/* Drag-to-Pan Hint */}
        <span
          className={`pointer-events-none absolute bottom-2 left-2 px-2 py-0.5 rounded-lg text-[10px] inline-flex items-center gap-1 ${
            isFullscreen ? 'bg-black/60 text-neutral-300' : 'bg-neutral-900/65 text-white'
          }`}
        >
          <Move className="w-3 h-3" />
          <span>Drag to pan • Wheel / +/- to zoom • Double-click</span>
        </span>

        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                selectSlide((activeIndex - 1 + slides.length) % slides.length);
              }}
              className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
              title="Previous Image"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                selectSlide((activeIndex + 1) % slides.length);
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
              title="Next Image"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Unified Thumbnail Switcher (Reference Images 1..3 + CAD Renders) */}
      <div
        className={`px-2.5 py-1.5 border-t flex items-center gap-1.5 overflow-x-auto ${
          isFullscreen ? 'border-neutral-800 bg-neutral-900 rounded-xl' : 'border-neutral-200 bg-neutral-50'
        }`}
      >
        {slides.map((s, idx) => {
          const isActive = idx === activeIndex;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => selectSlide(idx)}
              className={`shrink-0 rounded-lg border p-0.5 flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
                isActive
                  ? 'border-amber-600 ring-2 ring-amber-400/50 bg-white text-neutral-900'
                  : isFullscreen
                  ? 'border-neutral-700 bg-neutral-800 text-neutral-300 hover:border-neutral-500'
                  : 'border-neutral-200 bg-white text-neutral-600 hover:border-amber-400'
              }`}
            >
              <div className="w-11 h-9 rounded bg-white overflow-hidden flex items-center justify-center">
                <img src={resolveMediaUrl(s.url)} alt={s.label} className="w-full h-full object-contain" />
              </div>
              <span
                className={`text-[9px] font-semibold px-1.5 rounded ${
                  s.kind === 'RENDER'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-800'
                }`}
              >
                {s.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
