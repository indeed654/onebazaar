// Minimal SMTP sender (no dependencies). Implicit TLS, e.g. Gmail on port 465 with an app password.
const net = require('node:net');
const tls = require('node:tls');

const env = () => process.env;
// Links in emails come from SITE_URL only, never from the request, so they cannot be poisoned.
const ready = () => Boolean(env().SMTP_HOST && env().SITE_URL && env().MAIL_FROM);

function send(to, subject, text) {
  const { SMTP_HOST:host, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM:from, SMTP_SECURE } = env();
  const port = +SMTP_PORT || 465;
  if (!/^[^\s<>,;]+@[^\s<>,;]+$/.test(to)) return Promise.reject(new Error('bad recipient'));
  // Plain connections are allowed only to this machine (local relay or tests)
  const plain = SMTP_SECURE === '0' && ['127.0.0.1','localhost'].includes(host);
  return new Promise((ok, no) => {
    const sock = plain ? net.connect(port, host) : tls.connect({ port, host, servername:host });
    let buf = '', step = 0;
    const body = [`From: OneBazaar <${from}>`, `To: <${to}>`, `Subject: ${subject.replace(/[\r\n]/g,' ')}`, `Date: ${new Date().toUTCString()}`,
      'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '',
      Buffer.from(text).toString('base64').replace(/.{76}/g, '$&\r\n')].join('\r\n');
    const steps = [[220, 'EHLO onebazaar'], [250, SMTP_USER ? 'AUTH PLAIN ' + Buffer.from(`\0${SMTP_USER}\0${SMTP_PASS}`).toString('base64') : 'NOOP'],
      [SMTP_USER ? 235 : 250, `MAIL FROM:<${from}>`], [250, `RCPT TO:<${to}>`], [250, 'DATA'], [354, body + '\r\n.'], [250, 'QUIT']];
    const fail = e => { sock.destroy(); no(e); };
    sock.setTimeout(15000, () => fail(new Error('SMTP timeout')));
    sock.on('error', fail);
    sock.on('data', d => {
      buf += d;
      const last = buf.match(/(?:^|\n)(\d{3}) [^\n]*\r?\n$/);
      if (!last || step >= steps.length) return;
      buf = '';
      const [code, command] = steps[step++];
      if (+last[1] !== code) return fail(new Error('SMTP refused with code ' + last[1]));
      sock.write(command + '\r\n');
      if (step === steps.length) { sock.end(); ok(); }
    });
  });
}
module.exports = { ready, send };
