/**
 * Pure domain helpers & validation rules for Dashboard "My Work"
 * (My To-Do, My Delegation, Multi-User subtask expansion, Picture Proof, Remarks & Audit transitions).
 */

export const MY_WORK_STATUSES = ['PENDING_ACCEPTANCE', 'ACCEPTED', 'DONE'];
export const MY_WORK_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
export const MY_WORK_SOURCES = ['SELF', 'DELEGATED', 'SYSTEM'];

export const normalizePriority = (raw) => {
  const clean = String(raw || 'NORMAL').trim().toUpperCase();
  return MY_WORK_PRIORITIES.includes(clean) ? clean : 'NORMAL';
};

export const normalizeProofImages = (raw = []) => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (!item) continue;
    const url = typeof item === 'string' ? item.trim() : String(item.url || item.public_url || '').trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({
      id: typeof item === 'object' && item.id ? String(item.id) : null,
      url,
      file_name:
        typeof item === 'object' && (item.file_name || item.original_name)
          ? String(item.file_name || item.original_name)
          : url.split('/').pop() || 'proof.jpg',
      uploaded_at:
        typeof item === 'object' && item.uploaded_at ? item.uploaded_at : new Date().toISOString(),
    });
  }
  return out;
};

/**
 * Expand single-user or Multi-User selection into unique assignee IDs.
 */
export const expandTaskAssignees = ({
  isMultiUser = false,
  assigneeId = '',
  assigneeIds = [],
  mode = 'TODO',
  actorId = '',
} = {}) => {
  const cleanActor = String(actorId || '').trim();
  const cleanMode = String(mode || 'TODO').trim().toUpperCase();

  if (isMultiUser) {
    const unique = Array.from(
      new Set((Array.isArray(assigneeIds) ? assigneeIds : []).map((v) => String(v || '').trim()).filter(Boolean))
    );
    if (unique.length === 0) {
      return { ok: false, message: 'Select at least one assignee when Multi-User is checked.' };
    }
    return { ok: true, assigneeIds: unique };
  }

  const single = String(assigneeId || '').trim();
  if (cleanMode === 'DELEGATE') {
    if (!single) {
      return { ok: false, message: 'Please select a teammate to delegate this task to.' };
    }
    return { ok: true, assigneeIds: [single] };
  }

  const target = single || cleanActor;
  if (!target) {
    return { ok: false, message: 'Assignee could not be resolved.' };
  }
  return { ok: true, assigneeIds: [target] };
};

export const resolveInitialTaskStatus = ({
  taskSource = 'USER',
  assignedById = '',
  assignedToId = '',
} = {}) => {
  if (String(taskSource || '').trim().toUpperCase() === 'SYSTEM') {
    return 'PENDING_ACCEPTANCE';
  }
  if (String(assignedById || '').trim() !== String(assignedToId || '').trim()) {
    return 'PENDING_ACCEPTANCE';
  }
  return 'ACCEPTED';
};

export const validateTaskTransition = ({
  currentStatus = 'PENDING_ACCEPTANCE',
  action = '',
  assignedToId = '',
  assignedById = '',
  actorId = '',
  isAdmin = false,
  requiresPhoto = false,
  proofImages = [],
  remarks = '',
  targetAssigneeId = '',
} = {}) => {
  const act = String(action || '').trim().toUpperCase();
  const cur = String(currentStatus || 'PENDING_ACCEPTANCE').trim().toUpperCase();
  const actor = String(actorId || '').trim();
  const assignee = String(assignedToId || '').trim();
  const delegator = String(assignedById || '').trim();

  if (act === 'ACCEPT') {
    if (cur === 'DONE') {
      return { ok: false, statusCode: 409, code: 'ALREADY_DONE', message: 'Task is already completed.' };
    }
    if (cur !== 'PENDING_ACCEPTANCE') {
      return { ok: false, statusCode: 409, code: 'ALREADY_ACCEPTED', message: 'Task has already been accepted.' };
    }
    if (!isAdmin && actor !== assignee) {
      return { ok: false, statusCode: 403, code: 'FORBIDDEN_ACCEPT', message: 'Only the assigned user can accept this task.' };
    }
    return { ok: true, nextStatus: 'ACCEPTED' };
  }

  if (act === 'TRANSFER') {
    if (cur === 'DONE') {
      return { ok: false, statusCode: 409, code: 'ALREADY_DONE', message: 'Completed tasks cannot be transferred.' };
    }
    if (!isAdmin && actor !== delegator && actor !== assignee) {
      return {
        ok: false,
        statusCode: 403,
        code: 'FORBIDDEN_TRANSFER',
        message: 'Only the delegator, current assignee, or an Admin can transfer this task.',
      };
    }
    const nextAssignee = String(targetAssigneeId || '').trim();
    if (!nextAssignee) {
      return { ok: false, statusCode: 400, code: 'TARGET_REQUIRED', message: 'Select a new teammate to transfer this task to.' };
    }
    if (nextAssignee === assignee) {
      return { ok: false, statusCode: 400, code: 'SAME_ASSIGNEE', message: 'Task is already assigned to that teammate.' };
    }
    return { ok: true, nextStatus: 'PENDING_ACCEPTANCE' };
  }

  if (act === 'COMPLETE') {
    if (cur === 'DONE') {
      return { ok: false, statusCode: 409, code: 'ALREADY_DONE', message: 'Task is already marked as Done.' };
    }
    if (cur === 'PENDING_ACCEPTANCE') {
      return {
        ok: false,
        statusCode: 400,
        code: 'ACCEPT_REQUIRED',
        message: 'Incoming task must be Accepted before marking it as Done.',
      };
    }
    if (!isAdmin && actor !== assignee) {
      return { ok: false, statusCode: 403, code: 'FORBIDDEN_COMPLETE', message: 'Only the assigned user can complete this task.' };
    }
    const cleanRemarks = String(remarks || '').trim();
    if (!cleanRemarks) {
      return {
        ok: false,
        statusCode: 400,
        code: 'REMARKS_REQUIRED',
        message: 'Completion remarks are required before marking a task as Done.',
      };
    }
    const imgs = normalizeProofImages(proofImages);
    if (Boolean(requiresPhoto) && imgs.length === 0) {
      return {
        ok: false,
        statusCode: 400,
        code: 'PHOTO_PROOF_REQUIRED',
        message: 'Picture proof is required: upload at least one image before marking Done.',
      };
    }
    return { ok: true, nextStatus: 'DONE', remarks: cleanRemarks, proofImages: imgs };
  }

  return { ok: false, statusCode: 400, code: 'UNKNOWN_ACTION', message: 'Unsupported task action.' };
};
