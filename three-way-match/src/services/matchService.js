const PO = require("../models/PO");
const GRN = require("../models/GRN");
const Invoice = require("../models/Invoice");
const MatchResult = require("../models/MatchResult");

/**
 * Performs three-way match for a given PO number.
 * Called whenever any related document is uploaded.
 * Works regardless of upload order.
 */
async function performMatch(poNumber) {
  const po = await PO.findOne({ poNumber });
  const grns = await GRN.find({ poNumber });
  const invoices = await Invoice.find({ poNumber });

  // Always upsert a match result so we can track state
  const result = {
    poNumber,
    poId: po?._id || null,
    grnIds: grns.map((g) => g._id),
    invoiceIds: invoices.map((i) => i._id),
    reasons: [],
    itemDetails: [],
    lastUpdated: new Date(),
  };

  // --- Insufficient documents ---
  if (!po) {
    result.status = "insufficient_documents";
    result.reasons.push("po_not_uploaded");
    return upsertMatchResult(result);
  }

  if (grns.length === 0) {
    result.status = "insufficient_documents";
    result.reasons.push("no_grn_uploaded");
    return upsertMatchResult(result);
  }

  if (invoices.length === 0) {
    result.status = "insufficient_documents";
    result.reasons.push("no_invoice_uploaded");
    return upsertMatchResult(result);
  }

  // --- Build item maps ---
  // PO items keyed by itemCode
  const poItemMap = {};
  for (const item of po.items) {
    poItemMap[item.itemCode] = item;
  }

  // Aggregate GRN received quantities by itemCode across all GRNs
  const grnQtyMap = {};
  for (const grn of grns) {
    for (const item of grn.items) {
      grnQtyMap[item.itemCode] = (grnQtyMap[item.itemCode] || 0) + item.receivedQuantity;
    }
  }

  // Aggregate Invoice quantities by itemCode across all Invoices
  const invoiceQtyMap = {};
  for (const invoice of invoices) {
    for (const item of invoice.items) {
      invoiceQtyMap[item.itemCode] = (invoiceQtyMap[item.itemCode] || 0) + item.quantity;
    }
  }

  // --- Date check: invoice date must not be after PO date ---
  for (const invoice of invoices) {
    if (invoice.invoiceDate && po.poDate) {
      if (new Date(invoice.invoiceDate) > new Date(po.poDate)) {
        if (!result.reasons.includes("invoice_date_after_po_date")) {
          result.reasons.push("invoice_date_after_po_date");
        }
      }
    }
  }

  // --- Item-level matching ---
  const allItemCodes = new Set([
    ...Object.keys(poItemMap),
    ...Object.keys(grnQtyMap),
    ...Object.keys(invoiceQtyMap),
  ]);

  let hasAnyMismatch = false;
  let allMatched = true;

  for (const itemCode of allItemCodes) {
    const poItem = poItemMap[itemCode];
    const poQty = poItem?.quantity ?? null;
    const grnQty = grnQtyMap[itemCode] ?? null;
    const invoiceQty = invoiceQtyMap[itemCode] ?? null;

    const itemResult = {
      itemCode,
      description: poItem?.description || getDescriptionFromGrnOrInvoice(itemCode, grns, invoices),
      poQuantity: poQty,
      totalGrnQuantity: grnQty,
      totalInvoiceQuantity: invoiceQty,
      reasons: [],
    };

    // Item present in GRN/Invoice but not in PO
    if (!poItem && (grnQty !== null || invoiceQty !== null)) {
      itemResult.reasons.push("item_missing_in_po");
      itemResult.status = "mismatch";
      hasAnyMismatch = true;
      allMatched = false;
      result.reasons.push(`item_missing_in_po:${itemCode}`);
      result.itemDetails.push(itemResult);
      continue;
    }

    // GRN qty must not exceed PO qty
    if (grnQty !== null && poQty !== null && grnQty > poQty) {
      itemResult.reasons.push("grn_qty_exceeds_po_qty");
      hasAnyMismatch = true;
      allMatched = false;
      if (!result.reasons.includes("grn_qty_exceeds_po_qty")) {
        result.reasons.push("grn_qty_exceeds_po_qty");
      }
    }

    // Invoice qty must not exceed PO qty
    if (invoiceQty !== null && poQty !== null && invoiceQty > poQty) {
      itemResult.reasons.push("invoice_qty_exceeds_po_qty");
      hasAnyMismatch = true;
      allMatched = false;
      if (!result.reasons.includes("invoice_qty_exceeds_po_qty")) {
        result.reasons.push("invoice_qty_exceeds_po_qty");
      }
    }

    // Invoice qty must not exceed total GRN qty
    if (invoiceQty !== null && grnQty !== null && invoiceQty > grnQty) {
      itemResult.reasons.push("invoice_qty_exceeds_grn_qty");
      hasAnyMismatch = true;
      allMatched = false;
      if (!result.reasons.includes("invoice_qty_exceeds_grn_qty")) {
        result.reasons.push("invoice_qty_exceeds_grn_qty");
      }
    }

    // Determine item-level status
    if (itemResult.reasons.length === 0) {
      // Check if all quantities are present and match
      if (poQty !== null && grnQty !== null && invoiceQty !== null) {
        itemResult.status = "matched";
      } else {
        itemResult.status = "not_yet_matched";
        allMatched = false;
      }
    } else {
      itemResult.status = "mismatch";
    }

    result.itemDetails.push(itemResult);
  }

  // --- Add invoice_date_after_po_date if present ---
  if (result.reasons.includes("invoice_date_after_po_date")) {
    hasAnyMismatch = true;
    allMatched = false;
  }

  // --- Overall status ---
  if (hasAnyMismatch && allMatched === false) {
    const hasOnlyPartial = result.itemDetails.some((i) => i.status === "matched");
    result.status = hasOnlyPartial ? "partially_matched" : "mismatch";
  } else if (allMatched) {
    result.status = "matched";
  } else {
    result.status = "partially_matched";
  }

  return upsertMatchResult(result);
}

function getDescriptionFromGrnOrInvoice(itemCode, grns, invoices) {
  for (const grn of grns) {
    const item = grn.items.find((i) => i.itemCode === itemCode);
    if (item?.description) return item.description;
  }
  for (const inv of invoices) {
    const item = inv.items.find((i) => i.itemCode === itemCode);
    if (item?.description) return item.description;
  }
  return null;
}

async function upsertMatchResult(result) {
  return MatchResult.findOneAndUpdate(
    { poNumber: result.poNumber },
    result,
    { upsert: true, new: true }
  );
}

module.exports = { performMatch };
