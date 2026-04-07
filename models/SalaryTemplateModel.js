const mongoose = require("mongoose");

const SalaryTemplateSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },
  description: {
    type: String,
  },
  // The 'components' array is now minimalist, holding only references and overrides.
  components: [
    {
      // ⭐ CORE CHANGE: Use 'component_id' to explicitly hold the reference.
      // At runtime, use .populate('components.component_id') to fetch the latest details.
      component_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "SalaryComponent",
        required: true,
      },

      // override_value: String,

      // Template-specific metadata
      order: Number, // For sorting/display order within this specific template

      // We keep 'calculation_type' to allow the template to force a fixed value
      // or a new formula, even if the SalaryComponent default is different.
      calculation_type: {
        type: String,
        // Added 'Inherit' to explicitly state it uses the linked component's type/formula
        enum: ["Inherit", "Fixed", "Formula"],
        default: "Inherit",
      },

      formula_value: {
        type: String,
      },
    },
  ],
  effective_date: {
    type: Date,
    default: Date.now,
  },
});

const SalaryTemplate = mongoose.model("SalaryTemplate", SalaryTemplateSchema);
module.exports = SalaryTemplate;

// const mongoose = require("mongoose");

// const SalaryTemplateSchema = new mongoose.Schema({
//   name: {
//     type: String,
//     required: true,
//   },
//   description: {
//     type: String,
//   },
//   components: [
//     {
//       component: {
//         type: mongoose.Schema.Types.ObjectId,
//         ref: "SalaryComponent",
//       },
//       name: { type: String },
//       abbreviation: { type: String },
//       paid_component: {
//         type: Boolean,
//         default: false,
//       },
//       calculation_type: {
//         type: String,
//         enum: ["Fixed", "Formula"],
//         required:true
//       },
//       fixed_component: {
//         type: Boolean,
//         default: false,
//       },
//       order: Number, // Optional: For sorting/display order
//       formula_value: String, // Optional: If a formula needs overriding
//     },
//   ],
//   effective_date: {
//     type: Date,
//     default: Date.now,
//   },
//   // is_active: {
//   //   type: Boolean,
//   //   default: true,
//   // },
// });

// const SalaryTemplate = mongoose.model("SalaryTemplate", SalaryTemplateSchema);
// module.exports = SalaryTemplate;
