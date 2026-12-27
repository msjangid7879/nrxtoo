import React, { useEffect, useState } from 'react';
import { X, Upload, Search, FolderOpen, Check, FileCode2, FileText } from 'lucide-react';
import { listShopFiles, uploadShopFile } from '../utils/filesService.js';
import { resolveImageUrl } from '../utils/imageUrl.js';

export const FilePickerModal = ({
  isOpen,
  onClose,
  onSelect,
  module = 'general',
  entityRef = 'misc',
  title = 'Select or Upload Media',
  allowNonImage = false,
  accept = 'image/*',
  allowedExtensions = null,
}) => {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  const loadFiles = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listShopFiles({ module: 'all', q: query });
      if (res.success) {
        const list = res.files || [];
        const extAllow = Array.isArray(allowedExtensions) && allowedExtensions.length > 0
          ? new Set(allowedExtensions.map((x) => String(x).toLowerCase()))
          : null;
        setFiles(
          list.filter((f) => {
            const ext = String(f.file_ext || '').toLowerCase();
            if (extAllow) return extAllow.has(ext);
            return allowNonImage ? true : !['pdf', '3dm', 'stl', 'obj'].includes(ext);
          })
        );
      }
    } catch (err) {
      setError(err.message || 'Failed to load files.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadFiles();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const saved = await uploadShopFile({ file, module, entityRef });
      if (saved?.public_url) {
        onSelect(saved.public_url, saved);
        onClose();
      }
    } catch (err) {
      setError(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-amber-700" />
            <h3 className="text-sm font-semibold text-neutral-900">{title}</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-neutral-400 hover:text-neutral-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-neutral-100 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  loadFiles();
                }
              }}
              placeholder="Search uploaded files..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-neutral-50 border border-neutral-200 rounded-xl focus:outline-none focus:border-amber-700"
            />
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-2.5" />
          </div>
          <button
            type="button"
            onClick={loadFiles}
            className="px-3 py-2 text-xs font-medium rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 cursor-pointer"
          >
            Search
          </button>
          <label className="px-3.5 py-2 text-xs font-medium rounded-xl bg-amber-700 hover:bg-amber-800 text-white flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? 'Uploading...' : 'Upload New'}</span>
            <input type="file" accept={accept} onChange={handleUpload} disabled={uploading} className="hidden" />
          </label>
        </div>

        {error && <div className="mx-4 mt-3 p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">{error}</div>}

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="py-12 text-center text-xs text-neutral-400">Loading shop media...</div>
          ) : files.length === 0 ? (
            <div className="py-12 text-center text-xs text-neutral-400">
              No uploaded images found yet. Click &quot;Upload New&quot; to add one.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {files.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    onSelect(f.public_url, f);
                    onClose();
                  }}
                  className="group text-left border border-neutral-200 hover:border-amber-700 rounded-xl overflow-hidden bg-neutral-50 transition-colors cursor-pointer"
                >
                  <div className="h-24 bg-white p-2 flex items-center justify-center relative">
                    {['3dm', 'stl', 'obj'].includes(String(f.file_ext || '').toLowerCase()) ? (
                      <div className="flex flex-col items-center gap-1 text-amber-800">
                        <FileCode2 className="w-7 h-7" />
                        <span className="font-mono text-[10px] font-bold uppercase">.{f.file_ext}</span>
                      </div>
                    ) : String(f.file_ext || '').toLowerCase() === 'pdf' ? (
                      <div className="flex flex-col items-center gap-1 text-rose-600">
                        <FileText className="w-7 h-7" />
                        <span className="font-mono text-[10px] font-bold uppercase">.PDF</span>
                      </div>
                    ) : (
                      <img
                        src={resolveImageUrl(f.public_url)}
                        alt={f.original_name}
                        className="max-h-full max-w-full object-contain"
                      />
                    )}
                    <span className="opacity-0 group-hover:opacity-100 absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-amber-700 text-white flex items-center justify-center">
                      <Check className="w-3 h-3" />
                    </span>
                  </div>
                  <div className="p-2 border-t border-neutral-100">
                    <p className="text-[11px] font-medium text-neutral-800 truncate">{f.original_name}</p>
                    <p className="text-[10px] text-neutral-400 truncate">{f.module} / {f.entity_ref}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
