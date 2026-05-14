const mongoose = require("mongoose");

const itemMatchSchema = new mongoose.Schema(
  {
    itemCode: { type: String },
    description: { type: String },
    poQuantity: { type: Number },
    totalGrnQuantity: { type: Number },
    totalInvoiceQuantity: { type: Number },
    status: {
      type: String,
      enum: ["matched", "mismatch", "missing_in_po", "not_yet_matched"],
    },
    reasons: [{ type: String }],
  },
  { _id: false }
);

const matchResultSchema = new mongoose.Schema(
  {
    poNumber: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: [
        "matched",
        "partially_matched",
        "mismatch",
        "insufficient_documents",
      ],
      required: true,
    },
    reasons: [{ type: String }],
    itemDetails: [itemMatchSchema],
    poId: { type: mongoose.Schema.Types.ObjectId, ref: "PO" },
    grnIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "GRN" }],
    invoiceIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Invoice" }],
    lastUpdated: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model("MatchResult", matchResultSchema);
