import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { resolveMediaUrl } from '../utils/imageUrl.js';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;

export const ImageLightboxModal = ({
  isOpen = false,
  images = [],
  initialIndex = 0,
  title = 'Image Viewer',
  onClose,
}) => {
  const safeImages = Array.isArray(images)
    ? images
        .map((img, idx) =>
          typeof img === 'string'
            ? { url: img, label: `Image ${idx + 1}`, kind: '' }
            : {
                url: img?.url || '',
                label: img?.label || img?.file_name || `Image ${idx + 1}`,
                kind: img?.kind || '',
              }
        )
        .filter((x) => Boolean(x.url))
    : [];

  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      const clamped = Math.max(0, Math.min(initialIndex || 0, Math.max(0, safeImages.length - 1)));
      setIndex(clamped);
      setZoom(1);
    }
  }, [isOpen, initialIndex, safeImages.length]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const handleClose = useCallback(() => {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    setIsFullscreen(false);
    onClose?.();
  }, [onClose]);

  const handlePrev = useCallback(() => {
    if (safeImages.length <= 1) return;
    setIndex((prev) => (prev - 1 + safeImages.length) % safeImages.length);
    setZoom(1);
  }, [safeImages.length]);

  const handleNext = useCallback(() => {
    if (safeImages.length <= 1) return;
    setIndex((prev) => (prev + 1) % safeImages.length);
    setZoom(1);
  }, [safeImages.length]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') handleClose();
      else if (e.key === 'ArrowLeft') handlePrev();
      else if (e.key === 'ArrowRight') handleNext();
      else if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
      else if (e.key === '-') setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
      else if (e.key === '0') setZoom(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose, handlePrev, handleNext]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else {
        setIsFullscreen((v) => !v);
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
    setZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((z + delta).toFixed(2)))));
  };

  if (!isOpen || safeImages.length === 0) return null;

  const current = safeImages[Math.min(index, safeImages.length - 1)];

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-6"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        ref={containerRef}
        onClick={(e) => e.stopPropagation()}
        className={`relative flex flex-col bg-neutral-950 border border-neutral-800 rounded-2xl overflow-hidden shadow-2xl ${
          isFullscreen ? 'w-screen h-screen rounded-none border-0' : 'w-[94vw] max-w-6xl h-[88vh]'
        }`}
      >
        {/* Top Toolbar */}
        <div className="px-4 py-2.5 bg-neutral-900/95 border-b border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-200">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-white truncate max-w-[260px] sm:max-w-md">{title}</span>
            {current.kind && (
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-200 text-[10px] font-semibold">
                {current.kind}
              </span>
            )}
            <span className="text-neutral-400 font-mono text-[11px]">
              {index + 1} / {safeImages.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))))}
              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-100 cursor-pointer"
              title="Zoom Out (-)"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-2 py-1 rounded-lg bg-neutral-900 border border-neutral-700 font-mono text-[11px] min-w-[54px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))}
              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-100 cursor-pointer"
              title="Zoom In (+)"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              title="Reset Zoom / Fit (0)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Fit / 100%</span>
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-100 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              title="Toggle Full Screen"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isFullscreen ? 'Exit Full' : 'Full Screen'}</span>
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="p-1.5 rounded-lg bg-neutral-800 hover:bg-rose-600 text-neutral-100 cursor-pointer ml-1"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Image Stage */}
        <div
          className="relative flex-1 overflow-auto flex items-center justify-center bg-neutral-950 p-4 select-none"
          onWheel={handleWheel}
        >
          {safeImages.length > 1 && (
            <button
              type="button"
              onClick={handlePrev}
              className="fixed sm:absolute left-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-neutral-900/85 hover:bg-neutral-800 border border-neutral-700 text-white flex items-center justify-center cursor-pointer shadow-lg"
              title="Previous Image"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          <img
            src={resolveMediaUrl(current.url)}
            alt={current.label}
            draggable={false}
            style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
            className="max-h-full max-w-full object-contain transition-transform duration-150"
          />

          {safeImages.length > 1 && (
            <button
              type="button"
              onClick={handleNext}
              className="fixed sm:absolute right-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-neutral-900/85 hover:bg-neutral-800 border border-neutral-700 text-white flex items-center justify-center cursor-pointer shadow-lg"
              title="Next Image"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Thumbnail Strip */}
        {safeImages.length > 1 && (
          <div className="px-4 py-2 bg-neutral-900/95 border-t border-neutral-800 flex items-center gap-2 overflow-x-auto">
            {safeImages.map((img, i) => (
              <button
                key={`${img.url}-${i}`}
                type="button"
                onClick={() => {
                  setIndex(i);
                  setZoom(1);
                }}
                className={`relative w-12 h-12 rounded-lg border bg-neutral-900 p-0.5 shrink-0 overflow-hidden cursor-pointer ${
                  i === index ? 'border-amber-500 ring-1 ring-amber-400' : 'border-neutral-700 opacity-70 hover:opacity-100'
                }`}
                title={img.label}
              >
                <img
                  src={resolveMediaUrl(img.url)}
                  alt={img.label}
                  className="w-full h-full object-cover rounded"
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
