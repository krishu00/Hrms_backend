const LoginRequest = require("../models/LoginRequestModel");
const Company = require("../models/CompanyModel");

//API to generate request for Login Credentials to HR
async function loginRequest(req, res) {
  const { companyName, employeeDetails } = req.body;//get the details from the request
  // console.log(companyName);
  // console.log(employeeDetails);

  try {
    const companyExist = await Company.findOne({ company_name: companyName });//check if company Name is correct
    const emailExist = await LoginRequest.findOne({
      "employeeDetails.personal_email": employeeDetails.personal_email,//check if the request was made earlier
    });
    if (!companyExist) {
      throw new Error(
        `No company exists with name: ${companyName}. Check Spelling.`
      );
    }
    if (emailExist) {
      throw new Error(`The request has already been made with this email`);
    }

    const newLoginRequest = new LoginRequest({
      companyName,
      employeeDetails,
    });
    await newLoginRequest.save();// Save the data in the Login Request db
    res
      .status(201)
      .json({
        message: "Request submitted successfully",
        data: newLoginRequest,
      });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error submitting request", error: error.message });
  }
}

//API to get all the request from Login Request DB
async function showAllLoginRequest(req,res){
    try{
    const data  = await LoginRequest.find();
    res.status(200).json(data);
    }catch(error){
        res.status(500).json({ message: "Error in getting Requests", error: error.message });
    }    
}

//API to get Login Request by Id
async function getLoginRequestById(req,res){
    const id=req.params.id;
    try{
        const data= await LoginRequest.findById(id);
        res.status(200).json(data);
    }catch(error){
        res.status(500).json({ message: "Error in finding the data.", error: error.message });
    }
}


async function deleteLoginRequestById(req,res){
    const id=req.params.id;
    
    try{
    const data = await LoginRequest.findByIdAndDelete(id);
    res.status(200).json({message:"Request is removed after completion"});
    }catch(error){
        res.status(500).josn({message:"Request is not deleted",error:error.message});
    }
}

module.exports = { loginRequest, showAllLoginRequest, getLoginRequestById,deleteLoginRequestById};
