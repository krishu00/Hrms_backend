const nodemailer = require("nodemailer");
const { mail_template } = require("../mail templates/request");
const { response_template } = require("../mail templates/response");
const { reminder_template } = require("../mail templates/reminder");
const { revoke_template } = require("../mail templates/revoke");
const { escalation_to_hr_template } = require("../mail templates/hr_template");

module.exports.sendMailToUser = async (data, mail_type) => {
  try {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST, // "smtppro.zoho.com"
      port: process.env.SMTP_PORT, // 465
      secure: process.env.SMTP_SECURE === "true", // true for SSL
      auth: {
        user: process.env.BOT_EMAIL_ID, // no-reply@vnggroup.co.uk
        pass: process.env.BOT_EMAIL_PASSWORD, // App Password
      },
    });

    let template;

    if (mail_type === "request") {
      template = mail_template(data);
    } else if (mail_type === "response") {
      template = response_template(data);
    } else if (mail_type === "revoke") {
      template = revoke_template(data);
    } else if (mail_type === "reminder") {
      template = reminder_template(data);
    } else if (mail_type == "hr_template") {
      template = escalation_to_hr_template(data);
    }

    const mailOptions = {
      from: process.env.BOT_EMAIL_ID,
      to:
        process.env.ENV === "PROD"
          ? data.reciever_email_id
          : process.env.RECEIVER_EMAIL_FOR_TEST,
      subject: data.request_type,
      html: template,
    };

    const info = await transporter.sendMail(mailOptions);

    return info; // Return the info object for further use if needed
  } catch (error) {
    console.log("Error sending email:", error);
 
    throw error; // Re-throw the error to be caught by the caller function
  }
};
