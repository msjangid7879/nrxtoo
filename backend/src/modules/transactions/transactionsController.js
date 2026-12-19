import { getClient, query } from '../../database/db.js';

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
    const shopId = req.shopId;
    const { type, item_id, limit = 50 } = req.query;

    let sql = `
      SELECT t.*, 
        i.name as item_name, 
        i.sku as item_sku, 
        i.category as item_category,
        u.full_name as performer_name
      FROM stock_transactions t
      JOIN inventory_items i ON i.id = t.item_id
      LEFT JOIN users u ON u.id = t.performed_by
      WHERE t.shop_id = $1
    `;
    const params = [shopId];
    let idx = 2;

    if (type && (type === 'PURCHASE' || type === 'SALE' || type === 'ADJUSTMENT')) {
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

    res.json({
      success: true,
      count: result.rowCount,
      transactions: result.rows,
    });
  } catch (err) {
    console.error('[getTransactions Error]:', err);
    res.status(500).json({ success: false, message: 'Failed to retrieve transactions', error: err.message });
  }
};

export const recordPurchase = async (req, res) => {
  const client = await getClient();
  try {
    const shopId = req.shopId;
    const userId = req.user?.userId;
    const {
      item_id,
      quantity,
      unit_price,
      party_name,
      party_contact,
      invoice_no,
      payment_method = 'Bank Transfer',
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
      `SELECT id, category, current_stock, minimum_stock, cost_price FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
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

    await client.query(
      `UPDATE inventory_items 
       SET current_stock = $1, status = $2, cost_price = $3, updated_at = NOW() 
       WHERE id = $4 AND shop_id = $5`,
      [newStock, newStatus, price, item_id, shopId]
    );

    const totalAmount = qty * price;
    const txnId = `txn-pur-${Date.now()}`;
    const invoiceReference = invoice_no || `PUR-${Date.now().toString().slice(-6)}`;

    const txnResult = await client.query(
      `INSERT INTO stock_transactions (
        id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
        party_name, party_contact, invoice_no, payment_method, notes, performed_by
      ) VALUES ($1, $2, $3, 'PURCHASE', $4, $5, $6, $7, $8, $9, $10, $11, $12)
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
        invoiceReference,
        payment_method,
        notes || '',
        userId,
      ]
    );

    await client.query('COMMIT');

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

    await client.query(`ALTER TABLE stock_transactions ADD COLUMN IF NOT EXISTS gst_percent NUMERIC(5,2) DEFAULT 0`);
    await client.query('BEGIN');

    const invoiceReference = invoice_no || `INV-${Date.now().toString().slice(-6)}`;
    const parsedGst = isNaN(parseFloat(gst_percent)) ? 0 : parseFloat(gst_percent);
    const createdTxns = [];

    for (let idx = 0; idx < lineItems.length; idx++) {
      const li = lineItems[idx];
      const itemResult = await client.query(
        `SELECT id, name, sku, category, current_stock, minimum_stock FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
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

      await client.query(
        `UPDATE inventory_items 
         SET current_stock = $1, status = $2, updated_at = NOW() 
         WHERE id = $3 AND shop_id = $4`,
        [newStock, newStatus, li.item_id, shopId]
      );

      const totalAmount = li.qty * li.price;
      const txnId = `txn-sale-${Date.now()}-${idx}`;

      const txnResult = await client.query(
        `INSERT INTO stock_transactions (
          id, shop_id, item_id, transaction_type, quantity, unit_price, total_amount,
          party_name, party_contact, invoice_no, payment_method, gst_percent, notes, performed_by
        ) VALUES ($1, $2, $3, 'SALE', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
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
          invoiceReference,
          payment_method,
          parsedGst,
          notes || '',
          userId,
        ]
      );
      createdTxns.push({ ...txnResult.rows[0], item_name: itemRow.name, sku: itemRow.sku });
    }

    await client.query('COMMIT');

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
          `UPDATE inventory_items SET current_stock = $1, status = $2, updated_at = NOW() WHERE id = $3 AND shop_id = $4`,
          [nextStock, computeStockStatus(nextStock, min), oldTxn.item_id, shopId]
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
           notes = COALESCE($7, notes)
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

    const itemRes = await client.query(
      `SELECT current_stock, minimum_stock FROM inventory_items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
      [txn.item_id, shopId]
    );
    if (itemRes.rowCount > 0) {
      const cur = parseFloat(itemRes.rows[0].current_stock);
      const min = parseFloat(itemRes.rows[0].minimum_stock);
      const nextStock = cur + reqReturn;
      await client.query(
        `UPDATE inventory_items SET current_stock = $1, status = $2, updated_at = NOW() WHERE id = $3 AND shop_id = $4`,
        [nextStock, computeStockStatus(nextStock, min), txn.item_id, shopId]
      );
    }

    const newReturned = alreadyReturned + reqReturn;
    const updated = await client.query(
      `UPDATE stock_transactions
       SET returned_quantity = $1,
           return_reason = $2
       WHERE id = $3 AND shop_id = $4
       RETURNING *`,
      [newReturned, String(reason || '').trim(), id, shopId]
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
