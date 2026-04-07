const { decimalToSexagesimal } = require("geolib");
const mongoose = require("mongoose");
const { default: isTaxID } = require("validator/lib/isTaxID");
const SalaryComponentSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },
  abbreviation: {
    type: String,
    required: true,
  },
  effective_date: {
    type: Date,
  },
  paid_component: {
    type: Boolean,
    default: false,
  },
  pay_type: {
    type: String,
    enum: [
      "Deduction",
      "Earning",
      "Reimbursement",
      "over Time",
      "Statutory Component",
    ],
  },
  taxable: {
    type: Boolean,
    default: false,
  },
  non_taxable: {
    type: Boolean,
    default: false,
  },
  tax_is_distributed_acros_year: {
    type: Boolean,
    default: false,
  },
  calculation_type: {
    type: String,
    enum: ["Fixed", "Formula"],
    required: true,
  },
  formula_description: {
    type: String,
  },
  jv_code: {
    type: String,
  },
  // map_to: {
  //   type: String,
  //   enum: ["Earning", "Deduction"],
  // },
  round_of_value: {
    type: String,
    enum: ["Nearest to 1 Rs", "Nearest to 50 Paise", "Nearest to 5 Rs" , "None", "Nearest to 10 Rs" , "Round Up"],
  },
  variable_component: {
    type: Boolean,
    default: false,
  },
  fixed_component: {
    type: Boolean,
    default: false,
  },
  attendance_dependent: {
    type: Boolean,
    default: false,
  },
  fbp_component: {
    type: Boolean,
    default: false,
  },
  part_of_ctc: {
    type: Boolean,
    default: false,
  },
 part_of_gross: {           
    type: Boolean,
    default: false,
  },
  part_of_net: {             
    type: Boolean,
    default: false,
  },
  part_of_pf: {              
    type: Boolean,
    default: false,
  },
  part_of_esi: {             
    type: Boolean,
    default: false,
  },
  part_of_pt: {              
    type: Boolean,
    default: false,
  },
  create_dependent_component: {
    type: Boolean,
    default: false,
  },
  active: {
    type: Boolean,
    default: false,
  },
  ffs_component: {
    type: Boolean,
    default: false,
  },
});
const SalaryComponent = mongoose.model(
  "SalaryComponent",
  SalaryComponentSchema
);
module.exports = SalaryComponent;
