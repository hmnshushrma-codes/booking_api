export async function sendOtpEmail(
  to: string,
  otp: string,
  apiKey: string
): Promise<boolean> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Noir Salon <noreply@oyenino.com>",
        to,
        subject: "Your password reset code",
        html: `
          <div style="font-family: sans-serif; max-width: 400px; margin: 0 auto; padding: 24px;">
            <h2 style="color: #333;">Password Reset</h2>
            <p>Your verification code is:</p>
            <h1 style="letter-spacing: 8px; font-size: 36px; text-align: center; background: #f5f5f5; padding: 16px; border-radius: 8px;">${otp}</h1>
            <p style="color: #666;">This code expires in 10 minutes.</p>
            <p style="color: #999; font-size: 12px;">If you didn't request this, ignore this email.</p>
          </div>
        `,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
