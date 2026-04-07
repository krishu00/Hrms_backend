const mongoose = require("mongoose");

const CollectionCategorySchema = new mongoose.Schema({
  name: {
    type: String,
    enum: ["department", "designation", "role", "reportingmanager", "jobrole"],
    required: [true, "Category name is required"],
    index: true,
  },
  //   options: [String],
  options: {
    type: [String], // Just an array of strings
    default: [],
  },
  created_at: {
    type: Date,
    default: Date.now,
  },
});

const CollectionCategory = mongoose.model(
  "CollectionCategory",
  CollectionCategorySchema
);

module.exports = CollectionCategory;
