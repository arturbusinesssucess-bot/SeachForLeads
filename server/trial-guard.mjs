// Impede que a mesma pessoa ganhe o teste grátis várias vezes.
import crypto from 'node:crypto';

const GMAIL = new Set(['gmail.com', 'googlemail.com']);

// Serviços de e-mail temporário mais conhecidos. Subdomínios deles também são barrados.
const DISPOSABLE = new Set(`
10minutemail.com 10minutemail.net 10minemail.com 20minutemail.com 
burnermail.io byom.de correotemporal.org crazymailing.com deadaddress.com discard.email
discardmail.com discardmail.de disposablemail.com dispostable.com dropmail.me
emailfake.com emailondeck.com emailtemporanea.net emailtemporario.com.br
fakeinbox.com fakemail.net fakemailgenerator.com getairmail.com getnada.com
gmailnator.com grr.la guerrillamail.biz guerrillamail.com guerrillamail.de guerrillamail.info
guerrillamail.net guerrillamail.org guerrillamailblock.com harakirimail.com
inboxbear.com inboxkitten.com incognitomail.org jetable.org
linshiyouxiang.net mail-temp.com mail.tm mail7.io mailcatch.com maildrop.cc
mailinator.com mailinator.net mailinator2.com mailnesia.com mailnull.com mailpoof.com
mailsac.com mailtemp.info mailto.plus minuteinbox.com moakt.cc moakt.com moakt.ws
mohmal.com mytemp.email mytrashmail.com nada.email nowmymail.com onetimeemail.net
sharklasers.com spam4.me spamgourmet.com spambox.us temp-mail.io temp-mail.org
temp-mail.ru tempail.com tempemail.net tempinbox.com tempmail.com tempmail.dev
tempmail.email tempmail.lol tempmail.net tempmail.ninja tempmail.plus tempmailaddress.com
tempmailo.com tempr.email throwawaymail.com tmail.ws tmailor.com tmpmail.net tmpmail.org
trash-mail.com trashmail.com trashmail.de trashmail.io trashmail.me trashmail.net
wegwerfmail.de yopmail.com yopmail.fr yopmail.net cool.fr.nf jetable.fr.nf
`.trim().split(/\s+/u));

function parts(email) {
  const clean = String(email).trim().toLowerCase();
  const at = clean.lastIndexOf('@');
  return [clean.slice(0, at), clean.slice(at + 1)];
}

/** No Gmail, pontos e o que vem depois do "+" não mudam a caixa de entrada. */
export function normalizeEmail(email) {
  const [local, domain] = parts(email);
  if (!GMAIL.has(domain)) return `${local}@${domain}`;
  return `${local.split('+')[0].replaceAll('.', '')}@gmail.com`;
}

export function isDisposableEmail(email) {
  const labels = parts(email)[1].split('.');
  return labels.some((_label, index) => DISPOSABLE.has(labels.slice(index).join('.')));
}

// Guardado no lugar do e-mail, para o registro sobreviver à exclusão da conta.
export function trialKey(email) {
  return crypto.createHash('sha256').update(`sfl-trial-used:v1:${normalizeEmail(email)}`).digest('hex');
}

/** Reserva o teste para esta pessoa. Retorna false se ela já usou. */
export async function claimTrial(sql, email) {
  // Contas anteriores a este registro contam como teste já usado.
  const [, domain] = parts(email);
  const domains = GMAIL.has(domain) ? [...GMAIL] : [domain];
  const rows = await sql`SELECT email_key FROM sfl_cakto_subscriptions
    WHERE split_part(email_key, '@', 2) = ANY(${domains}::text[])`;
  const key = trialKey(email);
  if (rows.some((row) => trialKey(row.email_key) === key)) return false;
  const claimed = await sql`INSERT INTO sfl_trial_used (email_hash) VALUES (${key})
    ON CONFLICT DO NOTHING RETURNING email_hash`;
  return claimed.length > 0;
}

export async function releaseTrial(sql, email) {
  await sql`DELETE FROM sfl_trial_used WHERE email_hash = ${trialKey(email)}`;
}

/** Antes de apagar uma conta: se ela já teve plano ou teste, isso continua registrado. */
export async function rememberTrialBeforeDelete(sql, email, userId) {
  const rows = await sql`SELECT email_key FROM sfl_cakto_subscriptions
    WHERE lower(email_key) = ${email} OR lower(customer_email) = ${email} OR user_id = ${userId}`;
  if (!rows.length) return;
  const keys = [...new Set([email, ...rows.map((row) => row.email_key)].map(trialKey))];
  await sql`INSERT INTO sfl_trial_used (email_hash) SELECT unnest(${keys}::text[]) ON CONFLICT DO NOTHING`;
}
