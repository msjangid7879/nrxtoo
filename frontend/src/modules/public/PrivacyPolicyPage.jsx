import React from 'react';
import { Link } from 'react-router-dom';
import { LegalDocumentShell } from './LegalDocumentShell.jsx';
import { usePlatformLegalConfig } from '../../config/legalConfig.js';

export const PrivacyPolicyPage = () => {
  const legalConfig = usePlatformLegalConfig();

  const sections = [
    {
      id: 'overview',
      title: 'Overview & Scope',
      body: (
        <>
          <p>
            This Privacy Policy explains how <strong>{legalConfig.legalEntityName}</strong> (&ldquo;{legalConfig.brandName}&rdquo;,
            &ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;us&rdquo;) collects, uses, isolates, stores, and protects information when
            jewellery manufacturers, wholesalers, showrooms, boutiques, authorized staff, and storefront customers use the{' '}
            <strong>{legalConfig.suiteName}</strong> web platform, APIs, and mobile applications.
          </p>
          <p>
            By creating a boutique workspace, connecting storage integrations, signing in as staff, or browsing an enabled tenant
            storefront, you acknowledge the data handling practices described below. See also our{' '}
            <Link to="/terms-of-service" className="text-amber-700 font-medium hover:underline">
              Terms of Service
            </Link>
            .
          </p>
        </>
      ),
    },
    {
      id: 'data-collected',
      title: 'Information We Collect',
      body: (
        <>
          <p>Depending on enabled modules and user permissions, {legalConfig.brandName} processes the following data categories:</p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Account &amp; Tenant Shop Information:</strong> Shop name, storefront slug, owner/staff User IDs, role
              permissions, contact phone numbers, GSTIN/hallmark metadata, and subscription tier selections.
            </li>
            <li>
              <strong>Inventory, Production &amp; Order Records:</strong> SKU &amp; BOM specifications, gross/net/fine metal
              weights, stone parcels, job cards, process stage history, costing vouchers, outward/inward approval memos, invoices,
              E-Way/challan details, and pseudonymized <code className="font-mono text-xs bg-neutral-100 px-1 rounded">client_code</code>{' '}
              records.
            </li>
            <li>
              <strong>Employee HR, Attendance &amp; Payroll Records:</strong> Staff directory entries, shift timings, check-in/check-out
              logs, late/overtime metrics, leave requests, gate passes, and statutory payroll inputs (such as EPF, ESI, PT, and TDS)
              entered by authorized HR administrators.
            </li>
            <li>
              <strong>Uploaded Media &amp; Design Assets:</strong> Product photos, SKU/BOM reference images, NPD/CAD renders,
              QC inspection photographs, showroom logos/banners, and authorized account KYC documents uploaded through the{' '}
              <strong>Files &amp; Media</strong> module or synced via connected storage.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: 'multi-tenant-isolation',
      title: 'Strict Multi-Tenant shop_id Isolation',
      body: (
        <>
          <p>
            {legalConfig.brandName} operates on a strictly partitioned multi-tenant architecture. Every database table record,
            dashboard metric, ledger entry, staff account, and media file is bound to a dedicated{' '}
            <code className="font-mono text-xs bg-neutral-100 px-1 rounded">shop_id</code>.
          </p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              API authentication tokens carry tenant scope and granular tab-level Role-Based Access Control (RBAC), preventing
              cross-shop reads or mutations.
            </li>
            <li>
              Non-admin staff views apply client privacy masking (<code className="font-mono text-xs bg-neutral-100 px-1 rounded">client_code</code>{' '}
              instead of personal client names/contact details where configured).
            </li>
            <li>
              Every creation, update, approval, and deletion stamps server-verified{' '}
              <code className="font-mono text-xs bg-neutral-100 px-1 rounded">created_by</code> and{' '}
              <code className="font-mono text-xs bg-neutral-100 px-1 rounded">updated_by</code> audit trails.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: 'google-apis-limited-use',
      title: 'Google Drive & Google Cloud Storage (GCS) API Data Usage',
      body: (
        <>
          <p>
            By default, tenant media assets are stored inside managed <strong>Google Cloud Storage (GCS)</strong> under strictly
            tenant-isolated object prefixes (<code className="font-mono text-xs bg-neutral-100 px-1 rounded">shops/shop_&lt;shop_id&gt;/...</code>).
          </p>
          <p>
            Tenants may optionally connect their own <strong>Google Drive</strong> folder via{' '}
            <code className="font-mono text-xs bg-neutral-100 px-1 rounded">files?tab=settings</code> by granting Editor access to the
            platform Service Account or authorized Drive credentials. When Google Drive is enabled for a shop:
          </p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              {legalConfig.brandName} accesses <strong>only</strong> the specific Google Drive root folder linked by that shop and the{' '}
              <code className="font-mono text-xs bg-neutral-100 px-1 rounded">shop_&lt;shop_id&gt;/...</code> subfolders provisioned inside it.
            </li>
            <li>
              Files and metadata retrieved from Google Drive are used exclusively to store tenant uploads, serve media securely to
              authorized users/storefronts, delete files removed by the tenant, and run tenant-initiated SKU filename matching.
            </li>
            <li>
              <strong>Google API Services Limited Use Disclosure:</strong> {legalConfig.brandName}&rsquo;s use and transfer to any
              other app of information received from Google APIs strictly adheres to the{' '}
              <em>Google API Services User Data Policy</em>, including the Limited Use requirements. We never use Google Drive or
              Google user data to serve advertisements, sell data to third parties, or train generalized AI/ML models.
            </li>
            <li>
              Platform integration credentials (Google Service Account JSON or OAuth tokens) are encrypted at rest on the server and
              never exposed to client browsers or tenant API responses.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: 'razorpay-payments',
      title: 'Razorpay Payment Processing',
      body: (
        <>
          <p>
            Platform SaaS subscriptions (Boutique → {legalConfig.brandName}) and optional online storefront checkouts (Customer →
            Boutique) are processed through <strong>Razorpay</strong>.
          </p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              {legalConfig.brandName} does <strong>not</strong> collect, transmit directly in plaintext, or store raw credit/debit card
              numbers, CVV codes, netbanking credentials, or UPI PINs on NRXTOO servers.
            </li>
            <li>
              We verify payment authenticity via cryptographic HMAC webhook/signature checks and retain only transaction reference IDs,
              plan/invoice totals, currency, and payment status metadata for billing reconciliation.
            </li>
            <li>
              Per-shop Razorpay storefront secrets configured by shop owners are encrypted at rest (AES-256-GCM) and never returned in
              public API responses.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: 'cookies-sessions',
      title: 'Cookies, Tokens & Local Session Storage',
      body: (
        <>
          <p>
            {legalConfig.brandName} uses essential functional authentication tokens (JWT tokens and local browser storage scoped to
            the signed-in ERP user, customer portal session, or guest shopping bag) strictly to maintain login sessions, tenant routing,
            and cart state.
          </p>
          <p>
            We do not deploy third-party behavioral advertising cookies or cross-site ad retargeting trackers.
          </p>
        </>
      ),
    },
    {
      id: 'retention-deletion',
      title: 'Data Retention & Deletion Requests',
      body: (
        <>
          <p>
            Tenant business records and media remain retained while your shop account is active or within any grace period required to
            prevent accidental data loss after trial or subscription expiry.
          </p>
          <p>
            Authorized shop owners may export operational ledgers, inventory, masters, and file manifests at any time from the{' '}
            <strong>Admin Data Import/Export</strong> and <strong>Files &amp; Media</strong> workspaces. To request permanent workspace
            deletion or personal data erasure (subject to applicable statutory tax, GST, and financial record retention laws in
            India), write to{' '}
            <a href={`mailto:${legalConfig.legalEmail}`} className="text-amber-700 font-medium hover:underline">
              {legalConfig.legalEmail}
            </a>{' '}
            with your shop slug and verified administrator proof. Verified deletion requests are typically fulfilled within{' '}
            {legalConfig.retentionDeleteWindowDays} days.
          </p>
        </>
      ),
    },
    {
      id: 'contact',
      title: 'Contact & Policy Updates',
      body: (
        <>
          <p>
            We may update this Privacy Policy periodically to reflect new platform capabilities or regulatory obligations. The
            effective date at the top of this page indicates the latest revision.
          </p>
          <p>
            For privacy questions, security notices, or Google API data inquiries, contact{' '}
            <strong>{legalConfig.legalEntityName}</strong> at{' '}
            <a href={`mailto:${legalConfig.legalEmail}`} className="text-amber-700 font-medium hover:underline">
              {legalConfig.legalEmail}
            </a>{' '}
            ({legalConfig.registeredAddress}).
          </p>
        </>
      ),
    },
  ];

  return (
    <LegalDocumentShell
      badgeLabel="Legal & Data Protection"
      title="Privacy Policy"
      subtitle={`How ${legalConfig.legalEntityName} collects, isolates by shop_id, protects, and processes data across NRXTOO ERP, Online Storefronts, Razorpay billing, Google Cloud Storage, and Google Drive integrations.`}
      activePage="privacy"
      legalConfig={legalConfig}
      sections={sections}
    />
  );
};
