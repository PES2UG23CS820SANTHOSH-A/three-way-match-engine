const MatchResult = require("../models/MatchResult");
const PO = require("../models/PO");
const GRN = require("../models/GRN");
const Invoice = require("../models/Invoice");
const { performMatch } = require("../services/matchService");

/**
 * GET /match/:poNumber
 */
async function getMatchResult(req, res) {
  const { poNumber } = req.params;

  try {
    const matchResult = await MatchResult.findOne({ poNumber });

    if (!matchResult) {
      // No documents uploaded yet for this PO
      return res.status(404).json({
        poNumber,
        status: "insufficient_documents",
        message: "No documents found for this PO number",
        reasons: ["no_documents_uploaded"],
      });
    }

    // Attach linked document summaries
    const po = await PO.findById(matchResult.poId).select("poNumber poDate vendorName items").lean();
    const grns = await GRN.find({ _id: { $in: matchResult.grnIds } })
      .select("grnNumber grnDate totalReceived")
      .lean();
    const invoices = await Invoice.find({ _id: { $in: matchResult.invoiceIds } })
      .select("invoiceNumber invoiceDate grandTotal")
      .lean();

    return res.json({
      poNumber,
      status: matchResult.status,
      reasons: matchResult.reasons,
      lastUpdated: matchResult.lastUpdated,
      documents: {
        po: po || null,
        grns,
        invoices,
      },
      itemDetails: matchResult.itemDetails,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

/**
 * POST /match/:poNumber/rerun
 * Manually retrigger matching (useful for debugging)
 */
async function rerunMatch(req, res) {
  const { poNumber } = req.params;

  try {
    const matchResult = await performMatch(poNumber);
    return res.json({
      message: "Match rerun complete",
      poNumber,
      status: matchResult.status,
      reasons: matchResult.reasons,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

module.exports = { getMatchResult, rerunMatch };
