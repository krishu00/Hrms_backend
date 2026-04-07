const path = require("path");

module.exports.reset_password_template = (data) => {
  const rootDirectory = path.resolve(__dirname, "..");
  const fullPath = path.join(rootDirectory, data.logo_url);
  console.log(fullPath);

  return `<!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Reset Your Password</title>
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
        margin: 50px auto;
        background-color: #fff;
        padding: 30px;
        border-radius: 8px;
        box-shadow: 0 4px 8px rgba(0,0,0,0.1);
      }
      .header {
        display: flex;
        align-items: center;
        margin-bottom: 30px;
      }
      .logo {
        height: 70px;
        margin-right: 20px;
      }
      h1 {
        margin: 0;
        color: #333;
      }
      .content {
        margin-bottom: 30px;
        color: #555;
        line-height: 1.6;
      }
      .button-container {
        text-align: center;
      }
      .reset-button {
        display: inline-block;
        background-color: #007bff;
        color: #fff;
        padding: 12px 25px;
        text-decoration: none;
        border-radius: 5px;
        font-weight: bold;
      }
      .note {
        font-size: 0.9em;
        color: #777;
        margin-top: 20px;
      }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header">
        <img class="logo" src="${fullPath}" alt="Your Company Logo">
        <h1>Reset Your Password</h1>
      </div>

      <div class="content">
        <p>Hello ${data.user_name || 'User'},</p>
        <p>You have requested to reset your password. Please click the button below to proceed:</p>
      </div>

      <div class="button-container">
        <a class="reset-button" href="${data.reset_link}">Reset Password</a>
      </div>

      <div class="content">
        <p>If you did not request a password reset, please ignore this email. Your password will remain unchanged.</p>
      </div>

      <p class="note">This password reset link is valid for a limited time. If the link expires, you will need to request a new password reset.</p>
    </div>
  </body>
  </html>`;
};