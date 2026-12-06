/**
 * Issykkul.Biz → e-mail to the agency about new claims, listings, reviews and transfer requests.
 * Google Apps Script web app, run as admin@issykkul.biz (script.google.com → New project → paste this →
 * Deploy → New deployment → Web app: Execute as "Me", Who has access "Anyone" → copy the URL).
 * The database (supabase/migrations/0017_email_notify.sql) posts {subject, text} to that URL;
 * the URL is stored in Supabase Vault as "notify_webhook_url" (secret: only the database knows it).
 * Since Dec 2026 it may also post {to, subject, text}: a tourist's inquiry goes straight to the host's e-mail
 * (0037_start_form.sql). Without "to" the letter goes to TO. After editing: Deploy → Manage deployments →
 * edit (pencil) → Version: New version → Deploy (the URL stays the same).
 */
const TO = "info@issykkul.biz";

function doPost(e) {
  const d = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  const subject = String(d.subject || "Issykkul.Biz").slice(0, 200);
  const text = String(d.text || "").slice(0, 5000);
  const to = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(d.to || "")) ? String(d.to) : TO;
  MailApp.sendEmail({ to: to, subject: subject, body: text, name: "Issykkul.Biz", replyTo: TO });
  return ContentService.createTextOutput("ok");
}

/** Run once from the editor (▶ Run → test) to allow sending mail and check that a letter arrives. */
function test() {
  MailApp.sendEmail({ to: TO, subject: "Issykkul.Biz: проверка уведомлений", body: "Если вы это видите — уведомления настроены.", name: "Issykkul.Biz" });
}
