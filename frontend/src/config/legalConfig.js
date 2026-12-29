import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api.js';

/**
 * Single source of truth for NRXTOO legal metadata.
 * Update these fields here (or via backend LEGAL_* / VITE_* environment variables)
 * to reflect changes across Privacy Policy, Terms of Service, and footers without editing page markup.
 */
export const PLATFORM_LEGAL_CONFIG = {
  brandName: 'NRXTOO',
  suiteName: 'NRXTOO Jewellery & Stones Suite',
  effectiveDate: import.meta.env.VITE_LEGAL_EFFECTIVE_DATE || 'December 29, 2026',
  legalEntityName: import.meta.env.VITE_LEGAL_ENTITY_NAME || 'NRXTOO Jewellery & Stones Suite',
  supportEmail: import.meta.env.VITE_LEGAL_SUPPORT_EMAIL || 'info@nrxtoo.com',
  legalEmail: import.meta.env.VITE_LEGAL_CONTACT_EMAIL || import.meta.env.VITE_LEGAL_SUPPORT_EMAIL || 'info@nrxtoo.com',
  supportPhone: import.meta.env.VITE_SUPPORT_PHONE || '7879197603',
  registeredAddress: import.meta.env.VITE_LEGAL_REGISTERED_ADDRESS || 'Jaipur, Rajasthan, India',
  governingLawJurisdiction: import.meta.env.VITE_LEGAL_GOVERNING_LAW || 'India (Courts at Jaipur, Rajasthan)',
  retentionDeleteWindowDays: 30,
  websiteUrl: 'https://nrxtoo.com',
};

let cachedLegalConfig = null;

export const usePlatformLegalConfig = () => {
  const [legalConfig, setLegalConfig] = useState(cachedLegalConfig || PLATFORM_LEGAL_CONFIG);

  useEffect(() => {
    if (cachedLegalConfig) return undefined;
    let active = true;
    apiRequest('/public/platform-legal')
      .then((data) => {
        if (active && data?.success && data.legal) {
          const merged = { ...PLATFORM_LEGAL_CONFIG, ...data.legal };
          cachedLegalConfig = merged;
          setLegalConfig(merged);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return legalConfig;
};
