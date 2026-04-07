// models/UserToken.js
const mongoose = require("mongoose");

const userTokenSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  companyCode: { type: String, required: true },
  token: { type: String, required: true },
  platform: { type: String }, // optional: android, ios
  createdAt: { type: Date, default: Date.now },
  lastUpdated: { type: Date, default: Date.now }

});

userTokenSchema.index({ token: 1, userId: 1 }, { unique: true }); // avoid duplicates

module.exports = mongoose.model("UserToken", userTokenSchema);
