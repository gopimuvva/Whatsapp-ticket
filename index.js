const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, downloadMediaMessage, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const pino = require('pino');
const express = require('express');
const QRCode = require('qrcode');
const axios = require('axios');
const pdf = require('pdf-parse');

const app = express();
const PORT = process.env.PORT || 3000;
const WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbxs2aUalI2REQ-4oGYIME0yIDx5ORdsHtodjb3IOVp3Rt5JOB9bMz25rYAuy3P0d-y5/exec';

let latestQr = '';
let statusText = 'Starting WhatsApp... Auto-refreshing in 5 seconds.';

app.get('/', async (req, res) => {
    if (latestQr) {
        const qrImg = await QRCode.toDataURL(latestQr);
        res.send(`<h3>Scan this QR with WhatsApp Business -> Linked Devices:</h3><img src="${qrImg}" style="width:300px;"/><script>setTimeout(()=>location.reload(), 15000);</script>`);
    } else {
        res.send(`<h3>${statusText}</h3><script>setTimeout(()=>location.reload(), 5000);</script>`);
    }
});

app.listen(PORT, () => console.log('Server running on port ' + PORT));

async function startWhatsApp() {
    try {
        const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys');
        const { version } = await fetchLatestBaileysVersion();
        const sock = makeWASocket({
            version,
            auth: state,
            logger: pino({ level: 'silent' }),
            browser: ['Ubuntu', 'Chrome', '20.0.04'],
            syncFullHistory: false
        });

        sock.ev.on('creds.update', saveCreds);

        sock.ev.on('connection.update', (update) => {
            const { connection, lastDisconnect, qr } = update;
            if (qr) latestQr = qr;
            if (connection === 'open') {
                latestQr = '';
                statusText = 'WhatsApp Connected 24/7! Listening for group PDFs...';
                console.log(statusText);
            }
            if (connection === 'close') {
                const code = lastDisconnect?.error?.output?.statusCode;
                statusText = 'Reconnecting... (Code: ' + code + ')';
                if (code !== DisconnectReason.loggedOut) {
                    setTimeout(startWhatsApp, 3000);
                }
            }
        });

        sock.ev.on('messages.upsert', async ({ messages }) => {
            for (const msg of messages) {
                try {
                    if (!msg.message) continue;
                    const doc = msg.message.documentMessage || msg.message.documentWithCaptionMessage?.message?.documentMessage;
                    let textContent = msg.message.conversation || msg.message.extendedTextMessage?.text || doc?.caption || '';

                    if (doc && doc.mimetype === 'application/pdf') {
                        const buffer = await downloadMediaMessage(msg, 'buffer', {});
                        const pdfData = await pdf(buffer);
                        textContent += '\n' + pdfData.text;
                    }

                    if (doc || /flight|ticket|pnr|indigo|air india|akasa|hyderabad|hyd/i.test(textContent)) {
                        await axios.post(WEBHOOK_URL, {
                            artistName: 'WhatsApp Ticket PDF',
                            rawText: textContent.substring(0, 4000)
                        });
                        console.log('Saved to Google Sheet!');
                    }
                } catch (err) {
                    console.error('Error:', err.message);
                }
            }
        });
    } catch (e) {
        statusText = 'Error: ' + e.message;
        setTimeout(startWhatsApp, 5000);
    }
}

startWhatsApp();
