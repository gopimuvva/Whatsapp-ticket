const { Client, LocalAuth } = require('whatsapp-web.js');
const puppeteer = require('puppeteer');
const express = require('express');
const QRCode = require('qrcode');
const axios = require('axios');
const pdf = require('pdf-parse');

const app = express();
const PORT = process.env.PORT || 3000;
const WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbxs2aUalI2REQ-4oGYIME0yIDx5ORdsHtodjb3IOVp3Rt5JOB9bMz25rYAuy3P0d-y5/exec';

let latestQr = '';
let statusText = 'Starting WhatsApp... Refresh page in 10 seconds.';

app.get('/', async (req, res) => {
    if (latestQr) {
        const qrImg = await QRCode.toDataURL(latestQr);
        res.send(`<h3>Scan this QR with WhatsApp Business -> Linked Devices:</h3><img src="${qrImg}" style="width:300px;"/>`);
    } else {
        res.send(`<h3>${statusText}</h3>`);
    }
});

app.listen(PORT, () => console.log('Server running on port ' + PORT));

const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        executablePath: puppeteer.executablePath(),
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    }
});

client.on('qr', qr => { latestQr = qr; });
client.on('ready', () => {
    latestQr = '';
    statusText = 'WhatsApp Connected 24/7! Listening for group PDFs...';
    console.log(statusText);
});

client.on('message_create', async msg => {
    try {
        let textContent = msg.body || '';
        if (msg.hasMedia) {
            const media = await msg.downloadMedia();
            if (media && media.mimetype === 'application/pdf') {
                const pdfData = await pdf(Buffer.from(media.data, 'base64'));
                textContent += '\n' + pdfData.text;
            }
        }
        if (msg.hasMedia || /flight|ticket|pnr|indigo|air india|akasa|hyderabad|hyd/i.test(textContent)) {
            await axios.post(WEBHOOK_URL, {
                artistName: 'WhatsApp Ticket PDF',
                rawText: textContent.substring(0, 4000)
            });
            console.log('Saved to Google Sheet!');
        }
    } catch (err) {
        console.error('Error:', err.message);
    }
});

client.initialize();
