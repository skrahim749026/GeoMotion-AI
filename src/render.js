
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const W = 1280;

const PALETTES = {
  midnight: { bg:'#07111f', land:'#182b3d', stroke:'#526b80', grid:'#20364b', accent:'#ffbd59', text:'#f4f7fb', secondary:'#a9bacb' },
  charcoal: { bg:'#111418', land:'#28343d', stroke:'#64727c', grid:'#303b44', accent:'#ffcc66', text:'#ffffff', secondary:'#c0c8ce' },
  ocean: { bg:'#061c2a', land:'#244a50', stroke:'#6a9690', grid:'#1a3b48', accent:'#ffd166', text:'#f7fbfc', secondary:'#b3d0d1' }
};

const CONTINENTS = [
  '120,150 170,105 235,95 275,125 260,165 225,180 210,220 175,230 150,200 125,190',
  '255,235 290,245 310,290 300,345 275,390 255,350 245,300',
  '430,130 470,100 535,105 560,130 545,155 500,160 475,185 445,165',
  '475,185 520,175 555,205 545,255 520,315 495,355 475,300 460,240',
  '555,125 620,100 700,110 755,140 820,130 865,155 920,145 965,175 940,205 880,210 850,245 790,235 750,210 700,220 660,190 615,205 575,175',
  '650,225 705,235 730,280 710,335 680,380 650,340 635,285',
  '870,300 920,285 970,300 995,330 970,355 925,350 890,330',
  '1040,360 1080,350 1110,370 1090,390 1050,385'
];

function esc(s='') {
  return String(s).replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;'
  }[c]));
}

function project([lon,lat]) {
  return [640 + lon * 3.0, 270 - lat * 2.15];
}

function run(cmd,args) {
  return new Promise((resolve,reject)=>{
    const p=spawn(cmd,args,{stdio:'ignore'});
    p.on('error',reject);
    p.on('close',c=>c===0?resolve():reject(new Error(`${cmd} exited with code ${c}`)));
  });
}

function svgFor(scene, progress=1) {
  const c=PALETTES[scene.theme] || PALETTES.midnight;
  const pts=scene.points.map(p=>({...p,xy:project([p.longitude,p.latitude])}));
  const segs=[];
  for(let i=1;i<pts.length;i++) segs.push([pts[i-1].xy,pts[i].xy]);

  const total=segs.reduce((a,s)=>a+Math.hypot(s[1][0]-s[0][0],s[1][1]-s[0][1]),0)||1;
  let left=total*progress;
  const visible=[];

  for(const s of segs) {
    const len=Math.hypot(s[1][0]-s[0][0],s[1][1]-s[0][1]);
    if(left<=0) break;
    const t=Math.min(1,left/len);
    visible.push(`${s[0][0]},${s[0][1]} ${s[0][0]+(s[1][0]-s[0][0])*t},${s[0][1]+(s[1][1]-s[0][1])*t}`);
    left-=len;
  }

  const grid=[];
  for(let x=0;x<=1280;x+=80) grid.push(`<path d="M${x} 0V540"/>`);
  for(let y=20;y<=540;y+=60) grid.push(`<path d="M0 ${y}H1280"/>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="720" viewBox="0 0 1280 720">
  <defs>
    <linearGradient id="bg" x2="0" y2="1">
      <stop stop-color="${c.bg}"/><stop offset="1" stop-color="#03080e"/>
    </linearGradient>
    <filter id="glow">
      <feGaussianBlur stdDeviation="5" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect width="1280" height="720" fill="url(#bg)"/>
  <g stroke="${c.grid}" stroke-width="1" opacity=".65">${grid.join('')}</g>
  <g fill="${c.land}" stroke="${c.stroke}" stroke-width="2" stroke-linejoin="round">
    ${CONTINENTS.map(p=>`<polygon points="${p}"/>`).join('')}
  </g>
  <g fill="none" stroke="${c.accent}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" filter="url(#glow)">
    ${visible.map(p=>`<polyline points="${p}"/>`).join('')}
  </g>
  ${pts.map((p,i)=>`<g>
    <circle cx="${p.xy[0]}" cy="${p.xy[1]}" r="${i===0||i===pts.length-1?9:6}" fill="${c.accent}" stroke="${c.text}" stroke-width="2"/>
    <text x="${p.xy[0]+14}" y="${p.xy[1]-13}" fill="${c.text}" font-size="18" font-family="Arial" font-weight="700">${esc(p.label)}</text>
  </g>`).join('')}
  <text x="64" y="72" fill="${c.text}" font-family="Arial" font-size="38" font-weight="700">${esc(scene.title)}</text>
  ${scene.subtitle?`<text x="66" y="108" fill="${c.secondary}" font-family="Arial" font-size="19">${esc(scene.subtitle)}</text>`:''}
  <rect x="64" y="590" width="1152" height="2" fill="${c.stroke}" opacity=".6"/>
  <text x="64" y="630" fill="${c.secondary}" font-family="Arial" font-size="16">GEOMOTION AI • MAP EXPLAINER</text>
  <text x="1216" y="630" fill="${c.accent}" text-anchor="end" font-family="Arial" font-size="16">${esc(scene.footer || 'GEOGRAPHY IN MOTION')}</text>
  </svg>`;
}

async function createVoiceover(scene, outputDir, id) {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) return null;

  const narration = (
    scene.narrationText ||
    [scene.title, scene.subtitle, ...scene.points.map(p=>p.label)]
      .filter(Boolean).join('. ')
  ).slice(0,4000);

  if (!narration.trim()) return null;

  const voiceId = process.env.ELEVENLABS_VOICE_ID || 'pNInz6obpgDQGcFmaJgB';

  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
    {
      method:'POST',
      headers:{
        'xi-api-key':apiKey,
        'Content-Type':'application/json',
        'Accept':'audio/mpeg'
      },
      body:JSON.stringify({
        text:narration,
        model_id:'eleven_multilingual_v2',
        voice_settings:{
          stability:0.48,
          similarity_boost:0.78,
          style:0.25,
          use_speaker_boost:true
        }
      }),
      signal:AbortSignal.timeout(90000)
    }
  );

  if(!response.ok) {
    const errorText=await response.text();
    throw new Error(`ElevenLabs error ${response.status}: ${errorText.slice(0,300)}`);
  }

  const audioPath=path.join(outputDir,`${id}-voice.mp3`);
  await fs.writeFile(audioPath,Buffer.from(await response.arrayBuffer()));
  return audioPath;
}

export async function renderMapVideo(scene, outputDir) {
  const vertical=scene.aspectRatio==='9:16';
  const width=vertical?720:1280;
  const height=vertical?1280:720;
  const fps=24;
  const frames=Math.max(48,Math.round(scene.durationSeconds*fps));
  const id=`${Date.now()}-${Math.random().toString(36).slice(2,8)}`;

  const frameDir=path.join(outputDir,`frames-${id}`);
  await fs.mkdir(frameDir,{recursive:true});

  const out=path.join(outputDir,`${id}.mp4`);
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});

  try {
    const page=await browser.newPage({
      viewport:{width,height},
      deviceScaleFactor:1
    });

    for(let i=0;i<frames;i++) {
      const p=i/(frames-1);
      const svg=svgFor(scene,Math.min(1,Math.max(0,(p-.12)/.72)));

      const fitted=vertical
        ? `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280" viewBox="0 0 1280 720">${svg.replace(/^.*?<svg[^>]*>|<\/svg>$/gs,'')}</svg>`
        : svg;

      await page.setContent(`<html><body style="margin:0;background:#07111f"><div style="width:${width}px;height:${height}px;overflow:hidden">${fitted}</div></body></html>`);
      await page.screenshot({
        path:path.join(frameDir,`${String(i).padStart(5,'0')}.png`)
      });
    }

    await run('ffmpeg',[
      '-y','-framerate',String(fps),
      '-i',path.join(frameDir,'%05d.png'),
      '-c:v','libx264','-pix_fmt','yuv420p',
      '-movflags','+faststart',
      '-vf',`scale=${width}:${height}`,
      out
    ]);

  } finally {
    await browser.close();
    await fs.rm(frameDir,{recursive:true,force:true});
  }

  const audioPath=await createVoiceover(scene,outputDir,id);

  if(audioPath) {
    const finalPath=path.join(outputDir,`${id}-final.mp4`);
    try {
      await run('ffmpeg',[
        '-y','-i',out,'-i',audioPath,
        '-map','0:v:0','-map','1:a:0',
        '-c:v','copy','-c:a','aac','-b:a','192k',
        '-af','apad',
        '-t',String(scene.durationSeconds),
        '-movflags','+faststart',
        finalPath
      ]);
      await fs.rename(finalPath,out);
    } finally {
      await fs.rm(audioPath,{force:true});
      await fs.rm(finalPath,{force:true});
    }
  }

  const stat=await fs.stat(out);
  return {
    fileName:path.basename(out),
    filePath:out,
    sizeBytes:stat.size,
    width,height,fps,frames,
    voiceover:audioPath?'generated':'not-generated'
  };
}
