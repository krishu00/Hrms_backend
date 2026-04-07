const jwt = require('jsonwebtoken');

module.exports.createPrivateToken = (obj_id, companyCode , employee_id , job_roles , email) => {
  
  const payload = {
    id: obj_id, 
    companyCode: companyCode
    , employee_id: employee_id
    , job_roles: job_roles
    , email: email
  };
  return jwt.sign(payload, process.env.PRIVATE_KEY, { expiresIn: '72h' });
}