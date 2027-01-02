import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import {
  computeDesignPipelineStagesWithMatrix,
  DESIGN_STAGE_META,
  MAX_REFERENCE_IMAGES,
} from '../../utils/designPipeline.js';
import { allocateNextNpdRequestCode, ensureNpdSchema } from './npdSchema.js';
import { sortActiveStageRules } from './npdApprovalEngine.js';
import { ensureFilesTables, getShopDriverConfig } from '../files/filesController.js';
import { saveFileToStorage } from '../files/storageDriver.js';

export const isCustomDesignInquiryPayload = (body = {}) => {
  if (!body || typeof body !== 'object') return false;
  if (body.is_custom_design === true) return true;
  const subject = String(body.subject || '').trim().toLowerCase();
  if (subject.includes('custom design') || subject.includes('bespoke design') || subject.includes('design request')) {
    return true;
  }
  const hasSingleRef = Boolean(String(body.reference_image || '').trim());
  const hasMultiRef = Array.isArray(body.reference_images) && body.reference_images.some(Boolean);
  if (hasSingleRef || hasMultiRef) return true;
  return false;
};

const parseDataUrlToBuffer = (dataUrl = '', fallbackName = 'client-ref.png') => {
  const match = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  const mimeType = String(match[1] || 'image/png').trim();
  const ext = mimeType.split('/')[1]?.split('+')[0]?.replace('jpeg', 'jpg') || 'png';
  const safeExt = /^[a-z0-9]+$/i.test(ext) ? ext : 'png';
  return {
    mimeType,
    buffer: Buffer.from(match[2], 'base64'),
    originalName: fallbackName.includes('.') ? fallbackName : `${fallbackName}.${safeExt}`,
  };
};

/**
 * Persists any dataUrl reference images via the tenant's active storage driver
 * and normalizes existing URLs into `{ file_url, storage_provider, drive_file_id, ... }`.
 */
export const persistReferenceImagesForClientDesign = async ({
  shopId,
  rawImages = [],
  actor = { id: null, name: 'Client Portal' },
  entityRef = 'client-portal',
}) => {
  const list = Array.from(
    new Set((Array.isArray(rawImages) ? rawImages : [rawImages]).map((x) => String(x || '').trim()).filter(Boolean))
  ).slice(0, MAX_REFERENCE_IMAGES);

  if (list.length === 0) return [];

  await ensureFilesTables();
  const driverConfig = await getShopDriverConfig(shopId);
  const results = [];

  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    if (entry.startsWith('data:')) {
      const parsed = parseDataUrlToBuffer(entry, `client-ref-${i + 1}`);
      if (!parsed) continue;
      try {
        const stored = await saveFileToStorage({
          shopId,
          module: 'designs',
          entityRef,
          originalName: parsed.originalName,
          mimeType: parsed.mimeType,
          buffer: parsed.buffer,
          driverConfig,
        });

        await query(
          `INSERT INTO shop_files (
             id, shop_id, module, entity_ref, original_name, stored_name,
             relative_path, public_url, mime_type, file_ext, size_bytes,
             storage_driver, bucket_name, object_key,
             uploaded_by, created_by_id, created_by_name, updated_by_id, updated_by_name
           ) VALUES ($1,$2,'designs',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$15,$16)`,
          [
            crypto.randomUUID(),
            shopId,
            entityRef,
            parsed.originalName,
            stored.storedName,
            stored.relativePath,
            stored.publicUrl,
            parsed.mimeType,
            stored.fileExt,
            stored.sizeBytes,
            stored.storageDriver,
            stored.bucketName || null,
            stored.objectKey || stored.relativePath,
            actor.name || actor.id || 'Client Portal',
            actor.id,
            actor.name,
          ]
        );

        results.push({
          file_url: stored.publicUrl,
          storage_provider: stored.storageDriver,
          drive_file_id: stored.storageDriver === 'GOOGLE_DRIVE' ? stored.objectKey : null,
          file_name: parsed.originalName,
          mime_type: parsed.mimeType,
          size_bytes: stored.sizeBytes,
        });
      } catch (uploadErr) {
        console.warn('[persistReferenceImagesForClientDesign storage fallback]:', uploadErr.message);
        // Never lose the client reference if cloud storage has a temporary credential issue
        results.push({
          file_url: entry,
          storage_provider: 'INLINE_DATA_URL',
          drive_file_id: null,
          file_name: parsed.originalName,
          mime_type: parsed.mimeType,
          size_bytes: parsed.buffer.length,
        });
      }
    } else {
      const fileName = entry.split('/').pop()?.split('?')[0] || `reference-${i + 1}`;
      results.push({
        file_url: entry,
        storage_provider: entry.includes('drive.google.com') ? 'GOOGLE_DRIVE' : 'EXTERNAL_URL',
        drive_file_id: null,
        file_name: fileName,
        mime_type: '',
        size_bytes: 0,
      });
    }
  }

  return results;
};

/**
 * Resolves initial NPD state for Client Portal intake:
 * - Enters the tenant's configured `DESIGN` approval workflow (`PENDING_DESIGN` step 1) if active rules exist,
 * - Otherwise enters the `NEW` queue at `DESIGN` stage.
 */
export const resolveClientIntakeNpdState = (rules = []) => {
  const activeDesignRules = sortActiveStageRules(rules, 'DESIGN');
  if (activeDesignRules.length > 0) {
    return {
      status: 'PENDING_DESIGN',
      current_stage: 'DESIGN',
      current_step_order: Number(activeDesignRules[0].step_order),
    };
  }
  return {
    status: 'NEW',
    current_stage: 'DESIGN',
    current_step_order: null,
  };
};

/**
 * Creates a tenant-scoped `npd_requests` (`source_type = 'CLIENT'`, sequential `REQ-xxx`),
 * attaches `npd_request_media` (`kind = 'REFERENCE'`), and mirrors into `design_requests`
 * (`source_channel = 'CLIENT_PORTAL'`) so it appears immediately inside
 * Design Master -> Pipeline (`?tab=DESIGN_MASTER&subtab=PIPELINE`) and `/manufacturing/npd`.
 */
export const routeClientPortalDesignToNpdAndPipeline = async ({
  shopId,
  customer = null,
  clientName = '',
  clientCode = '',
  title,
  brief = '',
  referenceImages = [],
  baseBom = null,
  inquiryId = null,
  category = 'Jewellery',
  metal = 'Gold',
  fineness = '22K (916)',
  color = 'Yellow',
  size = '',
  isStoneBased = false,
  sourceChannel = 'CLIENT_PORTAL',
  createDesignPipelineRow = true,
  existingDesignRequestId = null,
  actor = null,
}) => {
  await ensureNpdSchema();
  const { ensureDesignRequestTables } = await import('../inventory/designRequestsController.js');
  await ensureDesignRequestTables();

  const resolvedClientId = customer?.id ? Number(customer.id) : null;
  const resolvedClientCode =
    String(clientCode || customer?.client_code || (resolvedClientId ? `CL-${1000 + resolvedClientId}` : '')).trim();
  const resolvedClientName = String(clientName || customer?.full_name || resolvedClientCode || 'Client Portal Guest').trim();
  const resolvedActor = actor || {
    id: resolvedClientId ? `client-${resolvedClientId}` : 'client-portal',
    name: resolvedClientName,
  };

  const persistedMedia = await persistReferenceImagesForClientDesign({
    shopId,
    rawImages: referenceImages,
    actor: resolvedActor,
    entityRef: resolvedClientCode ? `client-${resolvedClientCode}` : 'client-portal',
  });

  const cleanTitle = String(title || '').trim() || 'Client Custom Design Request';
  const cleanBrief = String(brief || cleanTitle).trim();
  const cadFlowMode = isStoneBased ? 'STONE_FIRST' : 'CAD_FIRST';

  const client = await getClient();
  let npdRequest = null;
  let npdMediaRows = [];
  let designRequest = null;

  try {
    await client.query('BEGIN');
    const dbExec = (sql, params) => client.query(sql, params);

    const rulesRes = await dbExec(
      `SELECT * FROM npd_approval_matrix_rules WHERE tenant_id = $1 ORDER BY stage ASC, step_order ASC`,
      [shopId]
    );
    const initState = resolveClientIntakeNpdState(rulesRes.rows || []);
    const { requestCode } = await allocateNextNpdRequestCode(client, shopId);

    const npdId = crypto.randomUUID();
    const npdIns = await dbExec(
      `INSERT INTO npd_requests (
         id, tenant_id, request_code, title, description, source_type,
         status, current_stage, current_step_order, cad_flow_mode,
         linked_sku_id, linked_order_id, client_code, category, metal_type, purity,
         priority, design_notes, created_by,
         created_by_id, created_by_name, updated_by_id, updated_by_name
       ) VALUES (
         $1,$2,$3,$4,$5,'CLIENT',
         $6,$7,$8,$9,
         $10,NULL,$11,$12,$13,$14,
         'NORMAL',$15,$16,
         $17,$18,$17,$18
       ) RETURNING *`,
      [
        npdId,
        shopId,
        requestCode,
        cleanTitle.slice(0, 255),
        cleanBrief,
        initState.status,
        initState.current_stage,
        initState.current_step_order,
        cadFlowMode,
        baseBom?.id || null,
        resolvedClientCode,
        String(category || baseBom?.category || 'Jewellery').trim(),
        String(metal || baseBom?.metal || 'Gold').trim(),
        String(fineness || baseBom?.fineness || '22K (916)').trim(),
        cleanBrief,
        String(resolvedActor.id || 'client-portal').slice(0, 80),
        resolvedActor.id,
        resolvedActor.name,
      ]
    );
    npdRequest = npdIns.rows[0];

    for (let i = 0; i < persistedMedia.length; i += 1) {
      const m = persistedMedia[i];
      const medRes = await dbExec(
        `INSERT INTO npd_request_media (
           id, tenant_id, request_id, kind, storage_provider,
           file_url, drive_file_id, file_name, mime_type, size_bytes,
           version_no, notes, uploaded_by,
           created_by_id, created_by_name, updated_by_id, updated_by_name
         ) VALUES ($1,$2,$3,'REFERENCE',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$13,$14)
         RETURNING *`,
        [
          crypto.randomUUID(),
          shopId,
          npdRequest.id,
          m.storage_provider,
          m.file_url,
          m.drive_file_id,
          m.file_name,
          m.mime_type,
          m.size_bytes,
          i + 1,
          'Submitted from Client Portal',
          String(resolvedActor.id || 'client-portal').slice(0, 80),
          resolvedActor.id,
          resolvedActor.name,
        ]
      );
      npdMediaRows.push(medRes.rows[0]);
    }

    if (createDesignPipelineRow) {
      const requestType = baseBom ? 'VARIATION' : 'NEW_CLIENT';
      const stages = computeDesignPipelineStagesWithMatrix({
        request_type: requestType,
        is_stone_based: Boolean(isStoneBased),
        designRules: sortActiveStageRules(rulesRes.rows || [], 'DESIGN'),
      });
      const initialStage = stages[0];

      const cntRes = await dbExec(`SELECT request_no FROM design_requests WHERE shop_id = $1`, [shopId]);
      let seq = 1001;
      const used = new Set((cntRes.rows || []).map((r) => String(r.request_no || '').toUpperCase()));
      while (used.has(`DR-${seq}`)) seq += 1;
      const drNo = `DR-${seq}`;

      const drId = crypto.randomUUID();
      const refUrls = persistedMedia.map((m) => m.file_url).slice(0, MAX_REFERENCE_IMAGES);

      const drIns = await dbExec(
        `INSERT INTO design_requests (
           id, shop_id, request_no, title, request_type, base_sku_id, base_sku,
           client_id, client_code, client_name, source_inquiry_id,
           source_channel, npd_request_id, npd_request_code,
           is_stone_based, workflow_stages, current_stage, status, lifecycle_status,
           category, metal, fineness, color, size, target_gross_wt, target_net_wt,
           design_brief, reference_images, stone_specs,
           created_by_id, created_by_name, updated_by_id, updated_by_name
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,
           $8,$9,$10,$11,
           $12,$13,$14,
           $15,$16::jsonb,$17,'IN_PROGRESS','IN_PROGRESS',
           $18,$19,$20,$21,$22,$23,$24,
           $25,$26::jsonb,$27::jsonb,
           $28,$29,$28,$29
         ) RETURNING *`,
        [
          drId,
          shopId,
          drNo,
          cleanTitle.slice(0, 200),
          requestType,
          baseBom?.id || null,
          baseBom?.sku || null,
          resolvedClientId,
          resolvedClientCode || null,
          resolvedClientName || null,
          inquiryId ? String(inquiryId) : null,
          sourceChannel,
          npdRequest.id,
          npdRequest.request_code,
          Boolean(isStoneBased),
          JSON.stringify(stages),
          initialStage,
          String(category || baseBom?.category || 'Jewellery').trim(),
          String(metal || baseBom?.metal || 'Gold').trim(),
          String(fineness || baseBom?.fineness || '22K (916)').trim(),
          String(color || baseBom?.color || 'Yellow').trim(),
          String(size || baseBom?.size || '').trim(),
          Number(baseBom?.gross_wt || 0),
          Number(baseBom?.net_wt || 0),
          cleanBrief,
          JSON.stringify(refUrls),
          JSON.stringify(Array.isArray(baseBom?.stone_bom) ? baseBom.stone_bom : []),
          resolvedActor.id,
          resolvedActor.name,
        ]
      );
      designRequest = drIns.rows[0];

      await dbExec(
        `INSERT INTO design_request_history (
           id, shop_id, request_id, action_type, from_stage, to_stage,
           remarks, attachments_json, created_by_id, created_by_name, updated_by_id, updated_by_name
         ) VALUES ($1,$2,$3,'CREATED',NULL,$4,$5,$6::jsonb,$7,$8,$7,$8)`,
        [
          crypto.randomUUID(),
          shopId,
          designRequest.id,
          initialStage,
          `Auto-routed from Client Portal (${npdRequest.request_code}) to ${DESIGN_STAGE_META[initialStage]?.label || initialStage}`,
          JSON.stringify(refUrls),
          resolvedActor.id,
          resolvedActor.name,
        ]
      );
    } else if (existingDesignRequestId) {
      await dbExec(
        `UPDATE design_requests
         SET npd_request_id = $1, npd_request_code = $2, source_channel = COALESCE(NULLIF(source_channel, ''), $3)
         WHERE id = $4 AND shop_id = $5`,
        [npdRequest.id, npdRequest.request_code, sourceChannel, existingDesignRequestId, shopId]
      );
    }

    await client.query('COMMIT');
  } catch (txErr) {
    await client.query('ROLLBACK').catch(() => {});
    throw txErr;
  } finally {
    client.release();
  }

  return {
    npd_request: npdRequest,
    npd_media: npdMediaRows,
    design_request: designRequest,
    persisted_media: persistedMedia,
  };
};
