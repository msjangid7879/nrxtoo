import React from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, HardDrive, Receipt, ShieldCheck } from 'lucide-react';
import { LegalCallout, LegalDocumentShell } from './LegalDocumentShell.jsx';
import { usePlatformLegalConfig } from '../../config/legalConfig.js';

export const TermsOfServicePage = () => {
  const legalConfig = usePlatformLegalConfig();

  const sections = [
    {
      id: 'acceptance',
      title: 'Acceptance of Terms',
      body: (
        <>
          <p>
            These Terms of Service (&ldquo;Terms&rdquo;) govern access to and use of the <strong>{legalConfig.suiteName}</strong>{' '}
            platform operated by <strong>{legalConfig.legalEntityName}</strong> (&ldquo;{legalConfig.brandName}&rdquo;, &ldquo;we&rdquo;,
            &ldquo;our&rdquo;). By registering a boutique/organization, connecting external storage folders, or using our ERP,
            manufacturing, POS, or storefront services, you agree to be bound by these Terms and our{' '}
            <Link to="/privacy-policy" className="text-amber-700 font-medium hover:underline">
              Privacy Policy
            </Link>
            .
          </p>
        </>
      ),
    },
    {
      id: 'subscriptions-razorpay',
      title: 'SaaS Subscription & Razorpay Billing Terms',
      body: (
        <>
          <p>
            {legalConfig.brandName} offers configurable SaaS plans priced by selected ERP modules, user seat tier, billing cycle
            (monthly or annual), and media storage allocation tier.
          </p>

          <LegalCallout
            variant="amber"
            icon={Receipt}
            title="Razorpay SaaS Billing, Free Trials & 18% GST"
          >
            <p>
              Subscription fees and applicable taxes—including <strong>18% GST</strong> on SaaS subscriptions and add-on user/storage
              tiers—are billed through <strong>Razorpay</strong>. New workspaces start with a complimentary trial period with ₹0 due
              upfront; continued write operations after trial expiry require an active paid plan.
            </p>
          </LegalCallout>

          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong>Free Trials:</strong> New workspaces may receive an introductory trial period during which enabled modules can be
              evaluated without upfront payment. At trial end, continued ERP write access requires an active paid plan unless extended
              by Platform Administration.
            </li>
            <li>
              <strong>Recurring &amp; Renewal Charges:</strong> By completing checkout or enabling recurring billing via Razorpay, you
              authorize the selected subscription charges (plus applicable 18% GST) for each monthly or annual cycle until cancelled.
            </li>
            <li>
              <strong>Storefront Payments:</strong> Shops that enable Razorpay on their public storefront are solely responsible for
              customer order fulfilment, refunds, GST invoicing, and merchant compliance associated with their own Razorpay account.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: 'tenant-responsibilities',
      title: 'Tenant Responsibilities, Designs & Google Drive Permissions',
      body: (
        <>
          <p>Each tenant organization (&ldquo;Shop Admin&rdquo;) is solely responsible for:</p>

          <LegalCallout
            variant="slate"
            icon={HardDrive}
            title="GCS vs. Google Drive Folder Scope & Service Account Access"
          >
            <p>
              By default, media is stored inside managed Google Cloud Storage under{' '}
              <code className="font-mono bg-white px-1 rounded">shops/shop_&lt;shop_id&gt;/...</code>. If you connect an external
              Google Drive folder, you must share <strong>only</strong> an authorized business folder with the displayed platform
              Service Account as <strong>Editor</strong> and revoke folder permissions cleanly if switching back to managed GCS.
            </p>
          </LegalCallout>

          <ul className="list-disc pl-5 space-y-2">
            <li>
              Verifying accuracy of inventory purity, gemstone/diamond grading claims (such as GIA/IGI), BIS HUID hallmark details,
              pricing, HSN tax codes, and employee payroll compliance configured inside its workspace.
            </li>
            <li>
              Ensuring that all uploaded SKU photos, CAD designs, logos, banners, and documents do not infringe third-party
              copyrights, trademarks, or privacy rights.
            </li>
            <li>
              Managing staff User IDs, role permissions, and portal credentials securely within the shop&rsquo;s Admin Panel.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: 'acceptable-use',
      title: 'Acceptable Use & Multi-Tenant Isolation Policy',
      body: (
        <>
          <p>You agree not to misuse the platform or assist others in doing so.</p>

          <LegalCallout
            variant="slate"
            icon={ShieldCheck}
            title="Strict shop_id Tenant Boundary & Security Integrity"
          >
            <p>
              Every tenant operates inside an isolated <code className="font-mono bg-white px-1 rounded">shop_id</code> partition.
              Attempting to probe, bypass, or tamper with authentication tokens, RBAC tab rules, audit trails, or cross-tenant{' '}
              <code className="font-mono bg-white px-1 rounded">shop_id</code> boundaries constitutes a material breach of these Terms.
            </p>
          </LegalCallout>

          <ul className="list-disc pl-5 space-y-2">
            <li>
              Uploading malicious scripts, executable payloads, unlawful content, fraudulent listings, or deceptive product claims is
              strictly prohibited.
            </li>
            <li>
              Automated scraping, stress-testing without written consent, credential sharing across unauthorized organizations, or
              reselling platform credentials without an authorized partner agreement is prohibited.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: 'availability-quotas',
      title: 'Service Availability & Storage Quota Limits',
      body: (
        <>
          <p>
            We strive to maintain reliable availability across {legalConfig.brandName} ERP and storefront endpoints, including planned
            maintenance windows, backups, and security updates.
          </p>
          <p>
            Media uploads are subject to the storage capacity tier attached to your plan (such as 5 GB Starter, 25 GB Vault, 100 GB
            Studio, or 500 GB Enterprise). When a shop reaches 100% of its storage quota, new uploads may be paused until unused media
            is deleted or the storage quota tier is upgraded. Connected external folders remain subject to Google&rsquo;s API rate
            limits and your Google Drive account capacity.
          </p>
        </>
      ),
    },
    {
      id: 'data-ownership',
      title: 'Intellectual Property & Data Ownership',
      body: (
        <>
          <LegalCallout
            variant="emerald"
            icon={BadgeCheck}
            title="You Retain 100% Ownership of Your Designs & Business Data"
          >
            <p>
              All jewellery designs, SKU BOM recipes, client directories, accounting vouchers, employee records, and uploaded media
              remain the exclusive property of the respective tenant organization or its licensors.
            </p>
          </LegalCallout>

          <p>
            You grant {legalConfig.legalEntityName} a limited, non-exclusive license solely to host, process, index, transform
            thumbnails/previews, and deliver your data to authorized users and storefronts as necessary to provide the service. All
            platform software, UI architecture, workflows, and NRXTOO trademarks remain the intellectual property of{' '}
            {legalConfig.legalEntityName}.
          </p>
        </>
      ),
    },
    {
      id: 'suspension-termination',
      title: 'Account Suspension & Termination',
      body: (
        <>
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong>Voluntary Termination:</strong> Shop owners may cancel or close their workspace at any time and export their
              structured business data and media manifest beforehand.
            </li>
            <li>
              <strong>Billing Expiry:</strong> Expired trials or unpaid invoices may place ERP operations into restricted status until
              renewed via Razorpay, without immediate destruction of historical tenant data during the grace period.
            </li>
            <li>
              <strong>Security or Policy Enforcement:</strong> We reserve the right to immediately suspend accounts involved in
              cyberattacks, fraud, illegal commerce, or material breach of these Terms.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: 'liability-governing-law',
      title: 'Limitation of Liability & Governing Law',
      body: (
        <>
          <p>
            To the maximum extent permitted by applicable law, the platform is provided on an &ldquo;as is&rdquo; and &ldquo;as
            available&rdquo; basis. {legalConfig.legalEntityName} shall not be liable for indirect, incidental, special, or
            consequential losses, including loss of profits, gold/metal market fluctuations, downtime caused by third-party cloud or
            payment providers, or inaccuracies in tenant-entered tax, pricing, or manufacturing formulas. Our aggregate liability
            under these Terms shall not exceed the total subscription fees paid by the tenant to {legalConfig.brandName} during the
            three (3) months preceding the claim.
          </p>
          <p>
            These Terms are governed by and construed in accordance with the laws of{' '}
            <strong>{legalConfig.governingLawJurisdiction}</strong>. For legal notices or support inquiries, contact{' '}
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
      badgeLabel="Legal Agreement"
      title="Terms of Service"
      subtitle={`Service terms, SaaS billing via Razorpay (with 18% GST), tenant design ownership, storage quota rules, Google Drive permissions, and governing law for ${legalConfig.suiteName}.`}
      activePage="terms"
      legalConfig={legalConfig}
      sections={sections}
    />
  );
};
