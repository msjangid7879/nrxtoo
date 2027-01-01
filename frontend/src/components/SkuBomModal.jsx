import React, { useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Layers, Maximize2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { getSkuPopoutDraftStorageKey } from '../utils/skuBomUtils.js';
import { SkuBomEditorWorkspace } from './SkuBomEditorWorkspace.jsx';
import { AuditBadge } from './AuditBadge.jsx';

export const SkuBomModal = ({
  isOpen,
  onClose,
  onSaved,
  initialBom = null,
  showCreateInventoryOption = false,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { activeShop } = useAuth();
  const liveFormRef = useRef(null);

  if (!isOpen) return null;

  const isExistingBomId = Boolean(initialBom?.id && !initialBom?.request_no);

  const handlePopOut = () => {
    const draftSnapshot = liveFormRef.current || initialBom;
    const targetPath = isExistingBomId
      ? `/inventory/sku/${encodeURIComponent(initialBom.id)}/edit`
      : '/inventory/sku/new';
    const returnTo = `${location.pathname}${location.search}`;

    try {
      sessionStorage.setItem(
        getSkuPopoutDraftStorageKey(activeShop?.id),
        JSON.stringify({
          draftForm: draftSnapshot,
          returnTo,
          ts: Date.now(),
        })
      );
    } catch {
      // sessionStorage optional fallback
    }

    if (onClose) onClose();
    navigate(targetPath, {
      state: {
        draftForm: draftSnapshot,
        returnTo,
      },
    });
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-amber-700 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-neutral-900 truncate">
                Create / Update SKU &amp; BOM
              </h3>
              <p className="text-[11px] text-neutral-500 truncate">
                Single shared Master-driven SKU master for Inventory &amp; Production
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePopOut}
              title="Pop Out / Open Full Page"
              className="px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Open Full Page</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <SkuBomEditorWorkspace
            mode="modal"
            initialBom={initialBom}
            showCreateInventoryOption={showCreateInventoryOption}
            liveFormRef={liveFormRef}
            showAuditBadge={false}
            onSaved={(savedBom) => {
              if (onSaved) onSaved(savedBom);
              if (onClose) onClose();
            }}
            onCancel={onClose}
          />
          {initialBom && !initialBom.request_no && (
            <AuditBadge variant="footer" record={initialBom} className="mt-4" />
          )}
        </div>
      </div>
    </div>
  );
};
