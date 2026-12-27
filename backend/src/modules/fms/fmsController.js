import { query, getClient } from '../../database/db.js';
import { emitFmsDomainEvent, findMatchingApprovalRules } from './fmsAutomationService.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';

let schemaInitialized = false;

const ensureFmsSchema = async () => {
  if (schemaInitialized) return;

  await query(`
    CREATE TABLE IF NOT EXISTS fms_flows (
      id VARCHAR(64) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      name VARCHAR(255) NOT NULL,
      category VARCHAR(100) DEFAULT 'Custom',
      description TEXT,
      is_active BOOLEAN DEFAULT TRUE,
      created_by VARCHAR(36),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS fms_steps (
      id VARCHAR(64) PRIMARY KEY,
      flow_id VARCHAR(64) NOT NULL REFERENCES fms_flows(id) ON DELETE CASCADE,
      step_order INTEGER NOT NULL,
      title VARCHAR(255) NOT NULL,
      description TEXT,
      owner_name VARCHAR(255),
      owner_role VARCHAR(100) DEFAULT 'STAFF',
      sla_hours INTEGER DEFAULT 24,
      step_type VARCHAR(50) DEFAULT 'STANDARD',
      branches JSONB NOT NULL DEFAULT '[]',
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS fms_runs (
      id VARCHAR(64) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
      flow_id VARCHAR(64) NOT NULL REFERENCES fms_flows(id) ON DELETE CASCADE,
      record_ref VARCHAR(150) NOT NULL,
      record_title VARCHAR(255) NOT NULL,
      client_or_party VARCHAR(255),
      current_step_id VARCHAR(64),
      status VARCHAR(50) NOT NULL DEFAULT 'IN_PROGRESS',
      started_by VARCHAR(36),
      started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      completed_at TIMESTAMP WITH TIME ZONE,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS fms_run_logs (
      id VARCHAR(64) PRIMARY KEY,
      run_id VARCHAR(64) NOT NULL REFERENCES fms_runs(id) ON DELETE CASCADE,
      from_step_id VARCHAR(64),
      from_step_title VARCHAR(255),
      to_step_id VARCHAR(64),
      to_step_title VARCHAR(255),
      outcome_label VARCHAR(150) NOT NULL,
      outcome_type VARCHAR(50) DEFAULT 'PROCEED',
      notes TEXT,
      defects_count INTEGER DEFAULT 0,
      performed_by_name VARCHAR(255),
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_fms_flows_shop_id ON fms_flows(shop_id);
    CREATE INDEX IF NOT EXISTS idx_fms_steps_flow_id ON fms_steps(flow_id);
    CREATE INDEX IF NOT EXISTS idx_fms_runs_shop_id ON fms_runs(shop_id);
    CREATE INDEX IF NOT EXISTS idx_fms_runs_flow_id ON fms_runs(flow_id);
    CREATE INDEX IF NOT EXISTS idx_fms_run_logs_run_id ON fms_run_logs(run_id);
  `);

  await ensureAuditColumnsForTables(['fms_flows', 'fms_steps', 'fms_runs', 'fms_run_logs']);
  schemaInitialized = true;
};

const buildQcStarterSteps = (prefix) => {
  const s1 = `${prefix}-s1`;
  const s2 = `${prefix}-s2`;
  const s3 = `${prefix}-s3`;
  const s4 = `${prefix}-s4`;
  const s5 = `${prefix}-s5`;

  return [
    {
      id: s1,
      step_order: 1,
      title: 'Intake / Import',
      description: 'Log incoming jewellery piece, bullion batch, or loose stone with SKU & certificate details.',
      owner_name: 'Intake Desk',
      owner_role: 'STAFF',
      sla_hours: 4,
      step_type: 'INTAKE',
      branches: [
        {
          id: `${s1}-b1`,
          label: 'Intake Verified',
          condition: 'Weight & item count match voucher',
          target_step_id: s2,
          outcome_type: 'PROCEED',
        },
      ],
    },
    {
      id: s2,
      step_order: 2,
      title: 'Job / Assignment',
      description: 'Assign inspector or gemologist and schedule laboratory / hallmark testing bench.',
      owner_name: 'Operations Lead',
      owner_role: 'SENIOR_HR',
      sla_hours: 8,
      step_type: 'ASSIGNMENT',
      branches: [
        {
          id: `${s2}-b1`,
          label: 'Assigned for Inspection',
          condition: 'Bench & inspector allocated',
          target_step_id: s3,
          outcome_type: 'PROCEED',
        },
      ],
    },
    {
      id: s3,
      step_order: 3,
      title: 'Checkpoints / Tests / Defects',
      description: 'Verify purity (karatometer), stone prongs, finish polish, HUID laser stamp, and defect checks.',
      owner_name: 'QC Inspector',
      owner_role: 'STAFF',
      sla_hours: 24,
      step_type: 'CHECKPOINT',
      branches: [
        {
          id: `${s3}-b1`,
          label: 'Pass — Zero Defects',
          condition: 'All purity and craftsmanship checkpoints passed',
          target_step_id: s4,
          outcome_type: 'PROCEED',
        },
        {
          id: `${s3}-b2`,
          label: 'Fail — Return for Correction',
          condition: 'Setting, polish, or weight defect found; reassign rework',
          target_step_id: s2,
          outcome_type: 'REWORK',
        },
        {
          id: `${s3}-b3`,
          label: 'Hold — Escalate Major Issue',
          condition: 'Purity or certificate mismatch requires supervisor review',
          target_step_id: s4,
          outcome_type: 'HOLD',
        },
      ],
    },
    {
      id: s4,
      step_order: 4,
      title: 'Review / Approval',
      description: 'Supervisor review of test readings, defect notes, and final hallmark authorization.',
      owner_name: 'Store Supervisor',
      owner_role: 'ADMIN',
      sla_hours: 12,
      step_type: 'APPROVAL',
      branches: [
        {
          id: `${s4}-b1`,
          label: 'Approve for Dispatch',
          condition: 'Supervisor sign-off granted',
          target_step_id: s5,
          outcome_type: 'PROCEED',
        },
        {
          id: `${s4}-b2`,
          label: 'Reject — Return to Testing',
          condition: 'Additional verification required',
          target_step_id: s3,
          outcome_type: 'REWORK',
        },
      ],
    },
    {
      id: s5,
      step_order: 5,
      title: 'Report / Dispatch',
      description: 'Issue final QC clearance certificate, seal insured package, and release to vault or customer.',
      owner_name: 'Dispatch Desk',
      owner_role: 'STAFF',
      sla_hours: 6,
      step_type: 'DISPATCH',
      branches: [
        {
          id: `${s5}-b1`,
          label: 'Report Issued & Dispatched',
          condition: 'Workflow completed',
          target_step_id: '__COMPLETE__',
          outcome_type: 'COMPLETE',
        },
      ],
    },
  ];
};

const ensureStarterFlowForShop = async (shopId) => {
  await ensureFmsSchema();

  const countRes = await query(`SELECT COUNT(*) as count FROM fms_flows WHERE shop_id = $1`, [shopId]);
  if (parseInt(countRes.rows[0].count, 10) > 0) return;

  const flowId = `flow-qc-${shopId.slice(-8)}-${Date.now().toString(36)}`;
  const steps = buildQcStarterSteps(flowId);

  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO fms_flows (id, shop_id, name, category, description, is_active)
       VALUES ($1, $2, $3, $4, $5, TRUE)`,
      [
        flowId,
        shopId,
        'QC Inspection Workflow',
        'QC Inspection',
        'Standard jewellery & gemstone quality inspection flow with pass, rework correction, and hold escalation branches.',
      ]
    );

    for (const st of steps) {
      await client.query(
        `INSERT INTO fms_steps (id, flow_id, step_order, title, description, owner_name, owner_role, sla_hours, step_type, branches)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          st.id,
          flowId,
          st.step_order,
          st.title,
          st.description,
          st.owner_name,
          st.owner_role,
          st.sla_hours,
          st.step_type,
          JSON.stringify(st.branches),
        ]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[FMS Starter Seed Error]:', err);
  } finally {
    client.release();
  }
};

const fetchFlowWithSteps = async (flowId, shopId) => {
  const flowRes = await query(
    `SELECT * FROM fms_flows WHERE id = $1 AND shop_id = $2`,
    [flowId, shopId]
  );
  if (flowRes.rowCount === 0) return null;

  const stepsRes = await query(
    `SELECT * FROM fms_steps WHERE flow_id = $1 ORDER BY step_order ASC`,
    [flowId]
  );

  return {
    ...flowRes.rows[0],
    steps: stepsRes.rows,
  };
};

export const getFlows = async (req, res) => {
  try {
    const shopId = req.shopId;
    await ensureStarterFlowForShop(shopId);

    const flowsRes = await query(
      `SELECT f.*,
        COUNT(DISTINCT CASE WHEN r.status != 'COMPLETED' THEN r.id END) as active_runs_count,
        COUNT(DISTINCT CASE WHEN r.status = 'COMPLETED' THEN r.id END) as completed_runs_count
       FROM fms_flows f
       LEFT JOIN fms_runs r ON r.flow_id = f.id
       WHERE f.shop_id = $1
       GROUP BY f.id
       ORDER BY f.created_at DESC`,
      [shopId]
    );

    const stepsRes = await query(
      `SELECT s.*
       FROM fms_steps s
       INNER JOIN fms_flows f ON f.id = s.flow_id
       WHERE f.shop_id = $1
       ORDER BY s.step_order ASC`,
      [shopId]
    );

    const stepsByFlow = {};
    for (const s of stepsRes.rows) {
      if (!stepsByFlow[s.flow_id]) stepsByFlow[s.flow_id] = [];
      stepsByFlow[s.flow_id].push(s);
    }

    const flows = flowsRes.rows.map((f) => ({
      ...f,
      active_runs_count: parseInt(f.active_runs_count || 0, 10),
      completed_runs_count: parseInt(f.completed_runs_count || 0, 10),
      steps: stepsByFlow[f.id] || [],
    }));

    res.json({ success: true, flows });
  } catch (err) {
    console.error('[FMS getFlows Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load workflows', error: err.message });
  }
};

export const createFlow = async (req, res) => {
  const client = await getClient();
  try {
    await ensureFmsSchema();
    const shopId = req.shopId;
    const { name, category = 'Custom', description = '', template, steps = [] } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Flow name is required.' });
    }

    const flowId = `flow-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    let resolvedSteps = [];
    if (template === 'qc_inspection') {
      resolvedSteps = buildQcStarterSteps(flowId);
    } else if (Array.isArray(steps) && steps.length > 0) {
      // Assign stable step IDs and remap temp branch targets if needed
      const idMap = {};
      resolvedSteps = steps.map((st, idx) => {
        const assignedId = st.id && !String(st.id).startsWith('temp-') ? st.id : `${flowId}-s${idx + 1}-${Date.now().toString(36)}`;
        if (st.id) idMap[st.id] = assignedId;
        return {
          ...st,
          id: assignedId,
          step_order: idx + 1,
        };
      });

      resolvedSteps = resolvedSteps.map((st, idx) => {
        const nextDefault = resolvedSteps[idx + 1]?.id || '__COMPLETE__';
        const branches = Array.isArray(st.branches)
          ? st.branches.map((br, bIdx) => ({
              id: br.id || `${st.id}-b${bIdx + 1}`,
              label: br.label || 'Proceed',
              condition: br.condition || '',
              target_step_id:
                br.target_step_id === '__COMPLETE__'
                  ? '__COMPLETE__'
                  : idMap[br.target_step_id] || br.target_step_id || nextDefault,
              outcome_type: br.outcome_type || 'PROCEED',
            }))
          : [];
        return { ...st, branches };
      });
    } else {
      const s1 = `${flowId}-s1`;
      const s2 = `${flowId}-s2`;
      resolvedSteps = [
        {
          id: s1,
          step_order: 1,
          title: 'Intake / Request',
          description: 'Initial intake and record verification',
          owner_name: '',
          owner_role: 'STAFF',
          sla_hours: 12,
          step_type: 'INTAKE',
          branches: [
            { id: `${s1}-b1`, label: 'Proceed', condition: '', target_step_id: s2, outcome_type: 'PROCEED' },
          ],
        },
        {
          id: s2,
          step_order: 2,
          title: 'Final Review & Close',
          description: 'Review details and complete process',
          owner_name: '',
          owner_role: 'ADMIN',
          sla_hours: 24,
          step_type: 'DISPATCH',
          branches: [
            { id: `${s2}-b1`, label: 'Complete Flow', condition: '', target_step_id: '__COMPLETE__', outcome_type: 'COMPLETE' },
          ],
        },
      ];
    }

    const actor = getAuditActor(req);
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO fms_flows (id, shop_id, name, category, description, is_active, created_by, created_by_id, created_by_name)
       VALUES ($1, $2, $3, $4, $5, TRUE, $6, $7, $8)`,
      [flowId, shopId, String(name).trim(), category, description, actor.id || null, actor.id, actor.name]
    );

    for (const st of resolvedSteps) {
      await client.query(
        `INSERT INTO fms_steps (id, flow_id, step_order, title, description, owner_name, owner_role, sla_hours, step_type, branches)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          st.id,
          flowId,
          st.step_order,
          st.title || `Step ${st.step_order}`,
          st.description || '',
          st.owner_name || '',
          st.owner_role || 'STAFF',
          parseInt(st.sla_hours || 24, 10),
          st.step_type || 'STANDARD',
          JSON.stringify(st.branches || []),
        ]
      );
    }

    await client.query('COMMIT');

    const createdFlow = await fetchFlowWithSteps(flowId, shopId);
    res.status(201).json({
      success: true,
      message: `Flow '${createdFlow.name}' created.`,
      flow: createdFlow,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[FMS createFlow Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to create workflow', error: err.message });
  } finally {
    client.release();
  }
};

export const updateFlow = async (req, res) => {
  const client = await getClient();
  try {
    await ensureFmsSchema();
    const shopId = req.shopId;
    const { id } = req.params;
    const { name, category, description, is_active, steps } = req.body;

    const existing = await query(`SELECT * FROM fms_flows WHERE id = $1 AND shop_id = $2`, [id, shopId]);
    if (existing.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Workflow not found.' });
    }

    const actor = getAuditActor(req);
    await client.query('BEGIN');

    await client.query(
      `UPDATE fms_flows
       SET name = COALESCE($1, name),
           category = COALESCE($2, category),
           description = COALESCE($3, description),
           is_active = COALESCE($4, is_active),
           updated_by_id = $7,
           updated_by_name = $8,
           updated_at = NOW()
       WHERE id = $5 AND shop_id = $6`,
      [name ? String(name).trim() : null, category, description, is_active, id, shopId, actor.id, actor.name]
    );

    if (Array.isArray(steps)) {
      const idMap = {};
      const preparedSteps = steps.map((st, idx) => {
        const assignedId =
          st.id && !String(st.id).startsWith('temp-')
            ? st.id
            : `${id}-s${idx + 1}-${Date.now().toString(36)}`;
        if (st.id) idMap[st.id] = assignedId;
        return {
          ...st,
          id: assignedId,
          step_order: idx + 1,
        };
      });

      await client.query(`DELETE FROM fms_steps WHERE flow_id = $1`, [id]);

      for (let idx = 0; idx < preparedSteps.length; idx++) {
        const st = preparedSteps[idx];
        const nextDefault = preparedSteps[idx + 1]?.id || '__COMPLETE__';
        const branches = Array.isArray(st.branches)
          ? st.branches.map((br, bIdx) => ({
              id: br.id || `${st.id}-b${bIdx + 1}`,
              label: br.label || 'Proceed',
              condition: br.condition || '',
              target_step_id:
                br.target_step_id === '__COMPLETE__'
                  ? '__COMPLETE__'
                  : idMap[br.target_step_id] || br.target_step_id || nextDefault,
              outcome_type: br.outcome_type || 'PROCEED',
            }))
          : [];

        await client.query(
          `INSERT INTO fms_steps (id, flow_id, step_order, title, description, owner_name, owner_role, sla_hours, step_type, branches)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            st.id,
            id,
            st.step_order,
            st.title || `Step ${st.step_order}`,
            st.description || '',
            st.owner_name || '',
            st.owner_role || 'STAFF',
            parseInt(st.sla_hours || 24, 10),
            st.step_type || 'STANDARD',
            JSON.stringify(branches),
          ]
        );
      }
    }

    await client.query('COMMIT');

    const updatedFlow = await fetchFlowWithSteps(id, shopId);
    res.json({
      success: true,
      message: 'Workflow saved.',
      flow: updatedFlow,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[FMS updateFlow Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update workflow', error: err.message });
  } finally {
    client.release();
  }
};

export const deleteFlow = async (req, res) => {
  try {
    await ensureFmsSchema();
    const shopId = req.shopId;
    const { id } = req.params;

    const result = await query(
      `DELETE FROM fms_flows WHERE id = $1 AND shop_id = $2 RETURNING id, name`,
      [id, shopId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Workflow not found.' });
    }

    res.json({ success: true, message: `Deleted workflow '${result.rows[0].name}'.` });
  } catch (err) {
    console.error('[FMS deleteFlow Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to delete workflow', error: err.message });
  }
};

export const getRuns = async (req, res) => {
  try {
    const shopId = req.shopId;
    await ensureStarterFlowForShop(shopId);

    const runsRes = await query(
      `SELECT r.*,
        f.name as flow_name,
        f.category as flow_category,
        cs.title as current_step_title,
        cs.owner_role as current_step_role,
        cs.owner_name as current_step_owner,
        cs.sla_hours as current_step_sla,
        cs.step_order as current_step_order,
        (SELECT COUNT(*) FROM fms_steps fs WHERE fs.flow_id = r.flow_id) as total_steps,
        (SELECT COUNT(*) FROM fms_run_logs l WHERE l.run_id = r.id) as log_count
       FROM fms_runs r
       INNER JOIN fms_flows f ON f.id = r.flow_id
       LEFT JOIN fms_steps cs ON cs.id = r.current_step_id
       WHERE r.shop_id = $1
       ORDER BY r.updated_at DESC`,
      [shopId]
    );

    res.json({ success: true, runs: runsRes.rows });
  } catch (err) {
    console.error('[FMS getRuns Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load flow runs', error: err.message });
  }
};

export const getRunDetail = async (req, res) => {
  try {
    const shopId = req.shopId;
    const { runId } = req.params;
    await ensureFmsSchema();

    const runRes = await query(
      `SELECT r.*, f.name as flow_name, f.category as flow_category, f.description as flow_description
       FROM fms_runs r
       INNER JOIN fms_flows f ON f.id = r.flow_id
       WHERE r.id = $1 AND r.shop_id = $2`,
      [runId, shopId]
    );

    if (runRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Flow run not found.' });
    }

    const run = runRes.rows[0];
    const stepsRes = await query(
      `SELECT * FROM fms_steps WHERE flow_id = $1 ORDER BY step_order ASC`,
      [run.flow_id]
    );
    const logsRes = await query(
      `SELECT * FROM fms_run_logs WHERE run_id = $1 ORDER BY created_at ASC`,
      [run.id]
    );

    res.json({
      success: true,
      run,
      steps: stepsRes.rows,
      logs: logsRes.rows,
    });
  } catch (err) {
    console.error('[FMS getRunDetail Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to load flow run details', error: err.message });
  }
};

export const startRun = async (req, res) => {
  const client = await getClient();
  try {
    await ensureFmsSchema();
    const shopId = req.shopId;
    const { flow_id, record_ref, record_title, client_or_party = '', initial_notes = '' } = req.body;

    if (!flow_id || !record_ref || !record_title) {
      return res.status(400).json({
        success: false,
        message: 'Workflow, Record/Job Reference, and Title are required.',
      });
    }

    const flow = await fetchFlowWithSteps(flow_id, shopId);
    if (!flow) {
      return res.status(404).json({ success: false, message: 'Selected workflow not found.' });
    }
    if (!flow.steps || flow.steps.length === 0) {
      return res.status(400).json({ success: false, message: 'Cannot start a workflow that has no steps.' });
    }

    const firstStep = flow.steps[0];
    const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const actor = getAuditActor(req);
    const performer = actor.name || req.user?.user_id || 'Staff';

    await client.query('BEGIN');

    await client.query(
      `INSERT INTO fms_runs (id, shop_id, flow_id, record_ref, record_title, client_or_party, current_step_id, status, started_by, created_by_id, created_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'IN_PROGRESS', $8, $9, $10)`,
      [
        runId,
        shopId,
        flow.id,
        String(record_ref).trim(),
        String(record_title).trim(),
        client_or_party ? String(client_or_party).trim() : '',
        firstStep.id,
        actor.id || null,
        actor.id,
        actor.name,
      ]
    );

    await client.query(
      `INSERT INTO fms_run_logs (id, run_id, from_step_id, from_step_title, to_step_id, to_step_title, outcome_label, outcome_type, notes, performed_by_name, created_by_id, created_by_name)
       VALUES ($1, $2, NULL, 'Start', $3, $4, 'Run Started', 'PROCEED', $5, $6, $7, $8)`,
      [
        `log-${Date.now()}`,
        runId,
        firstStep.id,
        firstStep.title,
        initial_notes || `Entered stage: ${firstStep.title}`,
        performer,
        actor.id,
        actor.name,
      ]
    );

    await client.query('COMMIT');

    res.status(201).json({
      success: true,
      message: `Started flow run for ${record_ref}.`,
      run_id: runId,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[FMS startRun Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to start flow run', error: err.message });
  } finally {
    client.release();
  }
};

export const advanceRun = async (req, res) => {
  const client = await getClient();
  try {
    await ensureFmsSchema();
    const shopId = req.shopId;
    const { runId } = req.params;
    const { branch_id, notes = '', defects_count = 0 } = req.body;

    const runRes = await query(
      `SELECT * FROM fms_runs WHERE id = $1 AND shop_id = $2`,
      [runId, shopId]
    );
    if (runRes.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Flow run not found.' });
    }

    const run = runRes.rows[0];
    if (run.status === 'COMPLETED' || !run.current_step_id) {
      return res.status(400).json({ success: false, message: 'This flow run is already completed.' });
    }

    const stepsRes = await query(
      `SELECT * FROM fms_steps WHERE flow_id = $1 ORDER BY step_order ASC`,
      [run.flow_id]
    );
    const steps = stepsRes.rows;
    const currentIndex = steps.findIndex((s) => s.id === run.current_step_id);
    const currentStep = steps[currentIndex];

    if (!currentStep) {
      return res.status(400).json({ success: false, message: 'Current step no longer exists in workflow.' });
    }

    const branches = Array.isArray(currentStep.branches) ? currentStep.branches : [];
    let chosenBranch = branches.find((b) => b.id === branch_id);

    if (!chosenBranch) {
      if (branches.length > 0 && !branch_id) {
        chosenBranch = branches[0];
      } else {
        const sequentialNext = steps[currentIndex + 1];
        chosenBranch = {
          id: 'default-next',
          label: sequentialNext ? 'Complete Step' : 'Complete Flow',
          target_step_id: sequentialNext ? sequentialNext.id : '__COMPLETE__',
          outcome_type: sequentialNext ? 'PROCEED' : 'COMPLETE',
        };
      }
    }

    const targetStepId = chosenBranch.target_step_id || '__COMPLETE__';
    const isCompleting = targetStepId === '__COMPLETE__' || chosenBranch.outcome_type === 'COMPLETE';
    const nextStep = isCompleting ? null : steps.find((s) => s.id === targetStepId);

    if (!isCompleting && !nextStep) {
      return res.status(400).json({
        success: false,
        message: 'Target branch step was not found in this workflow.',
      });
    }

    let nextStatus = 'IN_PROGRESS';
    if (isCompleting) {
      nextStatus = 'COMPLETED';
    } else if (chosenBranch.outcome_type === 'REWORK') {
      nextStatus = 'REWORK';
    } else if (chosenBranch.outcome_type === 'HOLD') {
      nextStatus = 'ON_HOLD';
    }

    const advActor = getAuditActor(req);
    const performer = advActor.name || req.user?.user_id || req.user?.userId || 'Staff';

    const gatePayload = {
      event_type: 'PROCESS_STAGE_COMPLETED',
      module_key: 'fms',
      entity_type: 'FMS_RUN',
      entity_id: run.id,
      entity_ref: run.record_ref,
      category: currentStep.step_type || 'FMS',
      title: `Stage Completed: ${run.record_ref} (${currentStep.title})`,
      summary: `Step '${currentStep.title}' -> '${isCompleting ? 'Completed' : nextStep.title}' (${chosenBranch.label})`,
      deep_link: `/fms?tab=runs&run=${encodeURIComponent(run.id)}`,
      pending_action_payload: {
        from_step_id: currentStep.id,
        from_step_title: currentStep.title,
        next_step_id: isCompleting ? null : nextStep.id,
        to_step_title: isCompleting ? 'Completed' : nextStep.title,
        next_status: nextStatus,
        outcome_label: chosenBranch.label,
        outcome_type: chosenBranch.outcome_type || 'PROCEED',
        defects_count: parseInt(defects_count || 0, 10),
      },
    };

    const approvalRules = await findMatchingApprovalRules({ shopId, payload: gatePayload });
    if (approvalRules.length > 0) {
      await client.query('BEGIN');
      await client.query(
        `UPDATE fms_runs SET status = 'PENDING_APPROVAL', updated_by_id = $2, updated_by_name = $3, updated_at = NOW() WHERE id = $1`,
        [run.id, advActor.id, advActor.name]
      );
      await client.query('COMMIT');

      const evResult = await emitFmsDomainEvent({
        shopId,
        eventKey: `fms-run-gate-${run.id}-${currentStep.id}-${Date.now()}`,
        eventType: 'PROCESS_STAGE_COMPLETED',
        payload: gatePayload,
        actor: req.user,
      }).catch(() => ({}));

      return res.json({
        success: true,
        approval_required: true,
        message: `Confirmation required: stage transition for '${run.record_ref}' paused awaiting approval.`,
        status: 'PENDING_APPROVAL',
        gates_created: evResult?.gatesCreated || 1,
      });
    }

    await client.query('BEGIN');

    await client.query(
      `UPDATE fms_runs
       SET current_step_id = $1,
           status = $2,
           completed_at = CASE WHEN $2 = 'COMPLETED' THEN NOW() ELSE NULL END,
           updated_by_id = $4,
           updated_by_name = $5,
           updated_at = NOW()
       WHERE id = $3`,
      [isCompleting ? null : nextStep.id, nextStatus, run.id, advActor.id, advActor.name]
    );

    await client.query(
      `INSERT INTO fms_run_logs (
        id, run_id, from_step_id, from_step_title, to_step_id, to_step_title,
        outcome_label, outcome_type, notes, defects_count, performed_by_name, created_by_id, created_by_name
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        `log-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        run.id,
        currentStep.id,
        currentStep.title,
        isCompleting ? null : nextStep.id,
        isCompleting ? 'Completed' : nextStep.title,
        chosenBranch.label,
        chosenBranch.outcome_type || 'PROCEED',
        notes,
        parseInt(defects_count || 0, 10),
        performer,
        advActor.id,
        advActor.name,
      ]
    );

    await client.query('COMMIT');

    await emitFmsDomainEvent({
      shopId,
      eventKey: `fms-run-${run.id}-${currentStep.id}-${nextStatus}`,
      eventType: 'PROCESS_STAGE_COMPLETED',
      payload: gatePayload,
      actor: req.user,
    }).catch(() => {});

    res.json({
      success: true,
      message: isCompleting
        ? `Flow run '${run.record_ref}' completed.`
        : `Moved '${run.record_ref}' to '${nextStep.title}' (${chosenBranch.label}).`,
      status: nextStatus,
      next_step_id: isCompleting ? null : nextStep.id,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[FMS advanceRun Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to advance workflow run', error: err.message });
  } finally {
    client.release();
  }
};
