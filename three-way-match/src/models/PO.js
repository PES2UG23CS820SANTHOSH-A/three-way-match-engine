const mongoose = require("mongoose");

const itemSchema = new mongoose.Schema(
  {
    itemCode: { type: String, required: true },
    description: { type: String },
    quantity: { type: Number, required: true },
    unitPrice: { type: Number },
    taxableValue: { type: Number },
    hsnCode: { type: String },
    mrp: { type: Number },
  },
  { _id: false }
);

const poSchema = new mongoose.Schema(
  {
    poNumber: { type: String, required: true, unique: true },
    poDate: { type: Date, required: true },
    poReleaseDate: { type: Date },
    expectedDeliveryDate: { type: Date },
    poExpiryDate: { type: Date },
    vendorName: { type: String, required: true },
    vendorAddress: { type: String },
    vendorGstin: { type: String },
    buyerName: { type: String },
    buyerGstin: { type: String },
    paymentTerms: { type: String },
    items: [itemSchema],
    totalAmount: { type: Number },
    totalTax: { type: Number },
    grandTotal: { type: Number },
    rawFile: { type: String }, // original filename
    uploadedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model("PO", poSchema);
