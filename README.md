# OneBazaar

Local marketplace website. Node.js 22.13+ and SQLite (built into Node). No packages to install.

## Run on your computer
    npm start          # http://localhost:3000
    npm test

## Make yourself admin
Register on the site, then:

    npm run make-admin -- nitgod10@gmail.com

/admin covers listings, users, reports, verification requests, reviews, categories, homepage text and photos, and contact messages.

## Add your photos
In /admin, upload to the nine "Homepage photos" spaces. Use only photos you took or have the right to use,
ideally portrait or 4:3, of real Indian streets, homes, shops and people who agreed to appear.
An empty space shows a matching listing photo if there is one, otherwise an original illustration from public/art.
Listings without photos also show an illustration, labelled as one.

## Design system
- Type: Instrument Serif (headlines) and Inter (interface), both hosted locally under the SIL Open Font License.
- Colour: the tokens at the top of public/style.css.

## Settings (environment variables)
| Setting | Value |
|---|---|
| NODE_ENV | `production` (secure cookies; needs HTTPS) |
| SITE_URL | `https://www.onebazaar.cc` (used in emails, sitemap and share links) |
| DATA_DIR | a folder on a persistent disk (database, photos, backups) |
| PORT | defaults to 3000 |
| TRUST_PROXY | `1`, only if behind exactly one reverse proxy |
| SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM | email sending, see below |
| SOCIAL_INSTAGRAM, SOCIAL_FACEBOOK, SOCIAL_X, SOCIAL_YOUTUBE, SOCIAL_LINKEDIN | profile links, hidden until set |

Never put passwords in the code or in the ZIP. Set them on the server.

## Email (password reset and email confirmation)
Needs SITE_URL, SMTP_HOST and MAIL_FROM. The connection is TLS on port 465 (STARTTLS on 587 is not supported).
For Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=465, SMTP_USER=your address, SMTP_PASS=a Google "app password", MAIL_FROM=the same address.
Without these settings no email is sent. An admin can instead create a one-time reset link under Admin > Users.
Tested against a local test mail server only, so send yourself a reset email after setup.

## Deploy (Ubuntu VPS)
Static and serverless hosting will not work: the site needs a running Node process and a disk that survives restarts.

1. Install Node 22.13 or newer. Unzip the project to /srv/onebazaar.
2. Create a user and data folder:

        sudo useradd -r onebazaar && sudo mkdir -p /var/lib/onebazaar && sudo chown onebazaar /var/lib/onebazaar

3. Put the settings in /etc/onebazaar.env (one NAME=value per line), then `sudo chmod 600 /etc/onebazaar.env`.
4. Create /etc/systemd/system/onebazaar.service:

        [Service]
        User=onebazaar
        WorkingDirectory=/srv/onebazaar
        EnvironmentFile=/etc/onebazaar.env
        ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning server.js
        Restart=always
        [Install]
        WantedBy=multi-user.target

5. `sudo systemctl enable --now onebazaar`
6. Put HTTPS in front. With Caddy, the Caddyfile is:

        www.onebazaar.cc {
            reverse_proxy localhost:3000
        }

   Set TRUST_PROXY=1.
7. Register on the site, then run (with the same data folder):

        sudo -u onebazaar DATA_DIR=/var/lib/onebazaar npm run make-admin -- nitgod10@gmail.com

8. Point the domain to the server only after backing up your current site. Its accounts and listings are not imported.

Back up DATA_DIR daily.

## Upgrading an existing copy
Stop the site, copy DATA_DIR somewhere safe, replace the code, start it. The database is migrated on start, and a
`backup-before-v1-*.db` file is written first if it has users. To roll back, restore your copy of DATA_DIR with the old code.

## Where things are
- server.js: request handling and security
- src/pages.js, src/account.js, src/engage.js, src/admin.js: pages
- src/db.js: database and migrations; src/query.js: search; src/mail.js: email
- src/ui.js: shared components
- src/data.js: categories, cities, contact details
- src/photos.js: homepage photo spaces
- public/style.css: design system
