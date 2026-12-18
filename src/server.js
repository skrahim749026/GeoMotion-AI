
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { renderMapVideo } from './render.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'renders');

await fs.mkdir(OUT, { recursive: true });

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use('/videos', express.static(OUT, { maxAge: '1h', fallthrough: false }));

app.get('/health', (_req, res) =>
  res.json({ ok: true, service: 'GeoMotion AI', version: '1.1.0' })
);

const apiKey = process.env.MCP_API_KEY;

app.use('/mcp', (req, res, next) => {
  if (apiKey) {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (token !== apiKey) return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
});

const pointSchema = z.object({
  label: z.string().min(1).max(48),
  latitude: z.number().min(-85).max(85),
  longitude: z.number().min(-180).max(180)
});

function buildServer() {
  const server = new McpServer({ name: 'geomotion-ai', version: '1.1.0' });

  server.registerTool('create_map_video', {
    title: 'Create animated map video',
    description: 'Create a 2D animated map MP4 with optional ElevenLabs narration. Provide narrationText for a complete voiceover script. If omitted, a short script is assembled from the title, subtitle and place labels. Voiceover requires ELEVENLABS_API_KEY in the server environment. No background music is added.',
    inputSchema: {
      title: z.string().min(3).max(90),
      subtitle: z.string().max(140).optional(),
      narrationText: z.string().min(10).max(4000).optional(),
      points: z.array(pointSchema).min(2).max(8),
      durationSeconds: z.number().int().min(3).max(30).default(10),
      aspectRatio: z.enum(['9:16', '16:9']).default('9:16'),
      theme: z.enum(['midnight', 'charcoal', 'ocean']).default('midnight'),
      footer: z.string().max(50).optional()
    }
  }, async (args) => {
    const result = await renderMapVideo(args, OUT);
    const base = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
    const url = base ? `${base}/videos/${result.fileName}` : null;

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          status: 'rendered',
          title: args.title,
          ...result,
          videoUrl: url,
          notice: url
            ? 'Video is ready at the public URL.'
            : 'Set PUBLIC_BASE_URL to return a clickable public video URL.'
        }, null, 2)
      }]
    };
  });

  server.registerTool('get_map_video_capabilities', {
    title: 'Get map video capabilities',
    description: 'List supported output settings and current renderer features.',
    inputSchema: {}
  }, async () => ({
    content: [{
      type: 'text',
      text: JSON.stringify({
        formats: ['MP4 / H.264'],
        aspectRatios: ['9:16', '16:9'],
        durationsSeconds: { min: 3, max: 30 },
        themes: ['midnight', 'charcoal', 'ocean'],
        locationsPerVideo: { min: 2, max: 8 },
        features: [
          'animated route line',
          'location markers',
          'place labels',
          'dark vector atlas',
          'title and footer',
          'optional ElevenLabs voiceover',
          'no background music'
        ],
        limitations: [
          'No live satellite tiles',
          'No automatic country boundary lookup',
          'No automatic map camera fly-to'
        ],
        voiceover: {
          provider: 'ElevenLabs',
          enabled: Boolean(process.env.ELEVENLABS_API_KEY),
          voiceId: process.env.ELEVENLABS_VOICE_ID || 'pNInz6obpgDQGcFmaJgB'
        }
      }, null, 2)
    }]
  }));

  return server;
}

app.post('/mcp', async (req, res) => {
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined
  });

  const server = buildServer();
  res.on('close', () => {
    transport.close();
    server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    console.error('MCP request failed', e);
    if (!res.headersSent) res.status(500).json({ error: 'MCP request failed' });
  }
});

app.get('/mcp', (_req, res) =>
  res.status(405).json({ error: 'Use POST for stateless Streamable HTTP MCP.' })
);

app.delete('/mcp', (_req, res) =>
  res.status(405).json({ error: 'Stateless endpoint; no session to delete.' })
);

const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () =>
  console.log(`GeoMotion AI MCP listening on ${port}`)
);
