const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Middlewares
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.raw({ type: 'image/jpeg', limit: '20mb' }));

// Store connected clients
const mobileClients = new Set();
let esp32Client = null;

// WebSocket handling
wss.on('connection', (ws) => {
  console.log('New WebSocket client');

  ws.on('message', (msg) => {
    try {
      const data = JSON.parse(msg);

      if (data.type === 'mobile_register') {
        ws.device = 'mobile';
        mobileClients.add(ws);
        console.log('📱 Mobile registered');

      } else if (data.type === 'esp32_register') {
        ws.device = 'esp32';
        esp32Client = ws;
        console.log('📷 ESP32 registered');

      } else if (data.type === 'video_frame' && ws.device === 'esp32') {

        const frameData = JSON.stringify({
          type: 'video_frame',
          frame: data.frame,
          timestamp: Date.now()
        });

        mobileClients.forEach(client => {
          if (client.readyState === WebSocket.OPEN) {
            client.send(frameData);
          }
        });
      }

    } catch (err) {
      console.log('Invalid WebSocket message', err);
    }
  });

  ws.on('close', () => {
    if (ws.device === 'mobile') mobileClients.delete(ws);
    if (ws.device === 'esp32') esp32Client = null;
  });
});

// HTTP endpoint for ESP32 frame upload
app.post('/api/frame', (req, res) => {
  const frameBuffer = req.body;
  if (!frameBuffer) return res.status(400).json({ error: "No image buffer" });

  const base64 = frameBuffer.toString('base64');

  const message = JSON.stringify({
    type: "video_frame",
    frame: base64,
    timestamp: Date.now()
  });

  let count = 0;
  mobileClients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
      count++;
    }
  });

  console.log(`Frame forwarded → ${count} mobile clients`);
  res.json({ success: true, clients: count });
});

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: "Server running ✔️",
    esp32Connected: esp32Client !== null,
    mobileClients: mobileClients.size
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🚀 Server Live on ${PORT}`);
});
