import crypto from 'crypto';
import { getClient, query } from '../../database/db.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';

let toolsTableEnsured = false;

export const ensureToolMovementsTable = async () => {
  if (toolsTableEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS department_tool_movements (
      id VARCHAR(36) PRIMARY KEY,
      shop_id VARCHAR(36) NOT NULL,
      movement_type VARCHAR(30) NOT NULL,
      department VARCHAR(120) NOT NULL,
      employee_id VARCHAR(64) NOT NULL,
      employee_name VARCHAR(255) NOT NULL,
      employee_role VARCHAR(100),
      item_id VARCHAR(36) NOT NULL,
      item_name VARCHAR(255),
      item_sku VARCHAR(120),
      qty NUMERIC(12, 2) NOT NULL,
      notes TEXT,
      created_by VARCHAR(100),
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
  await query(`
    CREATE INDEX IF NOT EXISTS idx_dept_tool_movements_shop
    ON department_tool_movements (shop_id, department, item_id, created_at DESC);
  `);
  await ensureAuditColumnsForTables(['department_tool_movements', 'inventory_items']);
  toolsTableEnsured = true;
};

const computeStockStatus = (stock, minStock) => {
  const s = Number(stock || 0);
  const m = Number(minStock || 1);
  if (s <= 0) return 'OUT_OF_STOCK';
  if (s <= m) return 'LOW_STOCK';
  return 'IN_STOCK';
};

export const getToolEmployees = async (req, res, next) => {
  try {
    const shopId = req.shopId;
    const usersRes = await query(
      `SELECT id, user_id, full_name, role, hr_level, phone
       FROM users
       WHERE shop_id = $1 AND COALESCE(is_active, true) = true
       ORDER BY full_name ASC`,
      [shopId]
    );

    const byKey = new Map();
    for (const u of usersRes.rows) {
      const roleTag =
        u.hr_level === 'DIRECTOR'
          ? 'HOD / Director'
          : u.role === 'ADMIN'
          ? 'Admin / HOD'
          : u.role === 'SENIOR_HR'
          ? 'Senior HR'
          : u.role === 'JUNIOR_HR'
          ? 'Junior HR'
          : u.role || 'Staff';
      byKey.set(String(u.id), {
        id: String(u.id),
        full_name: u.full_name || u.user_id,
        user_id: u.user_id,
        role: u.role,
        hr_level: u.hr_level,
        role_tag: roleTag,
        phone: u.phone || '',
      });
    }

    // Also include any staff from hr_staff if present (without excluding HODs/heads/managers)
    try {
      const hrRes = await query(
        `SELECT id, full_name, designation, department, role, hr_level, phone
         FROM hr_staff
         WHERE shop_id = $1 AND COALESCE(is_active, true) = true
         ORDER BY full_name ASC`,
        [shopId]
      );
      for (const s of hrRes.rows) {
        if (!byKey.has(String(s.id))) {
          byKey.set(String(s.id), {
            id: String(s.id),
            full_name: s.full_name,
            user_id: '',
            role: s.role || 'STAFF',
            hr_level: s.hr_level || '',
            department: s.department || '',
            role_tag: s.designation || s.hr_level || s.role || 'Staff',
            phone: s.phone || '',
          });
        }
      }
    } catch (_hrMissing) {
      // hr_staff table may not exist in all environments
    }

    res.json({
      success: true,
      employees: Array.from(byKey.values()),
    });
  } catch (err) {
    next(err);
  }
};

export const issueToolToDepartment = async (req, res, next) => {
  const client = await getClient();
  try {
    await ensureToolMovementsTable();
    const shopId = req.shopId;
    const {
      department,
      employee_id,
      employee_name,
      employee_role = '',
      item_id,
      qty = 1,
      notes = '',
    } = req.body || {};

    const cleanDept = String(department || '').trim();
    const cleanEmpId = String(employee_id || '').trim();
    const cleanEmpName = String(employee_name || '').trim();
    const numQty = Number(qty || 0);

    if (!cleanDept || !cleanEmpId || !cleanEmpName || !item_id) {
      return res.status(400).json({
        success: false,
        message: 'Department, employee, and tool item are required.',
      });
    }
    if (!Number.isFinite(numQty) || numQty <= 0) {
      return res.status(400).json({ success: false, message: 'Quantity must be greater than zero.' });
    }

    await client.query('BEGIN');
    const itemRes = await client.query(
      `SELECT id, name, sku, current_stock, minimum_stock
       FROM inventory_items
       WHERE id = $1 AND shop_id = $2
       FOR UPDATE`,
      [item_id, shopId]
    );

    if (itemRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Tool item not found for this shop.' });
    }

    const item = itemRes.rows[0];
    const currentStock = Number(item.current_stock || 0);
    if (numQty > currentStock) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Insufficient stock (${currentStock} available, requested ${numQty}).`,
      });
    }

    const actor = getAuditActor(req);
    const nextStock = currentStock - numQty;
    const nextStatus = computeStockStatus(nextStock, item.minimum_stock);
    await client.query(
      `UPDATE inventory_items SET current_stock = $1, status = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW() WHERE id = $3 AND shop_id = $4`,
      [nextStock, nextStatus, item.id, shopId, actor.id, actor.name]
    );

    const movId = crypto.randomUUID();
    const createdBy = actor.name || actor.id || null;
    const movRes = await client.query(
      `INSERT INTO department_tool_movements (
        id, shop_id, movement_type, department, employee_id, employee_name,
        employee_role, item_id, item_name, item_sku, qty, notes, created_by, created_by_id, created_by_name
      ) VALUES ($1,'DEPARTMENT_ISSUE',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      RETURNING *`,
      [
        movId,
        shopId,
        cleanDept,
        cleanEmpId,
        cleanEmpName,
        employee_role,
        item.id,
        item.name,
        item.sku,
        numQty,
        notes,
        createdBy,
        actor.id,
        actor.name,
      ]
    );

    await client.query('COMMIT');
    res.status(201).json({
      success: true,
      movement: movRes.rows[0],
      new_stock: nextStock,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
};

export const returnToolFromDepartment = async (req, res, next) => {
  const client = await getClient();
  try {
    await ensureToolMovementsTable();
    const shopId = req.shopId;
    const {
      department,
      employee_id = '',
      employee_name = '',
      employee_role = '',
      item_id,
      qty = 1,
      notes = '',
    } = req.body || {};

    const cleanDept = String(department || '').trim();
    const numQty = Number(qty || 0);

    if (!cleanDept || !item_id) {
      return res.status(400).json({
        success: false,
        message: 'Department and tool item are required.',
      });
    }
    if (!Number.isFinite(numQty) || numQty <= 0) {
      return res.status(400).json({ success: false, message: 'Return quantity must be greater than zero.' });
    }

    await client.query('BEGIN');

    const balRes = await client.query(
      `SELECT
        COALESCE(SUM(CASE WHEN movement_type = 'DEPARTMENT_ISSUE' THEN qty ELSE 0 END), 0) AS issued_qty,
        COALESCE(SUM(CASE WHEN movement_type = 'DEPARTMENT_RETURN' THEN qty ELSE 0 END), 0) AS returned_qty
       FROM department_tool_movements
       WHERE shop_id = $1 AND department = $2 AND item_id = $3`,
      [shopId, cleanDept, item_id]
    );

    const issued = Number(balRes.rows[0]?.issued_qty || 0);
    const returned = Number(balRes.rows[0]?.returned_qty || 0);
    const remaining = issued - returned;

    if (remaining <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `No open issued balance for this tool in ${cleanDept}.`,
      });
    }
    if (numQty > remaining) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Return qty (${numQty}) exceeds remaining issued balance (${remaining}) for ${cleanDept}.`,
      });
    }

    const itemRes = await client.query(
      `SELECT id, name, sku, current_stock, minimum_stock
       FROM inventory_items
       WHERE id = $1 AND shop_id = $2
       FOR UPDATE`,
      [item_id, shopId]
    );
    if (itemRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Tool item not found for this shop.' });
    }

    const actor = getAuditActor(req);
    const item = itemRes.rows[0];
    const nextStock = Number(item.current_stock || 0) + numQty;
    const nextStatus = computeStockStatus(nextStock, item.minimum_stock);

    await client.query(
      `UPDATE inventory_items SET current_stock = $1, status = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW() WHERE id = $3 AND shop_id = $4`,
      [nextStock, nextStatus, item.id, shopId, actor.id, actor.name]
    );

    const movId = crypto.randomUUID();
    const createdBy = actor.name || actor.id || null;
    const movRes = await client.query(
      `INSERT INTO department_tool_movements (
        id, shop_id, movement_type, department, employee_id, employee_name,
        employee_role, item_id, item_name, item_sku, qty, notes, created_by, created_by_id, created_by_name
      ) VALUES ($1,'DEPARTMENT_RETURN',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      RETURNING *`,
      [
        movId,
        shopId,
        cleanDept,
        String(employee_id || 'dept-return'),
        String(employee_name || cleanDept),
        employee_role,
        item.id,
        item.name,
        item.sku,
        numQty,
        notes,
        createdBy,
        actor.id,
        actor.name,
      ]
    );

    await client.query('COMMIT');
    res.status(201).json({
      success: true,
      movement: movRes.rows[0],
      new_stock: nextStock,
      remaining_balance: remaining - numQty,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
};

export const getToolsRegister = async (req, res, next) => {
  try {
    await ensureToolMovementsTable();
    const shopId = req.shopId;
    const { department, employee_id, q } = req.query;

    const params = [shopId];
    const where = ['shop_id = $1'];

    if (department && department !== 'ALL') {
      params.push(String(department).trim());
      where.push(`department = $${params.length}`);
    }
    if (employee_id) {
      params.push(String(employee_id).trim());
      where.push(`employee_id = $${params.length}`);
    }
    if (q && String(q).trim()) {
      params.push(`%${String(q).trim()}%`);
      where.push(`(item_name ILIKE $${params.length} OR item_sku ILIKE $${params.length} OR employee_name ILIKE $${params.length} OR department ILIKE $${params.length})`);
    }

    const movementsRes = await query(
      `SELECT * FROM department_tool_movements
       WHERE ${where.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT 500`,
      params
    );

    const balancesRes = await query(
      `SELECT
        department,
        item_id,
        MAX(item_name) AS item_name,
        MAX(item_sku) AS item_sku,
        MAX(employee_id) FILTER (WHERE movement_type = 'DEPARTMENT_ISSUE') AS last_employee_id,
        MAX(employee_name) FILTER (WHERE movement_type = 'DEPARTMENT_ISSUE') AS last_employee_name,
        COALESCE(SUM(CASE WHEN movement_type = 'DEPARTMENT_ISSUE' THEN qty ELSE 0 END), 0)::numeric AS issued_qty,
        COALESCE(SUM(CASE WHEN movement_type = 'DEPARTMENT_RETURN' THEN qty ELSE 0 END), 0)::numeric AS returned_qty,
        (
          COALESCE(SUM(CASE WHEN movement_type = 'DEPARTMENT_ISSUE' THEN qty ELSE 0 END), 0) -
          COALESCE(SUM(CASE WHEN movement_type = 'DEPARTMENT_RETURN' THEN qty ELSE 0 END), 0)
        )::numeric AS remaining_balance
       FROM department_tool_movements
       WHERE shop_id = $1
       GROUP BY department, item_id
       ORDER BY department ASC, item_name ASC`,
      [shopId]
    );

    res.json({
      success: true,
      movements: movementsRes.rows,
      balances: balancesRes.rows,
    });
  } catch (err) {
    next(err);
  }
};
