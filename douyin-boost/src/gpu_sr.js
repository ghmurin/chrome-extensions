(() => {
  if (window.__DOUYINBOOST_SR_INIT__) return;
  window.__DOUYINBOOST_SR_INIT__ = true;

  const VS_SRC = `#version 300 es
    precision highp float;
    const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
    out vec2 vUv;
    void main() {
      vec2 p = POS[gl_VertexID];
      vUv = p * 0.5 + 0.5;
      gl_Position = vec4(p, 0.0, 1.0);
    }
  `;

  // Pass 1: Edge-preserving bilateral denoise + deblocking at source resolution
  const FS_DENOISE = `#version 300 es
    precision highp float;
    uniform sampler2D uTex;
    uniform vec2 uTexSize;
    uniform float uDenoise;
    in vec2 vUv;
    out vec4 fragColor;

    float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

    void main() {
      vec3 center = texture(uTex, vUv).rgb;
      if (uDenoise <= 0.001) {
        fragColor = vec4(center, 1.0);
        return;
      }
      vec2 px = 1.0 / uTexSize;
      float cL = luma(center);
      // Sigma scales with uDenoise to clean low-bitrate compression blocks without smearing edges
      float invSigmaR = 1.0 / (0.045 + 0.055 * uDenoise);
      vec3 sum = center * 1.5;
      float wSum = 1.5;

      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          if (x == 0 && y == 0) continue;
          vec3 s = texture(uTex, vUv + vec2(float(x), float(y)) * px).rgb;
          float dL = abs(luma(s) - cL);
          float dC = length(s - center);
          float wSpatial = (x == 0 || y == 0) ? 0.85 : 0.55;
          float wRange = exp(-(dL * 0.7 + dC * 0.3) * invSigmaR);
          float w = wSpatial * wRange;
          sum += s * w;
          wSum += w;
        }
      }
      vec3 clean = sum / wSum;
      fragColor = vec4(mix(center, clean, clamp(uDenoise, 0.0, 1.0)), 1.0);
    }
  `;

  // Pass 2: Edge-directed upscale + RCAS adaptive sharpening + anti-ringing + local clarity + split compare
  const FS_UPSCALE = `#version 300 es
    precision highp float;
    uniform sampler2D uCleanTex;
    uniform sampler2D uRawTex;
    uniform vec2 uTexSize;
    uniform float uSharpness;
    uniform float uContrast;
    uniform float uVibrance;
    uniform float uAnimeLine;
    uniform float uSplitX; // < 0 means disabled
    in vec2 vUv;
    out vec4 fragColor;

    float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

    // 4-tap Catmull-Rom / bicubic-lite directional sample to eliminate blurry bilinear scaling
    vec3 sampleCrisp(sampler2D tex, vec2 uv, vec2 texSize) {
      vec2 pos = uv * texSize - 0.5;
      vec2 f = fract(pos);
      vec2 base = (floor(pos) + 0.5) / texSize;
      vec2 px = 1.0 / texSize;

      // Sharper cubic weights (Mitchell-Netravali / Catmull-Rom blend)
      vec2 f2 = f * f;
      vec2 f3 = f2 * f;
      vec2 w0 = -0.5 * f3 + f2 - 0.5 * f;
      vec2 w1 = 1.5 * f3 - 2.5 * f2 + 1.0;
      vec2 w2 = -1.5 * f3 + 2.0 * f2 + 0.5 * f;
      vec2 w3 = 0.5 * f3 - 0.5 * f2;

      vec2 s0 = w0 + w1;
      vec2 s1 = w2 + w3;
      vec2 o0 = (w1 / max(s0, 1e-4)) * px;
      vec2 o1 = (w3 / max(s1, 1e-4)) * px;

      vec2 uv00 = base - px + o0;
      vec2 uv10 = base + px + o1;

      vec3 c00 = texture(tex, vec2(uv00.x, uv00.y)).rgb;
      vec3 c10 = texture(tex, vec2(uv10.x, uv00.y)).rgb;
      vec3 c01 = texture(tex, vec2(uv00.x, uv10.y)).rgb;
      vec3 c11 = texture(tex, vec2(uv10.x, uv10.y)).rgb;

      return (c00 * s0.x + c10 * s1.x) * s0.y + (c01 * s0.x + c11 * s1.x) * s1.y;
    }

    void main() {
      if (uSplitX >= 0.0 && vUv.x < uSplitX) {
        fragColor = vec4(texture(uRawTex, vUv).rgb, 1.0);
        return;
      }

      vec2 px = 1.0 / uTexSize;
      vec3 e = sampleCrisp(uCleanTex, vUv, uTexSize);

      // 8-neighbor tap for RCAS & gradient estimation
      vec3 b = texture(uCleanTex, vUv + vec2(0.0, -px.y)).rgb;
      vec3 d = texture(uCleanTex, vUv + vec2(-px.x, 0.0)).rgb;
      vec3 f = texture(uCleanTex, vUv + vec2(px.x, 0.0)).rgb;
      vec3 h = texture(uCleanTex, vUv + vec2(0.0, px.y)).rgb;

      vec3 a = texture(uCleanTex, vUv + vec2(-px.x, -px.y)).rgb;
      vec3 c = texture(uCleanTex, vUv + vec2(px.x, -px.y)).rgb;
      vec3 g = texture(uCleanTex, vUv + vec2(-px.x, px.y)).rgb;
      vec3 i = texture(uCleanTex, vUv + vec2(px.x, px.y)).rgb;

      float lE = luma(e);
      float lB = luma(b), lD = luma(d), lF = luma(f), lH = luma(h);
      float lMin = min(lE, min(min(lB, lD), min(lF, lH)));
      float lMax = max(lE, max(max(lB, lD), max(lF, lH)));

      // AMD FidelityFX RCAS adaptive lobe calculation with strict anti-ringing
      float amp = clamp(min(lMin, 1.0 - lMax) / max(lMax, 1e-4), 0.0, 1.0);
      amp = sqrt(amp);
      float peak = -1.0 / mix(8.0, 4.2, clamp(uSharpness, 0.0, 1.2) / 1.2);
      float w = amp * peak;

      vec3 rcas = (e + (b + d + f + h) * w) / (1.0 + 4.0 * w);

      // Anti-ringing clamp to 3x3 neighborhood min/max
      vec3 mn = min(e, min(min(b, d), min(f, h)));
      vec3 mx = max(e, max(max(b, d), max(f, h)));
      vec3 mn2 = min(mn, min(min(a, c), min(g, i)));
      vec3 mx2 = max(mx, max(max(a, c), max(g, i)));
      vec3 col = clamp(rcas, mix(mn, mn2, 0.35), mix(mx, mx2, 0.35));

      // Anime / Game line darkening & edge crisping (optional)
      if (uAnimeLine > 0.01) {
        float gx = (luma(c) + 2.0 * lF + luma(i)) - (luma(a) + 2.0 * lD + luma(g));
        float gy = (luma(g) + 2.0 * lH + luma(i)) - (luma(a) + 2.0 * lB + luma(c));
        float grad = clamp(length(vec2(gx, gy)), 0.0, 1.0);
        float darkMask = smoothstep(0.08, 0.45, grad) * (1.0 - smoothstep(0.35, 0.75, lE));
        col *= (1.0 - darkMask * uAnimeLine * 0.28);
      }

      // Local micro-contrast (unsharp mask on broad radius to restore clarity lost to compression)
      if (uContrast > 0.001) {
        vec3 blur = (b + d + f + h) * 0.15 + (a + c + g + i) * 0.10;
        vec3 detail = col - blur;
        col = col + detail * (uContrast * 0.45);
        // Subtle S-curve tone lift for deeper blacks & crisp highlights
        vec3 sCurve = col * col * (3.0 - 2.0 * col);
        col = mix(col, sCurve, uContrast * 0.16);
      }

      // Perceptual vibrance (boosts muted colors without oversaturating skin tones)
      if (uVibrance > 0.001) {
        float avg = (col.r + col.g + col.b) / 3.0;
        float mxC = max(col.r, max(col.g, col.b));
        float sat = mxC - min(col.r, min(col.g, col.b));
        float boost = (1.0 - sat) * uVibrance * 0.32;
        col = mix(vec3(avg), col, 1.0 + boost);
      }

      fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  const PRESETS = {
    vivid:  { denoise: 0.42, sharpMul: 1.05, contrast: 0.48, vibrance: 0.34, animeLine: 0.0, label: '极锐通透' },
    cinema: { denoise: 0.30, sharpMul: 0.72, contrast: 0.24, vibrance: 0.14, animeLine: 0.0, label: '自然超清' },
    anime:  { denoise: 0.62, sharpMul: 1.10, contrast: 0.35, vibrance: 0.30, animeLine: 0.85, label: '动漫/游戏' },
    off:    { denoise: 0, sharpMul: 0, contrast: 0, vibrance: 0, animeLine: 0, label: '已关闭' },
  };

  function getCfg() {
    return (
      window.__DOUYINBOOST__?.getConfig?.() || {
        srMode: 'vivid',
        srStrength: 0.78,
        splitCompare: false,
      }
    );
  }

  let splitRatio = 0.5;
  let splitHandle = null;
  let badgeLeft = null;
  let badgeRight = null;
  let activeVideo = null;
  let srInstance = null;

  function ensureSplitUI(show, rect) {
    if (!show || !rect || rect.width < 120) {
      if (splitHandle) splitHandle.style.display = 'none';
      if (badgeLeft) badgeLeft.style.display = 'none';
      if (badgeRight) badgeRight.style.display = 'none';
      return;
    }
    if (!splitHandle) {
      splitHandle = document.createElement('div');
      splitHandle.className = 'douyinboost-split-handle';
      document.documentElement.appendChild(splitHandle);

      badgeLeft = document.createElement('div');
      badgeLeft.className = 'douyinboost-split-badge';
      badgeLeft.textContent = '原画 (抖音直出)';
      document.documentElement.appendChild(badgeLeft);

      badgeRight = document.createElement('div');
      badgeRight.className = 'douyinboost-split-badge';
      badgeRight.textContent = 'DouyinBoost GPU 超分';
      document.documentElement.appendChild(badgeRight);

      let dragging = false;
      splitHandle.addEventListener('mousedown', (ev) => {
        dragging = true;
        ev.preventDefault();
        ev.stopPropagation();
      });
      window.addEventListener('mousemove', (ev) => {
        if (!dragging || !activeVideo) return;
        const vr = getVisibleVideoRect(activeVideo);
        if (vr.width > 10) {
          splitRatio = Math.max(0.05, Math.min(0.95, (ev.clientX - vr.left) / vr.width));
          srInstance?.renderFrame(true);
        }
      });
      window.addEventListener('mouseup', () => {
        dragging = false;
      });
    }

    const x = Math.round(rect.left + rect.width * splitRatio);
    splitHandle.style.display = 'block';
    splitHandle.style.left = `${x}px`;
    splitHandle.style.top = `${Math.round(rect.top)}px`;
    splitHandle.style.height = `${Math.round(rect.height)}px`;

    badgeLeft.style.display = 'block';
    badgeLeft.style.left = `${Math.max(12, x - 132)}px`;
    badgeLeft.style.top = `${Math.round(rect.top + 18)}px`;

    badgeRight.style.display = 'block';
    badgeRight.style.left = `${x + 12}px`;
    badgeRight.style.top = `${Math.round(rect.top + 18)}px`;
  }

  // Compute exact rendered video rectangle inside <video> accounting for object-fit: contain
  function getVisibleVideoRect(video) {
    const r = video.getBoundingClientRect();
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh || !r.width || !r.height) {
      return { left: r.left, top: r.top, width: r.width, height: r.height, offsetX: 0, offsetY: 0 };
    }
    const fit = getComputedStyle(video).objectFit || 'contain';
    if (fit === 'fill' || fit === 'cover') {
      return { left: r.left, top: r.top, width: r.width, height: r.height, offsetX: 0, offsetY: 0 };
    }
    const videoAspect = vw / vh;
    const boxAspect = r.width / r.height;
    let drawW = r.width;
    let drawH = r.height;
    let offsetX = 0;
    let offsetY = 0;
    if (videoAspect > boxAspect) {
      drawH = r.width / videoAspect;
      offsetY = (r.height - drawH) / 2;
    } else {
      drawW = r.height * videoAspect;
      offsetX = (r.width - drawW) / 2;
    }
    return {
      left: r.left + offsetX,
      top: r.top + offsetY,
      width: drawW,
      height: drawH,
      offsetX,
      offsetY,
    };
  }

  class VideoSREngine {
    constructor(video) {
      this.video = video;
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'douyinboost-sr-canvas';
      this.gl = this.canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
        desynchronized: true,
      });
      this.alive = true;
      this.tainted = false;
      this.fboW = 0;
      this.fboH = 0;
      this.vfcId = null;
      this.rafId = null;

      if (!this.gl) {
        this.alive = false;
        return;
      }
      this.initGL();
      this.attachCanvas();
      this.startLoop();
    }

    compile(type, src) {
      const gl = this.gl;
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.warn('[DouyinBoost] shader compile error:', gl.getShaderInfoLog(sh));
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    link(vs, fs) {
      const gl = this.gl;
      const p = gl.createProgram();
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.warn('[DouyinBoost] program link error:', gl.getProgramInfoLog(p));
        gl.deleteProgram(p);
        return null;
      }
      return p;
    }

    createTex() {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    }

    initGL() {
      const gl = this.gl;
      const vs = this.compile(gl.VERTEX_SHADER, VS_SRC);
      const fs1 = this.compile(gl.FRAGMENT_SHADER, FS_DENOISE);
      const fs2 = this.compile(gl.FRAGMENT_SHADER, FS_UPSCALE);
      if (!vs || !fs1 || !fs2) {
        this.alive = false;
        return;
      }
      this.progDenoise = this.link(vs, fs1);
      this.progUpscale = this.link(vs, fs2);
      this.vao = gl.createVertexArray();
      this.rawTex = this.createTex();
      this.cleanTex = this.createTex();
      this.fbo = gl.createFramebuffer();

      this.u1 = {
        uTex: gl.getUniformLocation(this.progDenoise, 'uTex'),
        uTexSize: gl.getUniformLocation(this.progDenoise, 'uTexSize'),
        uDenoise: gl.getUniformLocation(this.progDenoise, 'uDenoise'),
      };
      this.u2 = {
        uCleanTex: gl.getUniformLocation(this.progUpscale, 'uCleanTex'),
        uRawTex: gl.getUniformLocation(this.progUpscale, 'uRawTex'),
        uTexSize: gl.getUniformLocation(this.progUpscale, 'uTexSize'),
        uSharpness: gl.getUniformLocation(this.progUpscale, 'uSharpness'),
        uContrast: gl.getUniformLocation(this.progUpscale, 'uContrast'),
        uVibrance: gl.getUniformLocation(this.progUpscale, 'uVibrance'),
        uAnimeLine: gl.getUniformLocation(this.progUpscale, 'uAnimeLine'),
        uSplitX: gl.getUniformLocation(this.progUpscale, 'uSplitX'),
      };
    }

    attachCanvas() {
      const parent = this.video.parentElement;
      if (!parent) return;
      if (getComputedStyle(parent).position === 'static') {
        parent.style.position = 'relative';
      }
      this.video.insertAdjacentElement('afterend', this.canvas);
    }

    syncLayout() {
      const cfg = getCfg();
      const parent = this.video.parentElement;
      if (!parent || !this.video.isConnected || cfg.srMode === 'off' || this.tainted) {
        this.canvas.style.display = 'none';
        ensureSplitUI(false);
        return null;
      }
      const vr = getVisibleVideoRect(this.video);
      if (vr.width < 80 || vr.height < 80) {
        this.canvas.style.display = 'none';
        ensureSplitUI(false);
        return null;
      }
      const pr = parent.getBoundingClientRect();
      this.canvas.style.display = 'block';
      this.canvas.style.left = `${vr.left - pr.left}px`;
      this.canvas.style.top = `${vr.top - pr.top}px`;
      this.canvas.style.width = `${vr.width}px`;
      this.canvas.style.height = `${vr.height}px`;

      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const targetW = Math.max(2, Math.round(vr.width * dpr));
      const targetH = Math.max(2, Math.round(vr.height * dpr));
      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }
      ensureSplitUI(!!cfg.splitCompare, vr);
      return vr;
    }

    reportStatus(srStatus) {
      if (this.lastStatus === srStatus) return;
      this.lastStatus = srStatus;
      window.__DOUYINBOOST__?.reportStats?.({ srStatus });
    }

    renderFrame(force = false) {
      if (!this.alive || this.tainted || document.hidden) return;
      const cfg = getCfg();
      const preset = PRESETS[cfg.srMode] || PRESETS.vivid;
      if (cfg.srMode === 'off') {
        this.canvas.style.display = 'none';
        ensureSplitUI(false);
        this.reportStatus('已关闭');
        return;
      }

      const v = this.video;
      if (v.readyState < 2 || !v.videoWidth || !v.videoHeight) return;
      if (!force && v.paused && this._lastRenderedTime === v.currentTime && this._lastCfgHash === JSON.stringify(cfg) + splitRatio) {
        return;
      }

      const vr = this.syncLayout();
      if (!vr) return;

      const gl = this.gl;
      const vw = v.videoWidth;
      const vh = v.videoHeight;

      try {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.rawTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
      } catch {
        // Cross-origin tainted video fallback
        this.tainted = true;
        this.canvas.style.display = 'none';
        ensureSplitUI(false);
        this.reportStatus('CORS回退原画');
        return;
      }

      if (this.fboW !== vw || this.fboH !== vh) {
        this.fboW = vw;
        this.fboH = vh;
        gl.bindTexture(gl.TEXTURE_2D, this.cleanTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, vw, vh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.cleanTex, 0);
      }

      gl.bindVertexArray(this.vao);

      // Pass 1: Deblock + Bilateral Denoise into FBO
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.viewport(0, 0, vw, vh);
      gl.useProgram(this.progDenoise);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.rawTex);
      gl.uniform1i(this.u1.uTex, 0);
      gl.uniform2f(this.u1.uTexSize, vw, vh);
      gl.uniform1f(this.u1.uDenoise, preset.denoise * Math.min(1.15, (cfg.srStrength || 0.78) / 0.78));
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Pass 2: Directional Upscale + RCAS + Micro-Contrast -> Retina Screen Canvas
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(this.progUpscale);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.cleanTex);
      gl.uniform1i(this.u2.uCleanTex, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.rawTex);
      gl.uniform1i(this.u2.uRawTex, 1);
      gl.uniform2f(this.u2.uTexSize, vw, vh);
      gl.uniform1f(this.u2.uSharpness, (cfg.srStrength || 0.78) * preset.sharpMul);
      gl.uniform1f(this.u2.uContrast, preset.contrast);
      gl.uniform1f(this.u2.uVibrance, preset.vibrance);
      gl.uniform1f(this.u2.uAnimeLine, preset.animeLine);
      gl.uniform1f(this.u2.uSplitX, cfg.splitCompare ? splitRatio : -1.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      this._lastRenderedTime = v.currentTime;
      this._lastCfgHash = JSON.stringify(cfg) + splitRatio;

      this.reportStatus(`${preset.label} → ${this.canvas.width}×${this.canvas.height}`);
    }

    startLoop() {
      const video = this.video;
      const schedule = typeof video.requestVideoFrameCallback === 'function'
        ? () => { this.vfcId = video.requestVideoFrameCallback(tick); }
        : () => { this.rafId = requestAnimationFrame(tick); };
      const tick = () => {
        if (!this.alive) return;
        this.renderFrame();
        schedule();
      };
      // Paused videos may have no upcoming frame.
      this.renderFrame(true);
      schedule();
    }

    destroy() {
      this.alive = false;
      if (this.rafId) cancelAnimationFrame(this.rafId);
      if (this.vfcId && typeof this.video.cancelVideoFrameCallback === 'function') {
        try { this.video.cancelVideoFrameCallback(this.vfcId); } catch {}
      }
      try {
        this.canvas.remove();
        this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {}
      ensureSplitUI(false);
    }
  }

  function findActiveVideo() {
    const vids = Array.from(document.querySelectorAll('video'));
    let best = null;
    let bestScore = -1;
    for (const v of vids) {
      if (!v.isConnected || v.videoWidth === 0) continue;
      const r = v.getBoundingClientRect();
      const area = Math.max(0, r.width) * Math.max(0, r.height);
      if (area < 10000) continue;
      const inView = r.bottom > 40 && r.top < window.innerHeight - 40;
      if (!inView) continue;
      const score = area + (v.paused ? 0 : 10_000_000);
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  }

  function scanAndAttach() {
    if (document.hidden) return;
    const target = findActiveVideo();
    if (target === activeVideo) {
      if (target?.paused) srInstance?.renderFrame();
      return;
    }
    if (srInstance) {
      srInstance.destroy();
      srInstance = null;
    }
    activeVideo = target;
    if (activeVideo) {
      srInstance = new VideoSREngine(activeVideo);
    }
  }

  setInterval(scanAndAttach, 400);
  window.addEventListener('resize', () => srInstance?.renderFrame(true));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      scanAndAttach();
      srInstance?.renderFrame(true);
    }
  });

  // Hotkey: Alt+S toggles split-screen comparison
  window.addEventListener('keydown', (e) => {
    if (e.altKey && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      const cur = !!getCfg().splitCompare;
      window.postMessage({ source: 'DOUYINBOOST_MAIN', type: 'UPDATE_CFG', patch: { splitCompare: !cur } }, '*');
      // Immediate local toggle for snappy feel
      const c = getCfg();
      c.splitCompare = !cur;
      srInstance?.renderFrame(true);
    }
  });

  window.addEventListener('message', (e) => {
    if (e.source === window && e.data?.source === 'DOUYINBOOST_BRIDGE' && e.data?.type === 'CONFIG') {
      srInstance?.renderFrame(true);
    }
  });
})();
