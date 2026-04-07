const mongoose = require("mongoose");
// const LeaveComponent = require("../models/LeavesModel")
const LeaveTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, require: true },
    description: {
      type: String,
      required: true,
    },
    leaves: [
      {
        leave: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Leaves", // should match the referenced leave model
          required: true,
        },
        name: {
          type: String,
          required: true,
          trim: true,
        },
        abbreviation: {
          type: String,
          required: true,
          trim: true,
        },
        order: {
          type: Number,
          default: 0,
        },
      },
    ],
  },
  { timestamps: true }
);

const LeaveTemplate = mongoose.model("LeaveTemplate", LeaveTemplateSchema);
module.exports = LeaveTemplate;
