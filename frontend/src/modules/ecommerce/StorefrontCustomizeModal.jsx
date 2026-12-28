import React, { useState, useEffect } from 'react';
import { X, Save, Layout, Image, SlidersHorizontal, Share2, Upload, FolderOpen } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { resolveImageUrl } from '../../utils/imageUrl';
import { uploadShopFile } from '../../utils/filesService';
import { FilePickerModal } from '../../components/FilePickerModal';

const DEFAULT_CONFIG = {
  nav_mode: 'item_group',
  show_nav_links: true,
  show_hero: true,
  hero_headline: 'Timeless Fine Jewellery & Certified Gemstones',
  hero_subtext: 'Discover handcrafted pieces, hallmarked gold, and ethically sourced stones.',
  hero_cta_text: 'Explore Collection',
  hero_image_url: '',
  show_sidebar_filters: true,
  show_footer: true,
  footer_about: 'Crafted with precision, certified purity, and generations of trust.',
  social_links: {
    instagram: '',
    whatsapp: '',
    facebook: '',
    youtube: '',
    pinterest: '',
    website: '',
  },
};

export default function StorefrontCustomizeModal({ isOpen, onClose, initialConfig, onSaved }) {
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [saving, setSaving] = useState(false);
  const [uploadingHero, setUploadingHero] = useState(false);
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      const incoming = initialConfig || {};
      setConfig({
        ...DEFAULT_CONFIG,
        ...incoming,
        social_links: {
          ...DEFAULT_CONFIG.social_links,
          ...(incoming.social_links || {}),
        },
      });
      setError('');
    }
  }, [isOpen, initialConfig]);

  if (!isOpen) return null;

  const updateField = (key, value) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  const updateSocial = (key, value) => {
    setConfig((prev) => ({
      ...prev,
      social_links: { ...prev.social_links, [key]: value },
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        ...config,
        hero_image_url: resolveImageUrl(config.hero_image_url),
      };
      const res = await apiRequest('/shops/current/storefront', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (onSaved) onSaved(res.shop, res.storefront_config);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save storefront settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white border border-neutral-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">Customize Storefront</h2>
            <p className="text-xs text-neutral-500 mt-0.5">Configure navigation, hero banner, filters, and footer for your public shop.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-6">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {/* 1. Top Navigation Mode */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layout className="w-4 h-4 text-amber-700" />
                <h3 className="text-sm font-semibold text-neutral-900">Top Navigation Bar</h3>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.show_nav_links}
                  onChange={(e) => updateField('show_nav_links', e.target.checked)}
                  className="rounded border-neutral-300 text-amber-700 focus:ring-amber-600"
                />
                Show top menu links
              </label>
            </div>

            {config.show_nav_links && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                    config.nav_mode === 'item_group'
                      ? 'border-amber-700 bg-amber-50/40'
                      : 'border-neutral-200 hover:border-neutral-300'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="nav_mode"
                      value="item_group"
                      checked={config.nav_mode === 'item_group'}
                      onChange={() => updateField('nav_mode', 'item_group')}
                      className="text-amber-700 focus:ring-amber-600"
                    />
                    <span className="text-xs font-semibold text-neutral-900">Item Group</span>
                  </div>
                  <p className="text-[11px] text-neutral-500 mt-1 ml-5">
                    e.g. Rings &rarr; Men&apos;s Rings, Women&apos;s Rings, Couple Bands
                  </p>
                </label>

                <label
                  className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                    config.nav_mode === 'category_item'
                      ? 'border-amber-700 bg-amber-50/40'
                      : 'border-neutral-200 hover:border-neutral-300'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="nav_mode"
                      value="category_item"
                      checked={config.nav_mode === 'category_item'}
                      onChange={() => updateField('nav_mode', 'category_item')}
                      className="text-amber-700 focus:ring-amber-600"
                    />
                    <span className="text-xs font-semibold text-neutral-900">Category + Item Name</span>
                  </div>
                  <p className="text-[11px] text-neutral-500 mt-1 ml-5">
                    e.g. Jewellery &rarr; Rings, Earrings; Stones &rarr; Gemstones
                  </p>
                </label>
              </div>
            )}
          </section>

          {/* 2. Hero Banner */}
          <section className="space-y-3 pt-4 border-t border-neutral-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Image className="w-4 h-4 text-amber-700" />
                <h3 className="text-sm font-semibold text-neutral-900">Hero Banner</h3>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.show_hero}
                  onChange={(e) => updateField('show_hero', e.target.checked)}
                  className="rounded border-neutral-300 text-amber-700 focus:ring-amber-600"
                />
                Show hero banner
              </label>
            </div>

            {config.show_hero && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Headline</label>
                  <input
                    type="text"
                    value={config.hero_headline}
                    onChange={(e) => updateField('hero_headline', e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Subtext</label>
                  <input
                    type="text"
                    value={config.hero_subtext}
                    onChange={(e) => updateField('hero_subtext', e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">CTA Button Text</label>
                  <input
                    type="text"
                    value={config.hero_cta_text}
                    onChange={(e) => updateField('hero_cta_text', e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">Hero Image (optional)</label>
                  <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-neutral-200 bg-neutral-50">
                    {config.hero_image_url ? (
                      <div className="w-16 h-12 rounded-lg border border-neutral-200 bg-white overflow-hidden shrink-0 flex items-center justify-center">
                        <img
                          src={resolveImageUrl(config.hero_image_url)}
                          alt="Hero preview"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="w-16 h-12 rounded-lg border border-dashed border-neutral-300 bg-white flex items-center justify-center text-[10px] text-neutral-400 shrink-0">
                        No image
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-amber-700" />
                        <span>{uploadingHero ? 'Uploading...' : 'Upload Image'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingHero}
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            setUploadingHero(true);
                            setError('');
                            try {
                              const uploaded = await uploadShopFile({
                                file,
                                module: 'branding',
                                entityRef: 'storefront-hero',
                              });
                              updateField('hero_image_url', uploaded.url || uploaded.stored_key || '');
                            } catch (err) {
                              setError(err.message || 'Hero image upload failed');
                            } finally {
                              setUploadingHero(false);
                            }
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setFilePickerOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-amber-700" />
                        <span>Files</span>
                      </button>
                      {config.hero_image_url && (
                        <button
                          type="button"
                          onClick={() => updateField('hero_image_url', '')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-medium text-red-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 3. Sidebar Filters */}
          <section className="space-y-2 pt-4 border-t border-neutral-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-amber-700" />
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900">Sidebar Filter Panel</h3>
                  <p className="text-[11px] text-neutral-500">Allow visitors to filter by category, group, metal/purity, stone, and price.</p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.show_sidebar_filters}
                  onChange={(e) => updateField('show_sidebar_filters', e.target.checked)}
                  className="rounded border-neutral-300 text-amber-700 focus:ring-amber-600"
                />
                Show sidebar
              </label>
            </div>
          </section>

          {/* 4. Footer & Social Links */}
          <section className="space-y-3 pt-4 border-t border-neutral-100">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Share2 className="w-4 h-4 text-amber-700" />
                <h3 className="text-sm font-semibold text-neutral-900">Footer &amp; Social Media Links</h3>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.show_footer}
                  onChange={(e) => updateField('show_footer', e.target.checked)}
                  className="rounded border-neutral-300 text-amber-700 focus:ring-amber-600"
                />
                Show footer
              </label>
            </div>

            {config.show_footer && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">Footer About Text</label>
                  <input
                    type="text"
                    value={config.footer_about}
                    onChange={(e) => updateField('footer_about', e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    { key: 'instagram', label: 'Instagram URL' },
                    { key: 'whatsapp', label: 'WhatsApp Link / Number' },
                    { key: 'facebook', label: 'Facebook URL' },
                    { key: 'youtube', label: 'YouTube URL' },
                    { key: 'pinterest', label: 'Pinterest URL' },
                    { key: 'website', label: 'Website URL' },
                  ].map(({ key, label }) => (
                    <div key={key}>
                      <label className="block text-xs font-medium text-neutral-700 mb-1">{label}</label>
                      <input
                        type="text"
                        placeholder="https://..."
                        value={config.social_links?.[key] || ''}
                        onChange={(e) => updateSocial(key, e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-amber-700"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </form>

        <div className="px-5 py-3 border-t border-neutral-200 bg-neutral-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-neutral-700 bg-white border border-neutral-200 rounded-lg hover:bg-neutral-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>

      <FilePickerModal
        isOpen={filePickerOpen}
        onClose={() => setFilePickerOpen(false)}
        onSelect={(url) => {
          updateField('hero_image_url', url || '');
          setFilePickerOpen(false);
        }}
        module="branding"
        entityRef="storefront-hero"
        title="Select Storefront Hero Image"
      />
    </div>
  );
}
