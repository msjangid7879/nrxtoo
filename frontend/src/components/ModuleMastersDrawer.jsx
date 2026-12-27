import React from 'react';
import { Layers, X } from 'lucide-react';
import { MastersManagerPanel } from './MastersManagerPanel.jsx';

export const ModuleMastersDrawer = ({ isOpen, onClose, moduleKey, moduleName }) => {
  if (!isOpen || !moduleKey) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="flex-1" onClick={onClose} />
      <div className="bg-white w-full max-w-2xl h-full border-l border-neutral-200 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-neutral-900">
                {moduleName} • Module Masters
              </h2>
              <p className="text-[11px] text-neutral-500">
                Maintain normalized dropdown masters scoped to {moduleName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <MastersManagerPanel fixedModuleKey={moduleKey} compact />
        </div>
      </div>
    </div>
  );
};
