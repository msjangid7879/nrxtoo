import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileCode2,
  FileText,
  FolderOpen,
  Hammer,
  History,
  Image as ImageIcon,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../../services/api.js';
import { uploadShopFiles } from '../../utils/filesService.js';
import { resolveMediaUrl } from '../../utils/imageUrl.js';
import { FilePickerModal } from '../../components/FilePickerModal.jsx';
import { AuditBadge } from '../../components/AuditBadge.jsx';
import { DesignImageInspector } from '../../components/DesignImageInspector.jsx';
import { MasterSelect } from '../../components/MasterSelect.jsx';
import { StoneJobCardModal } from './StoneJobCardModal.jsx';
import {
  DESIGN_REQUEST_TYPES,
  DESIGN_STAGE_META,
  MAX_REFERENCE_IMAGES,
  buildBomDraftFromDesignRequest,
  computeDesignPipelineStages,
  getNextDesignStage,
} from '../../utils/designPipelineHelpers.js';

const CAD_EXTS = new Set(['3dm', 'stl', 'obj', 'pdf']);
const PIPELINE_FAILURE_COOLDOWN_MS = 30000;
let lastPipelineServerFailureAt = 0;
let lastPipelineServerFailureMsg = '';

const STAGE_FILTER_TABS = [
  { id: 'ALL', label: 'All' },
  { id: 'DESIGNER', label: 'Designer' },
  { id: 'STONE_DEPT', label: 'Stone Dept' },
  { id: 'CAD_DEPT', label: 'CAD Dept' },
  { id: 'APPROVAL', label: 'Approval' },
  { id: 'REWORK', label: 'Re-work' },
  { id: 'APPROVED', label: 'Approved' },
];

const getReqTypeLabel = (type) =>
  DESIGN_REQUEST_TYPES.find((t) => t.key === type)?.label || type;

export const DesignPipelinePanel = ({
  designs = [],
  stoneItems = [],
  canCreate = false,
  canEdit = false,
  canStoneIssue = false,
  canStoneReturn = false,
  canShowNames = false,
  refreshKey = 0,
  onOpenCreateSkuBom,
  onRefreshParent,
}) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [requests, setRequests] = useState([]);
  const [team, setTeam] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [teamError, setTeamError] = useState('');
  const [stageFilter, setStageFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState('');

  const inFlightRef = useRef(false);
  const detailInFlightRef = useRef(false);
  const lastFailedReqIdRef = useRef('');
  const activeReqIdRef = useRef('');

  // Intake Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [refLimitNotice, setRefLimitNotice] = useState('');
  const [uploadingCreateRef, setUploadingCreateRef] = useState(false);
  const [baseSkuSearch, setBaseSkuSearch] = useState('');
  const [refPickerState, setRefPickerState] = useState({ open: false, target: 'CREATE', slotIndex: null });
  const [form, setForm] = useState({
    request_type: 'NEW_INTERNAL',
    title: '',
    base_sku_id: '',
    base_sku: '',
    client_id: '',
    client_code: '',
    source_inquiry_id: '',
    is_stone_based: false,
    category: 'Jewellery',
    metal: 'Gold',
    fineness: '22K (916)',
    color: 'Yellow',
    size: '',
    target_gross_wt: '',
    target_net_wt: '',
    design_brief: '',
    reference_images: [],
    stone_specs: [],
  });

  // Active Request Detail Drawer
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailReq, setDetailReq] = useState(null);
  const [detailHistory, setDetailHistory] = useState([]);
  const [detailError, setDetailError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Editable stage controls inside Drawer
  const [draftBrief, setDraftBrief] = useState('');
  const [draftMetal, setDraftMetal] = useState('Gold');
  const [draftFineness, setDraftFineness] = useState('22K (916)');
  const [draftColor, setDraftColor] = useState('Yellow');
  const [draftSize, setDraftSize] = useState('');
  const [draftGrossWt, setDraftGrossWt] = useState('');
  const [draftNetWt, setDraftNetWt] = useState('');
  const [draftStoneSpecs, setDraftStoneSpecs] = useState([]);
  const [draftRefImages, setDraftRefImages] = useState([]);
  const [draftCadFiles, setDraftCadFiles] = useState([]);
  const [draftRenders, setDraftRenders] = useState([]);
  const [draftCadNotes, setDraftCadNotes] = useState('');
  const [inspectorInitialSlide, setInspectorInitialSlide] = useState(0);
  const [workflowRefNotice, setWorkflowRefNotice] = useState('');
  const [uploadingWorkflowRef, setUploadingWorkflowRef] = useState(false);

  // CAD HOD Assignment inputs
  const [cadAssignMode, setCadAssignMode] = useState('SELF');
  const [cadAssigneeId, setCadAssigneeId] = useState('');
  const [cadTargetAt, setCadTargetAt] = useState('');

  // Approval Rework remarks
  const [reworkRemarks, setReworkRemarks] = useState('');

  // Pickers inside Drawer
  const [cadFilePickerOpen, setCadFilePickerOpen] = useState(false);
  const [renderPickerOpen, setRenderPickerOpen] = useState(false);
  const [uploadingCad, setUploadingCad] = useState(false);
  const [uploadingRender, setUploadingRender] = useState(false);
  const [npdStoneRows, setNpdStoneRows] = useState([]);
  const [npdStoneModal, setNpdStoneModal] = useState({ open: false, mode: 'issue' });

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const loadPipelineData = useCallback(async ({ manual = false } = {}) => {
    if (inFlightRef.current) return;
    if (
      !manual &&
      lastPipelineServerFailureAt > 0 &&
      Date.now() - lastPipelineServerFailureAt < PIPELINE_FAILURE_COOLDOWN_MS
    ) {
      if (lastPipelineServerFailureMsg) {
        setLoadError(lastPipelineServerFailureMsg);
      }
      setLoading(false);
      return;
    }

    if (manual) {
      lastPipelineServerFailureAt = 0;
      lastPipelineServerFailureMsg = '';
    }

    inFlightRef.current = true;
    setLoading(true);
    try {
      const [reqResult, teamResult, clientResult] = await Promise.allSettled([
        apiRequest('/inventory/design-requests'),
        apiRequest('/inventory/design-requests/team'),
        apiRequest('/inventory/client-codes'),
      ]);

      let sawServerError = false;
      let latestServerMsg = '';

      if (reqResult.status === 'fulfilled' && reqResult.value?.success) {
        setRequests(reqResult.value.requests || []);
        setLoadError('');
      } else {
        const reqErr = reqResult.status === 'rejected' ? reqResult.reason : null;
        const msg = reqErr?.message || 'Unable to load Design Pipeline requests.';
        if (!reqErr?.status || reqErr.status >= 500) {
          sawServerError = true;
          latestServerMsg = msg;
        }
        setLoadError(msg);
      }

      if (teamResult.status === 'fulfilled' && teamResult.value?.success) {
        setTeam(teamResult.value.team || []);
        setTeamError('');
      } else {
        const teamErr = teamResult.status === 'rejected' ? teamResult.reason : null;
        const msg = teamErr?.message || 'Unable to load CAD team members.';
        if (!teamErr?.status || teamErr.status >= 500) {
          sawServerError = true;
          if (!latestServerMsg) latestServerMsg = msg;
        }
        setTeamError(msg);
      }

      if (clientResult.status === 'fulfilled' && clientResult.value?.success) {
        setClients(clientResult.value.clients || []);
      }

      if (sawServerError) {
        lastPipelineServerFailureAt = Date.now();
        lastPipelineServerFailureMsg = latestServerMsg;
      } else {
        lastPipelineServerFailureAt = 0;
        lastPipelineServerFailureMsg = '';
      }
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPipelineData({ manual: false });
    if (refreshKey > 0 && detailOpen && detailReq?.id) {
      openDetailDrawer(detailReq.id, { manual: true });
    }
  }, [refreshKey, loadPipelineData]);

  const openDetailDrawer = async (reqId, { manual = false, initialSlideIndex = 0 } = {}) => {
    if (!reqId) return;
    if (detailInFlightRef.current) return;
    if (!manual && lastFailedReqIdRef.current === String(reqId)) {
      return;
    }

    setInspectorInitialSlide(initialSlideIndex);
    activeReqIdRef.current = String(reqId);
    detailInFlightRef.current = true;
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError('');
    try {
      const [res, npdRegRes] = await Promise.all([
        apiRequest(`/inventory/design-requests/${reqId}`),
        apiRequest(
          `/fms/job-cards/stone-register?type=STONE&target_type=NPD&design_request_id=${encodeURIComponent(reqId)}`
        ).catch(() => ({ success: false, rows: [] })),
      ]);
      if (npdRegRes?.success) {
        setNpdStoneRows(npdRegRes.rows || []);
      } else {
        setNpdStoneRows([]);
      }
      if (res.success && res.request) {
        lastFailedReqIdRef.current = '';
        hydrateDetailState(res.request, res.history || []);
      } else {
        lastFailedReqIdRef.current = String(reqId);
        setDetailError('Design request record not found.');
      }
    } catch (err) {
      lastFailedReqIdRef.current = String(reqId);
      setDetailError(err.message || 'Failed to load request details.');
    } finally {
      detailInFlightRef.current = false;
      setDetailLoading(false);
    }
  };

  const hydrateDetailState = (r, hist = []) => {
    setDetailReq(r);
    setDetailHistory(hist);
    setDraftBrief(r.design_brief || '');
    setDraftMetal(r.metal || 'Gold');
    setDraftFineness(r.fineness || '22K (916)');
    setDraftColor(r.color || 'Yellow');
    setDraftSize(r.size || '');
    setDraftGrossWt(r.target_gross_wt ? String(r.target_gross_wt) : '');
    setDraftNetWt(r.target_net_wt ? String(r.target_net_wt) : '');
    setDraftStoneSpecs(Array.isArray(r.stone_specs) ? r.stone_specs : []);
    setDraftRefImages(
      (Array.isArray(r.reference_images) ? r.reference_images : [])
        .filter(Boolean)
        .slice(0, MAX_REFERENCE_IMAGES)
    );
    setWorkflowRefNotice('');
    setDraftCadFiles(Array.isArray(r.cad_files) ? r.cad_files : []);
    setDraftRenders(Array.isArray(r.render_images) ? r.render_images : []);
    setDraftCadNotes(r.cad_notes || '');
    setCadAssignMode(r.cad_assignment_mode === 'HOD_ASSIGNED' ? 'TEAM' : 'SELF');
    setCadAssigneeId(r.cad_assignee_id || '');
    if (r.cad_target_at) {
      const d = new Date(r.cad_target_at);
      if (!Number.isNaN(d.getTime())) {
        const isoLocal = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        setCadTargetAt(isoLocal);
      }
    } else {
      const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
      setCadTargetAt(
        new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
      );
    }
    setReworkRemarks('');
  };

  // Handle deep links from Clients / Notifications
  useEffect(() => {
    const reqParam = searchParams.get('req');
    if (reqParam) {
      openDetailDrawer(reqParam);
      return;
    }
    const reqTypeParam = searchParams.get('requestType');
    const cCodeParam = searchParams.get('clientCode');
    const cIdParam = searchParams.get('clientId');
    const titleParam = searchParams.get('title');
    const briefParam = searchParams.get('brief');
    const refImgParam = searchParams.get('refImg');
    const inquiryIdParam = searchParams.get('inquiryId');

    if (reqTypeParam || cCodeParam || cIdParam || titleParam) {
      setForm((p) => ({
        ...p,
        request_type: reqTypeParam || 'NEW_CLIENT',
        client_id: cIdParam || '',
        client_code: cCodeParam || '',
        title: titleParam || (cCodeParam ? `Client Design (${cCodeParam})` : ''),
        design_brief: briefParam || '',
        reference_images: refImgParam ? [refImgParam].slice(0, MAX_REFERENCE_IMAGES) : [],
        source_inquiry_id: inquiryIdParam || '',
      }));
      setCreateOpen(true);

      const cleaned = new URLSearchParams(searchParams);
      ['requestType', 'clientId', 'clientCode', 'title', 'brief', 'refImg', 'inquiryId'].forEach((k) =>
        cleaned.delete(k)
      );
      setSearchParams(cleaned, { replace: true });
    }
  }, [searchParams]);

  const liveRoutePreview = useMemo(
    () =>
      computeDesignPipelineStages({
        request_type: form.request_type,
        is_stone_based: form.is_stone_based,
      }),
    [form.request_type, form.is_stone_based]
  );

  const filteredBaseSkus = useMemo(() => {
    const q = baseSkuSearch.trim().toLowerCase();
    return designs
      .filter((d) => d.is_active !== false)
      .filter((d) => {
        if (!q) return true;
        return `${d.sku || ''} ${d.item_name || ''} ${d.design_no || ''}`.toLowerCase().includes(q);
      })
      .slice(0, 60);
  }, [designs, baseSkuSearch]);

  const handleSelectBaseSku = (bomId) => {
    const match = designs.find((d) => d.id === bomId);
    if (!match) {
      setForm((p) => ({ ...p, base_sku_id: '', base_sku: '' }));
      return;
    }
    setForm((p) => ({
      ...p,
      base_sku_id: match.id,
      base_sku: match.sku,
      title: p.title || `Variation on ${match.sku} (${match.item_name || ''})`.trim(),
      category: match.category || 'Jewellery',
      metal: match.metal || 'Gold',
      fineness: match.fineness || '22K (916)',
      color: match.color || 'Yellow',
      size: match.size || '',
      target_gross_wt: match.gross_wt ? String(match.gross_wt) : '',
      target_net_wt: match.net_wt ? String(match.net_wt) : '',
      reference_images: Array.isArray(match.images) ? match.images.slice(0, MAX_REFERENCE_IMAGES) : [],
      is_stone_based:
        p.is_stone_based || (Array.isArray(match.stone_bom) && match.stone_bom.length > 0),
      stone_specs: Array.isArray(match.stone_bom)
        ? match.stone_bom.map((st) => ({
            stone_sku: st.stone_sku || '',
            stone_type: st.stone_type || 'Diamond',
            shape: st.shape || '',
            quality: st.quality || '',
            color: st.color || '',
            size: st.size || '',
            pcs: st.pcs || 0,
            wt_per_pcs: st.wt_per_pcs || 0,
            total_ct: st.total_ct || 0,
            setting_type: st.setting_type || '',
            notes: st.remarks || '',
          }))
        : [],
    }));
  };

  const handleCreateRefUpload = async (fileList, slotIndex = null) => {
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0) return;
    setRefLimitNotice('');

    if (slotIndex === null) {
      if (form.reference_images.length + files.length > MAX_REFERENCE_IMAGES) {
        setRefLimitNotice(
          `Maximum ${MAX_REFERENCE_IMAGES} reference images allowed (${form.reference_images.length}/${MAX_REFERENCE_IMAGES} used). Remove or replace an existing slot first.`
        );
        return;
      }
    }

    setUploadingCreateRef(true);
    try {
      const targetFiles = slotIndex !== null ? [files[0]] : files.slice(0, MAX_REFERENCE_IMAGES);
      const res = await uploadShopFiles({
        files: targetFiles,
        module: 'sku',
        entityRef: form.base_sku || 'design-ref',
      });
      const uploaded = res.files || (res.file ? [res.file] : []);
      const urls = uploaded.map((f) => f.public_url).filter(Boolean);
      if (urls.length === 0) return;

      setForm((p) => {
        if (slotIndex !== null) {
          const next = [...p.reference_images];
          next[slotIndex] = urls[0];
          return {
            ...p,
            reference_images: Array.from(new Set(next.filter(Boolean))).slice(0, MAX_REFERENCE_IMAGES),
          };
        }
        const merged = Array.from(new Set([...p.reference_images, ...urls]));
        if (merged.length > MAX_REFERENCE_IMAGES) {
          setRefLimitNotice(
            `Maximum ${MAX_REFERENCE_IMAGES} reference images allowed. Keeping the first ${MAX_REFERENCE_IMAGES}.`
          );
        }
        return { ...p, reference_images: merged.slice(0, MAX_REFERENCE_IMAGES) };
      });
    } catch (err) {
      setRefLimitNotice(err.message || 'Reference image upload failed.');
    } finally {
      setUploadingCreateRef(false);
    }
  };

  const handleWorkflowRefUpload = async (fileList, slotIndex = null) => {
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0 || !detailReq) return;
    setWorkflowRefNotice('');

    if (slotIndex === null && draftRefImages.length + files.length > MAX_REFERENCE_IMAGES) {
      setWorkflowRefNotice(
        `Maximum ${MAX_REFERENCE_IMAGES} reference images allowed (${draftRefImages.length}/${MAX_REFERENCE_IMAGES} used). Remove or replace a slot.`
      );
      return;
    }

    setUploadingWorkflowRef(true);
    try {
      const targetFiles = slotIndex !== null ? [files[0]] : files.slice(0, MAX_REFERENCE_IMAGES);
      const res = await uploadShopFiles({
        files: targetFiles,
        module: 'sku',
        entityRef: detailReq.request_no || detailReq.base_sku || 'design-ref',
      });
      const uploaded = res.files || (res.file ? [res.file] : []);
      const urls = uploaded.map((f) => f.public_url).filter(Boolean);
      if (urls.length === 0) return;

      let nextRefs;
      if (slotIndex !== null) {
        const copy = [...draftRefImages];
        copy[slotIndex] = urls[0];
        nextRefs = Array.from(new Set(copy.filter(Boolean))).slice(0, MAX_REFERENCE_IMAGES);
      } else {
        nextRefs = Array.from(new Set([...draftRefImages, ...urls])).slice(0, MAX_REFERENCE_IMAGES);
      }
      setDraftRefImages(nextRefs);
      await saveAssetsPatch({
        reference_images: nextRefs,
        update_remarks: slotIndex !== null ? `Replaced reference image #${slotIndex + 1}` : `Added ${urls.length} reference image(s)`,
      });
    } catch (err) {
      setWorkflowRefNotice(err.message || 'Reference image upload failed.');
    } finally {
      setUploadingWorkflowRef(false);
    }
  };

  const handleRemoveWorkflowRef = async (slotIndex) => {
    if (!detailReq) return;
    setWorkflowRefNotice('');
    const nextRefs = draftRefImages.filter((_, i) => i !== slotIndex);
    setDraftRefImages(nextRefs);
    await saveAssetsPatch({
      reference_images: nextRefs,
      update_remarks: `Removed reference image #${slotIndex + 1}`,
    });
  };

  const handlePickedReferenceUrl = async (url) => {
    if (!url) return;
    const { target, slotIndex } = refPickerState;
    if (target === 'CREATE') {
      setRefLimitNotice('');
      if (slotIndex === null && form.reference_images.length >= MAX_REFERENCE_IMAGES) {
        setRefLimitNotice(
          `Maximum ${MAX_REFERENCE_IMAGES} reference images allowed (3/3). Remove or replace an existing slot first.`
        );
        return;
      }
      setForm((p) => {
        if (slotIndex !== null) {
          const next = [...p.reference_images];
          next[slotIndex] = url;
          return {
            ...p,
            reference_images: Array.from(new Set(next.filter(Boolean))).slice(0, MAX_REFERENCE_IMAGES),
          };
        }
        return {
          ...p,
          reference_images: Array.from(new Set([...p.reference_images, url])).slice(0, MAX_REFERENCE_IMAGES),
        };
      });
      return;
    }

    if (target === 'WORKFLOW' && detailReq) {
      setWorkflowRefNotice('');
      if (slotIndex === null && draftRefImages.length >= MAX_REFERENCE_IMAGES) {
        setWorkflowRefNotice(
          `Maximum ${MAX_REFERENCE_IMAGES} reference images allowed (3/3). Remove or replace a slot.`
        );
        return;
      }
      const nextRefs =
        slotIndex !== null
          ? Array.from(
              new Set(
                (() => {
                  const copy = [...draftRefImages];
                  copy[slotIndex] = url;
                  return copy.filter(Boolean);
                })()
              )
            ).slice(0, MAX_REFERENCE_IMAGES)
          : Array.from(new Set([...draftRefImages, url])).slice(0, MAX_REFERENCE_IMAGES);
      setDraftRefImages(nextRefs);
      await saveAssetsPatch({
        reference_images: nextRefs,
        update_remarks: slotIndex !== null ? `Replaced reference image #${slotIndex + 1}` : 'Added reference image',
      });
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setCreateError('');
    setRefLimitNotice('');
    if (!form.title.trim()) {
      setCreateError('Design title is required.');
      return;
    }
    if (form.request_type === 'VARIATION' && !form.base_sku_id) {
      setCreateError('Please select a base SKU for Variation on Existing Design.');
      return;
    }
    if ((form.reference_images || []).length > MAX_REFERENCE_IMAGES) {
      setCreateError(`Maximum ${MAX_REFERENCE_IMAGES} reference images allowed.`);
      return;
    }
    setCreating(true);
    try {
      const res = await apiRequest('/inventory/design-requests', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          reference_images: (form.reference_images || []).slice(0, MAX_REFERENCE_IMAGES),
          target_gross_wt: Number(form.target_gross_wt || 0),
          target_net_wt: Number(form.target_net_wt || 0),
        }),
      });
      if (res.success && res.request) {
        setCreateOpen(false);
        setForm({
          request_type: 'NEW_INTERNAL',
          title: '',
          base_sku_id: '',
          base_sku: '',
          client_id: '',
          client_code: '',
          source_inquiry_id: '',
          is_stone_based: false,
          category: 'Jewellery',
          metal: 'Gold',
          fineness: '22K (916)',
          color: 'Yellow',
          size: '',
          target_gross_wt: '',
          target_net_wt: '',
          design_brief: '',
          reference_images: [],
          stone_specs: [],
        });
        await loadPipelineData({ manual: true });
        notify(`Created ${res.request.request_no} -> ${DESIGN_STAGE_META[res.request.current_stage]?.label || res.request.current_stage}`);
        openDetailDrawer(res.request.id, { manual: true });
      }
    } catch (err) {
      setCreateError(err.message || 'Failed to create design request.');
    } finally {
      setCreating(false);
    }
  };

  const handleDirectUpload = async (filesList, kind) => {
    if (!filesList || filesList.length === 0 || !detailReq) return;
    if (kind === 'cad') setUploadingCad(true);
    else setUploadingRender(true);
    setDetailError('');
    try {
      const res = await uploadShopFiles({
        files: filesList,
        module: 'production',
        entityRef: detailReq.request_no || 'cad',
      });
      const uploaded = res.files || (res.file ? [res.file] : []);
      if (kind === 'cad') {
        const additions = uploaded.map((f) => ({
          id: f.id,
          url: f.public_url,
          file_name: f.original_name,
          file_ext: f.file_ext,
          size_bytes: f.size_bytes,
          uploaded_by_name: f.created_by_name || f.uploaded_by || '',
          uploaded_at: f.created_at || new Date().toISOString(),
        }));
        const nextCad = [...draftCadFiles, ...additions];
        setDraftCadFiles(nextCad);
        await saveAssetsPatch({ cad_files: nextCad, update_remarks: `Uploaded ${additions.length} CAD file(s)` });
      } else {
        const nextRenders = Array.from(
          new Set([...draftRenders, ...uploaded.map((f) => f.public_url).filter(Boolean)])
        );
        setDraftRenders(nextRenders);
        await saveAssetsPatch({ render_images: nextRenders, update_remarks: `Uploaded ${uploaded.length} render image(s)` });
      }
    } catch (err) {
      setDetailError(err.message || 'File upload failed.');
    } finally {
      setUploadingCad(false);
      setUploadingRender(false);
    }
  };

  const saveAssetsPatch = async (override = {}) => {
    if (!detailReq) return;
    setActionBusy(true);
    setDetailError('');
    try {
      const res = await apiRequest(`/inventory/design-requests/${detailReq.id}/cad-assets`, {
        method: 'PATCH',
        body: JSON.stringify({
          design_brief: draftBrief,
          metal: draftMetal,
          fineness: draftFineness,
          color: draftColor,
          size: draftSize,
          target_gross_wt: Number(draftGrossWt || 0),
          target_net_wt: Number(draftNetWt || 0),
          stone_specs: draftStoneSpecs,
          reference_images: override.reference_images !== undefined ? override.reference_images : draftRefImages,
          cad_files: override.cad_files !== undefined ? override.cad_files : draftCadFiles,
          render_images: override.render_images !== undefined ? override.render_images : draftRenders,
          cad_notes: draftCadNotes,
          update_remarks: override.update_remarks || 'Saved stage work & specs',
        }),
      });
      if (res.success) {
        await Promise.all([
          openDetailDrawer(detailReq.id, { manual: true }),
          loadPipelineData({ manual: true }),
        ]);
      }
    } catch (err) {
      setDetailError(err.message || 'Failed to save design changes.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAssignCad = async (e) => {
    e.preventDefault();
    if (!detailReq) return;
    setActionBusy(true);
    setDetailError('');
    try {
      const res = await apiRequest(`/inventory/design-requests/${detailReq.id}/cad-assign`, {
        method: 'POST',
        body: JSON.stringify({
          mode: cadAssignMode,
          assignee_user_id: cadAssignMode === 'TEAM' ? cadAssigneeId : '',
          cad_target_at: cadTargetAt ? new Date(cadTargetAt).toISOString() : '',
        }),
      });
      if (res.success) {
        await Promise.all([
          openDetailDrawer(detailReq.id, { manual: true }),
          loadPipelineData({ manual: true }),
        ]);
        notify(
          cadAssignMode === 'SELF'
            ? `${detailReq.request_no} self-assigned with SLA target.`
            : `${detailReq.request_no} assigned to ${res.request?.cad_assignee_name}.`
        );
      }
    } catch (err) {
      setDetailError(err.message || 'Failed to assign CAD request.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAdvanceStage = async () => {
    if (!detailReq) return;
    setActionBusy(true);
    setDetailError('');
    try {
      const res = await apiRequest(`/inventory/design-requests/${detailReq.id}/advance`, {
        method: 'POST',
        body: JSON.stringify({
          design_brief: draftBrief,
          stone_specs: draftStoneSpecs,
          reference_images: draftRefImages,
          cad_files: draftCadFiles,
          render_images: draftRenders,
          cad_notes: draftCadNotes,
        }),
      });
      if (res.success) {
        await Promise.all([
          openDetailDrawer(detailReq.id, { manual: true }),
          loadPipelineData({ manual: true }),
        ]);
        notify(
          `${detailReq.request_no} handed off to ${DESIGN_STAGE_META[res.request?.current_stage]?.label || res.request?.current_stage}.`
        );
      }
    } catch (err) {
      setDetailError(err.message || 'Failed to advance design stage.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleApprovalDecision = async (decision) => {
    if (!detailReq) return;
    if (decision === 'REWORK' && !reworkRemarks.trim()) {
      setDetailError('Rejection / Re-work remarks are mandatory when routing back to CAD Dept.');
      return;
    }
    setActionBusy(true);
    setDetailError('');
    try {
      const res = await apiRequest(`/inventory/design-requests/${detailReq.id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, remarks: reworkRemarks }),
      });
      if (res.success) {
        await Promise.all([
          openDetailDrawer(detailReq.id, { manual: true }),
          loadPipelineData({ manual: true }),
        ]);
        notify(
          decision === 'APPROVE'
            ? `${detailReq.request_no} approved — ready for 1-click SKU & BOM creation.`
            : `${detailReq.request_no} sent back to CAD Dept (Re-work #${res.request?.rework_count}).`
        );
      }
    } catch (err) {
      setDetailError(err.message || 'Failed to record approval decision.');
    } finally {
      setActionBusy(false);
    }
  };

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (stageFilter === 'REWORK') {
        if (r.status !== 'REWORK') return false;
      } else if (stageFilter !== 'ALL' && r.current_stage !== stageFilter) {
        return false;
      }
      if (typeFilter !== 'ALL' && r.request_type !== typeFilter) return false;
      if (!q) return true;
      return [
        r.request_no,
        r.title,
        r.base_sku,
        r.resulting_sku,
        r.client_code,
        canShowNames ? r.client_name : '',
        r.cad_assignee_name,
        r.metal,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [requests, stageFilter, typeFilter, search, canShowNames]);

  const formatClientLabel = (row) => {
    if (!row?.client_code && !row?.client_name) return '—';
    if (canShowNames && row.client_name) {
      return row.client_code ? `${row.client_code} (${row.client_name})` : row.client_name;
    }
    return row.client_code || 'Client Assigned';
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white rounded-2xl border border-neutral-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {STAGE_FILTER_TABS.map((tab) => {
            const cnt =
              tab.id === 'ALL'
                ? requests.length
                : tab.id === 'REWORK'
                ? requests.filter((r) => r.status === 'REWORK').length
                : requests.filter((r) => r.current_stage === tab.id).length;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStageFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl font-medium cursor-pointer transition-colors ${
                  stageFilter === tab.id
                    ? 'bg-amber-700 text-white'
                    : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                }`}
              >
                {tab.label} ({cnt})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {toast && (
            <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium">
              {toast}
            </span>
          )}
          <div className="relative w-56">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search DR#, SKU, client..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 focus:outline-none focus:border-amber-700"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white text-neutral-700"
          >
            <option value="ALL">All Request Types</option>
            {DESIGN_REQUEST_TYPES.map((t) => (
              <option key={t.key} value={t.key}>{t.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => loadPipelineData({ manual: true })}
            className="p-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setCreateError('');
                setCreateOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Design Request</span>
            </button>
          )}
        </div>
      </div>

      {/* Actionable Fetch Error Banner (Prevents silent empty-looking error on 500) */}
      {(loadError || teamError) && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-800">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">
                {loadError || teamError}
              </div>
              <div className="text-[11px] text-rose-700 mt-0.5">
                Auto-refresh paused briefly to prevent repeated requests. Click Retry when ready.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadPipelineData({ manual: true })}
            disabled={loading}
            className="px-3.5 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Pipeline Table */}
      <div className="bg-white rounded-2xl border border-neutral-200 overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs text-neutral-400">Loading design pipeline...</div>
        ) : filteredRequests.length === 0 ? (
          <div className="py-12 text-center space-y-2 text-xs">
            <div className="text-neutral-500 font-medium">No record</div>
            {loadError && (
              <button
                type="button"
                onClick={() => loadPipelineData({ manual: true })}
                className="px-3.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 font-medium hover:bg-rose-100 cursor-pointer"
              >
                Retry Pipeline Load
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Req # / Design</th>
                  <th className="py-3 px-4">Type &amp; Route</th>
                  <th className="py-3 px-4">Base SKU / Client</th>
                  <th className="py-3 px-4">Stage &amp; CAD SLA</th>
                  <th className="py-3 px-4">Assets &amp; Re-work</th>
                  <th className="py-3 px-4">Audit</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredRequests.map((r) => {
                  const stageLabel = DESIGN_STAGE_META[r.current_stage]?.label || r.current_stage;
                  const isOverdue =
                    r.cad_target_at &&
                    r.current_stage === 'CAD_DEPT' &&
                    new Date(r.cad_target_at).getTime() < Date.now();
                  return (
                    <tr key={r.id} className="hover:bg-neutral-50/70">
                      <td className="py-3 px-4 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-semibold text-amber-800">{r.request_no}</span>
                          {r.npd_request_code && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/manufacturing/npd/${r.npd_request_id}`);
                              }}
                              title="Open in Manufacturing & NPD Workspace"
                              className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-mono text-[10px] hover:bg-amber-100 cursor-pointer"
                            >
                              {r.npd_request_code}
                            </button>
                          )}
                          {r.resulting_sku && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-mono text-[10px]">
                              {r.resulting_sku}
                            </span>
                          )}
                        </div>
                        <div className="font-semibold text-neutral-900 mt-0.5">{r.title}</div>
                        <div className="text-[11px] text-neutral-500 mt-0.5">
                          {[r.metal, r.fineness, r.target_gross_wt > 0 ? `${r.target_gross_wt}g` : '']
                            .filter(Boolean)
                            .join(' • ')}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(r.source_channel === 'CLIENT_PORTAL' || r.npd_source_type === 'CLIENT' || Boolean(r.source_inquiry_id)) && (
                            <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-semibold">
                              Client Portal
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 text-[10px] font-medium">
                            {getReqTypeLabel(r.request_type)}
                          </span>
                          {r.is_stone_based && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                              Stone-Based
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-neutral-500 mt-1">
                          {(r.workflow_stages || []).map((s) => DESIGN_STAGE_META[s]?.short || s).join(' -> ')}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top text-[11px]">
                        <div>
                          Base: <span className="font-mono text-neutral-800">{r.base_sku || '—'}</span>
                        </div>
                        <div className="text-neutral-600 mt-0.5 font-mono">
                          Client: {formatClientLabel(r)}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                            r.current_stage === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : r.status === 'REWORK'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : r.current_stage === 'APPROVAL'
                              ? 'bg-blue-50 text-blue-700 border-blue-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {r.status === 'REWORK' ? 'CAD Re-work' : stageLabel}
                        </span>
                        {r.cad_assignee_name && (
                          <div className="text-[11px] text-neutral-700 mt-1">
                            CAD: <strong>{r.cad_assignee_name}</strong>
                          </div>
                        )}
                        {r.cad_target_at && (
                          <div
                            className={`text-[10px] font-mono mt-0.5 ${
                              isOverdue ? 'text-rose-600 font-semibold' : 'text-neutral-500'
                            }`}
                          >
                            SLA: {new Date(r.cad_target_at).toLocaleString('en-IN')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-[11px]">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {Array.isArray(r.reference_images) && r.reference_images.length > 0 ? (
                              <>
                                {r.reference_images.slice(0, MAX_REFERENCE_IMAGES).map((imgUrl, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => openDetailDrawer(r.id, { initialSlideIndex: idx })}
                                    title={`Inspect Ref ${idx + 1}`}
                                    className="w-7 h-7 rounded-md border border-neutral-200 bg-white p-0.5 hover:border-amber-600 cursor-pointer shrink-0"
                                  >
                                    <img
                                      src={resolveMediaUrl(imgUrl)}
                                      alt={`Ref ${idx + 1}`}
                                      className="w-full h-full object-contain"
                                    />
                                  </button>
                                ))}
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-mono text-[10px] font-semibold">
                                  {Math.min(r.reference_images.length, MAX_REFERENCE_IMAGES)}/3 Ref
                                </span>
                              </>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-500 text-[10px]">
                                Brief-only (0/3)
                              </span>
                            )}
                          </div>
                          <div className="text-neutral-600">
                            {(r.cad_files || []).length} CAD • {(r.render_images || []).length} Render
                          </div>
                          {Number(r.rework_count || 0) > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold">
                              <RotateCcw className="w-2.5 h-2.5" /> Re-work #{r.rework_count}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <AuditBadge variant="table" record={r} />
                      </td>
                      <td className="py-3 px-4 align-top text-right">
                        <button
                          type="button"
                          onClick={() => openDetailDrawer(r.id)}
                          className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
                        >
                          Open Workflow
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Design Request Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">New Design Request</h3>
                <p className="text-[11px] text-neutral-500">Auto-routed across Designer, Stone Dept, CAD Dept &amp; Approval</p>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)} className="p-1 text-neutral-400 hover:text-neutral-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              {(createError || loadError || teamError) && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex flex-wrap items-center justify-between gap-2">
                  <span>{createError || loadError || teamError}</span>
                  {(loadError || teamError) && (
                    <button
                      type="button"
                      onClick={() => loadPipelineData({ manual: true })}
                      className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-rose-800 font-medium hover:bg-rose-100 cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}

              <div>
                <label className="block font-semibold text-neutral-700 mb-1.5">Request Type *</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {DESIGN_REQUEST_TYPES.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, request_type: t.key }))}
                      className={`p-2.5 rounded-xl border text-left font-medium cursor-pointer ${
                        form.request_type === t.key
                          ? 'bg-amber-50 border-amber-600 text-amber-900'
                          : 'bg-white border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {form.request_type === 'VARIATION' && (
                <div className="p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
                  <label className="block font-semibold text-neutral-700">Link Base SKU / Existing Design *</label>
                  <input
                    type="text"
                    value={baseSkuSearch}
                    onChange={(e) => setBaseSkuSearch(e.target.value)}
                    placeholder="Filter base SKU code or title..."
                    className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 bg-white text-xs"
                  />
                  <select
                    required
                    value={form.base_sku_id}
                    onChange={(e) => handleSelectBaseSku(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-white font-mono"
                  >
                    <option value="">-- Select Existing SKU from Design Master --</option>
                    {filteredBaseSkus.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.sku} — {d.item_name || d.design_no || d.metal} ({d.fineness || ''})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">Design Title / Brief Subject *</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. Emerald Halo Bridal Ring"
                    className="w-full px-3 py-2 rounded-xl border border-neutral-200"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-neutral-700 mb-1">Client Code (Optional / Client Request)</label>
                  <select
                    value={form.client_id}
                    onChange={(e) => {
                      const sel = clients.find((c) => String(c.id) === String(e.target.value));
                      setForm((p) => ({
                        ...p,
                        client_id: sel ? String(sel.id) : '',
                        client_code: sel ? sel.client_code : '',
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-white font-mono"
                  >
                    <option value="">Internal / Unassigned</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.client_code}{canShowNames && c.full_name ? ` — ${c.full_name}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 font-semibold text-amber-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_stone_based}
                    onChange={(e) => setForm((p) => ({ ...p, is_stone_based: e.target.checked }))}
                    className="accent-amber-700"
                  />
                  <span>Stone-Based Design? (Includes Stone Dept routing)</span>
                </label>

                <div className="flex flex-wrap items-center gap-1 text-[11px] font-mono">
                  {liveRoutePreview.map((st, idx) => (
                    <React.Fragment key={st}>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold">
                        {DESIGN_STAGE_META[st]?.label || st}
                      </span>
                      {idx < liveRoutePreview.length - 1 && <ArrowRight className="w-3 h-3 text-amber-700" />}
                    </React.Fragment>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Metal</label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="metal_type"
                    value={form.metal}
                    onChange={(val) => setForm((p) => ({ ...p, metal: val }))}
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Purity / Fineness</label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="purity"
                    value={form.fineness}
                    onChange={(val) => setForm((p) => ({ ...p, fineness: val }))}
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Sub-Category</label>
                  <MasterSelect
                    moduleKey="inventory"
                    masterType="jewellery_subcategory"
                    value={form.category}
                    onChange={(val) => setForm((p) => ({ ...p, category: val }))}
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Color</label>
                  <input
                    type="text"
                    value={form.color}
                    onChange={(e) => setForm((p) => ({ ...p, color: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-lg border border-neutral-200"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Target Gross Wt (g)</label>
                  <input
                    type="number"
                    step="0.001"
                    value={form.target_gross_wt}
                    onChange={(e) => setForm((p) => ({ ...p, target_gross_wt: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">Target Net Wt (g)</label>
                  <input
                    type="number"
                    step="0.001"
                    value={form.target_net_wt}
                    onChange={(e) => setForm((p) => ({ ...p, target_net_wt: e.target.value }))}
                    className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-neutral-700 mb-1">Design Brief / Variation Notes</label>
                <textarea
                  rows={3}
                  value={form.design_brief}
                  onChange={(e) => setForm((p) => ({ ...p, design_brief: e.target.value }))}
                  placeholder="Describe styling changes, prongs, dimensions, stone layout, or client instructions..."
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="font-medium text-neutral-700">
                      Reference Images (Optional — {form.reference_images.length}/{MAX_REFERENCE_IMAGES})
                    </label>
                    <p className="text-[11px] text-neutral-500">
                      Optional: upload up to 3 reference photos or submit brief &amp; specs-only.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label className="px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium inline-flex items-center gap-1 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingCreateRef ? 'Uploading...' : 'Upload (Max 3)'}</span>
                      <input
                        type="file"
                        multiple
                        accept="image/*"
                        disabled={uploadingCreateRef}
                        onChange={(e) => {
                          handleCreateRefUpload(e.target.files, null);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (form.reference_images.length >= MAX_REFERENCE_IMAGES) {
                          setRefLimitNotice(
                            `Maximum ${MAX_REFERENCE_IMAGES} reference images allowed (3/3). Remove or replace a slot below.`
                          );
                          return;
                        }
                        setRefLimitNotice('');
                        setRefPickerState({ open: true, target: 'CREATE', slotIndex: null });
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-amber-700" />
                      <span>Pick Media</span>
                    </button>
                  </div>
                </div>

                {refLimitNotice && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-medium flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>{refLimitNotice}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {[0, 1, 2].map((slotIdx) => {
                    const url = form.reference_images[slotIdx] || '';
                    return url ? (
                      <div key={slotIdx} className="rounded-xl border border-neutral-200 bg-white p-2 space-y-1.5">
                        <div className="relative h-24 rounded-lg border border-neutral-100 bg-neutral-50 p-1 flex items-center justify-center">
                          <img src={resolveMediaUrl(url)} alt={`Ref ${slotIdx + 1}`} className="max-h-full max-w-full object-contain" />
                          <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[9px] font-semibold">
                            Ref {slotIdx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRefLimitNotice('');
                              setForm((p) => ({
                                ...p,
                                reference_images: p.reference_images.filter((_, i) => i !== slotIdx),
                              }));
                            }}
                            title="Remove reference image"
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white text-xs flex items-center justify-center cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                        <div className="flex items-center gap-1 text-[10px]">
                          <label className="flex-1 py-1 px-2 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-center text-neutral-700 font-medium cursor-pointer">
                            <span>Replace</span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={uploadingCreateRef}
                              onChange={(e) => {
                                handleCreateRefUpload(e.target.files, slotIdx);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setRefLimitNotice('');
                              setRefPickerState({ open: true, target: 'CREATE', slotIndex: slotIdx });
                            }}
                            className="flex-1 py-1 px-2 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium cursor-pointer"
                          >
                            Pick
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div key={slotIdx} className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 p-2.5 flex flex-col items-center justify-center text-center gap-1.5 min-h-[124px]">
                        <span className="text-[10px] font-semibold text-neutral-500">Slot {slotIdx + 1} (Optional)</span>
                        <div className="flex items-center gap-1.5 text-[10px]">
                          <label className="px-2 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700 font-medium cursor-pointer">
                            <span>Upload</span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={uploadingCreateRef}
                              onChange={(e) => {
                                handleCreateRefUpload(e.target.files, form.reference_images.length);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setRefLimitNotice('');
                              setRefPickerState({ open: true, target: 'CREATE', slotIndex: null });
                            }}
                            className="px-2 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700 font-medium cursor-pointer"
                          >
                            Media
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-neutral-100 flex justify-end gap-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-xl border border-neutral-200 text-neutral-600 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={creating} className="px-5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold cursor-pointer disabled:opacity-50">
                  {creating ? 'Creating...' : 'Create Design Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Design Request Workflow Drawer */}
      {detailOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end">
          <div className="bg-white w-full max-w-4xl h-full flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-neutral-200 flex items-start justify-between gap-3">
              <div>
                {detailReq ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                        {detailReq.request_no}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700 text-[10px] font-semibold">
                        {getReqTypeLabel(detailReq.request_type)}
                      </span>
                      {detailReq.is_stone_based && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-semibold">
                          Stone-Based
                        </span>
                      )}
                      {Number(detailReq.rework_count || 0) > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold">
                          Re-work #{detailReq.rework_count}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-neutral-900 mt-1">{detailReq.title}</h3>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-500 mt-0.5">
                      {detailReq.base_sku && <span className="font-mono">Base SKU: {detailReq.base_sku}</span>}
                      {detailReq.client_code && <span className="font-mono">Client: {formatClientLabel(detailReq)}</span>}
                    </div>
                    <AuditBadge variant="inline" record={detailReq} className="mt-1.5" />
                  </>
                ) : (
                  <h3 className="text-sm font-semibold text-neutral-900">Loading Request...</h3>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setDetailOpen(false);
                  if (searchParams.get('req')) {
                    const next = new URLSearchParams(searchParams);
                    next.delete('req');
                    setSearchParams(next, { replace: true });
                  }
                }}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 text-xs">
              {detailLoading ? (
                <div className="py-10 text-center text-neutral-400">Loading workflow state...</div>
              ) : !detailReq ? (
                <div className="py-10 text-center space-y-3">
                  <div className="text-neutral-500 font-medium">No record</div>
                  {detailError && (
                    <div className="max-w-md mx-auto p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 space-y-2">
                      <div>{detailError}</div>
                      {activeReqIdRef.current && (
                        <button
                          type="button"
                          onClick={() => openDetailDrawer(activeReqIdRef.current, { manual: true })}
                          className="px-3.5 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-medium cursor-pointer"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {detailError && (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">{detailError}</div>
                  )}

                  {/* Stage Progress Bar (Compact) */}
                  <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(detailReq.source_channel === 'CLIENT_PORTAL' || detailReq.npd_source_type === 'CLIENT' || Boolean(detailReq.source_inquiry_id)) && (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-semibold">
                            Client Portal
                          </span>
                        )}
                        <span className="text-[11px] font-mono text-neutral-700">
                          Client: <strong>{formatClientLabel(detailReq)}</strong>
                        </span>
                      </div>
                      {detailReq.npd_request_code && detailReq.npd_request_id && (
                        <button
                          type="button"
                          onClick={() => navigate(`/manufacturing/npd/${detailReq.npd_request_id}`)}
                          className="px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 font-mono text-[11px] font-semibold cursor-pointer"
                        >
                          Open NPD {detailReq.npd_request_code}
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[...(detailReq.workflow_stages || []), 'APPROVED'].map((st, idx, arr) => {
                        const isCur = detailReq.current_stage === st;
                        const curIdx = arr.indexOf(detailReq.current_stage);
                        const isPast = curIdx > idx || detailReq.current_stage === 'APPROVED';
                        return (
                          <React.Fragment key={st}>
                            <div
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 ${
                                isCur
                                  ? detailReq.status === 'REWORK'
                                    ? 'bg-rose-600 text-white border-rose-700'
                                    : 'bg-amber-700 text-white border-amber-800'
                                  : isPast
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-white text-neutral-400 border-neutral-200'
                              }`}
                            >
                              <span>{DESIGN_STAGE_META[st]?.label || st}</span>
                            </div>
                            {idx < arr.length - 1 && <ArrowRight className="w-3 h-3 text-neutral-400" />}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>

                  {/* Last Re-work Warning */}
                  {(detailReq.status === 'REWORK' || detailReq.last_rejection_remarks) && (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-0.5">
                      <div className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                        <span>Returned to CAD Dept for Re-work (#{detailReq.rework_count})</span>
                      </div>
                      <p className="text-[11px]">{detailReq.last_rejection_remarks}</p>
                    </div>
                  )}

                  {/* Interactive Visual Inspector + Reference Images (Compact & Near Top) */}
                  <div className="p-3 rounded-2xl border border-neutral-200 bg-white space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-semibold text-neutral-900 flex items-center gap-1.5 text-xs">
                        <ImageIcon className="w-3.5 h-3.5 text-amber-700" />
                        <span>
                          Reference Images ({draftRefImages.length}/{MAX_REFERENCE_IMAGES}) &amp; Visual Inspector
                        </span>
                      </h4>
                      {canEdit && detailReq.current_stage !== 'APPROVED' && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-800 font-medium inline-flex items-center gap-1 cursor-pointer text-[11px]">
                            <Upload className="w-3 h-3 text-amber-700" />
                            <span>{uploadingWorkflowRef ? 'Uploading...' : 'Add Ref Image'}</span>
                            <input
                              type="file"
                              multiple
                              accept="image/*"
                              disabled={uploadingWorkflowRef}
                              onChange={(e) => {
                                handleWorkflowRefUpload(e.target.files, null);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              if (draftRefImages.length >= MAX_REFERENCE_IMAGES) {
                                setWorkflowRefNotice(
                                  `Maximum ${MAX_REFERENCE_IMAGES} reference images allowed (3/3). Remove or replace a slot below.`
                                );
                                return;
                              }
                              setWorkflowRefNotice('');
                              setRefPickerState({ open: true, target: 'WORKFLOW', slotIndex: null });
                            }}
                            className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 font-medium inline-flex items-center gap-1 cursor-pointer text-[11px]"
                          >
                            <FolderOpen className="w-3 h-3 text-amber-700" />
                            <span>Pick Ref</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {workflowRefNotice && (
                      <div className="p-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-medium flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>{workflowRefNotice}</span>
                      </div>
                    )}

                    <DesignImageInspector
                      referenceImages={draftRefImages}
                      renderImages={draftRenders}
                      title={`${detailReq.request_no} — ${detailReq.title}`}
                      initialSlideIndex={inspectorInitialSlide}
                    />

                    {(draftRefImages.length > 0 || (canEdit && detailReq.current_stage !== 'APPROVED')) && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {[0, 1, 2].map((slotIdx) => {
                          const url = draftRefImages[slotIdx] || '';
                          const editable = canEdit && detailReq.current_stage !== 'APPROVED';
                          return (
                            <div
                              key={slotIdx}
                              className={`rounded-xl border px-2 py-1.5 flex items-center justify-between gap-2 ${
                                url ? 'border-neutral-200 bg-neutral-50/70' : 'border-dashed border-neutral-200 bg-white'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {url ? (
                                  <img
                                    src={resolveMediaUrl(url)}
                                    alt={`Ref ${slotIdx + 1}`}
                                    className="w-7 h-7 rounded border border-neutral-200 bg-white object-contain shrink-0"
                                  />
                                ) : (
                                  <div className="w-7 h-7 rounded border border-dashed border-neutral-200 flex items-center justify-center text-[10px] text-neutral-400 shrink-0">
                                    {slotIdx + 1}
                                  </div>
                                )}
                                <span className="text-[11px] font-medium text-neutral-700 truncate">
                                  {url ? `Ref #${slotIdx + 1}` : `Empty #${slotIdx + 1}`}
                                </span>
                              </div>
                              {editable && (
                                <div className="flex items-center gap-1 shrink-0 text-[10px]">
                                  {url ? (
                                    <>
                                      <label className="px-2 py-0.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700 cursor-pointer">
                                        <span>Replace</span>
                                        <input
                                          type="file"
                                          accept="image/*"
                                          disabled={uploadingWorkflowRef}
                                          onChange={(e) => {
                                            handleWorkflowRefUpload(e.target.files, slotIdx);
                                            e.target.value = '';
                                          }}
                                          className="hidden"
                                        />
                                      </label>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveWorkflowRef(slotIdx)}
                                        className="p-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                        title="Remove reference image"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRefPickerState({
                                          open: true,
                                          target: 'WORKFLOW',
                                          slotIndex: draftRefImages.length,
                                        })
                                      }
                                      className="px-2 py-0.5 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                                    >
                                      + Add
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Stone Dept Quick Actions & NPD Stone Balances (Visible right below preview) */}
                  {(detailReq.is_stone_based || detailReq.current_stage === 'STONE_DEPT' || npdStoneRows.length > 0) && (
                    <div className="p-3 rounded-2xl border border-amber-200 bg-amber-50/45 flex flex-wrap items-center justify-between gap-2.5">
                      <div className="space-y-1 min-w-0">
                        <div className="font-semibold text-amber-950 flex items-center gap-1.5 text-xs">
                          <Sparkles className="w-3.5 h-3.5 text-amber-700" />
                          <span>Stone Dept Actions ({detailReq.request_no})</span>
                        </div>
                        {npdStoneRows.length === 0 ? (
                          <p className="text-[11px] text-amber-800/80">
                            No stones issued to {detailReq.request_no} yet.
                          </p>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {npdStoneRows.map((sr) => (
                              <span
                                key={sr.key}
                                className="px-2 py-0.5 rounded-full bg-white border border-amber-200 text-amber-900 text-[10px] font-mono"
                              >
                                {sr.stone_name}: {sr.issued_pcs} iss • {sr.pending_pcs} open
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {(canStoneIssue || canEdit) && detailReq.current_stage !== 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() => setNpdStoneModal({ open: true, mode: 'issue' })}
                            className="px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium cursor-pointer"
                          >
                            Issue Stone
                          </button>
                        )}
                        {(canStoneReturn || canEdit) && detailReq.current_stage !== 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() => setNpdStoneModal({ open: true, mode: 'return' })}
                            className="px-3 py-1.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
                          >
                            Return Stone
                          </button>
                        )}
                        {canEdit && detailReq.current_stage === 'STONE_DEPT' && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={handleAdvanceStage}
                            className="px-3.5 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <span>Advance to CAD Dept</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* APPROVED HANDOFF BANNER */}
                  {detailReq.current_stage === 'APPROVED' && (
                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="font-semibold text-emerald-900 flex items-center gap-1.5 text-sm">
                            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                            <span>Design Approved &amp; Ready for Production</span>
                          </h4>
                          <p className="text-[11px] text-emerald-800 mt-0.5">
                            Approved by {detailReq.approved_by_name || 'Approver'}{' '}
                            {detailReq.approved_at ? `• ${new Date(detailReq.approved_at).toLocaleString('en-IN')}` : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenCreateSkuBom?.(buildBomDraftFromDesignRequest(detailReq))}
                            className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Layers className="w-3.5 h-3.5" />
                            <span>
                              {detailReq.resulting_sku
                                ? `Update SKU & BOM (${detailReq.resulting_sku})`
                                : 'Create SKU & BOM (1-Click)'}
                            </span>
                          </button>

                          {detailReq.resulting_sku && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(
                                    `/production?tab=orders&newOrderSku=${encodeURIComponent(detailReq.resulting_sku)}${
                                      detailReq.client_code
                                        ? `&clientCode=${encodeURIComponent(detailReq.client_code)}`
                                        : ''
                                    }`
                                  )
                                }
                                className="px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <ClipboardList className="w-3.5 h-3.5" />
                                <span>Create Order</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(`/production?tab=jobs&sku=${encodeURIComponent(detailReq.resulting_sku)}`)
                                }
                                className="px-3.5 py-2 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-100 text-emerald-900 font-medium inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Hammer className="w-3.5 h-3.5" />
                                <span>Job Sheet</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* CAD HOD Assignment + SLA Card (CAD Dept or preview) */}
                  {(detailReq.workflow_stages || []).includes('CAD_DEPT') && detailReq.current_stage !== 'APPROVED' && (
                    <form onSubmit={handleAssignCad} className="p-4 rounded-2xl border border-neutral-200 bg-white space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-semibold text-neutral-900 flex items-center gap-1.5">
                          <Users className="w-4 h-4 text-amber-700" />
                          <span>CAD HOD Assignment &amp; Target SLA</span>
                        </h4>
                        {detailReq.cad_assignee_name && (
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-medium">
                            Assigned: {detailReq.cad_assignee_name} ({detailReq.cad_assignment_mode === 'SELF_TAKEN' ? 'Self-Taken' : 'HOD Assigned'})
                          </span>
                        )}
                      </div>

                      {canEdit && (
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                          <div className="sm:col-span-4 flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCadAssignMode('SELF')}
                              className={`flex-1 py-2 px-2.5 rounded-xl border font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                                cadAssignMode === 'SELF'
                                  ? 'bg-amber-700 text-white border-amber-700'
                                  : 'bg-white border-neutral-200 text-neutral-700'
                              }`}
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Take / Self</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setCadAssignMode('TEAM')}
                              className={`flex-1 py-2 px-2.5 rounded-xl border font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                                cadAssignMode === 'TEAM'
                                  ? 'bg-amber-700 text-white border-amber-700'
                                  : 'bg-white border-neutral-200 text-neutral-700'
                              }`}
                            >
                              <Users className="w-3.5 h-3.5" />
                              <span>Assign Team</span>
                            </button>
                          </div>

                          {cadAssignMode === 'TEAM' && (
                            <div className="sm:col-span-3">
                              <label className="block text-[10px] font-semibold text-neutral-500 uppercase mb-1">CAD Team Member</label>
                              <select
                                required
                                value={cadAssigneeId}
                                onChange={(e) => setCadAssigneeId(e.target.value)}
                                className="w-full px-2.5 py-2 rounded-xl border border-neutral-200 bg-neutral-50"
                              >
                                <option value="">Select designer...</option>
                                {team.map((u) => (
                                  <option key={u.id} value={u.user_id || u.id}>
                                    {u.full_name} ({u.designation || u.department || u.role})
                                  </option>
                                ))}
                              </select>
                              {teamError && (
                                <button
                                  type="button"
                                  onClick={() => loadPipelineData({ manual: true })}
                                  className="mt-1 text-[10px] text-rose-700 underline cursor-pointer"
                                >
                                  Team list unavailable — Retry
                                </button>
                              )}
                            </div>
                          )}

                          <div className={cadAssignMode === 'TEAM' ? 'sm:col-span-3' : 'sm:col-span-5'}>
                            <label className="block text-[10px] font-semibold text-neutral-500 uppercase mb-1">Target Date/Time (SLA) *</label>
                            <input
                              type="datetime-local"
                              required
                              value={cadTargetAt}
                              onChange={(e) => setCadTargetAt(e.target.value)}
                              className="w-full px-2.5 py-2 rounded-xl border border-neutral-200 bg-neutral-50 font-mono"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <button
                              type="submit"
                              disabled={actionBusy}
                              className="w-full py-2 px-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-medium cursor-pointer disabled:opacity-50"
                            >
                              Confirm CAD
                            </button>
                          </div>
                        </div>
                      )}
                    </form>
                  )}

                  {/* Design Specs & Brief */}
                  <div className="p-4 rounded-2xl border border-neutral-200 bg-white space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="font-semibold text-neutral-900">Design Brief &amp; Metal Specs</h4>
                      {canEdit && detailReq.current_stage === 'DESIGNER' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={handleAdvanceStage}
                          className="px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>
                            Hand Off to {DESIGN_STAGE_META[getNextDesignStage(detailReq.workflow_stages, 'DESIGNER')]?.label}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      <div>
                        <label className="text-[10px] text-neutral-500 block mb-0.5">Metal</label>
                        <input value={draftMetal} onChange={(e) => setDraftMetal(e.target.value)} className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg" />
                      </div>
                      <div>
                        <label className="text-[10px] text-neutral-500 block mb-0.5">Purity</label>
                        <input value={draftFineness} onChange={(e) => setDraftFineness(e.target.value)} className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg" />
                      </div>
                      <div>
                        <label className="text-[10px] text-neutral-500 block mb-0.5">Color</label>
                        <input value={draftColor} onChange={(e) => setDraftColor(e.target.value)} className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg" />
                      </div>
                      <div>
                        <label className="text-[10px] text-neutral-500 block mb-0.5">Target Gr Wt (g)</label>
                        <input type="number" step="0.001" value={draftGrossWt} onChange={(e) => setDraftGrossWt(e.target.value)} className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono" />
                      </div>
                      <div>
                        <label className="text-[10px] text-neutral-500 block mb-0.5">Target Net Wt (g)</label>
                        <input type="number" step="0.001" value={draftNetWt} onChange={(e) => setDraftNetWt(e.target.value)} className="w-full px-2.5 py-1.5 border border-neutral-200 rounded-lg font-mono" />
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      value={draftBrief}
                      onChange={(e) => setDraftBrief(e.target.value)}
                      placeholder="Design brief..."
                      className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
                    />
                  </div>

                  {/* Stone Dept Section */}
                  {detailReq.is_stone_based && (
                    <div className="p-4 rounded-2xl border border-neutral-200 bg-white space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-semibold text-neutral-900 flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-amber-700" />
                          <span>Stone Dept Specifications</span>
                        </h4>
                        <div className="flex items-center gap-2">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() =>
                                setDraftStoneSpecs((p) => [
                                  ...p,
                                  { stone_sku: '', stone_type: 'Diamond', shape: 'Round', quality: 'VVS1', color: 'EF', size: '', pcs: 1, wt_per_pcs: 0.05, total_ct: 0.05, setting_type: 'Prong', notes: '' },
                                ])
                              }
                              className="px-2.5 py-1 rounded-lg border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-700 cursor-pointer"
                            >
                              + Add Stone Line
                            </button>
                          )}
                          {canEdit && detailReq.current_stage === 'STONE_DEPT' && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={handleAdvanceStage}
                              className="px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <span>Advance to CAD Dept</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {draftStoneSpecs.length === 0 ? (
                        <div className="py-4 text-center text-neutral-400 border border-dashed border-neutral-200 rounded-xl">
                          No stone lines entered yet.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {draftStoneSpecs.map((st, idx) => (
                            <div key={idx} className="grid grid-cols-2 sm:grid-cols-8 gap-1.5 items-center bg-neutral-50 p-2 rounded-xl border border-neutral-200">
                              <input
                                placeholder="Type (Diamond/Emerald)"
                                value={st.stone_type || ''}
                                onChange={(e) => setDraftStoneSpecs((p) => p.map((x, i) => (i === idx ? { ...x, stone_type: e.target.value } : x)))}
                                className="px-2 py-1 border border-neutral-200 rounded bg-white"
                              />
                              <input
                                placeholder="Shape"
                                value={st.shape || ''}
                                onChange={(e) => setDraftStoneSpecs((p) => p.map((x, i) => (i === idx ? { ...x, shape: e.target.value } : x)))}
                                className="px-2 py-1 border border-neutral-200 rounded bg-white"
                              />
                              <input
                                placeholder="Quality"
                                value={st.quality || ''}
                                onChange={(e) => setDraftStoneSpecs((p) => p.map((x, i) => (i === idx ? { ...x, quality: e.target.value } : x)))}
                                className="px-2 py-1 border border-neutral-200 rounded bg-white"
                              />
                              <input
                                placeholder="Size (mm)"
                                value={st.size || ''}
                                onChange={(e) => setDraftStoneSpecs((p) => p.map((x, i) => (i === idx ? { ...x, size: e.target.value } : x)))}
                                className="px-2 py-1 border border-neutral-200 rounded bg-white"
                              />
                              <input
                                type="number"
                                placeholder="Pcs"
                                value={st.pcs}
                                onChange={(e) =>
                                  setDraftStoneSpecs((p) =>
                                    p.map((x, i) => {
                                      if (i !== idx) return x;
                                      const pcs = Number(e.target.value || 0);
                                      const wt = Number(x.wt_per_pcs || 0);
                                      return { ...x, pcs: e.target.value, total_ct: Number((pcs * wt).toFixed(3)) };
                                    })
                                  )
                                }
                                className="px-2 py-1 border border-neutral-200 rounded bg-white font-mono"
                              />
                              <input
                                type="number"
                                step="0.001"
                                placeholder="Wt/Pc"
                                value={st.wt_per_pcs}
                                onChange={(e) =>
                                  setDraftStoneSpecs((p) =>
                                    p.map((x, i) => {
                                      if (i !== idx) return x;
                                      const wt = Number(e.target.value || 0);
                                      const pcs = Number(x.pcs || 0);
                                      return { ...x, wt_per_pcs: e.target.value, total_ct: Number((pcs * wt).toFixed(3)) };
                                    })
                                  )
                                }
                                className="px-2 py-1 border border-neutral-200 rounded bg-white font-mono"
                              />
                              <input
                                type="number"
                                step="0.001"
                                placeholder="Total Ct"
                                value={st.total_ct}
                                onChange={(e) => setDraftStoneSpecs((p) => p.map((x, i) => (i === idx ? { ...x, total_ct: e.target.value } : x)))}
                                className="px-2 py-1 border border-neutral-200 rounded bg-white font-mono"
                              />
                              <button
                                type="button"
                                onClick={() => setDraftStoneSpecs((p) => p.filter((_, i) => i !== idx))}
                                className="p-1 text-rose-600 hover:bg-rose-50 rounded justify-self-end cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* CAD Files & Render Images Workspace */}
                  <div className="p-4 rounded-2xl border border-neutral-200 bg-white space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="font-semibold text-neutral-900">CAD Files (.3dm, .stl, .obj, .pdf) &amp; Render Images</h4>
                        <p className="text-[11px] text-neutral-500">Stored via persistent Files &amp; Media driver</p>
                      </div>
                      {canEdit && detailReq.current_stage !== 'APPROVED' && (
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 text-neutral-800 font-medium inline-flex items-center gap-1.5 cursor-pointer">
                            <Upload className="w-3.5 h-3.5 text-amber-700" />
                            <span>{uploadingCad ? 'Uploading CAD...' : 'Upload CAD (.3dm/.stl/.obj/.pdf)'}</span>
                            <input
                              type="file"
                              multiple
                              accept=".3dm,.stl,.obj,.pdf"
                              onChange={(e) => handleDirectUpload(e.target.files, 'cad')}
                              disabled={uploadingCad}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => setCadFilePickerOpen(true)}
                            className="px-2.5 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5 text-amber-700" />
                            <span>Pick CAD</span>
                          </button>

                          <label className="px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 font-medium inline-flex items-center gap-1.5 cursor-pointer">
                            <Upload className="w-3.5 h-3.5" />
                            <span>{uploadingRender ? 'Uploading Render...' : 'Upload Renders'}</span>
                            <input
                              type="file"
                              multiple
                              accept="image/*"
                              onChange={(e) => handleDirectUpload(e.target.files, 'render')}
                              disabled={uploadingRender}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => setRenderPickerOpen(true)}
                            className="px-2.5 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5 text-amber-700" />
                            <span>Pick Render</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* CAD File List */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-neutral-600 uppercase">CAD Attachments ({draftCadFiles.length})</div>
                      {draftCadFiles.length === 0 ? (
                        <p className="text-neutral-400">No CAD files uploaded yet.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {draftCadFiles.map((cf, idx) => (
                            <div key={idx} className="p-2.5 rounded-xl border border-neutral-200 bg-neutral-50 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                {cf.file_ext === 'pdf' ? (
                                  <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                                ) : (
                                  <FileCode2 className="w-4 h-4 text-amber-700 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="font-medium text-neutral-900 truncate">{cf.file_name}</div>
                                  <div className="text-[10px] font-mono text-neutral-500 uppercase">.{cf.file_ext || 'cad'}</div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <a
                                  href={resolveMediaUrl(cf.url)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-neutral-700"
                                  title="Open / Download"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                                {canEdit && detailReq.current_stage !== 'APPROVED' && (
                                  <button
                                    type="button"
                                    onClick={() => setDraftCadFiles((p) => p.filter((_, i) => i !== idx))}
                                    className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Render Images Grid */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-neutral-600 uppercase">Render Images ({draftRenders.length})</div>
                      {draftRenders.length === 0 ? (
                        <p className="text-neutral-400">No render images uploaded yet.</p>
                      ) : (
                        <div className="flex flex-wrap gap-2.5">
                          {draftRenders.map((url, idx) => (
                            <div key={idx} className="relative w-24 h-24 rounded-xl border border-neutral-200 bg-white p-1.5">
                              <img src={resolveMediaUrl(url)} alt={`Render ${idx + 1}`} className="w-full h-full object-contain" />
                              {canEdit && detailReq.current_stage !== 'APPROVED' && (
                                <button
                                  type="button"
                                  onClick={() => setDraftRenders((p) => p.filter((_, i) => i !== idx))}
                                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white text-xs flex items-center justify-center cursor-pointer"
                                >
                                  ×
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <textarea
                      rows={2}
                      value={draftCadNotes}
                      onChange={(e) => setDraftCadNotes(e.target.value)}
                      placeholder="CAD modeling notes, casting allowances, tolerances..."
                      className="w-full px-3 py-2 border border-neutral-200 rounded-xl"
                    />

                    {canEdit && detailReq.current_stage !== 'APPROVED' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-100">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => saveAssetsPatch()}
                          className="px-4 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 font-medium cursor-pointer"
                        >
                          Save Stage Draft &amp; Assets
                        </button>
                        {detailReq.current_stage === 'CAD_DEPT' && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={handleAdvanceStage}
                            className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Submit for Approval</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* APPROVAL GATE ACTIONS */}
                  {detailReq.current_stage === 'APPROVAL' && canEdit && (
                    <div className="p-4 rounded-2xl border-2 border-amber-300 bg-amber-50/50 space-y-3">
                      <h4 className="font-semibold text-amber-950 text-sm">Design Approval Decision</h4>
                      <div>
                        <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                          Approval / Re-work Remarks <span className="text-rose-600">(Required if Rejecting / Sending for Re-work)</span>
                        </label>
                        <textarea
                          rows={2}
                          value={reworkRemarks}
                          onChange={(e) => setReworkRemarks(e.target.value)}
                          placeholder="Enter approval note or specific CAD/stone re-work instructions..."
                          className="w-full px-3 py-2 border border-neutral-200 rounded-xl bg-white"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleApprovalDecision('REWORK')}
                          className="px-4 py-2 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reject / Send for Re-work</span>
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleApprovalDecision('APPROVE')}
                          className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve Design</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Full Revision & Re-work History */}
                  <div className="p-4 rounded-2xl border border-neutral-200 bg-white space-y-3">
                    <h4 className="font-semibold text-neutral-900 flex items-center gap-1.5">
                      <History className="w-4 h-4 text-amber-700" />
                      <span>Workflow &amp; Revision History ({detailHistory.length})</span>
                    </h4>
                    {detailHistory.length === 0 ? (
                      <p className="text-neutral-400">No history events yet.</p>
                    ) : (
                      <div className="divide-y divide-neutral-100">
                        {detailHistory.map((h) => (
                          <div key={h.id} className="py-2.5 flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-neutral-100 text-neutral-800">
                                  {h.action_type}
                                </span>
                                {h.from_stage && h.to_stage && (
                                  <span className="text-[11px] font-mono text-neutral-600">
                                    {h.from_stage} → {h.to_stage}
                                  </span>
                                )}
                                {Number(h.rework_cycle || 0) > 0 && (
                                  <span className="text-[10px] font-semibold text-rose-700">
                                    Re-work #{h.rework_cycle}
                                  </span>
                                )}
                              </div>
                              {h.remarks && <p className="text-neutral-700 text-[11px]">{h.remarks}</p>}
                            </div>
                            <AuditBadge variant="table" record={h} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* File Picker Modals */}
      <FilePickerModal
        isOpen={refPickerState.open}
        onClose={() => setRefPickerState({ open: false, target: 'CREATE', slotIndex: null })}
        module="sku"
        entityRef={
          refPickerState.target === 'WORKFLOW'
            ? detailReq?.request_no || detailReq?.base_sku || 'design-ref'
            : form.base_sku || 'design-ref'
        }
        title={
          refPickerState.slotIndex !== null
            ? `Replace Reference Image #${refPickerState.slotIndex + 1}`
            : `Pick Reference Image (Max ${MAX_REFERENCE_IMAGES})`
        }
        onSelect={handlePickedReferenceUrl}
      />
      <FilePickerModal
        isOpen={cadFilePickerOpen}
        onClose={() => setCadFilePickerOpen(false)}
        module="production"
        entityRef={detailReq?.request_no || 'cad'}
        title="Pick or Upload CAD File (.3dm, .stl, .obj, .pdf)"
        allowNonImage={true}
        accept=".3dm,.stl,.obj,.pdf"
        allowedExtensions={['3dm', 'stl', 'obj', 'pdf']}
        onSelect={(url, fileObj) => {
          const nextEntry = {
            id: fileObj?.id || null,
            url,
            file_name: fileObj?.original_name || url.split('/').pop() || 'cad-file',
            file_ext: fileObj?.file_ext || 'cad',
            size_bytes: fileObj?.size_bytes || 0,
          };
          setDraftCadFiles((p) => [...p, nextEntry]);
        }}
      />
      <FilePickerModal
        isOpen={renderPickerOpen}
        onClose={() => setRenderPickerOpen(false)}
        module="production"
        entityRef={detailReq?.request_no || 'renders'}
        title="Pick or Upload Render Image"
        onSelect={(url) => setDraftRenders((p) => Array.from(new Set([...p, url])))}
      />
      {npdStoneModal.open && detailReq && (
        <StoneJobCardModal
          isOpen={npdStoneModal.open}
          onClose={() => setNpdStoneModal((p) => ({ ...p, open: false }))}
          mode={npdStoneModal.mode}
          materialType="STONE"
          stoneItems={stoneItems}
          defaultTargetType="NPD"
          lockedTargetType="NPD"
          preselectedDesignRequest={detailReq}
          onSuccess={() => {
            openDetailDrawer(detailReq.id, { manual: true });
            loadPipelineData({ manual: true });
            onRefreshParent?.();
          }}
        />
      )}
    </div>
  );
};
