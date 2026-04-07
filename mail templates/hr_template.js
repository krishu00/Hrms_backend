const path = require("path");

module.exports.escalation_to_hr_template = (data) => {
  const rootDirectory = path.resolve(__dirname, "..");
  const fullPath = path.join(rootDirectory, data.logo_url);
  console.log(fullPath);

  return `<!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title> ${data.request_type}</title>
      <style>
        /* CSS resets */
        body {
          margin: 0;
          padding: 0;
          font-family: Arial, sans-serif;
          background-color: #f4f4f4;
        }
        .container {
          width: 500px;
          margin: 30px auto;
          background-color: #fff;
          padding: 30px;
          border-radius: 8px;
          box-shadow: 0 4px 8px rgba(0,0,0,0.1);
          border: 1px solid #e0e0e0;
        }
        .header {
          display: flex;
          align-items: center;
          margin-bottom: 20px;
        }
        .logo {
          height: 70px;
          margin-right: 20px;
        }
        h1 {
          color: #d9534f; /* Red color for urgency */
          margin-top: 0;
          margin-bottom: 15px;
        }
        h2 {
          color: #333;
          margin-bottom: 10px;
        }
        p {
          color: #555;
          line-height: 1.6;
          margin-bottom: 15px;
        }
        .info-item {
          margin-bottom: 10px;
          color: #777;
        }
        .urgent {
          font-weight: bold;
          color: #d9534f;
        }
        .footer {
          margin-top: 25px;
          padding-top: 15px;
          border-top: 1px solid #eee;
          color: #777;
          font-size: 0.9em;
          text-align: center;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <img class="logo" src="${fullPath}" alt="Company Logo">
          <h1><span class="urgent">Urgent:</span> No Action on ${data.request_type}</h1>
        </div>

        <h2>Regarding Pending Request:</h2>
        <p class="info-item"><span style="font-weight: bold;">Request Type:</span> ${data.request_type}</p>
        <p class="info-item"><span style="font-weight: bold;">Request ID:</span> ${data.request_data?._id}</p>
        <p class="info-item"><span style="font-weight: bold;">Raised By:</span> ${data.requested_by}</p>
        ${data.requested_to ? `<p class="info-item"><span style="font-weight: bold;">Assigned To (Approver):</span> ${data.requested_to}</p>` : ''}
        <p class="info-item"><span style="font-weight: bold;">Raised On:</span> ${data?.request_data?.raised_on.toLocaleString("en-US", { year: "numeric", month: "long", day: "numeric" })}</p>
        <p class="info-item"><span style="font-weight: bold;">Action Link:</span> <a href="${data.request_link}">${data.request_link}</a></p>

        <p>This is an urgent notification as no action has been taken on the above <span class="urgent">${data.request_type}</span> request after multiple reminders to the assigned approver.</p>
        <p>Please review the request details and take necessary action to ensure timely processing.</p>

        <div class="footer">
          This is an automated notification. Please do not reply to this email.
        </div>
      </div>
    </body>
    </html>`;
};