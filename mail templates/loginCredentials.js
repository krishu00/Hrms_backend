const nodemailer = require("nodemailer");
const jwt = require("jsonwebtoken");
require("dotenv").config();

// Create a transporter object
// let transporter = nodemailer.createTransport({
//   service: `${process.env.SERVICE}`,
//   host: `${process.env.HOST}`,
//   secure: true,
//   auth: {
//     user: `${process.env.BOT_EMAIL_ID}`,
//     pass: `${process.env.BOT_EMAIL_PASSWORD}`,
//   },
// });
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: process.env.SMTP_PORT,
  secure: process.env.SMTP_SECURE === "true", // true for 465, false for 587
  auth: {
    user: process.env.BOT_EMAIL_ID,
    pass: process.env.BOT_EMAIL_PASSWORD,
  },
});
// async function sendLoginCredentials(
//   personalEmail,
//   emailID,
//   password,
//   employeeCode,
//   companyName,
//   name
// ) {
//   console.log(
//     "Sending login credentials to",
//     personalEmail,
//     emailID,
//     password,
//     employeeCode,
//     companyName,
//     name
//   );

//   // HTML and CSS template for email
//   const htmlContent = `
//         <!DOCTYPE html>
//         <html lang="en">
//         <head>
//             <meta charset="UTF-8">
//             <meta name="viewport" content="width=device-width, initial-scale=1.0">
//             <title>Employee Credentials</title>
//             <style>
//                 body {
//                     font-family: Arial, sans-serif;
//                     background-color: #f4f4f4;
//                     color: #333;
//                 }
//                 .container {
//                     max-width: 600px;
//                     margin: 0 auto;
//                     background-color: #fff;
//                     padding: 20px;
//                     border-radius: 8px;
//                     box-shadow: 0 0 10px rgba(0, 0, 0, 0.1);
//                 }
//                 h2 {
//                     color: #007bff;
//                 }
//                 .credential-box {
//                     margin: 20px 0;
//                     background-color: #f9f9f9;
//                     padding: 10px;
//                     border-radius: 5px;
//                     border: 1px solid #ddd;
//                 }
//                 .credential-box p {
//                     margin: 5px 0;
//                 }
//                 .footer {
//                     margin-top: 20px;
//                     font-size: 12px;
//                     color: #888;
//                 }
//             </style>
//         </head>
//         <body>
//             <div class="container">
//                 <h2>Welcome to ${companyName}!</h2>
//                 <p>Hello ${name},</p>
//                 <p>We are pleased to provide you with your login credentials for accessing your employee portal.</p>
//                 <div class="credential-box">
//                     <p><strong>Email ID:</strong> ${emailID}</p>
//                     <p><strong>Password:</strong> ${password}</p>
//                     <p><strong>Employee Code:</strong> ${employeeCode}</p>
//                 </div>
//                 <p>For security reasons, we recommend that you change your password as soon as possible after logging in for the first time.</p>
//                 <div class="footer">
//                     <p>If you have any questions, feel free to contact HR at ${process.env.BOT_EMAIL_ID}.</p>
//                     <p>Best regards,</p>
//                     <p>${companyName}</p>
//                 </div>
//             </div>
//         </body>
//         </html>
//     `;

//   // Set up the email options
//   let mailOptions = {
//     from: `${process.env.BOT_EMAIL_ID}`,
//     to: personalEmail,
//     subject: "Your Employee Login Credentials",
//     html: htmlContent, // Email body in HTML
//   };

//   // Send email
//   transporter.sendMail(mailOptions, (error, info) => {
//     if (error) {
//       console.log("Error sending email:", error);
//     } else {
//       console.log("Email sent:", info.response);
//     }
//   });
// }

// Function to send password reset link

async function sendLoginCredentials(
  personalEmail,
  emailID,
  password,
  employeeCode,
  companyName,
  name
) {
  console.log(
    "Sending login credentials to",
    personalEmail,
    emailID,
    password,
    employeeCode,
    companyName,
    name
  );

  // const hrmsUrl = "https://hrms.teamerge.in";
  const hrmsUrl = `${process.env.HRMS_MAIL_LINK}`;

console.log("hrmsUrl" ,hrmsUrl);


  const htmlContent = `
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Employee Credentials</title>
            <style>
                body {
                    font-family: Arial, sans-serif;
                    background-color: #f4f4f4;
                    color: #333;
                }
                .container {
                    max-width: 600px;
                    margin: 0 auto;
                    background-color: #fff;
                    padding: 20px;
                    border-radius: 8px;
                    box-shadow: 0 0 10px rgba(0, 0, 0, 0.1);
                }
                h2 {
                    color: #007bff;
                }
                .credential-box {
                    margin: 20px 0;
                    background-color: #f9f9f9;
                    padding: 10px;
                    border-radius: 5px;
                    border: 1px solid #ddd;
                }
                .credential-box p {
                    margin: 5px 0;
                }
                .login-link {
                    margin-top: 10px;
                    display: block;
                    text-align: center;
                }
                .login-link a {
                    background-color: #007bff;
                    color: #fff;
                    padding: 10px 20px;
                    text-decoration: none;
                    border-radius: 4px;
                }
                .footer {
                    margin-top: 20px;
                    font-size: 12px;
                    color: #888;
                }
            </style>
        </head>
        <body>
            <div class="container">
                <h2>Welcome to ${companyName}!</h2>
                <p>Hello ${name},</p>
                <p>We are pleased to provide you with your login credentials for accessing your employee portal.</p>
                <div class="credential-box">
                    <p><strong>Email ID:</strong> ${emailID}</p>
                    <p><strong>Password:</strong> ${password}</p>
                    <p><strong>Employee Code:</strong> ${employeeCode}</p>
                </div>
                <div class="login-link">
                    <a href="${hrmsUrl}" target="_blank">Login to Manas Portal</a>
                </div>
                <p>For security reasons, we recommend that you change your password as soon as possible after logging in for the first time.</p>
                <div class="footer">
                    <p>If you have any questions, feel free to contact HR at ${process.env.BOT_EMAIL_ID}.</p>
                    <p>Best regards,</p>
                    <p>${companyName}</p>
                </div>
            </div>
        </body>
        </html>
    `;

  let mailOptions = {
    from: `${process.env.BOT_EMAIL_ID}`,
    to: emailID,
    subject: "Your Employee Login Credentials",
    html: htmlContent,
  };

  transporter.sendMail(mailOptions, (error, info) => {
    if (error) {
      console.log("Error sending email:", error);
    } else {
      console.log("Email sent:", info.response);
    }
  });
}

async function sendPasswordResetLink(email, resetToken) {
  console.log("Sending password reset link to", email);

  const resetLink = `${process.env.RESET_PASSWORD_PAGE_URL}?token=${resetToken}`; // Construct the URL
  console.log("reset link : ", resetLink);

  const htmlContent = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Password Reset</title>
          <style>
              body {
                  font-family: Arial, sans-serif;
                  background-color: #f4f4f4;
                  color: #333;
              }
              .container {
                  max-width: 600px;
                  margin: 0 auto;
                  background-color: #fff;
                  padding: 20px;
                  border-radius: 8px;
                  box-shadow: 0 0 10px rgba(0, 0, 0, 0.1);
              }
              h2 {
                  color: #007bff;
              }
              .reset-link-box {
                  margin: 20px 0;
                  background-color: #f9f9f9;
                  padding: 10px;
                  border-radius: 5px;
                  border: 1px solid #ddd;
                  text-align: center;
              }
              .reset-link-box a {
                  display: inline-block;
                  padding: 10px 20px;
                  background-color: #007bff;
                  color: #fff;
                  text-decoration: none;
                  border-radius: 5px;
              }
              .footer {
                  margin-top: 20px;
                  font-size: 12px;
                  color: #888;
              }
          </style>
      </head>
      <body>
          <div class="container">
              <h2>Password Reset Request</h2>
              <p>Hello,</p>
              <p>You have requested to reset your password. Please click the link below to proceed:</p>
              <div class="reset-link-box">
                  <a href="${resetLink}">Reset Password</a>
              </div>
              <p>If you did not request a password reset, please ignore this email.</p>
              <div class="footer">
                  <p>If you have any questions, feel free to contact HR at ${process.env.BOT_EMAIL_ID}.</p>
                  <p>Best regards,</p>
                  <p>Your Company</p>
              </div>
          </div>
      </body>
      </html>
  `;

  let mailOptions = {
    from: `${process.env.BOT_EMAIL_ID}`,
    to: email,
    subject: "Password Reset Link",
    html: htmlContent,
  };

  transporter.sendMail(mailOptions, (error, info) => {
    if (error) {
      console.log("Error sending password reset link:", error);
    } else {
      console.log("Password reset link sent:", info.response);
    }
  });
}

module.exports = { sendLoginCredentials, sendPasswordResetLink };
