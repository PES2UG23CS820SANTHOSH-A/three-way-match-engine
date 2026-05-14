const mongoose = require("mongoose");

const grnItemSchema = new mongoose.Schema(
  {
    itemCode: { type: String, required: true },
    description: { type: String },
    expectedQuantity: { type: Number },
    receivedQuantity: { type: Number, required: true },
    unitPrice: { type: Number },
    taxableValue: { type: Number },
    hsnCode: { type: String },
    lotNumber: { type: String },
    mrp: { type: Number },
  },
  { _id: false }
);

const grnSchema = new mongoose.Schema(
  {
    grnNumber: { type: String, required: true, unique: true },
    poNumber: { type: String, required: true },
    grnDate: { type: Date, required: true },
    createDate: { type: Date },
    inboundNumber: { type: String },
    invoiceNumber: { type: String },
    invoiceDate: { type: Date },
    vendorName: { type: String },
    items: [grnItemSchema],
    totalExpected: { type: Number },
    totalReceived: { type: Number },
    totalAmount: { type: Number },
    rawFile: { type: String },
    uploadedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// Index for quick lookup by PO number
grnSchema.index({ poNumber: 1 });

module.exports = mongoose.model("GRN", grnSchema);
