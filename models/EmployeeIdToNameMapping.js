// models/EmployeeIdToNameMapping.js
const mongoose = require('mongoose');

const EmployeeIdToNameMappingSchema = new mongoose.Schema({
  employee_id: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  company: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Company', 
    required: true 
  }, // ✅ changed from companyCode → company ref
  company_code: { type: Number, required: true }, // optional: keep for backward lookup
}, {
  timestamps: true
});

module.exports = mongoose.model('EmployeeIdToNameMapping', EmployeeIdToNameMappingSchema);



// const mongoose = require('mongoose');

// const EmployeeIdToNameMappingSchema = new mongoose.Schema({
//     employee_id: { type: String, required: true, unique: true },
//     name: { type: String, required: true },
//     email: { type: String, required: true, unique: true },
//     companyCode: { type: Number, required: true },
//   });
  
//   const EmployeeIdToNameMapping = mongoose.model('EmployeeIdToNameMapping', EmployeeIdToNameMappingSchema);
  
//   module.exports = EmployeeIdToNameMapping;