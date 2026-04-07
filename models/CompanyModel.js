const mongoose = require("mongoose");

const CompanySchema = new mongoose.Schema({
  // --- All your existing company fields remain unchanged ---
  company_name: { type: String },
  company_code: { type: Number },
  company_address: { type: String },
  GST_number: { type: String },
  bank_details: {
    account_name: { type: String },
    account_number: { type: String },
    ifsc_code: { type: String },
  },
  branches: [
    {
      name: { type: String },
      GST_number: { type: String },
      address: { type: String },
      location: {
        type: {
          type: String,
          enum: ["Point"],
        },
        coordinates: {
          type: [Number],
        },
      },
      admin_contact: { type: String },
      bank_details: {
        account_name: { type: String },
        account_number: { type: String },
        ifsc_code: { type: String },
      },
      category: { type: String },
    },
  ],
  logo_url: { type: String },
  asset_folder_path: { type: String },
  reminder_days: { type: Number },
  main_office_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Company",
    default: null,
  },
  category: { type: String },
  location: {
    type: {
      type: String,
      enum: ["Point"],
    },
    coordinates: {
      type: [Number],
    },
  },
  radius_area: {
    type: Number,
  },
  
  // --- THIS IS THE KEY CHANGE ---
  // Instead of embedding, we store references to employee documents.
  employees: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee'
  }],
});

// Create a 2dsphere index to enable geospatial queries
CompanySchema.index({ location: "2dsphere" });

const Company = mongoose.model("Company", CompanySchema);
module.exports = Company;