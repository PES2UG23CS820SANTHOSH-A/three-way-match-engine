const path = require("path");
const fs = require("fs");
const PO = require("../models/PO");
const GRN = require("../models/GRN");
const Invoice = require("../models/Invoice");
const { parseDocument } = require("../services/geminiService");
const { performMatch } = require("../services/matchService");

/**
 * POST /documents/upload
 * Accepts: file (multipart), documentType (po|grn|invoice)
 */
async function uploadDocument(req, res) {
  const { documentType } = req.body;

  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded" });
  }

  const validTypes = ["po", "grn", "invoice"];
  if (!validTypes.includes(documentType?.toLowerCase())) {
    return res.status(400).json({
      error: `documentType must be one of: ${validTypes.join(", ")}`,
    });
  }

  const filePath = req.file.path;
  const type = documentType.toLowerCase();

  try {
    console.log(`📄 Parsing ${type.toUpperCase()} from ${req.file.originalname}...`);
    const parsed = await parseDocument(filePath, type);
    console.log(`✅ Parsed successfully. PO#: ${parsed.poNumber || parsed.poNumber}`);

    let savedDoc;
    let poNumber;

    if (type === "po") {
      // Check for duplicate PO
      const existing = await PO.findOne({ poNumber: parsed.poNumber });
      if (existing) {
        fs.unlinkSync(filePath);
        return res.status(409).json({
          error: "duplicate_po",
          message: `A PO with number ${parsed.poNumber} already exists`,
          existingId: existing._id,
        });
      }

      savedDoc = await PO.create({
        ...parsed,
        poDate: new Date(parsed.poDate),
        poReleaseDate: parsed.poReleaseDate ? new Date(parsed.poReleaseDate) : null,
        expectedDeliveryDate: parsed.expectedDeliveryDate ? new Date(parsed.expectedDeliveryDate) : null,
        poExpiryDate: parsed.poExpiryDate ? new Date(parsed.poExpiryDate) : null,
        rawFile: req.file.originalname,
      });
      poNumber = savedDoc.poNumber;
    } else if (type === "grn") {
      // Check for duplicate GRN
      const existing = await GRN.findOne({ grnNumber: parsed.grnNumber });
      if (existing) {
        fs.unlinkSync(filePath);
        return res.status(409).json({
          error: "duplicate_grn",
          message: `A GRN with number ${parsed.grnNumber} already exists`,
          existingId: existing._id,
        });
      }

      savedDoc = await GRN.create({
        ...parsed,
        grnDate: new Date(parsed.grnDate),
        createDate: parsed.createDate ? new Date(parsed.createDate) : null,
        invoiceDate: parsed.invoiceDate ? new Date(parsed.invoiceDate) : null,
        rawFile: req.file.originalname,
      });
      poNumber = savedDoc.poNumber;
    } else if (type === "invoice") {
      // Check for duplicate Invoice
      const existing = await Invoice.findOne({ invoiceNumber: parsed.invoiceNumber });
      if (existing) {
        fs.unlinkSync(filePath);
        return res.status(409).json({
          error: "duplicate_invoice",
          message: `An Invoice with number ${parsed.invoiceNumber} already exists`,
          existingId: existing._id,
        });
      }

      savedDoc = await Invoice.create({
        ...parsed,
        invoiceDate: new Date(parsed.invoiceDate),
        rawFile: req.file.originalname,
      });
      poNumber = savedDoc.poNumber;
    }

    // Trigger matching
    const matchResult = await performMatch(poNumber);
    console.log(`🔄 Match triggered for PO#${poNumber}: ${matchResult.status}`);

    // Clean up uploaded file
    fs.unlinkSync(filePath);

    return res.status(201).json({
      message: `${type.toUpperCase()} uploaded and parsed successfully`,
      documentId: savedDoc._id,
      documentType: type,
      poNumber,
      parsedData: savedDoc,
      matchStatus: matchResult.status,
    });
  } catch (err) {
    console.error("Upload error:", err);
    // Clean up file on error
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    return res.status(500).json({ error: err.message });
  }
}

/**
 * GET /documents/:id
 */
async function getDocument(req, res) {
  const { id } = req.params;
  const { type } = req.query; // optional: ?type=po|grn|invoice

  try {
    let doc = null;

    if (type === "po") {
      doc = await PO.findById(id);
    } else if (type === "grn") {
      doc = await GRN.findById(id);
    } else if (type === "invoice") {
      doc = await Invoice.findById(id);
    } else {
      // Search all collections
      doc =
        (await PO.findById(id).catch(() => null)) ||
        (await GRN.findById(id).catch(() => null)) ||
        (await Invoice.findById(id).catch(() => null));
    }

    if (!doc) {
      return res.status(404).json({ error: "Document not found" });
    }

    return res.json(doc);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

/**
 * GET /documents
 * List all documents with optional ?type= filter
 */
async function listDocuments(req, res) {
  const { type, poNumber } = req.query;

  try {
    const filter = poNumber ? { poNumber } : {};
    let result = {};

    if (!type || type === "po") result.pos = await PO.find(filter).select("-items");
    if (!type || type === "grn") result.grns = await GRN.find(filter).select("-items");
    if (!type || type === "invoice") result.invoices = await Invoice.find(filter).select("-items");

    return res.json(result);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}

module.exports = { uploadDocument, getDocument, listDocuments };
