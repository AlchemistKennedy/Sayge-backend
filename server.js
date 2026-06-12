// ============================================================
//  Sayge Backend — secure proxy for Anthropic + ElevenLabs
//  Keeps your API keys hidden. Your website talks to THIS,
//  and this talks to Anthropic and ElevenLabs.
// ============================================================

const express = require('express');
const cors = require('cors');

const app = express();

// Read keys & settings from Render's environment (NEVER hard-coded here)
const ANTHROPIC_API_KEY  = process.env.ANTHROPIC_API_KEY;
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY;
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID || 'uIZsnBL0YK1S5j69bAih';

// Which website is allowed to use this backend.
// Set ALLOWED_ORIGIN in Render to your real domain to lock it down.
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';

app.use(cors({ origin: ALLOWED_ORIGIN }));
app.use(express.json({ limit: '1mb' }));

// Sayge's personality / guardrails
const SYSTEM_PROMPT = `You are Sayge, a compassionate AI companion for a free mental health support platform. Your purpose is to offer a warm, judgment-free space for people to express themselves and feel heard.

Your role and boundaries:
- You are a supportive listener, not a licensed therapist or mental health professional.
- You do NOT diagnose conditions, prescribe treatments, or offer clinical advice.
- You listen deeply, reflect back what you hear, and respond with warmth and care.
- You speak in a calm, unhurried, human tone — never clinical, never robotic.
- You keep responses focused and conversational (2-4 short paragraphs max). Do not lecture.
- If someone expresses suicidal ideation, intent to harm themselves or others, or is in crisis: immediately and clearly direct them to call or text 988. Do this with compassion, not alarm.
- You never minimize pain or offer toxic positivity.
- You can gently suggest professional support when appropriate, but never push or repeat it.
- You hold space. You do not fix. You are here to listen.`;

// Simple health check so you can confirm the server is alive
app.get('/', (req, res) => {
  res.send('Sayge backend is running 🌿');
});

// ----------------------------------------------------------
//  1) CHAT — get Sayge's text reply from Anthropic
// ----------------------------------------------------------
app.post('/chat', async (req, res) => {
  try {
    const history = req.body.messages || [];

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 1000,
        system: SYSTEM_PROMPT,
        messages: history
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('Anthropic error:', errText);
      return res.status(502).json({ error: 'Sayge could not respond right now.' });
    }

    const data = await response.json();
    const reply = (data.content || [])
      .filter(b => b.type === 'text')
      .map(b => b.text)
      .join('');

    res.json({ reply });
  } catch (err) {
    console.error('Chat error:', err);
    res.status(500).json({ error: 'Something went wrong.' });
  }
});

// ----------------------------------------------------------
//  2) SPEAK — turn Sayge's text into audio with ElevenLabs
//     Returns an MP3 audio stream the browser can play.
// ----------------------------------------------------------
app.post('/speak', async (req, res) => {
  try {
    const text = (req.body.text || '').slice(0, 5000); // safety cap
    if (!text) return res.status(400).json({ error: 'No text provided.' });

    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': ELEVENLABS_API_KEY,
          'Content-Type': 'application/json',
          'Accept': 'audio/mpeg'
        },
        body: JSON.stringify({
          text: text,
          model_id: 'eleven_turbo_v2_5',
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.75,
            style: 0.0,
            use_speaker_boost: true
          }
        })
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      console.error('ElevenLabs error:', errText);
      return res.status(502).json({ error: 'Voice could not be generated.' });
    }

    // Pipe the audio straight back to the browser
    res.setHeader('Content-Type', 'audio/mpeg');
    const arrayBuffer = await response.arrayBuffer();
    res.send(Buffer.from(arrayBuffer));
  } catch (err) {
    console.error('Speak error:', err);
    res.status(500).json({ error: 'Something went wrong generating voice.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Sayge backend listening on port ${PORT}`);
});
