const { Resend } = require('resend');

const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
const rawFromEmail = (process.env.RESEND_FROM_EMAIL || '').trim();
const fromEmail = !rawFromEmail || rawFromEmail === 'on-boarding@resend.dev'
  ? 'onboarding@resend.dev'
  : rawFromEmail;

let resend = null;
if (resendApiKey) {
  resend = new Resend(resendApiKey);
}

const ROLE_LABELS = {
  angajat: 'Angajat (Personal Intern)',
  colaborator: 'Colaborator / Agent Asigurări',
  observator: 'Observator (Audit Read-Only)',
  lector: 'Lector / Administrator LMS'
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Helper central pentru trimiterea emailurilor prin Resend cu tratarea explicită a { data, error }
 */
async function sendResendEmail({ to, subject, html, simulatedLog }) {
  if (!resend) {
    console.warn(`[Resend Simulat] ${simulatedLog}`);
    return {
      success: false,
      simulated: true,
      error: 'RESEND_API_KEY nu este configurat pe server (mod simulat).'
    };
  }

  try {
    const response = await resend.emails.send({
      from: fromEmail,
      to,
      subject,
      html
    });

    if (response?.error) {
      const errorMsg = response.error.message || response.error.name || 'Eroare necunoscută Resend';
      console.error(`❌ Eroare API Resend către ${to} (from: ${fromEmail}):`, response.error);
      return {
        success: false,
        simulated: false,
        error: errorMsg,
        errorCode: response.error.name || null
      };
    }

    return {
      success: true,
      simulated: false,
      messageId: response?.data?.id || null,
      data: response?.data || response
    };
  } catch (error) {
    const errorMsg = error?.message || 'Excepție la conectarea cu Resend';
    console.error(`❌ Excepție la trimiterea emailului prin Resend către ${to}:`, error);
    return {
      success: false,
      simulated: false,
      error: errorMsg
    };
  }
}

/**
 * Trimite credențialele inițiale sau resetate către un utilizator
 */
async function sendWelcomeEmail({ email, fullName, password, role }) {
  const roleLabel = ROLE_LABELS[role] || role;
  const appUrl = process.env.APP_URL || 'https://asig-lms-app.onrender.com';

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 24px;">
      <h2 style="color: #1e3a8a; border-bottom: 2px solid #3b82f6; padding-bottom: 8px;">Bun venit în Platforma de Instruire și Examinare</h2>
      <p>Stimate/Stimat&#259; <strong>${escapeHtml(fullName)}</strong>,</p>
      <p>A fost creat contul dumneavoastră pe platforma de instruire profesională continuă a brokerului de asigurări.</p>
      <div style="background-color: #f8fafc; border-left: 4px solid #3b82f6; padding: 16px; margin: 20px 0;">
        <p style="margin: 4px 0;"><strong>Rol alocat:</strong> ${escapeHtml(roleLabel)}</p>
        <p style="margin: 4px 0;"><strong>Email utilizator:</strong> ${escapeHtml(email)}</p>
        <p style="margin: 4px 0;"><strong>Parolă inițială:</strong> <code style="background: #e2e8f0; padding: 2px 6px; border-radius: 4px; font-weight: bold; color: #b91c1c;">${escapeHtml(password)}</code></p>
      </div>
      <p>Vă rugăm să accesați platforma și să parcurgeți cursurile obligatorii și testele periodice de examinare (prag de promovare 70%):</p>
      <p style="text-align: center; margin: 30px 0;">
        <a href="${escapeHtml(appUrl)}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Accesează Platforma LMS</a>
      </p>
      <p style="font-size: 13px; color: #64748b;">Notă de securitate: Vă recomandăm să schimbați parola după prima autentificare. Toate încercările de examinare și sesiunile de instruire sunt înregistrate în conformitate cu normele de audit.</p>
    </div>
  `;

  return sendResendEmail({
    to: email,
    subject: 'Credențiale acces Platformă Instruire & Examinare Broker Asigurări',
    html,
    simulatedLog: `Email către ${email} cu parola inițială generată`
  });
}

/**
 * Trimite notificare lectorilor când există întrebări offline în sălile de curs
 */
async function sendLecturerQuestionAlert({ lecturerEmail, studentName, courseTitle, questionText }) {
  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: auto; padding: 20px;">
      <h3 style="color: #1e40af;">Întrebare nouă în Sala Virtuală de Curs</h3>
      <p>Cursantul <strong>${escapeHtml(studentName)}</strong> a adresat o întrebare în cursul <strong>${escapeHtml(courseTitle)}</strong>:</p>
      <blockquote style="background: #f1f5f9; padding: 12px; border-left: 4px solid #64748b; font-style: italic;">
        "${escapeHtml(questionText)}"
      </blockquote>
      <p>Vă rugăm să vă autentificați în panoul de Lector pentru a oferi răspunsul de specialitate.</p>
    </div>
  `;

  return sendResendEmail({
    to: lecturerEmail,
    subject: `[Întrebare Cursant] ${courseTitle}`,
    html,
    simulatedLog: `Notificare Lector ${lecturerEmail} despre întrebare de la ${studentName}`
  });
}

/**
 * Notificare lectori pentru actualizarea anuală din 1 Decembrie
 */
async function sendAnnualUpdateNotification({ lecturerEmail, targetYear, proceduresCount }) {
  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
      <h2 style="color: #15803d;">Actualizare Legislativă Anuală Finalizată (${escapeHtml(targetYear)})</h2>
      <p>Stimate Lector,</p>
      <p>Conform calendarului anual din <strong>1 Decembrie</strong>, motorul de inteligență artificială a scanat modificările legislative recente din România (Legea 236/2018 - distribuția în asigurări, Normele ASF, Legea 129/2019 - SBFT, Regulamentul GDPR și Codul Civil).</p>
      <p>Au fost generate cu succes <strong>${escapeHtml(proceduresCount)} proiecte noi de proceduri</strong> în dosarul anului <strong>${escapeHtml(targetYear)}</strong>.</p>
      <p>Pașii următori:</p>
      <ol>
        <li>Accesați dosarul anului ${escapeHtml(targetYear)}.</li>
        <li>Revizuiți și validați noile proceduri.</li>
        <li>Generați noile cursuri și seturile de 12 întrebări de examinare.</li>
        <li>Publicați-le pentru a înlocui automat cursurile din anul precedent.</li>
      </ol>
    </div>
  `;

  return sendResendEmail({
    to: lecturerEmail,
    subject: `[Automatizare 1 Decembrie] Proiectele de proceduri pentru anul ${targetYear} sunt pregătite`,
    html,
    simulatedLog: `Notificare 1 Decembrie către ${lecturerEmail} pentru anul ${targetYear}`
  });
}

async function getEmailDiagnostics(messageIds = []) {
  const info = {
    hasApiKey: !!resendApiKey,
    apiKeyPrefix: resendApiKey ? `${resendApiKey.slice(0, 6)}...` : null,
    rawFromEmail: rawFromEmail || null,
    effectiveFromEmail: fromEmail,
    appUrl: process.env.APP_URL || 'https://asig-lms-app.onrender.com',
    domains: null,
    domainsError: null,
    emailStatuses: []
  };

  if (!resend) return info;

  try {
    const domRes = await resend.domains.list();
    if (domRes?.error) {
      info.domainsError = domRes.error.message || domRes.error.name;
    } else {
      info.domains = domRes?.data?.data || domRes?.data || [];
    }
  } catch (err) {
    info.domainsError = err.message;
  }

  for (const id of messageIds.slice(0, 5)) {
    if (!id) continue;
    try {
      const emailRes = await resend.emails.get(id);
      if (emailRes?.error) {
        info.emailStatuses.push({ id, error: emailRes.error.message || emailRes.error.name });
      } else {
        info.emailStatuses.push({
          id,
          to: emailRes.data?.to,
          from: emailRes.data?.from,
          last_event: emailRes.data?.last_event,
          created_at: emailRes.data?.created_at
        });
      }
    } catch (err) {
      info.emailStatuses.push({ id, error: err.message });
    }
  }

  return info;
}

module.exports = {
  sendWelcomeEmail,
  sendLecturerQuestionAlert,
  sendAnnualUpdateNotification,
  getEmailDiagnostics
};
