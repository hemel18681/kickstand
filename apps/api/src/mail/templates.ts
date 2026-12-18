/** Plain functions, so each client's branding is a small, reviewable change. */
export interface MailContent {
  subject: string;
  text: string;
  html: string;
}

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function layout(title: string, body: string, action: { label: string; url: string }, footer: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f3f1ec;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#1b1f2a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #dedad1;border-radius:10px">
<tr><td style="padding:28px 32px">
<p style="margin:0 0 20px;font-weight:700;letter-spacing:.02em">Kickstand</p>
<h1 style="margin:0 0 12px;font-size:20px">${escape(title)}</h1>
<p style="margin:0 0 24px;line-height:1.5">${body}</p>
<p style="margin:0 0 24px"><a href="${escape(action.url)}" style="display:inline-block;background:#2b3fd1;color:#ffffff;text-decoration:none;padding:11px 18px;border-radius:7px;font-weight:600">${escape(action.label)}</a></p>
<p style="margin:0;font-size:13px;color:#5b6170;line-height:1.5">${footer}<br>If the button doesn't work, paste this link into your browser:<br>${escape(action.url)}</p>
</td></tr></table></td></tr></table></body></html>`;
}

export function verifyEmail(name: string, url: string): MailContent {
  return {
    subject: 'Confirm your email for Kickstand',
    text: `Hi ${name},\n\nConfirm your email address to finish setting up your account:\n${url}\n\nThe link works for 24 hours.`,
    html: layout('Confirm your email', `Hi ${escape(name)}, confirm your email address to finish setting up your account.`, { label: 'Confirm email', url }, 'The link works for 24 hours.'),
  };
}

export function resetPassword(name: string, url: string): MailContent {
  return {
    subject: 'Reset your Kickstand password',
    text: `Hi ${name},\n\nSomeone asked to reset your password. If it was you, choose a new one here:\n${url}\n\nThe link works once, for 1 hour. If it wasn't you, you can ignore this email.`,
    html: layout('Reset your password', `Hi ${escape(name)}, someone asked to reset your password. If it was you, choose a new one below.`, { label: 'Choose a new password', url }, "The link works once, for 1 hour. If it wasn't you, you can ignore this email."),
  };
}

export function invitation(orgName: string, inviterName: string, role: string, url: string): MailContent {
  return {
    subject: `${inviterName} invited you to ${orgName} on Kickstand`,
    text: `${inviterName} invited you to join ${orgName} as ${role}.\n\nAccept the invitation:\n${url}\n\nThe invitation works for 7 days.`,
    html: layout(`Join ${orgName}`, `${escape(inviterName)} invited you to join <strong>${escape(orgName)}</strong> as ${escape(role)}.`, { label: 'Accept invitation', url }, 'The invitation works for 7 days.'),
  };
}
