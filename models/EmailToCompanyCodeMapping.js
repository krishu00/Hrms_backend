// models/EmailToCompanyCodeMapping.js
const mongoose = require('mongoose');

const EmailToCompanyCodeMappingSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  company: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Company', 
    required: true 
  },
  company_code: { type: Number, required: true }, // optional for backward compatibility
}, {
  timestamps: true
});

module.exports = mongoose.model('EmailToCompanyCodeMapping', EmailToCompanyCodeMappingSchema);

// const mongoose = require('mongoose');

// const EmailToCompanyCodeMappingSchema = new mongoose.Schema({
//   email: { type: String, required: true, unique: true },
//   companyCode: { type: String, required: true },
// });

// const EmailToCompanyCodeMapping = mongoose.model('EmailToCompanyCodeMapping', EmailToCompanyCodeMappingSchema);
// console.log("response ", EmailToCompanyCodeMapping);

// module.exports = EmailToCompanyCodeMapping;
