import { getClient, query } from '../../database/db.js';
import { ensureClientForOfflineSale, ensureStorefrontCustomerTables } from '../storefront/storefrontCustomerController.js';
import { applyAccountingClientMask, CREDIT_PAYMENT_METHODS, resolveHsnCode } from '../../utils/accountingCalculations.js';
import { isClientPiiAuthorized } from '../../utils/clientMasking.js';
import { emitFmsDomainEvent } from '../fms/fmsAutomationService.js';
import { ensureAuditColumnsForTables, getAuditActor } from '../../utils/auditTrail.js';

let txnAccountingColsEnsured = false;

const ensureTxnAccountingCols = async () => {
  if (txnAccountingColsEnsured) return;
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS gst_percent NUMERIC(5,2) DEFAULT 0`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS client_id INTEGER`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(14,2) DEFAULT NULL`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS hsn_code VARCHAR(20)`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS supply_type VARCHAR(20) DEFAULT 'INTRA'`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS party_gstin VARCHAR(30)`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS origin_type VARCHAR(30)`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS origin_ref VARCHAR(120)`);
  await query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS origin_job_no VARCHAR(40)`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS hsn_code VARCHAR(20)`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS origin_type VARCHAR(30) DEFAULT 'OPENING'`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS origin_ref VARCHAR(120)`);
  await query(`ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS origin_job_no VARCHAR(40)`);
  await ensureAuditColumnsForTables(['stock_transactions', 'inventory_items']);
  txnAccountingColsEnsured = true;
};

const toTypeKey = (category) => String(category || '').toLowerCase().replace(/[^a-z0-9]+/g, '_');

const hasCategoryPermission = (user, category, action = 'stock') => {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.hr_level === 'DIRECTOR') return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  const hasAnyTypePerm = perms.some((p) => String(p).startsWith('inventory:type:'));
  if (!hasAnyTypePerm) return true;
  return perms.includes(`inventory:type:${toTypeKey(category)}:${action}`);
};

export const getTransactions = async (req, res) => {
  try {
    await ensureStorefrontCustomerTables();
    await ensureTxnAccountingCols();
    const shopId = req.shopId;
    const { type, item_id, limit = 50 } = req.query;
    const canSeeClientNames = isClientPiiAuthorized(req.user);

    let sql = `
      SELECT t.*, 
        i.name as item_name, 
        i.sku as item_sku, 
        i.category as item_category,
        i.hsn_code as item_hsn_code,
        sc.client_code as client_code,
        u.full_name as performer_name
      FROM stock_transactions t
      JOIN inventory_items i ON i.id = t.item_id
      LEFT JOIN storefront_customers sc ON sc.id = t.client_id AND sc.shop_id = t.shop_id
      LEFT JOIN users u ON u.id = t.performed_by
      WHERE t.shop_id = $1
    `;
    const params = [shopId];
    let idx = 2;

    if (type && ['PURCHASE', 'SALE', 'ADJUSTMENT', 'PRODUCTION_IN'].includes(type)) {
      sql += ` AND t.transaction_type = $${idx}`;
      params.push(type);
      idx++;
    }

    if (item_id) {
      sql += ` AND t.item_id = $${idx}`;
      params.push(item_id);
      idx++;
    }

    sql += ` ORDER BY t.transaction_date DESC LIMIT $${idx}`;
    params.push(parseInt(limit, 10) || 50);

    const result = await query(sql, params);
    const transactions = (result.rows || []).map((row) => {
      if (row.transaction_type === 'SALE') {
        const masked = applyAccountingClientMask({
          partyType: 'CLIENT',
          clientId: row.client_id,
          clientCode: row.client_code,
          partyName: row.party_name,
          partyContact: row.party_contact,
          canSeeClientNames,
        });
        return {
          ...row,
          hsn_code: row.hsn_code || row.item_hsn_code || resolveHsnCode(row.item_category, row.item_name),
          party_name: masked.party_name,
          party_contact: masked.party_contact,
          client_code: masked.client_code,
        };
      }
      return {
        ...row,
        hsn_code: row.hsn_code || row.item_hsn_code || resolveHsnCode(row.item_category, row.item_name),
      };
    });

    res.json({
      success: true,
      count: result.rowCount,
      transactions,
    });
  } catch (err) {
    console.error('[getTransactions Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve transactions', error: err.message });
  }
};

export const recordPurchase = async (req, res) => {
  const client = await getClient();
  try {
    await ensureTxnAccountingCols();
    const shopId = req.shopId;
    const userId = req.user?.userId;
    const {
      item_id,
      quantity,
      unit_price,
      party_name,
      party_contact,
      party_gstin = '',
      invoice_no,
      payment_method = 'Bank Transfer',
      gst_percent = 0,
      supply_type = 'INTRA',
      paid_amount,
      hsn_code = '',
      notes,
    } = req.body;

    const qty = parseFloat(quantity);
    const price = parseFloat(unit_price);

    if (!item_id || isNaN(qty) || qty <= 0 || isNaN(price) || price < 0) {
      return res.status(400).json({
        success: false,
        message: 'Valid item_id, positive quantity, and purchase unit_price are required.',
      });
    }

    await client.query('BEGIN');

    const itemResult = await client.query(
      `SELECT id, sku, name, category, hsn_code, current_stock, minimum_stock, cost_price, gross_weight FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [item_id, shopId]
    );
    if (itemResult.rowCount > 0 && !hasCategoryPermission(req.user, itemResult.rows[0].category, 'stock')) {
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, message: `Access denied for '${itemResult.rows[0].category}' stock.` });
    }

    if (itemResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Inventory item not found.' });
    }

    const currentStock = parseFloat(itemResult.rows[0].current_stock);
    const minStock = parseFloat(itemResult.rows[0].minimum_stock);
    const newStock = currentStock + qty;

    let newStatus = 'IN_STOCK';
    if (newStock <= 0) {
      newStatus = 'OUT_OF_STOCK';
    } else if (newStock <= minStock) {
      newStatus = 'LOW_STOCK';
    }

    const actor = getAuditActor(req);
    await client.query(
      `UPDATE inventory_items
       SET current_stock = $1, status = $2, cost_price = $3,
           origin_type = 'PURCHASE',
           origin_ref = $4,
           updated_by_id = $7,
           updated_by_name = $8,
           updated_at = NOW()
       WHERE id = $5 AND shop_id = $6`,
      [newStock, newStatus, price, invoiceReference, item_id, shopId, actor.id, actor.name]
    );

    const txnResult = await client.query(
      `INSERT INTO stock_transactions (
        id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
        party_name, party_contact, party_gstin, invoice_no, payment_method, gst_percent,
        supply_type, hsn_code, paid_amount, origin_type, origin_ref, notes, performed_by,
        created_by_id, created_by_name
      ) VALUES ($1, $2, $3, 'PURCHASE', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'PURCHASE', $16, $17, $18, $19, $20)
      RETURNING *`,
      [
        txnId,
        shopId,
        item_id,
        qty,
        price,
        totalAmount,
        party_name || 'Vendor / Supplier',
        party_contact || '',
        String(party_gstin || '').trim(),
        invoiceReference,
        payment_method,
        parsedGst,
        String(supply_type || 'INTRA').toUpperCase() === 'INTER' ? 'INTER' : 'INTRA',
        finalHsn,
        resolvedPaid,
        invoiceReference,
        notes || '',
        userId,
        actor.id,
        actor.name,
      ]
    );

    await client.query('COMMIT');

    await emitFmsDomainEvent({
      shopId,
      eventKey: `inv-in-pur-${txnId}`,
      eventType: 'INVENTORY_STOCK_IN',
      payload: {
        module_key: 'inventory',
        entity_type: 'INVENTORY_TXN',
        entity_id: txnId,
        entity_ref: invoiceReference,
        category: itemResult.rows[0].category,
        origin_type: 'PURCHASE',
        value_amount: totalWithGst,
        weight_g: Number(itemResult.rows[0].gross_weight || 0) * qty || qty,
        title: `Stock IN (${itemResult.rows[0].category}): ${itemResult.rows[0].sku || itemResult.rows[0].name}`,
        summary: `Purchase ${invoiceReference} • +${qty} unit(s) • ₹${Math.round(totalWithGst).toLocaleString('en-IN')}`,
        deep_link: `/inventory?tab=${encodeURIComponent(itemResult.rows[0].category)}`,
      },
      actor: req.user,
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: `Purchase entry recorded. Added ${qty} units to stock. New balance: ${newStock}`,
      transaction: txnResult.rows[0],
      new_stock: newStock,
      new_status: newStatus,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[recordPurchase Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to process purchase entry', error: err.message });
  } finally {
    client.release();
  }
};

export const recordSale = async (req, res) => {
  const client = await getClient();
  try {
    const shopId = req.shopId;
    const userId = req.user?.userId;
    const {
      items,
      item_id,
      quantity,
      unit_price,
      party_name,
      party_contact,
      client_id = null,
      invoice_no,
      payment_method = 'CASH',
      gst_percent = 0,
      notes,
    } = req.body;

    const lineItems =
      Array.isArray(items) && items.length > 0
        ? items.map((it) => ({
            item_id: it.item_id,
            qty: parseFloat(it.quantity),
            price: parseFloat(it.unit_price),
          }))
        : [{ item_id, qty: parseFloat(quantity), price: parseFloat(unit_price) }];

    if (
      lineItems.length === 0 ||
      lineItems.some((li) => !li.item_id || isNaN(li.qty) || li.qty <= 0 || isNaN(li.price) || li.price < 0)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Valid item_id, positive quantity, and selling unit_price are required.',
      });
    }

    await ensureStorefrontCustomerTables();
    await ensureTxnAccountingCols();
    const {
      party_gstin = '',
      supply_type = 'INTRA',
      paid_amount,
    } = req.body;
    await client.query('BEGIN');

    const resolvedClientId = await ensureClientForOfflineSale({
      dbQuery: (text, params) => client.query(text, params),
      shopId,
      clientId: client_id,
      partyName: party_name,
      partyContact: party_contact,
    });

    const invoiceReference = invoice_no || `INV-${Date.now().toString().slice(-6)}`;
    const parsedGst = isNaN(parseFloat(gst_percent)) ? 0 : parseFloat(gst_percent);
    const resolvedSupply = String(supply_type || 'INTRA').toUpperCase() === 'INTER' ? 'INTER' : 'INTRA';
    const grossInvoiceTotal = lineItems.reduce((sum, li) => {
      const sub = li.qty * li.price;
      return sum + sub + (sub * parsedGst) / 100;
    }, 0);
    const totalUpfrontPaid =
      paid_amount !== undefined && paid_amount !== null && paid_amount !== ''
        ? Math.max(0, Number(paid_amount))
        : CREDIT_PAYMENT_METHODS.has(String(payment_method || '').toUpperCase().trim())
        ? 0
        : grossInvoiceTotal;
    const createdTxns = [];

    for (let idx = 0; idx < lineItems.length; idx++) {
      const li = lineItems[idx];
      const itemResult = await client.query(
        `SELECT id, name, sku, category, hsn_code, current_stock, minimum_stock FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
        [li.item_id, shopId]
      );
      if (itemResult.rowCount > 0 && !hasCategoryPermission(req.user, itemResult.rows[0].category, 'stock')) {
        await client.query('ROLLBACK');
        return res.status(403).json({ success: false, message: `Access denied for '${itemResult.rows[0].category}' sales.` });
      }

      if (itemResult.rowCount === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Inventory item not found.' });
      }

      const itemRow = itemResult.rows[0];
      const currentStock = parseFloat(itemRow.current_stock);
      const minStock = parseFloat(itemRow.minimum_stock);

      if (currentStock < li.qty) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for ${itemRow.name}! Requested: ${li.qty}, Available: ${currentStock}`,
        });
      }

      const newStock = currentStock - li.qty;
      let newStatus = 'IN_STOCK';
      if (newStock <= 0) {
        newStatus = 'OUT_OF_STOCK';
      } else if (newStock <= minStock) {
        newStatus = 'LOW_STOCK';
      }

      const saleActor = getAuditActor(req);
      await client.query(
        `UPDATE inventory_items 
         SET current_stock = $1, status = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW() 
         WHERE id = $3 AND shop_id = $4`,
        [newStock, newStatus, li.item_id, shopId, saleActor.id, saleActor.name]
      );

      const totalAmount = li.qty * li.price;
      const lineWithGst = totalAmount + (totalAmount * parsedGst) / 100;
      const linePaid =
        grossInvoiceTotal > 0
          ? Math.round(((totalUpfrontPaid * (lineWithGst / grossInvoiceTotal)) + Number.EPSILON) * 100) / 100
          : 0;
      const lineHsn = resolveHsnCode(itemRow.category, itemRow.name, itemRow.hsn_code);
      const txnId = `txn-sale-${Date.now()}-${idx}`;

      const txnResult = await client.query(
        `INSERT INTO stock_transactions (
          id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
          party_name, party_contact, client_id, invoice_no, payment_method, gst_percent,
          supply_type, hsn_code, party_gstin, paid_amount, notes, performed_by,
          created_by_id, created_by_name
        ) VALUES ($1, $2, $3, 'SALE', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
        RETURNING *`,
        [
          txnId,
          shopId,
          li.item_id,
          li.qty,
          li.price,
          totalAmount,
          party_name || 'Walk-in Customer',
          party_contact || '',
          resolvedClientId,
          invoiceReference,
          payment_method,
          parsedGst,
          resolvedSupply,
          lineHsn,
          String(party_gstin || '').trim(),
          linePaid,
          notes || '',
          userId,
          saleActor.id,
          saleActor.name,
        ]
      );
      createdTxns.push({ ...txnResult.rows[0], item_name: itemRow.name, sku: itemRow.sku, category: itemRow.category });
    }

    await client.query('COMMIT');

    const totalSaleWt = createdTxns.reduce((s, t) => s + Number(t.quantity || 0), 0);
    const saleRefParty = resolvedClientId ? `Client #${resolvedClientId}` : 'Walk-in Sale';
    const firstCat = createdTxns[0]?.category || 'Jewellery';
    await emitFmsDomainEvent({
      shopId,
      eventKey: `sale-${createdTxns[0]?.id || invoiceReference}`,
      eventType: 'SALE_RECORDED',
      payload: {
        module_key: 'inventory',
        entity_type: 'SALE_INVOICE',
        entity_id: createdTxns[0]?.id || invoiceReference,
        entity_ref: invoiceReference,
        category: firstCat,
        origin_type: 'SALE',
        value_amount: grossInvoiceTotal,
        weight_g: totalSaleWt,
        title: `Sale Recorded: ${invoiceReference}`,
        summary: `${createdTxns.length} item(s) • ${saleRefParty} • Total ₹${Math.round(grossInvoiceTotal).toLocaleString('en-IN')}`,
        deep_link: '/inventory?tab=SALES',
      },
      actor: req.user,
    }).catch(() => {});

    res.status(201).json({
      success: true,
      message: `Sale recorded successfully!`,
      invoice_no: invoiceReference,
      transactions: createdTxns,
      transaction: createdTxns[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[recordSale Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to record sale transaction', error: err.message });
  } finally {
    client.release();
  }
};

const computeStockStatus = (stock, minStock) => {
  if (stock <= 0) return 'OUT_OF_STOCK';
  if (stock <= minStock) return 'LOW_STOCK';
  return 'IN_STOCK';
};

export const updateSale = async (req, res) => {
  const client = await getClient();
  try {
    const shopId = req.shopId;
    const { id } = req.params;
    const { quantity, unit_price, party_name, party_contact, payment_method, notes } = req.body || {};

    await client.query('BEGIN');

    const txnRes = await client.query(
      `SELECT * FROM stock_transactions WHERE id = $1 AND shop_id = $2 AND transaction_type = 'SALE' FOR UPDATE`,
      [id, shopId]
    );
    if (txnRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Sale transaction not found.' });
    }

    const oldTxn = txnRes.rows[0];
    const newQty = quantity !== undefined ? parseFloat(quantity) : parseFloat(oldTxn.quantity);
    const newPrice = unit_price !== undefined ? parseFloat(unit_price) : parseFloat(oldTxn.unit_price);

    if (isNaN(newQty) || newQty <= 0 || isNaN(newPrice) || newPrice < 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, message: 'Valid positive quantity and unit price are required.' });
    }

    const updActor = getAuditActor(req);
    const delta = parseFloat(oldTxn.quantity) - newQty; // positive -> restore stock; negative -> deduct more
    if (delta !== 0) {
      const itemRes = await client.query(
        `SELECT current_stock, minimum_stock FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
        [oldTxn.item_id, shopId]
      );
      if (itemRes.rowCount > 0) {
        const cur = parseFloat(itemRes.rows[0].current_stock);
        const min = parseFloat(itemRes.rows[0].minimum_stock);
        const nextStock = cur + delta;
        if (nextStock < 0) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            success: false,
            message: `Insufficient stock to increase quantity. Available: ${cur}`,
          });
        }
        await client.query(
          `UPDATE inventory_items SET current_stock = $1, status = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW() WHERE id = $3 AND shop_id = $4`,
          [nextStock, computeStockStatus(nextStock, min), oldTxn.item_id, shopId, updActor.id, updActor.name]
        );
      }
    }

    const newTotal = newQty * newPrice;
    const updated = await client.query(
      `UPDATE stock_transactions
       SET quantity = $1,
           unit_price = $2,
           total_amount = $3,
           party_name = COALESCE($4, party_name),
           party_contact = COALESCE($5, party_contact),
           payment_method = COALESCE($6, payment_method),
           notes = COALESCE($7, notes),
           updated_by_id = $10,
           updated_by_name = $11,
           updated_at = NOW()
       WHERE id = $8 AND shop_id = $9
       RETURNING *`,
      [
        newQty,
        newPrice,
        newTotal,
        party_name !== undefined ? party_name : null,
        party_contact !== undefined ? party_contact : null,
        payment_method !== undefined ? payment_method : null,
        notes !== undefined ? notes : null,
        id,
        shopId,
        updActor.id,
        updActor.name,
      ]
    );

    await client.query('COMMIT');
    res.json({ success: true, message: 'Sale updated successfully.', transaction: updated.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[updateSale Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to update sale', error: err.message });
  } finally {
    client.release();
  }
};

export const returnSale = async (req, res) => {
  const client = await getClient();
  try {
    const shopId = req.shopId;
    const { id } = req.params;
    const { return_quantity, reason = '' } = req.body || {};

    await client.query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS returned_quantity NUMERIC(12,2) DEFAULT 0`);
    await client.query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS return_reason TEXT`);
    await client.query('BEGIN');

    const txnRes = await client.query(
      `SELECT * FROM stock_transactions WHERE id = $1 AND shop_id = $2 AND transaction_type = 'SALE' FOR UPDATE`,
      [id, shopId]
    );
    if (txnRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Sale transaction not found.' });
    }

    const txn = txnRes.rows[0];
    const soldQty = parseFloat(txn.quantity);
    const alreadyReturned = parseFloat(txn.returned_quantity || 0);
    const maxReturnable = soldQty - alreadyReturned;
    const reqReturn = parseFloat(return_quantity);

    if (isNaN(reqReturn) || reqReturn <= 0 || reqReturn > maxReturnable) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: `Return quantity must be between 1 and ${maxReturnable}.`,
      });
    }

    const retActor = getAuditActor(req);
    const itemRes = await client.query(
      `SELECT current_stock, minimum_stock FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [txn.item_id, shopId]
    );
    if (itemRes.rowCount > 0) {
      const cur = parseFloat(itemRes.rows[0].current_stock);
      const min = parseFloat(itemRes.rows[0].minimum_stock);
      const nextStock = cur + reqReturn;
      await client.query(
        `UPDATE inventory_items SET current_stock = $1, status = $2, updated_by_id = $5, updated_by_name = $6, updated_at = NOW() WHERE id = $3 AND shop_id = $4`,
        [nextStock, computeStockStatus(nextStock, min), txn.item_id, shopId, retActor.id, retActor.name]
      );
    }

    const newReturned = alreadyReturned + reqReturn;
    const updated = await client.query(
      `UPDATE stock_transactions
       SET returned_quantity = $1,
           return_reason = $2,
           updated_by_id = $5,
           updated_by_name = $6,
           updated_at = NOW()
       WHERE id = $3 AND shop_id = $4
       RETURNING *`,
      [newReturned, String(reason || '').trim(), id, shopId, retActor.id, retActor.name]
    );

    await client.query('COMMIT');
    res.json({ success: true, message: 'Return processed and stock restored.', transaction: updated.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[returnSale Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to process return', error: err.message });
  } finally {
    client.release();
  }
};

export const deleteSale = async (req, res) => {
  const client = await getClient();
  try {
    const shopId = req.shopId;
    const { id } = req.params;

    await client.query('BEGIN');
    const txnRes = await client.query(
      `SELECT * FROM stock_transactions WHERE id = $1 AND shop_id = $2 AND transaction_type = 'SALE' FOR UPDATE`,
      [id, shopId]
    );
    if (txnRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Sale transaction not found.' });
    }

    const txn = txnRes.rows[0];
    const netSold = Math.max(0, parseFloat(txn.quantity) - parseFloat(txn.returned_quantity || 0));

    if (netSold > 0) {
      const itemRes = await client.query(
        `SELECT current_stock, minimum_stock FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
        [txn.item_id, shopId]
      );
      if (itemRes.rowCount > 0) {
        const cur = parseFloat(itemRes.rows[0].current_stock);
        const min = parseFloat(itemRes.rows[0].minimum_stock);
        const nextStock = cur + netSold;
        await client.query(
          `UPDATE inventory_items SET current_stock = $1, status = $2, updated_at = NOW() WHERE id = $3 AND shop_id = $4`,
          [nextStock, computeStockStatus(nextStock, min), txn.item_id, shopId]
        );
      }
    }

    await client.query(`DELETE FROM stock_transactions WHERE id = $1 AND shop_id = $2`, [id, shopId]);
    await client.query('COMMIT');

    res.json({ success: true, message: 'Sale deleted and stock restored.' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[deleteSale Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to delete sale', error: err.message });
  } finally {
    client.release();
  }
};
