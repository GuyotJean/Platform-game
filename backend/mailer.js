const nodemailer = require('nodemailer');

let transporter = null;

async function getTransporter() {
    if (transporter) return transporter;

    const host = process.env.SMTP_HOST;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (host && user && pass) {
        // Use user-provided SMTP server
        transporter = nodemailer.createTransport({
            host: host,
            port: parseInt(process.env.SMTP_PORT || '587', 10),
            secure: process.env.SMTP_SECURE === 'true',
            auth: {
                user: user,
                pass: pass
            }
        });
        console.log(`[mailer] Configured SMTP server: ${host}`);
    } else {
        // Fallback: create mock/test transporter or log to console
        console.log('[mailer] No SMTP credentials configured. Codes will be printed directly to the server terminal.');
        transporter = null;
    }

    return transporter;
}

/**
 * Sends a 6-digit verification code to the target email.
 * If SMTP is configured, sends the email.
 * Always prints the code to the console for easy development/testing.
 */
async function sendVerificationEmail(email, code) {
    const from = process.env.EMAIL_FROM || '"Neon Gravity" <no-reply@neongravity.local>';
    const subject = `Your Neon Gravity Verification Code: ${code}`;
    
    // Always print to console so development is seamless
    console.log('\n======================================================');
    console.log(`📧 [EMAIL VERIFICATION]`);
    console.log(`   To:      ${email}`);
    console.log(`   Code:    ${code}`);
    console.log(`   Expires: 10 minutes`);
    console.log('======================================================\n');

    const htmlContent = `
    <div style="background-color: #0d0f1a; color: #ffffff; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 30px; border-radius: 12px; max-width: 500px; margin: 0 auto; border: 1px solid #00e5ff; box-shadow: 0 0 20px rgba(0, 229, 255, 0.2);">
        <h1 style="color: #00e5ff; text-align: center; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 10px;">Neon Gravity</h1>
        <p style="text-align: center; color: #8892b0; margin-top: 0;">Account Verification</p>
        <hr style="border: 0; height: 1px; background: rgba(0, 229, 255, 0.3); margin: 20px 0;" />
        <p style="font-size: 16px; line-height: 1.5; color: #ccd6f6;">
            Welcome, runner! Use the verification code below to confirm your email and activate your account:
        </p>
        <div style="text-align: center; margin: 30px 0;">
            <span style="display: inline-block; background: rgba(0, 229, 255, 0.1); border: 2px dashed #00e5ff; color: #00e5ff; font-size: 32px; font-weight: bold; letter-spacing: 8px; padding: 15px 30px; border-radius: 8px;">
                ${code}
            </span>
        </div>
        <p style="font-size: 14px; color: #8892b0; text-align: center;">
            This code will expire in <strong>10 minutes</strong>. If you did not request this code, you can safely ignore this email.
        </p>
    </div>
    `;

    const transport = await getTransporter();
    if (transport) {
        try {
            const info = await transport.sendMail({
                from: from,
                to: email,
                subject: subject,
                text: `Your Neon Gravity verification code is: ${code} (expires in 10 minutes).`,
                html: htmlContent
            });
            console.log(`[mailer] Email sent successfully to ${email}. MessageId: ${info.messageId}`);
            return { sent: true, messageId: info.messageId };
        } catch (err) {
            console.error(`[mailer] Failed to send email via SMTP:`, err.message);
            // Don't crash: since the code is printed in console, return sent: true for dev
            return { sent: false, error: err.message };
        }
    }

    return { sent: true, note: 'Code logged to server console (SMTP not configured)' };
}

module.exports = {
    sendVerificationEmail
};
