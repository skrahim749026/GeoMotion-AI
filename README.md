# GeoMotion AI — Claude Remote MCP

An independent, original starter project that lets Claude call a remote MCP tool to render short animated map videos. It does **not** copy code/assets from Kaz-Map-Animation.

## What it does

- Exposes a remote MCP endpoint at `/mcp` using Streamable HTTP.
- `create_map_video`: renders a 3–30 second MP4 (H.264), portrait 9:16 or landscape 16:9.
- `get_map_video_capabilities`: reports supported formats and current limitations.
- Draws a stylized original vector atlas, animated route, labels, title and footer.
- Serves completed videos from `/videos/<file>.mp4`.

## Important current limitations

This first version is a working starter renderer, not a full GIS suite. It uses a simplified illustrative world silhouette and equirectangular coordinates. It does not fetch satellite imagery, guarantee accurate country borders, create voiceovers/music, or perform sophisticated camera fly-throughs. Do not use its illustrative map as a source for precise geographic claims. Those can be added as separate features using properly licensed data providers.

## Deploy to Render (cloud)

1. Create a GitHub repository and upload this project.
2. In Render, choose **New → Blueprint**, connect the repository, and deploy `render.yaml`.
3. In the service environment settings, set `PUBLIC_BASE_URL` to the service's public HTTPS URL (for example `https://your-app.onrender.com`).
4. Copy the generated `MCP_API_KEY` from the service environment. Keep it private.
5. Wait for the service to become healthy. Check `https://YOUR-SERVICE/health`.
6. Your MCP URL is `https://YOUR-SERVICE/mcp`.

The service needs a persistent disk if you want rendered videos to remain available across container restarts/redeploys. Configure a persistent disk mounted at `/app/renders` on your hosting provider. Without it, video files are temporary.

## Connect Claude

For Claude web/desktop custom connectors (where available):

1. Open Claude **Settings → Connectors** (or the connectors page).
2. Choose **Add custom connector**.
3. Enter `https://YOUR-SERVICE/mcp`.
4. Choose **API key** authentication, send it as `Authorization: Bearer`, and paste the `MCP_API_KEY` value.
5. Add/connect the connector and enable it in the conversation.

Claude's remote connector calls originate from Anthropic's cloud and require a publicly reachable HTTPS endpoint on port 443. A local `localhost` URL will not work for claude.ai remote connectors. Availability and menu labels can vary by Claude plan/client. See the official Claude help page: https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp

## Local test

Requirements: Node.js 20+, FFmpeg, and Playwright Chromium.

```bash
npm install
npx playwright install --with-deps chromium
cp .env.example .env
# set MCP_API_KEY and optionally PUBLIC_BASE_URL
npm start
```

For a production-like deployment, use Docker:

```bash
docker build -t geomotion-ai .
docker run --rm -p 3000:3000 \
  -e MCP_API_KEY='replace-this-secret' \
  -e PUBLIC_BASE_URL='https://your-public-domain' \
  geomotion-ai
```

## Example prompt for Claude

"Create a 10-second vertical map animation showing a route from London to Istanbul to Almaty. Use the midnight theme, label each city, title it 'The Route That Connected Two Worlds', and render an MP4."

## Security

- Set a strong, unique `MCP_API_KEY` before exposing the service.
- Do not commit `.env` or secrets to GitHub.
- Keep the renderer private to your account; anyone with the API key can trigger renders.
- Add rate limiting, quotas, persistent storage and request logging before public multi-user use.
