const Group = require("../models/GroupModel");
const Company = require("../models/CompanyModel");
const mongoose = require("mongoose");

// get all group records in the db - raman
module.exports.getAllGroups = async (req, res, next) => {
  try {
    const data = await Group.find({});

    res.status(200).json({
      message: "Data fetched successfully",
      success: true,
      data: data,
    });
  } catch (error) {
    console.log(error);
    res
      .status(500)
      .json({ error: "An error occurred while fetching all groups data" });
  }
};

// get only group name and group id of all groups in db - raman
module.exports.getGroupNameAndId = async (req, res, next) => {
  try {
    const data = await Group.find({}, "name description");

    res.status(200).json({
      message: "Data fetched successfully",
      success: true,
      data: data,
    });
  } catch (error) {
    console.log(error);
    res
      .status(500)
      .json({ error: "An error occurred while fetching all groups data" });
  }
};

// get all the members of a particular group - raman
module.exports.getGroupMembers = async (req, res, next) => {
  try {
    const { groupId } = req.params;

    // Validate Group Id
    if (!mongoose.isValidObjectId(groupId)) {
      return res
        .status(400)
        .json({ message: "Invalid group ID", success: false });
    }

    const data = await Group.find({ _id: groupId }, "members");

    res.status(200).json({
      message: "Data fetched successfully",
      success: true,
      data: data,
    });
  } catch (error) {
    console.log(error);
    res
      .status(500)
      .json({ error: "An error occurred while fetching all groups data" });
  }
};

// get all the members which are not part of any group - raman
module.exports.getNonGroupMembers = async (req, res, next) => {
  try {
    const companies = await Company.find({});

    // Filter employees with null group_id
    // flatmap is used to convert array of array into single array by merging it
    const employees_without_group = companies.flatMap((company) =>
      company.employees
        .filter((employee) => employee.group_id == null)
        .map((employee) => ({
          companyCode: company.company_code,
          employee_id: employee.employee_id,
          name: employee.employee_details.name,
        }))
    );

    console.log(employees_without_group);

    res.status(200).json({
      message: "Data fetched successfully",
      success: true,
      data: employees_without_group,
    });
  } catch (error) {
    console.log(error);
    res
      .status(500)
      .json({ error: "An error occurred while fetching this data" });
  }
};

// create a new group - raman
module.exports.createGroup = async (req, res, next) => {
  try {
    const { data } = req.body;
    console.log("data recived by body", data);

    if (!data) {
      return res.json({
        message: "Please provide group details.",
      });
    }

    // Validate each ObjectId field
    if (
      !mongoose.isValidObjectId(data.leave_template_id) ||
      !mongoose.isValidObjectId(data.wfh_template_id) ||
      !mongoose.isValidObjectId(data.new_asset_template_id) ||
      !mongoose.isValidObjectId(data.repair_asset_template_id) ||
      !mongoose.isValidObjectId(data.hr_template_id)
    ) {
      return res
        .status(400)
        .json({ message: "Invalid ObjectId in groups", success: false });
    }

    const newGroup = {
      name: data.name,
      description: data.description,
      leave_template_id: data.leave_template_id,
      wfh_template_id: data.wfh_template_id,
      new_asset_template_id: data.new_asset_template_id,
      repair_asset_template_id: data.repair_asset_template_id,
      hr_template_id: data.hr_template_id,
    };

    const result = await Group.create(newGroup);

    res.status(201).json({
      message: "Group created successfully",
      success: true,
      data: result,
    });
  } catch (error) {
    res.status(500).json({ message: "An error occured while creating group" });
  }
};

// edit an existing group - raman
module.exports.editGroup = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Validate Group Id
    if (!mongoose.isValidObjectId(id)) {
      return res
        .status(400)
        .json({ message: "Invalid group ID", success: false });
    }

    const { data } = req.body;

    if (!data) {
      return res.json({
        message: "Please provide group details.",
      });
    }

    // Validate each ObjectId field
    if (
      !mongoose.isValidObjectId(data.leave_template_id) ||
      !mongoose.isValidObjectId(data.wfh_template_id) ||
      !mongoose.isValidObjectId(data.new_asset_template_id) ||
      !mongoose.isValidObjectId(data.repair_asset_template_id) ||
      !mongoose.isValidObjectId(data.hr_template_id)
    ) {
      return res
        .status(400)
        .json({ message: "Invalid ObjectId in groups", success: false });
    }

    const updatedGroup = {
      name: data.name,
      description: data.description,
      leave_template_id: data.leave_template_id,
      wfh_template_id: data.wfh_template_id,
      new_asset_template_id: data.new_asset_template_id,
      repair_asset_template_id: data.repair_asset_template_id,
      hr_template_id: data.hr_template_id,
    };

    // will find and update the document and return updated document
    const result = await Group.findByIdAndUpdate(id, updatedGroup, {
      new: true,
    });

    if (!result) {
      return res
        .status(404)
        .json({ message: "Group not found", success: false });
    }

    res.status(200).json({
      message: "Group updated successfully",
      success: true,
      data: result,
    });
  } catch (error) {
    console.log(error);
    res
      .status(500)
      .json({ message: "An error occured while updating group details" });
  }
};

module.exports.addNewMember = async (req, res, next) => {
  try {
    const { groupId } = req.params;
    console.log("groupId", groupId);

    // Validate Group ID
    if (!mongoose.isValidObjectId(groupId)) {
      return res
        .status(400)
        .json({ message: "Invalid group ID", success: false });
    }

    const { data } = req.body;
    console.log("data", data);

    if (!data || !data.new_member || !data.new_member.employee_id) {
      return res.status(400).json({
        message: "Please provide new member details with a valid employee ID.",
        success: false,
      });
    }

    const group = await Group.findById(groupId);
    console.log("group", group);

    if (!group) {
      return res.status(404).json({
        message: "Invalid group ID. Group doesn't exist.",
        success: false,
      });
    }

    const employeeId = data.new_member.employee_id;
    console.log("employeeId", employeeId);

    // **Remove unnecessary ObjectId validation** (employeeId is a string)

    // Fetch the company containing the employee with the given employee ID
    const company = await Company.findOne({
      "employees.employee_id": employeeId,
    });

    console.log("company", company);

    if (!company) {
      return res.status(404).json({
        message: "Employee not found in any company.",
        success: false,
      });
    }

    // **Find the employee using employee_id, NOT _id**
    const employee = company.employees.find(
      (emp) => emp.employee_id === employeeId
    );

    if (!employee) {
      return res.status(404).json({
        message: "Employee not found.",
        success: false,
      });
    }

    // Check if employee is already in the group
    const isAlreadyInGroup = group.members.some(
      (member) => member.employee_id === employeeId
    );

    if (isAlreadyInGroup) {
      return res.status(400).json({
        message: "Employee is already a member of this group.",
        success: false,
      });
    }

    // Prepare the employee details to add to the group
    const newMember = {
      _id: employee._id, // MongoDB ID of the employee
      employee_id: employee.employee_id,
      employee_name: employee.employee_details?.name || "Unknown Name",
      companyCode: company.company_code,
      employee_type: employee.employee_type,
      ...employee, // Optional: Add all employee details if required
    };

    // Add the employee details to the group's members array
    group.members.push(newMember);
    await group.save();

    res.status(200).json({
      success: true,
      message: "Member added successfully.",
      employee: newMember,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      message: "An error occurred while adding a new member.",
      success: false,
    });
  }
};

module.exports.removeMember = async (req, res) => {
  try {
    const { groupId } = req.params;
    const { member_id } = req.body; // Expecting `_id` of the member
    console.log("member_id", member_id);

    // Validate Group ID
    if (!mongoose.isValidObjectId(groupId)) {
      return res.status(400).json({
        message: "Invalid group ID. Please provide a valid ID.",
        success: false,
      });
    }

    // Validate Member ID
    if (!mongoose.isValidObjectId(member_id)) {
      return res.status(400).json({
        message: "Invalid member ID. Please provide a valid ID.",
        success: false,
      });
    }

    // Find the group by ID
    const group = await Group.findById(groupId);
    if (!group) {
      return res.status(404).json({
        message: `Group with ID ${groupId} not found.`,
        success: false,
      });
    }

    // Check if the member exists in the group
    const memberExists = group.members.some(
      (member) => member._id.toString() === member_id
    );
    if (!memberExists) {
      return res.status(404).json({
        message: `No member with ID ${member_id} found in the group.`,
        success: false,
      });
    }

    // Remove the member from the group's members array
    group.members = group.members.filter(
      (member) => member._id.toString() !== member_id
    );

    // Save the updated group
    await group.save();

    res.status(200).json({
      message: `Member with ID ${member_id} removed successfully.`,
      success: true,
    });
  } catch (error) {
    console.error("Error removing member:", error.message);
    res.status(500).json({
      message: "An error occurred while removing the member.",
      success: false,
    });
  }
};

module.exports.addMembersInBulk = async (req, res, next) => {
  try {
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "An error occured while adding members." });
  }
};
