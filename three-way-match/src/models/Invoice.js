const mongoose = require("mongoose");

const invoiceItemSchema = new mongoose.Schema(
  {
    itemCode: { type: String, required: true },
    description: { type: String },
    quantity: { type: Number, required: true },
    unitPrice: { type: Number },
    taxableValue: { type: Number },
    hsnCode: { type: String },
    cgstRate: { type: Number },
    sgstRate: { type: Number },
    totalAmount: { type: Number },
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true },
    poNumber: { type: String, required: true },
    invoiceDate: { type: Date, required: true },
    vendorName: { type: String },
    vendorGstin: { type: String },
    buyerName: { type: String },
    buyerGstin: { type: String },
    irnNumber: { type: String },
    deliveryChallanNumber: { type: String },
    items: [invoiceItemSchema],
    totalAmount: { type: Number },
    totalTax: { type: Number },
    grandTotal: { type: Number },
    rawFile: { type: String },
    uploadedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

invoiceSchema.index({ poNumber: 1 });

module.exports = mongoose.model("Invoice", invoiceSchema);
