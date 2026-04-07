const CTCStructure = require("../models/ctcStructureSchema");
const SalaryTemplate = require("../models/SalaryTemplateModel");
const SalaryComponent = require("../models/SalaryComponentModel");
const ExcelJS = require("exceljs");
const math = require("mathjs");
const Company = require("../models/CompanyModel");
const Employee = require("../models/Employee");
const fs = require("fs");

const getDaysInMonth = (month, year) => {
  return new Date(year, month, 0).getDate();
};

// ⭐ HELPER: Merges template overrides safely
const mergeTemplateOverrides = (components) => {
  return components.map((tc) => {
    const baseComp = tc.component_id;
    if (!baseComp) return tc;

    const activeCalcType =
      tc.calculation_type && tc.calculation_type !== "Inherit"
        ? tc.calculation_type
        : baseComp.calculation_type;

    const activeFormulaValue = tc.formula_value || baseComp.formula_description;

    return {
      ...tc,
      calculation_type: activeCalcType,
      formula_value: activeFormulaValue,

      component_id: {
        ...baseComp,
        calculation_type: activeCalcType,
        formula_description: activeFormulaValue,
        formula_value: activeFormulaValue,
      },
    };
  });
};

const evaluateComponents = (
  templateComponents,
  annualCTC,
  flatValues = {},
  isRestrictedPF = false,
  isPayrollMode = false, // ← THE SINGLE SWITCH
) => {
  const monthlyCTC = annualCTC / 12;
  const normalizedFlatValues = flatValues || {};

  // ── Case-insensitive math.js context proxy ───────────────────────────────
  const makeCtxProxy = (store) =>
    new Proxy(store, {
      get(t, p) {
        if (typeof p !== "string") return t[p];
        if (p in t) return t[p];
        const up = p.toUpperCase().replace(/\s/g, "");
        if (up in t) return t[up];
        const found = Object.keys(t).find(
          (k) => k.toUpperCase().replace(/\s/g, "") === up,
        );
        return found !== undefined ? t[found] : undefined;
      },
      set(t, p, v) {
        t[p] = v;
        t[p.toUpperCase().replace(/\s/g, "")] = v;
        return true;
      },
      has(t, p) {
        if (typeof p !== "string") return p in t;
        const up = p.toUpperCase().replace(/\s/g, "");
        return (
          p in t ||
          up in t ||
          Object.keys(t).some((k) => k.toUpperCase().replace(/\s/g, "") === up)
        );
      },
    });

  // ── Build nodes ──────────────────────────────────────────────────────────
  let nodes = [];
  let balancingNode = null;
  let grossNode = null;

  templateComponents.forEach((templateComp) => {
    const compDetails = templateComp.component_id;
    if (!compDetails) return;

    const name = (compDetails.name || "").toString().trim();
    const abbr = (compDetails.abbreviation || name).trim();
    const isPartOfGross = compDetails.part_of_gross === true;
    const isPartOfCTC = compDetails.part_of_ctc === true;
    const isPF =
      name.toLowerCase().includes("pf") ||
      name.toLowerCase().includes("provident");

    let calcType = templateComp.calculation_type;
    if (!calcType || calcType === "Inherit")
      calcType = compDetails.calculation_type;

    // flatValues override (pro-rated fixed amounts coming from payroll caller)
    const overrideVal =
      normalizedFlatValues[abbr] ??
      normalizedFlatValues[name] ??
      normalizedFlatValues[abbr.toUpperCase()];
    const hasOverride =
      overrideVal !== undefined && overrideVal !== null && overrideVal !== "";

    const rawFormula = (
      templateComp.formula_value ||
      compDetails.formula_description ||
      ""
    )
      .toString()
      .trim();

    // ── Determine node type ────────────────────────────────────────────────
    //
    // PAYROLL MODE: SA is always Fixed (frozen). Never re-derive from CTC.
    // BREAKUP MODE: SA is Balancing (derived from CTC - others).
    //
    const isSpecialAllowance =
      name.toLowerCase().includes("special") ||
      calcType === "Balancing" ||
      compDetails.formula_description === "Balancing";

    let nodeType = "Formula";
    let originalFormula = rawFormula;
    let initialValue = 0;

    if (isSpecialAllowance && !isPayrollMode && !hasOverride) {
      // BREAKUP mode → balancing node
      nodeType = "Balancing";
      originalFormula = "Balancing (CTC - Others)";
    } else if (isSpecialAllowance && isPayrollMode) {
      // PAYROLL mode → treat SA as Fixed (frozen from saved breakup)
      nodeType = "Fixed";
      originalFormula = "Frozen (saved breakup)";
      initialValue = hasOverride
        ? Number(overrideVal)
        : Number(rawFormula) || 0;
    } else if (calcType === "Fixed" || hasOverride) {
      nodeType = "Fixed";
      originalFormula = hasOverride ? "Flat Amount" : rawFormula;
      if (hasOverride) {
        initialValue = Number(overrideVal);
      } else {
        try {
          const tempStore = { CTC: monthlyCTC };
          initialValue = math.evaluate(rawFormula, makeCtxProxy(tempStore));
        } catch (_) {
          initialValue = Number(rawFormula) || 0;
        }
      }
    }
    // else: Formula node — initialValue stays 0, solver will compute it

    const node = {
      name,
      abbr,
      nodeType,
      formulaStr: rawFormula,
      originalFormula,
      value: initialValue,
      isPartOfGross,
      isPartOfCTC,
      isPF,
      payType: compDetails.pay_type || "",
      isAdjustment: templateComp.isAdjustment === true,
    };

    if (nodeType === "Balancing") balancingNode = node;
    nodes.push(node);
  });

  // ── Auto-inject Gross node if not present ────────────────────────────────
  const hasManualGross = nodes.some(
    (n) =>
      n.name.toLowerCase().includes("gross") ||
      n.abbr.toLowerCase().includes("gross"),
  );

  if (!hasManualGross) {
    grossNode = {
      name: "Gross Salary",
      abbr: "GrossSalary",
      nodeType: "GrossSum",
      originalFormula: "Auto-Calculated (Sum of part_of_gross)",
      value: 0,
      isPartOfGross: false,
      isPartOfCTC: false,
      isPF: false,
      payType: "Earning",
      isAdjustment: false,
    };
    nodes.push(grossNode);
  } else {
    grossNode = nodes.find(
      (n) =>
        n.name.toLowerCase().includes("gross") ||
        n.abbr.toLowerCase().includes("gross"),
    );
    grossNode.nodeType = "GrossSum";
    grossNode.originalFormula = "Auto-Calculated (Sum of part_of_gross)";
  }

  // ── Seed context ─────────────────────────────────────────────────────────
  const ctxStore = {};
  const ctx = makeCtxProxy(ctxStore);

  ctx["CTC"] = monthlyCTC;
  ctx["GROSS"] = 0;
  ctx["GrossSalary"] = 0;

  nodes.forEach((n) => {
    ctx[n.abbr] = n.value;
    ctx[n.name] = n.value;
  });

  // ── Iterative solver ─────────────────────────────────────────────────────
  const MAX_ITERATIONS = 40;

  for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
    let changed = false;

    // A: Formula nodes (ESIC, PF, Gratuity...)
    nodes.forEach((n) => {
      if (n.nodeType !== "Formula") return;
      try {
        let newVal = math.evaluate(n.formulaStr, ctx);
        if (!isFinite(newVal) || isNaN(newVal)) return;
        if (isRestrictedPF && n.isPF) newVal = Math.min(newVal, 1800);

        if (Math.abs(n.value - newVal) > 0.0001) {
          n.value = newVal;
          changed = true;
        }
        ctx[n.abbr] = n.value;
        ctx[n.name] = n.value;
      } catch (_) {
        /* retry */
      }
    });

    // B: Gross = sum of all part_of_gross earnings
    let newGross = 0;
    nodes.forEach((n) => {
      if (n.isPartOfGross && n.nodeType !== "GrossSum") newGross += n.value;
    });
    if (Math.abs(grossNode.value - newGross) > 0.0001) {
      grossNode.value = newGross;
      changed = true;
    }
    ctx["GROSS"] = newGross;
    ctx["Gross"] = newGross;
    ctx[grossNode.abbr] = newGross;
    ctx[grossNode.name] = newGross;

    // C: Balancing (SA) — only active in BREAKUP mode
    //    In PAYROLL mode balancingNode is null (SA was set as Fixed above)
    if (balancingNode) {
      let totalUsedCTC = 0;
      nodes.forEach((n) => {
        if (n === balancingNode) return;
        if (n.nodeType === "GrossSum") return;
        // Only subtract genuine CTC structural components
        // Adjustments / ad-hoc components don't reduce SA
        if (
          n.isPartOfCTC &&
          !n.isAdjustment &&
          (n.payType === "Earning" || n.payType === "Statutory Component")
        ) {
          totalUsedCTC += n.value;
        }
      });

      const newSA = monthlyCTC - totalUsedCTC;
      if (Math.abs(newSA - balancingNode.value) > 0.0001) {
        balancingNode.value = newSA;
        changed = true;
      }
      ctx[balancingNode.abbr] = balancingNode.value;
      ctx[balancingNode.name] = balancingNode.value;
    }

    if (!changed) break;
  }

  // ── Output ───────────────────────────────────────────────────────────────
  return nodes.map((n) => ({
    component: n.name,
    abbreviation: n.abbr,
    formula: n.originalFormula,
    amount: Math.round(n.value),
    is_flexible: false,
    pay_type: n.payType,
    isAdjustment: n.isAdjustment,
  }));
};
// last working eveluate fun dont touch this fun
// const evaluateComponents = (
//   templateComponents,
//   annualCTC,
//   flatValues = {},
//   isRestrictedPF = false,
// ) => {
//   const monthlyCTC = annualCTC / 12;
//   const normalizedFlatValues = flatValues || {};

//   // ─── HELPER ───────────────────────────────────────────────────────────────
//   // Build a case-insensitive context proxy so math.js variable lookups
//   // never fail due to casing. Instead of rewriting formulas, we intercept
//   // every variable lookup and normalize to uppercase.
//   //
//   // math.js scopes support a "get" trap via a plain object — but math.js
//   // actually just does ctx[varName] directly, so we use a Proxy.
//   const makeCtxProxy = (store) => {
//     return new Proxy(store, {
//       get(target, prop) {
//         if (typeof prop !== "string") return target[prop];
//         // Try exact first, then UPPERCASE, then case-insensitive scan
//         if (prop in target) return target[prop];
//         const up = prop.toUpperCase();
//         if (up in target) return target[up];
//         // last resort: scan keys case-insensitively
//         const found = Object.keys(target).find((k) => k.toUpperCase() === up);
//         return found !== undefined ? target[found] : undefined;
//       },
//       set(target, prop, value) {
//         // Always store in UPPERCASE so lookups are O(1)
//         target[prop.toUpperCase()] = value;
//         return true;
//       },
//       has(target, prop) {
//         if (typeof prop !== "string") return prop in target;
//         return (
//           prop in target ||
//           prop.toUpperCase() in target ||
//           Object.keys(target).some(
//             (k) => k.toUpperCase() === prop.toUpperCase(),
//           )
//         );
//       },
//     });
//   };

//   // ─── BUILD NODES ──────────────────────────────────────────────────────────
//   let nodes = [];
//   let balancingNode = null;
//   let grossNode = null;

//   templateComponents.forEach((templateComp) => {
//     const compDetails = templateComp.component_id;
//     if (!compDetails) return;

//     const name = (compDetails.name || "").toString().trim();
//     const abbr = (compDetails.abbreviation || name).trim();
//     const isPartOfGross = compDetails.part_of_gross === true;
//     const isPartOfCTC = compDetails.part_of_ctc === true;

//     let calcType = templateComp.calculation_type;
//     if (calcType === "Inherit" || !calcType)
//       calcType = compDetails.calculation_type;

//     const overrideVal =
//       normalizedFlatValues[abbr] ??
//       normalizedFlatValues[name] ??
//       normalizedFlatValues[abbr.toUpperCase()];
//     const hasOverride =
//       overrideVal !== undefined && overrideVal !== null && overrideVal !== "";

//     const isBalancing =
//       !hasOverride &&
//       (name.toLowerCase().includes("special") ||
//         calcType === "Balancing" ||
//         compDetails.formula_description === "Balancing");

//     const isPF =
//       name.toLowerCase().includes("pf") ||
//       name.toLowerCase().includes("provident");

//     const rawFormula = (
//       templateComp.formula_value ||
//       compDetails.formula_description ||
//       ""
//     )
//       .toString()
//       .trim();

//     let nodeType = "Formula";
//     let originalFormula = rawFormula;
//     let initialValue = 0;

//     if (isBalancing) {
//       nodeType = "Balancing";
//       originalFormula = "Balancing (CTC - Others)";
//     } else if (calcType === "Fixed" || hasOverride) {
//       nodeType = "Fixed";
//       originalFormula = hasOverride ? "Flat Amount" : rawFormula;
//       if (hasOverride) {
//         initialValue = Number(overrideVal);
//       } else {
//         try {
//           // Seed a small proxy just for this fixed eval
//           const tempStore = { CTC: monthlyCTC };
//           initialValue = math.evaluate(rawFormula, makeCtxProxy(tempStore));
//         } catch (_) {
//           initialValue = Number(rawFormula) || 0;
//         }
//       }
//     }

//     const node = {
//       name,
//       abbr,
//       nodeType,
//       formulaStr: rawFormula, // ← store RAW, no rewriting. Proxy handles casing.
//       originalFormula,
//       value: initialValue,
//       isPartOfGross,
//       isPartOfCTC,
//       isPF,
//       payType: compDetails.pay_type || "",
//     };

//     if (isBalancing) balancingNode = node;
//     nodes.push(node);
//   });

//   // ─── AUTO-INJECT GROSS NODE ───────────────────────────────────────────────
//   const hasManualGross = nodes.some(
//     (n) =>
//       n.name.toLowerCase().includes("gross") ||
//       n.abbr.toLowerCase().includes("gross"),
//   );

//   if (!hasManualGross) {
//     grossNode = {
//       name: "Gross Salary",
//       abbr: "GrossSalary",
//       nodeType: "GrossSum",
//       originalFormula: "Auto-Calculated (Sum of part_of_gross)",
//       value: 0,
//       isPartOfGross: false,
//       isPartOfCTC: false,
//       isPF: false,
//       payType: "Earning",
//     };
//     nodes.push(grossNode);
//   } else {
//     grossNode = nodes.find(
//       (n) =>
//         n.name.toLowerCase().includes("gross") ||
//         n.abbr.toLowerCase().includes("gross"),
//     );
//     grossNode.nodeType = "GrossSum";
//     grossNode.originalFormula = "Auto-Calculated (Sum of part_of_gross)";
//   }

//   // ─── SEED CONTEXT (case-insensitive Proxy) ────────────────────────────────
//   // The Proxy's setter normalizes all keys to UPPERCASE automatically.
//   // The Proxy's getter finds any key case-insensitively.
//   // So formulas can use ANY casing: Basic, BASIC, basic — all resolve.
//   const ctxStore = {};
//   const ctx = makeCtxProxy(ctxStore);

//   ctx["CTC"] = monthlyCTC;
//   ctx["GROSS"] = 0;
//   ctx["GrossSalary"] = 0; // proxy upcases to GROSSSALARY

//   nodes.forEach((n) => {
//     ctx[n.abbr] = n.value; // proxy stores as ABBR.toUpperCase()
//     ctx[n.name] = n.value; // fallback by name
//   });

//   // ─── ITERATIVE SOLVER ─────────────────────────────────────────────────────
//   //
//   //  CTC = Basic + Special + PF_Empr + ESIC_Empr + Gratuity
//   //
//   //  Circular chain:  Special → Gross → ESIC_Empr → Special
//   //  Converges in 3-5 passes.
//   //
//   //  Rule: payType "Deduction" nodes (PF Emp, ESIC Emp) are employee-side
//   //  deductions FROM gross. They must NEVER be added to the CTC balancing sum.

//   const MAX_ITERATIONS = 40;

//   for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
//     let changed = false;

//     // ── A: Formula nodes (PF, ESIC, Gratuity …) ─────────────────────────────
//     nodes.forEach((n) => {
//       if (n.nodeType !== "Formula") return;
//       try {
//         let newVal = math.evaluate(n.formulaStr, ctx);
//         if (!isFinite(newVal) || isNaN(newVal)) return;

//         if (isRestrictedPF && n.isPF) newVal = Math.min(newVal, 1800);

//         if (Math.abs(n.value - newVal) > 0.0001) {
//           n.value = newVal;
//           changed = true;
//         }
//         ctx[n.abbr] = n.value;
//         ctx[n.name] = n.value;
//       } catch (_) {
//         /* retry next iteration */
//       }
//     });

//     // ── B: Gross = sum of part_of_gross ──────────────────────────────────────
//     let newGross = 0;
//     nodes.forEach((n) => {
//       if (n.isPartOfGross && n.nodeType !== "GrossSum") newGross += n.value;
//     });
//     if (Math.abs(grossNode.value - newGross) > 0.0001) {
//       grossNode.value = newGross;
//       changed = true;
//     }
//     // Push under every alias formulas might reference
//     ctx["GROSS"] = newGross;
//     ctx["Gross"] = newGross;
//     ctx[grossNode.abbr] = newGross; // "GrossSalary"
//     ctx[grossNode.name] = newGross; // "Gross Salary"

//     // ── C: Special Allowance (Balancing) ─────────────────────────────────────
//     if (balancingNode) {
//       let total = 0;

//       nodes.forEach((n) => {
//         if (n === balancingNode) return;

//         // ❗ DO NOT include Gross
//         if (n.nodeType === "GrossSum") return;

//         // ❗ DO NOT include employee deductions
//         // if (n.payType === "Deduction") return;

//         // ✅ Only include actual CTC components
//         if (n.payType === "Earning" || n.payType === "Statutory Component") {
//           total += n.value;
//         }
//       });

//       const newSA = monthlyCTC - total;

//       if (Math.abs(newSA - balancingNode.value) > 0.0001) {
//         balancingNode.value = newSA;
//       }

//       ctx[balancingNode.abbr] = balancingNode.value;
//       ctx[balancingNode.name] = balancingNode.value;
//     }

//     if (!changed) break;
//   }

//   // ─── OUTPUT ───────────────────────────────────────────────────────────────
//   return nodes.map((n) => ({
//     component: n.name,
//     abbreviation: n.abbr,
//     formula: n.originalFormula,
//     amount: Math.round(n.value),
//     is_flexible: false,
//     pay_type: n.payType,
//   }));
// };

module.exports.getAllEmployeeSalaries = async (req, res) => {
  try {
    const { companyCode } = req.query;

    if (!companyCode) {
      return res.status(400).json({
        message: "Company Code is required.",
        success: false,
      });
    }

    const company = await Company.findOne({
      company_code: companyCode,
    }).select("_id");

    if (!company) {
      return res.status(404).json({
        message: "Company not found.",
        success: false,
      });
    }

    const companyEmployees = await Employee.find({
      company_id: company._id,
    }).select("employee_id");

    if (!companyEmployees || companyEmployees.length === 0) {
      return res.status(404).json({
        message: "No employees found for this company.",
        success: false,
        data: [],
      });
    }

    const employeeIds = companyEmployees.map((emp) => emp.employee_id);

    const allSalaries = await CTCStructure.find({
      employee_id: { $in: employeeIds },
      is_active: true,
    })
      .populate("salaryTemplate", "name")
      .sort({ createdAt: -1 });

    if (!allSalaries || allSalaries.length === 0) {
      return res.status(404).json({
        message: "No salary structures found for these employees.",
        success: false,
        data: [],
      });
    }

    res.status(200).json({
      message: "All employee salaries fetched successfully.",
      success: true,
      count: allSalaries.length,
      data: allSalaries,
    });
  } catch (error) {
    console.error("Error fetching employee salaries:", error);
    res.status(500).json({
      message: "Error fetching employee salaries.",
      success: false,
      error: error.message,
    });
  }
};

module.exports.getAllEmployeeVariableSalaries = async (req, res) => {
  try {
    const { companyCode } = req.query;

    if (!companyCode) {
      return res
        .status(400)
        .json({ message: "Company Code is required.", success: false });
    }

    // 1. Get Company ID
    const company = await Company.findOne({
      company_code: Number(companyCode),
    }).select("_id");
    if (!company) {
      return res
        .status(404)
        .json({ message: "Company not found.", success: false });
    }

    // 2. Fetch Active CTC structures for all employees in this company
    // We populate the salaryTemplate to get component definitions if needed,
    // but the breakup usually has what we need.
    const allSalaries = await CTCStructure.find({
      is_active: true,
      // Assuming employee_id is a string matching your Employee model
    })
      .populate({
        path: "salaryTemplate",
        select: "components",
      })
      .lean(); // Use lean for better performance since we are just reading

    if (!allSalaries || allSalaries.length === 0) {
      return res.status(200).json({ success: true, data: [] });
    }

    // 3. Filter only the Variable Components that are part of CTC/Gross
    // We map through each salary record and clean the componentBreakup
    const processedData = allSalaries.map((salary) => {
      // We filter the breakup to only include "Variable" items.
      // Note: If your CTCStructure doesn't store the 'variable_component' boolean,
      // we cross-reference the salaryTemplate components.
      const variableBreakup = salary.componentBreakup.filter((comp) => {
        // Find the original definition in the template to check the "variable" flag
        const definition = salary.salaryTemplate?.components?.find(
          (c) => c.component_id.toString() === comp.component_id?.toString(),
        );

        // Logic: Keep if it's explicitly marked as variable in the template
        // OR if it's the "Bonus" component you specifically mentioned
        return (
          comp.abbreviation === "Bonus" ||
          (definition && definition.variable_component === true)
        );
      });

      return {
        employee_id: salary.employee_id,
        ctc: salary.ctc,
        templateName: salary.salaryTemplate?.name,
        // Only return the components the HR needs to adjust
        variableComponents: variableBreakup.map((v) => ({
          component: v.component,
          abbreviation: v.abbreviation,
          currentAmount: v.amount,
          pay_type: v.pay_type,
        })),
      };
    });

    res.status(200).json({
      success: true,
      count: processedData.length,
      data: processedData,
    });
  } catch (error) {
    console.error("Error fetching salaries:", error);
    res.status(500).json({ success: false, error: error.message });
  }
};
// ADD THIS TO THE BOTTOM OF YOUR BACKEND CONTROLLER
module.exports.calculateDynamicPayroll = async (req, res) => {
  try {
    const { attendanceList, ctcList, adjustmentsMap } = req.body;

    const templateIds = [
      ...new Set(
        ctcList
          .map((c) => c.salaryTemplate?._id || c.salaryTemplate)
          .filter(Boolean),
      ),
    ];

    const templates = await SalaryTemplate.find({ _id: { $in: templateIds } })
      .populate({
        path: "components.component_id",
        model: "SalaryComponent",
        select:
          "name abbreviation formula_description calculation_type pay_type part_of_gross part_of_ctc",
      })
      .lean();

    const templatesMap = {};
    templates.forEach((t) => (templatesMap[t._id.toString()] = t));

    const employeeIds = attendanceList.map((a) => a.employee_id);
    const employees = await Employee.find({ employee_id: { $in: employeeIds } })
      .select("employee_id account_details")
      .lean();

    const empRestrictionMap = {};
    employees.forEach((e) => {
      empRestrictionMap[e.employee_id] =
        e.account_details?.restricted_basic_for_pf_calculation || false;
    });

    const processedPayroll = [];

    for (const attRecord of attendanceList) {
      const empId = attRecord.employee_id;
      const totalDays = attRecord.totalDays || 30;
      const payableDays = attRecord.payableDays || 0;
      const isRestrictedPF = empRestrictionMap[empId] || false;

      const ctcRecord = ctcList.find((c) => c.employee_id === empId);
      const empAdjustments = adjustmentsMap[empId] || [];
      if (!ctcRecord) continue;

      const tId = ctcRecord.salaryTemplate?._id || ctcRecord.salaryTemplate;
      const template = templatesMap[tId?.toString()];
      if (!template) continue;

      // ── 1. Merge template definitions (gives us formulas + metadata) ────
      const mergedComponents = mergeTemplateOverrides(template.components);

      // // ── 2. Build flatValues from the FROZEN saved breakup (pro-rated) ───
      // //       This is what locks Basic and SA in payroll mode.
      // const flatValues = {};
      // (ctcRecord.componentBreakup || []).forEach((saved) => {
      //   const key = saved.abbreviation || saved.component;
      //   if (!key) return;
      //   // Skip Gross — it gets recalculated
      //   if ((saved.component || "").toLowerCase().includes("gross")) return;
      //   // Pro-rate by attendance
      //   flatValues[key] = Math.round((saved.amount / totalDays) * payableDays);
      // });

      // ── 2. Build flatValues — ONLY freeze Basic and Special Allowance ────────
      //       Everything else (ESIC, PF, Gratuity, Gross) must re-calculate
      const FROZEN_COMPONENTS = ["basic", "special allowance", "special", "sa"];

      const flatValues = {};
      (ctcRecord.componentBreakup || []).forEach((saved) => {
        const compNameLower = (saved.component || "").toLowerCase().trim();
        const key = saved.abbreviation || saved.component;
        if (!key) return;

        // Skip Gross — always recalculated
        if (compNameLower.includes("gross")) return;

        // Only freeze Basic and Special Allowance
        const isFrozen = FROZEN_COMPONENTS.some((f) =>
          compNameLower.includes(f),
        );
        if (!isFrozen) return;

        // Pro-rate by attendance
        flatValues[key] = Math.round((saved.amount / totalDays) * payableDays);
      });

      // ── 3. Apply adjustment overrides into flatValues ───────────────────
      //       If Bonus is in savedBreakup AND in adjustments → override amount
      //       If it's brand new (xw, hhh) → inject as a new component below
      const newComponentAdjustments = []; // adjustments NOT in saved breakup

      empAdjustments.forEach((adj) => {
        const adjNameLower = (adj.component_name || "").toLowerCase().trim();
        const savedMatch = (ctcRecord.componentBreakup || []).find(
          (s) => (s.component || "").toLowerCase().trim() === adjNameLower,
        );

        if (savedMatch) {
          // Override the frozen amount — solver will use this
          const key = savedMatch.abbreviation || savedMatch.component;
          flatValues[key] = parseFloat(adj.amount) || 0;
        } else {
          // Brand new component — will be injected after mergedComponents
          newComponentAdjustments.push(adj);
        }
      });

      // ── 4. Build injected component list ────────────────────────────────
      //       Start from template (carries formula strings for ESIC/PF)
      //       then append any truly new adjustment components
      let injectedComponents = mergedComponents.map((mc) => ({ ...mc }));

      let directNetPayAdditions = 0; // Type C adjustments

      newComponentAdjustments.forEach((adj) => {
        const isEarning = (adj.type || "").toLowerCase().includes("earning");
        const amt = parseFloat(adj.amount) || 0;
        const partOfGross = adj.part_of_gross === true || isEarning; // default: earnings hit gross
        const partOfCTC = false;

        if (!partOfGross && !partOfCTC) {
          // Type C: straight to net pay, skip the solver
          directNetPayAdditions += isEarning ? amt : -amt;
          return;
        }

        injectedComponents.push({
          isAdjustment: true,
          calculation_type: "Fixed",
          formula_value: String(amt),
          component_id: {
            name: adj.component_name || "Adjustment",
            abbreviation: (adj.component_name || "ADJ")
              .substring(0, 6)
              .toUpperCase(),
            calculation_type: "Fixed",
            pay_type: isEarning ? "Earning" : "Deduction",
            part_of_gross: partOfGross,
            part_of_ctc: partOfCTC,
            formula_description: String(amt),
          },
        });
      });

      // ── 5. Run the solver in PAYROLL MODE ───────────────────────────────
      //       flatValues has frozen Basic + SA + overridden variable amounts
      //       isPayrollMode = true → SA is treated as Fixed, never re-balanced
      const effectiveAnnualCTC =
        (ctcRecord.ctc / 12 / totalDays) * payableDays * 12;

      const evaluatedBreakup = evaluateComponents(
        injectedComponents,
        effectiveAnnualCTC,
        flatValues,
        isRestrictedPF,
        true, // ← PAYROLL MODE
      );

      // ── 6. Accumulate totals ─────────────────────────────────────────────
      let finalGrossEarnings = 0;
      let totalDeductions = 0;
      const processedComponents = [];

      evaluatedBreakup.forEach((comp) => {
        const isDeduction = comp.pay_type?.toLowerCase() === "deduction";

        if (comp.component.toLowerCase().includes("gross")) {
          finalGrossEarnings = comp.amount;
        } else if (isDeduction) {
          totalDeductions += comp.amount;
        }

        const isAdj = empAdjustments.some(
          (a) =>
            (a.component_name || "").toLowerCase() ===
            comp.component.toLowerCase(),
        );

        processedComponents.push({
          name: comp.component,
          type: comp.pay_type,
          monthlyAmount: comp.amount,
          calculatedAmount: comp.amount,
          isAdjustment: isAdj || comp.isAdjustment,
        });
      });

      processedPayroll.push({
        employee_id: empId,
        name: attRecord.employee_name,
        totalDays,
        payableDays,
        grossEarnings: finalGrossEarnings,
        grossDeductions: totalDeductions,
        netPay: finalGrossEarnings - totalDeductions + directNetPayAdditions,
        details: processedComponents,
      });
    }

    return res.status(200).json({ success: true, data: processedPayroll });
  } catch (error) {
    console.error("Calculate Dynamic Payroll Error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports.createCTCStructure = async (req, res) => {
  try {
    const { employee_id, ctc, salaryTemplateId } = req.body;
    const template = await SalaryTemplate.findById(salaryTemplateId)
      .populate("components.component_id")
      .lean();

    // Merge overrides
    const mergedComponents = mergeTemplateOverrides(template.components);

    // Run solver with isPayrollMode = false (Allows Balancing SA)
    const breakup = await evaluateComponents(
      mergedComponents,
      Number(ctc),
      req.body.flatValues || {},
      false,
      false,
    );

    const newCTC = new CTCStructure({
      employee_id,
      ctc,
      salaryTemplate: salaryTemplateId,
      is_active: true,
      componentBreakup: breakup.map((b) => ({
        component: b.name,
        amount: b.amount,
        pay_type: b.type,
      })),
    });
    await newCTC.save();
    res.status(201).json({ success: true, data: newCTC });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports.previewBreakup = async (req, res) => {
  try {
    const { templateId, ctc } = req.params;

    // ⭐ FIX 1: Extract employeeId from the query
    let { flatValues, employee_id, employeeId } = req.query;
    console.log("employee_id", employee_id);
    if (!templateId || !ctc) {
      return res.status(400).json({
        message: "templateId and ctc are required in params",
      });
    }

    if (flatValues) {
      try {
        flatValues = JSON.parse(flatValues);
      } catch (e) {
        return res.status(400).json({ message: "Invalid flatValues format" });
      }
    }

    const targetEmployeeId = employee_id || employeeId;

    let isRestrictedPF = false;
    if (targetEmployeeId) {
      const employee = await Employee.findOne({
        employee_id: targetEmployeeId,
      }).lean();
      if (employee) {
        isRestrictedPF =
          employee.account_details?.restricted_basic_for_pf_calculation ||
          false;
      }
    }

    const template = await SalaryTemplate.findById(templateId)
      .populate({
        path: "components.component_id",
        model: "SalaryComponent",
        select:
          "name abbreviation formula_description calculation_type paid_component fixed_component pay_type part_of_gross part_of_ctc",
      })
      .lean();

    if (!template) {
      return res.status(404).json({ message: "Template not found" });
    }

    const mergedComponents = mergeTemplateOverrides(template.components);

    // ⭐ FIX 3: Pass the dynamic isRestrictedPF flag
    const components = await evaluateComponents(
      mergedComponents,
      Number(ctc),
      flatValues,
      isRestrictedPF,
    );

    return res.status(200).json({ data: components });
  } catch (err) {
    console.error("Error in preview:", err.message);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

module.exports.calculateUserMonthlySalary = async (req, res) => {
  try {
    const { attendanceData, month, year } = req.body;

    if (
      !month ||
      !year ||
      !attendanceData ||
      !Array.isArray(attendanceData) ||
      attendanceData.length === 0
    ) {
      return res.status(400).json({
        message:
          "Month, Year and valid attendance data array are required in the request.",
      });
    }

    const calculatedSalaries = [];

    for (const record of attendanceData) {
      const employee_id = record.employee_Id?.trim();
      const present_days = record.totalPresents;

      if (!employee_id || present_days === undefined) {
        console.warn(`Skipping invalid record: ${JSON.stringify(record)}`);
        continue;
      }

      const monthStart = new Date(year, month - 1, 1);
      const monthEnd = new Date(year, month - 1, getDaysInMonth(month, year));

      // ⭐ Fetch Employee to check PF restriction
      const employee = await Employee.findOne({ employee_id }).lean();
      const isRestrictedPF =
        employee?.account_details?.restricted_basic_for_pf_calculation || false;

      const ctcStructure = await CTCStructure.findOne({
        employee_id: employee_id,
        valid_from: { $lte: monthEnd },
        $or: [
          { valid_to: { $gte: monthStart } },
          { valid_to: { $exists: false } },
        ],
      })
        .populate({
          path: "salaryTemplate",
          populate: {
            path: "components.component_id",
            model: "SalaryComponent",
          },
        })
        .sort({ valid_from: -1 })
        .limit(1)
        .lean(); // Using lean

      if (!ctcStructure || !ctcStructure.salaryTemplate) {
        console.warn(
          `No CTC/salary template found for ${employee_id} in ${month}/${year}`,
        );
        calculatedSalaries.push({
          employee_id,
          status: "Skipped",
          message: "No active CTC or Salary Template found.",
          total_gross_salary_for_month: 0,
          component_breakup: [],
        });
        continue;
      }

      const annualCTC = ctcStructure.ctc;
      const templateComponents = mergeTemplateOverrides(
        ctcStructure.salaryTemplate.components,
      );
      const daysInMonth = getDaysInMonth(month, year);
      const perDaySalary = annualCTC / 12 / daysInMonth;
      const grossMonthlySalaryForMonth = perDaySalary * present_days;
      const annualEffectiveCTC = grossMonthlySalaryForMonth * 12;

      // ⭐ Pass isRestrictedPF dynamically based on the employee
      const componentBreakup = await evaluateComponents(
        templateComponents,
        annualEffectiveCTC,

        {},
        isRestrictedPF,
      );

      calculatedSalaries.push({
        employee_id,
        annual_ctc: annualCTC,
        present_days,
        lop_days: daysInMonth - present_days,
        month,
        year,
        gross_monthly_salary_base_on_attendance: Math.round(
          grossMonthlySalaryForMonth,
        ),
        component_breakup: componentBreakup,
      });
    }

    return res.status(200).json({
      message: "Monthly salaries calculated successfully.",
      success: true,
      data: calculatedSalaries,
    });
  } catch (error) {
    console.error("Error calculating salaries:", error);
    return res.status(500).json({
      message: "Internal server error.",
      error: error.message,
    });
  }
};

module.exports.createCTCStructure = async (req, res) => {
  try {
    const { employee_id, ctc, salaryTemplateId, companyCode } = req.body;

    if (!employee_id || !ctc || !salaryTemplateId) {
      return res.status(400).json({ message: "Missing required fields." });
    }

    const company = await Company.findOne({ company_code: companyCode });
    if (!company) {
      return res.status(404).json({
        message: "Company not found",
        success: false,
      });
    }

    const employee = await Employee.findOne({ employee_id }).lean();
    if (!employee) {
      return res.status(404).json({
        message: "Employee ID not found",
        success: false,
      });
    }

    await CTCStructure.updateMany(
      { employee_id: employee_id, is_active: true },
      { $set: { is_active: false } },
    );

    // ⭐ Added .lean()
    const template = await SalaryTemplate.findById(salaryTemplateId)
      .populate({
        path: "components.component_id",
        model: "SalaryComponent",
        select:
          "name abbreviation formula_description calculation_type paid_component fixed_component pay_type part_of_gross part_of_ctc",
      })
      .lean();

    if (!template) {
      return res.status(404).json({ message: "Salary Template not found" });
    }

    // ⭐ Extract the PF restriction flag
    const isRestrictedPF =
      employee.account_details?.restricted_basic_for_pf_calculation || false;

    // ⭐ Merge overrides safely
    const mergedComponents = mergeTemplateOverrides(template.components);

    // ⭐ Pass the restriction flag
    let componentBreakup = await evaluateComponents(
      mergedComponents,
      Number(ctc),
      req.body.flatValues || {},
      isRestrictedPF,
    );

    if (
      Array.isArray(req.body.componentBreakup) &&
      req.body.componentBreakup.length
    ) {
      componentBreakup = req.body.componentBreakup.map((c) => ({
        component: c.component || c.name || c.label || "",
        abbreviation: c.abbreviation || "",
        formula: (c.formula || "").toString(),
        amount: Number(c.amount) || 0,
        is_flexible: !!c.is_flexible,
        pay_type: c.pay_type || "",
      }));
    } else if (req.body.flatValues) {
      for (const comp of componentBreakup) {
        const key = comp.abbreviation || comp.component;
        const userInput = req.body.flatValues[key];
        if (userInput && comp.formula === "Flat Amount") {
          comp.amount = Math.round(Number(userInput));
        }
      }
    }

    const newCTC = new CTCStructure({
      employee_id,
      ctc,
      salaryTemplate: salaryTemplateId,
      is_active: true,
      componentBreakup,
    });

    await newCTC.save();

    return res.status(201).json({
      message: "CTC structure created successfully.",
      success: true,
      data: newCTC,
    });
  } catch (error) {
    console.error("Error creating CTC:", error);
    res.status(500).json({ message: "Internal server error." });
  }
};
module.exports.downloadBulkCTCTemplate = async (req, res) => {
  try {
    const { companyCode, salaryTemplateId } = req.query;

    if (!companyCode || !salaryTemplateId) {
      return res.status(400).json({
        success: false,
        message: "companyCode and salaryTemplateId are required.",
      });
    }
    const company = await Company.findOne({
      company_code: Number(companyCode),
    });
    if (!company) {
      return res
        .status(404)
        .json({ success: false, message: "Company not found." });
    }

    const employees = await Employee.find({ company_id: company._id })
      .select("employee_id employee_details.name")
      .sort({ employee_id: 1 });

    if (!employees || employees.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: "No employees found." });
    }

    // ⭐ Added .lean()
    const template = await SalaryTemplate.findById(salaryTemplateId)
      .populate({
        path: "components.component_id",
        model: "SalaryComponent",
        select:
          "name abbreviation formula_description calculation_type paid_component fixed_component pay_type part_of_gross part_of_ctc",
      })
      .lean();

    if (!template) {
      return res
        .status(404)
        .json({ success: false, message: "Template not found." });
    }

    // ⭐ Merge overrides
    const mergedComponents = mergeTemplateOverrides(template.components);
    const fixedComponents = [];

    // mergedComponents.forEach((tc) => {
    //   const compDetails = tc.component_id;
    //   if (!compDetails) return;

    //   if (tc.calculation_type === "Fixed") {
    //     // ⭐ Safely extract name to avoid .trim() crash
    //     const componentName = (compDetails.name || "").toString().trim();
    //     if (componentName) {
    //       fixedComponents.push(componentName);
    //     }
    //   }
    // });
    mergedComponents.forEach((tc) => {
      const compDetails = tc.component_id;
      if (!compDetails) return;

      const calcType =
        tc.calculation_type && tc.calculation_type !== "Inherit"
          ? tc.calculation_type
          : compDetails.calculation_type;

      const isVariable = tc.variable_component === true;
      const isBalancing =
        calcType === "Balancing" ||
        compDetails.formula_description === "Balancing" ||
        (compDetails.name || "").toLowerCase().includes("special");

      // Only add columns for Fixed components that are NOT variable
      // and NOT balancing (auto-calculated). Everything else is derived from CTC.
      if (calcType === "Fixed" && !isVariable && !isBalancing) {
        const componentName = (compDetails.name || "").toString().trim();
        if (componentName) {
          fixedComponents.push(componentName);
        }
      }
    });

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Bulk CTC Upload");

    const headers = ["Employee Code", "Employee Name", "Annual CTC"];
    fixedComponents.forEach((compName) => headers.push(compName));

    const headerRow = worksheet.addRow(headers);
    headerRow.eachCell((cell) => {
      cell.font = { bold: true };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE0E0E0" },
      };
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
    });

    worksheet.columns.forEach((col, i) => {
      if (i === 1) col.width = 30;
      else col.width = 20;
    });

    employees.forEach((emp) => {
      const rowData = [
        emp.employee_id,
        emp.employee_details?.name || "N/A",
        "",
      ];
      fixedComponents.forEach(() => rowData.push(""));

      const dataRow = worksheet.addRow(rowData);
      dataRow.eachCell({ includeEmpty: true }, (cell) => {
        cell.border = {
          top: { style: "thin" },
          left: { style: "thin" },
          bottom: { style: "thin" },
          right: { style: "thin" },
        };
      });
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=Bulk_CTC_Template_${template.name.replace(/\s+/g, "_")}.xlsx`,
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Template Download Error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports.previewBulkCTCUpload = async (req, res) => {
  let filePath = null;
  try {
    if (!req.file) return res.status(400).json({ message: "No file uploaded" });
    filePath = req.file.path;

    const { companyCode, salaryTemplateId } = req.body;

    if (!companyCode || !salaryTemplateId) {
      throw new Error("Missing companyCode or salaryTemplateId");
    }

    const company = await Company.findOne({ company_code: companyCode }).select(
      "_id",
    );
    if (!company) throw new Error("Company not found");

    // ⭐ Fetch all employees for this company in one go to check PF restrictions efficiently
    const employeesData = await Employee.find({ company_id: company._id })
      .select("employee_id account_details.restricted_basic_for_pf_calculation")
      .lean();

    const empRestrictionMap = {};
    employeesData.forEach((e) => {
      empRestrictionMap[e.employee_id] =
        e.account_details?.restricted_basic_for_pf_calculation || false;
    });

    // ⭐ Added .lean()
    const template = await SalaryTemplate.findById(salaryTemplateId)
      .populate({
        path: "components.component_id",
        model: "SalaryComponent",
        select:
          "name abbreviation formula_description calculation_type paid_component fixed_component pay_type part_of_gross part_of_ctc",
      })
      .lean();

    if (!template) throw new Error("Salary Template not found");

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    const worksheet = workbook.getWorksheet(1);

    const headerRow = worksheet.getRow(1);
    const columnMap = {};
    headerRow.eachCell((cell, colNumber) => {
      columnMap[cell.value.toString().trim()] = colNumber;
    });

    if (!columnMap["Employee Code"] || !columnMap["Annual CTC"]) {
      throw new Error(
        "Invalid template. Missing 'Employee Code' or 'Annual CTC' columns.",
      );
    }

    const previewData = [];
    const failedRows = [];

    // const mergedComponents = mergeTemplateOverrides(template.components);

    // ⭐ Merge overrides
    const mergedComponents = mergeTemplateOverrides(template.components);

    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;

      const employeeId = row.getCell(columnMap["Employee Code"]).value;
      const employeeName =
        row.getCell(columnMap["Employee Name"]).value || "N/A";
      let ctc = row.getCell(columnMap["Annual CTC"]).value;

      if (!employeeId || !ctc) return;
      if (typeof ctc === "object" && ctc.result) ctc = ctc.result;
      ctc = Number(ctc);

      if (isNaN(ctc) || ctc <= 0) {
        failedRows.push({
          employeeId,
          employeeName,
          reason: "Invalid CTC amount",
        });
        return;
      }

      // Determine restriction for this specific row
      const isRestrictedPF = empRestrictionMap[employeeId.toString()] || false;

      const flatValues = {};
      Object.keys(columnMap).forEach((headerName) => {
        if (
          headerName !== "Employee Code" &&
          headerName !== "Employee Name" &&
          headerName !== "Annual CTC"
        ) {
          let val = row.getCell(columnMap[headerName]).value;
          if (val !== null && val !== undefined) {
            if (typeof val === "object" && val.result) val = val.result;
            flatValues[headerName] = Number(val);
          }
        }
      });

      // ⭐ Pass the employee's restriction flag here
      const componentBreakup = evaluateComponents(
        mergedComponents,
        ctc,
        flatValues,
        isRestrictedPF,
      );

      previewData.push({
        employee_id: employeeId.toString(),
        employee_name: employeeName.toString(),
        ctc: ctc,
        componentBreakup: componentBreakup,
      });
    });

    await fs.promises.unlink(filePath);

    res.status(200).json({
      success: true,
      message: "Preview generated successfully",
      templateId: salaryTemplateId,
      previewData,
      failedRows,
    });
  } catch (error) {
    if (filePath && fs.existsSync(filePath))
      await fs.promises.unlink(filePath).catch(() => {});
    console.error("Preview Upload Error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports.confirmAndSaveBulkCTC = async (req, res) => {
  try {
    const { verifiedData, salaryTemplateId } = req.body;

    if (
      !verifiedData ||
      !Array.isArray(verifiedData) ||
      verifiedData.length === 0
    ) {
      return res
        .status(400)
        .json({ success: false, message: "No verified data provided." });
    }
    if (!salaryTemplateId) {
      return res
        .status(400)
        .json({ success: false, message: "Template ID is missing." });
    }

    const deactivateOperations = [];
    const newCtcRecords = [];

    verifiedData.forEach((row) => {
      deactivateOperations.push({
        updateMany: {
          filter: { employee_id: row.employee_id, is_active: true },
          update: { $set: { is_active: false } },
        },
      });

      newCtcRecords.push({
        employee_id: row.employee_id,
        ctc: row.ctc,
        salaryTemplate: salaryTemplateId,
        is_active: true,
        componentBreakup: row.componentBreakup,
      });
    });

    if (deactivateOperations.length > 0) {
      await CTCStructure.bulkWrite(deactivateOperations);
    }

    if (newCtcRecords.length > 0) {
      await CTCStructure.insertMany(newCtcRecords);
    }

    return res.status(200).json({
      success: true,
      message: `Successfully saved ${newCtcRecords.length} CTC structures.`,
    });
  } catch (error) {
    console.error("Bulk Save Error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};
