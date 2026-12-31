/* Spada Video — storyboard studio front-end (vanilla JS, zero dependencies) */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const uid = () => Math.random().toString(36).slice(2, 8);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const LS = { settings: 'spada-video:settings', project: 'spada-video:project' };
  const DEFAULT_CFG = { baseUrl: '', apiKey: '', apiStyle: 'openai', model: '', temperature: 0.8, maxTokens: 2048, topP: 1, system: '' };
  let cfg = { ...DEFAULT_CFG, ...loadJSON(LS.settings, {}) };
  let serverCfg = {};

  function loadJSON(k, f) { try { return JSON.parse(localStorage.getItem(k)) ?? f; } catch { return f; } }
  function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota */ } }
  function isConfigured() { return Boolean(cfg.baseUrl && cfg.model) && location.protocol.startsWith('http'); }

  const SEED_SCENES = [
    { id: uid(), duration: 3, visual: '手持咖啡走出写字楼，阳光扫过杯身，快节奏推进', voiceover: '早八人别再喝速溶了', subtitle: '早八人别再喝速溶了' },
    { id: uid(), duration: 8, visual: '咖啡液倒入冰杯特写，低温慢萃顺滑拉丝', voiceover: '这瓶零糖冷萃，低温慢萃十二小时', subtitle: '低温慢萃 12 小时' },
    { id: uid(), duration: 10, visual: '下午三点工位，同事探头问链接，屏幕显示配料表', voiceover: '下午三点来一瓶，顺滑不酸不涩', subtitle: '下午三点来一瓶' },
    { id: uid(), duration: 9, visual: '三瓶产品并排 + 价格卡弹出，箭头指向左下角', voiceover: '配料表只有五个词，点左下角尝鲜', subtitle: '配料表只有 5 个词 · 点左下角' },
  ];
  const DEFAULT_PROJECT = {
    title: '零糖冷萃 · 30 秒带货种草脚本', platform: '抖音', duration: 30, style: '带货种草',
    scenes: SEED_SCENES, activeId: SEED_SCENES[0].id,
  };
  let project = loadJSON(LS.project, null) || DEFAULT_PROJECT;
  if (!project.scenes || !project.scenes.length) project = DEFAULT_PROJECT;

  const HISTORY = [
    { title: '筋膜枪开箱 · 15 秒', meta: '抖音 · 带货' },
    { title: '门店探店 · 30 秒', meta: '小红书 · 探店' },
    { title: 'Excel 提速技巧 · 45 秒', meta: '视频号 · 口播' },
  ];
  let generating = false;

  /* ------------------------- rendering ------------------------- */
  function totalDuration() { return project.scenes.reduce((n, s) => n + Number(s.duration || 0), 0); }
  function activeIndex() { const i = project.scenes.findIndex((s) => s.id === project.activeId); return i < 0 ? 0 : i; }
  function activeScene() { return project.scenes[activeIndex()]; }

  function renderHeader() {
    $('#projectTitle').textContent = project.title;
    $('#sceneMeta').textContent = `${project.scenes.length} 个镜头 · 共 ${totalDuration()} 秒`;
    $('#modelChip').textContent = `model: ${cfg.model || '—'}`;
    const chip = $('#statusChip');
    chip.classList.toggle('live', isConfigured());
    chip.querySelector('em').textContent = isConfigured() ? '已连接' : '演示模式';
  }

  function renderHistory() {
    $('#history').innerHTML = HISTORY.map((h, i) => `
      <div class="history-item ${i === 0 ? 'active' : ''}">
        <b>${esc(h.title)}</b><span>${esc(h.meta)}</span>
      </div>`).join('');
  }

  function renderScenes() {
    const box = $('#scenes');
    box.innerHTML = project.scenes.map((s, i) => `
      <div class="scene ${s.id === project.activeId ? 'active' : ''}" data-id="${s.id}">
        <div class="scene-top">
          <span class="scene-no">镜头 ${String(i + 1).padStart(2, '0')}</span>
          <span class="scene-dur">时长 <input type="number" min="1" max="30" value="${Number(s.duration) || 1}" data-dur="${s.id}" /> 秒</span>
          <button class="scene-del" data-del="${s.id}" title="删除镜头">✕</button>
        </div>
        <div class="scene-grid">
          <div class="scene-field"><label>画面描述</label><textarea data-field="visual" data-id="${s.id}" rows="2">${esc(s.visual)}</textarea></div>
          <div class="scene-field"><label>口播文案</label><textarea data-field="voiceover" data-id="${s.id}" rows="2">${esc(s.voiceover)}</textarea>
            <div class="scene-field sub"><label>屏幕字幕</label><input type="text" data-field="subtitle" data-id="${s.id}" value="${esc(s.subtitle)}" /></div>
          </div>
        </div>
      </div>`).join('');
  }

  function renderTimeline() {
    const total = Math.max(totalDuration(), 1);
    $('#timeline').innerHTML = project.scenes.map((s, i) => {
      const pct = Math.max((Number(s.duration) || 1) / total * 100, 4);
      return `<div class="tl-scene ${s.id === project.activeId ? 'active' : ''}" data-id="${s.id}" style="flex: 0 0 ${pct}%">
        <div class="tl-bar"><span>${String(i + 1).padStart(2, '0')} · ${Number(s.duration) || 1}s</span></div>
        <div class="tl-sub">${esc(s.subtitle || s.voiceover || '')}</div>
      </div>`;
    }).join('');
  }

  function wrapText(ctx, text, maxWidth) {
    const lines = [];
    let line = '';
    for (const ch of String(text || '')) {
      if (ch === '\n') { lines.push(line); line = ''; continue; }
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = ch; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawPreview() {
    const cv = $('#preview');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const idx = activeIndex();
    const scene = activeScene();
    const palettes = [
      ['#ff4d9d', '#3b1a78', '#1b0f3d'],
      ['#ffb347', '#a83a5c', '#2a0f33'],
      ['#8b6cff', '#2b1c6b', '#120c2c'],
      ['#45f0c8', '#1c6b7a', '#0c2233'],
    ];
    const [c1, c2, c3] = palettes[idx % palettes.length];
    const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
    g.addColorStop(0, c1); g.addColorStop(0.55, c2); g.addColorStop(1, c3);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // soft light blobs
    const blob = ctx.createRadialGradient(W * 0.8, H * 0.2, 10, W * 0.8, H * 0.2, W * 0.7);
    blob.addColorStop(0, 'rgba(255,255,255,0.28)'); blob.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = blob; ctx.fillRect(0, 0, W, H);

    // top gradient for readability
    const top = ctx.createLinearGradient(0, 0, 0, 180);
    top.addColorStop(0, 'rgba(8,4,18,0.55)'); top.addColorStop(1, 'rgba(8,4,18,0)');
    ctx.fillStyle = top; ctx.fillRect(0, 0, W, 180);

    // account row
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '600 26px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('@spadaapi 好物研究所', 34, 96);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '400 20px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(`镜头 ${idx + 1} / ${project.scenes.length} · ${project.platform} · ${project.style}`, 34, 132);

    // visual hint card in the middle
    ctx.font = '400 23px "PingFang SC","Microsoft YaHei",sans-serif';
    const vLines = wrapText(ctx, scene.visual || '', W - 110).slice(0, 4);
    const boxH = vLines.length * 34 + 44;
    ctx.fillStyle = 'rgba(10,6,22,0.34)';
    roundRect(ctx, 36, 210, W - 72, boxH, 20); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    vLines.forEach((l, i) => ctx.fillText(l, 58, 252 + i * 34));
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '500 18px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('画面', 58, 236);

    // bottom shading
    const bottom = ctx.createLinearGradient(0, H - 360, 0, H);
    bottom.addColorStop(0, 'rgba(6,3,14,0)'); bottom.addColorStop(1, 'rgba(6,3,14,0.82)');
    ctx.fillStyle = bottom; ctx.fillRect(0, H - 360, W, 360);

    // subtitle with highlight background
    ctx.font = '800 46px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    const sub = scene.subtitle || scene.voiceover || '';
    const sLines = wrapText(ctx, sub, W - 100).slice(-3);
    let y = H - 120;
    for (let i = sLines.length - 1; i >= 0; i--) {
      const w = ctx.measureText(sLines[i]).width;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      roundRect(ctx, W / 2 - w / 2 - 18, y - 46, w + 36, 62, 14); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 2;
      ctx.fillText(sLines[i], W / 2, y);
      ctx.shadowColor = 'transparent';
      y -= 70;
    }
    ctx.textAlign = 'left';

    // bottom progress
    const total = Math.max(totalDuration(), 1);
    let acc = 0;
    for (let i = 0; i < idx; i++) acc += Number(project.scenes[i].duration) || 0;
    const pct = Math.min((acc + (Number(scene.duration) || 0) * 0.45) / total, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(ctx, 40, H - 48, W - 80, 8, 4); ctx.fill();
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 40, H - 48, (W - 80) * pct, 8, 4); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '500 18px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(`${String(acc).padStart(2, '0')}s / ${total}s`, 40, H - 70);

    $('#phoneTag').textContent = `镜头 ${idx + 1} / ${project.scenes.length}`;
  }

  function renderAll() {
    renderHeader();
    renderScenes();
    renderTimeline();
    drawPreview();
    renderHistory();
    saveJSON(LS.project, project);
  }

  /* ------------------------- actions ------------------------- */
  function selectScene(id) {
    project.activeId = id;
    saveJSON(LS.project, project);
    renderAll();
  }

  function addScene() {
    const s = { id: uid(), duration: 5, visual: '新的画面描述', voiceover: '新的口播文案', subtitle: '新的屏幕字幕' };
    project.scenes.push(s);
    project.activeId = s.id;
    renderAll();
    const cards = $$('.scene');
    cards[cards.length - 1]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function rebalanceDurations(rawScenes) {
    return rawScenes.map((s, i) => ({
      id: uid(),
      duration: Math.max(1, Math.round(Number(s.duration) || 0)) || Math.round(Number(project.duration) / rawScenes.length),
      visual: String(s.visual || '').trim(),
      voiceover: String(s.voiceover || '').trim(),
      subtitle: String(s.subtitle || s.voiceover || '').trim(),
    }));
  }

  function demoScript(topic, style) {
    const short = (topic || '你的产品').replace(/\s+/g, ' ').slice(0, 18);
    return [
      { duration: 3, visual: '开场强钩子：人物正面特写 + 大字标题弹出', voiceover: `别再乱买${short}了`, subtitle: `别再乱买${short}了` },
      { duration: 8, visual: '产品特写推进，核心卖点字幕逐个亮起', voiceover: '三个细节，看完再决定', subtitle: '3 个细节看完再决定' },
      { duration: 8, visual: '真实使用场景演示，前后对比分屏', voiceover: '用了一周，变化肉眼可见', subtitle: '用了一周 变化肉眼可见' },
      { duration: 7, visual: '价格权益卡片弹出 + 手指引导左下角', voiceover: '今天下单还有赠品，点左下角', subtitle: '点左下角 · 今天下单有赠品' },
      { duration: 4, visual: '结尾定格：品牌 logo + 引导关注', voiceover: `关注我，下期继续测${short}`, subtitle: '关注不迷路' },
    ].slice(0, project.duration <= 20 ? 3 : 5).map((s) => ({ ...s }));
  }

  async function generateScript() {
    if (generating) return;
    const topic = $('#topic').value.trim();
    if (!topic) { toast('请先填写视频主题'); return; }
    generating = true;
    const btn = $('#btnGenerate');
    const old = btn.innerHTML;
    btn.innerHTML = '正在生成分镜…';
    btn.disabled = true;
    const style = project.style;
    try {
      let scenes = null;
      if (isConfigured()) {
        const system = `你是一名短视频编导。根据主题输出严格 JSON 数组，不要输出任何解释。数组每一项格式：{"duration":秒数,"visual":"画面描述","voiceover":"口播文案","subtitle":"屏幕字幕不超过14字"}。总时长约 ${project.duration} 秒，平台 ${project.platform}，风格 ${style}。${cfg.system ? '\n' + cfg.system : ''}`;
        const text = await callChat([
          { role: 'user', content: `主题：${topic}\n目标时长：${project.duration} 秒\n请输出 4-6 个镜头。` },
        ], system);
        scenes = parseScenes(text);
      }
      if (!scenes || !scenes.length) {
        await sleep(650);
        scenes = demoScript(topic, style);
      }
      project.scenes = rebalanceDurations(scenes);
      project.activeId = project.scenes[0].id;
      project.title = `${topic.slice(0, 16)} · ${project.duration} 秒${style}脚本`;
      toast('分镜脚本已生成');
      renderAll();
    } catch (err) {
      toast(`生成失败：${err.message}`);
    } finally {
      generating = false;
      btn.innerHTML = old; btn.disabled = false;
    }
  }

  function parseScenes(text) {
    const raw = String(text || '');
    const start = raw.indexOf('[');
    const end = raw.lastIndexOf(']');
    if (start < 0 || end <= start) return null;
    try {
      const arr = JSON.parse(raw.slice(start, end + 1));
      return Array.isArray(arr) ? arr.filter((x) => x && typeof x === 'object') : null;
    } catch { return null; }
  }

  async function callChat(messages, system) {
    const res = await fetch('/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, apiStyle: cfg.apiStyle, model: cfg.model, temperature: Number(cfg.temperature), maxTokens: Number(cfg.maxTokens), topP: Number(cfg.topP), system, messages, stream: false }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data.content || '';
  }

  function srtTime(sec) {
    const ms = Math.round(sec * 1000);
    const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000), s = Math.floor(ms % 60000 / 1000), r = ms % 1000;
    const p = (n, l = 2) => String(n).padStart(l, '0');
    return `${p(h)}:${p(m)}:${p(s)},${p(r, 3)}`;
  }

  function buildSrt() {
    let t = 0;
    return project.scenes.map((s, i) => {
      const d = Number(s.duration) || 1;
      const block = `${i + 1}\n${srtTime(t)} --> ${srtTime(t + d)}\n${s.subtitle || s.voiceover || ''}\n`;
      t += d;
      return block;
    }).join('\n');
  }

  function buildMarkdown() {
    const lines = [`# ${project.title}`, '', `- 平台：${project.platform}`, `- 时长：${totalDuration()} 秒`, `- 风格：${project.style}`, '', '| 镜头 | 时长 | 画面 | 口播 | 字幕 |', '| --- | --- | --- | --- | --- |'];
    let t = 0;
    project.scenes.forEach((s, i) => {
      lines.push(`| ${i + 1} | ${t}s–${t + Number(s.duration)}s | ${s.visual} | ${s.voiceover} | ${s.subtitle} |`);
      t += Number(s.duration) || 0;
    });
    return lines.join('\n') + '\n';
  }

  function buildFfmpeg() {
    const clips = project.scenes.map((s, i) => `file 'shot${String(i + 1).padStart(2, '0')}.mp4'\nduration ${Number(s.duration) || 1}`).join('\n');
    return `# 1) 把每句口播的字幕写入 captions.srt（已在界面导出）\n# 2) 准备与镜头顺序一致的片段与配音\n# clips.txt\n${clips}\n\nffmpeg -y -f concat -safe 0 -i clips.txt -i voiceover.wav -i bgm.mp3 \\\n  -vf "subtitles=captions.srt:force_style='FontName=Noto Sans CJK SC,FontSize=15,PrimaryColour=&H00FFFFFF,OutlineColour=&H66000000,Outline=1,Alignment=2'" \\\n  -filter_complex "[1:a]volume=1.0[vo];[2:a]volume=0.18[bgm];[vo][bgm]amix=inputs=2:duration=first[aout]" \\\n  -map 0:v -map "[aout]" -c:v libx264 -crf 20 -pix_fmt yuv420p -c:a aac -shortest out-${project.platform || 'video'}.mp4\n`;
  }

  function download(name, content, type = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  function speakCurrent() {
    const s = activeScene();
    if (!s) return;
    if (!('speechSynthesis' in window)) { toast('当前浏览器不支持语音合成'); return; }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(s.voiceover || s.subtitle || '');
    u.lang = 'zh-CN';
    u.rate = Number($('#rate').value) || 1;
    window.speechSynthesis.speak(u);
    toast('正在朗读当前镜头口播');
  }

  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 2400);
  }

  /* ------------------------- settings ------------------------- */
  function openSettings() {
    $('#cfgBaseUrl').value = cfg.baseUrl || '';
    $('#cfgApiStyle').value = cfg.apiStyle;
    $('#cfgApiKey').value = cfg.apiKey || '';
    $('#cfgModel').value = cfg.model || '';
    $('#cfgTemperature').value = cfg.temperature;
    $('#cfgTopP').value = cfg.topP;
    $('#cfgMaxTokens').value = cfg.maxTokens;
    $('#cfgSystem').value = cfg.system || '';
    $('#lblTemp').textContent = Number(cfg.temperature).toFixed(1);
    $('#lblTopP').textContent = Number(cfg.topP).toFixed(2).replace(/0$/, '');
    $('#settingsMsg').textContent = ''; $('#settingsMsg').className = 'modal-msg';
    $('#settingsModal').hidden = false;
  }
  function readForm() {
    return {
      baseUrl: $('#cfgBaseUrl').value.trim(), apiStyle: $('#cfgApiStyle').value, apiKey: $('#cfgApiKey').value.trim(),
      model: $('#cfgModel').value.trim(), temperature: Number($('#cfgTemperature').value), topP: Number($('#cfgTopP').value),
      maxTokens: Number($('#cfgMaxTokens').value) || 2048, system: $('#cfgSystem').value.trim(),
    };
  }
  async function fetchModels() {
    const f = readForm();
    const msg = $('#settingsMsg');
    msg.textContent = '正在拉取模型列表…'; msg.className = 'modal-msg';
    try {
      const res = await fetch('/api/models', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseUrl: f.baseUrl, apiKey: f.apiKey, apiStyle: f.apiStyle }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      $('#modelList').innerHTML = (data.models || []).map((m) => `<option value="${esc(m)}"></option>`).join('');
      if (data.models?.length && !$('#cfgModel').value) $('#cfgModel').value = data.models[0];
      msg.textContent = `已获取 ${data.models.length} 个模型`; msg.className = 'modal-msg ok';
    } catch (err) { msg.textContent = `拉取失败：${err.message}`; msg.className = 'modal-msg err'; }
  }
  async function testConn() {
    const f = readForm();
    const msg = $('#settingsMsg');
    msg.textContent = '正在测试连接…'; msg.className = 'modal-msg';
    try {
      const res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, messages: [{ role: 'user', content: 'ping' }], maxTokens: 16, temperature: 0, stream: false }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      msg.textContent = `连接成功：${String(data.content || '').slice(0, 36) || 'OK'}`; msg.className = 'modal-msg ok';
    } catch (err) { msg.textContent = `连接失败：${err.message}`; msg.className = 'modal-msg err'; }
  }
  function saveCfg() {
    cfg = { ...cfg, ...readForm() };
    saveJSON(LS.settings, cfg);
    $('#settingsModal').hidden = true;
    renderAll();
    toast(isConfigured() ? '设置已保存' : '设置已保存（未配置接口时使用演示脚本）');
  }

  /* ------------------------- events ------------------------- */
  function bind() {
    $('#btnGenerate').addEventListener('click', generateScript);
    $('#btnAddScene').addEventListener('click', addScene);
    $('#btnSpeak').addEventListener('click', speakCurrent);
    $('#rate').addEventListener('input', (e) => { $('#rateLbl').textContent = Number(e.target.value).toFixed(1) + '×'; });
    $('#platform').addEventListener('change', (e) => { project.platform = e.target.value; saveJSON(LS.project, project); renderAll(); });
    $('#duration').addEventListener('change', (e) => {
      project.duration = Number(e.target.value);
      saveJSON(LS.project, project);
      toast('目标时长已更新，重新生成脚本后生效');
    });
    $('#styleSeg').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-style]');
      if (!b) return;
      $$('#styleSeg button').forEach((x) => x.classList.toggle('on', x === b));
      project.style = b.dataset.style;
    });
    $('#scenes').addEventListener('click', (e) => {
      const del = e.target.closest('[data-del]');
      if (del) {
        e.stopPropagation();
        if (project.scenes.length <= 1) { toast('至少保留一个镜头'); return; }
        project.scenes = project.scenes.filter((s) => s.id !== del.dataset.del);
        if (project.activeId === del.dataset.del) project.activeId = project.scenes[0].id;
        renderAll();
        return;
      }
      const card = e.target.closest('.scene');
      if (card && card.dataset.id !== project.activeId) selectScene(card.dataset.id);
    });
    $('#scenes').addEventListener('focusin', (e) => {
      const card = e.target.closest('.scene');
      if (card && card.dataset.id !== project.activeId) selectScene(card.dataset.id);
    });
    $('#scenes').addEventListener('input', (e) => {
      const el = e.target;
      const id = el.dataset.id;
      if (!id) return;
      const s = project.scenes.find((x) => x.id === id);
      if (!s) return;
      if (el.dataset.field) s[el.dataset.field] = el.value;
      if (el.dataset.dur) s.duration = Math.max(1, Number(el.value) || 1);
      renderHeader(); renderTimeline(); drawPreview(); saveJSON(LS.project, project);
    });
    $('#timeline').addEventListener('click', (e) => {
      const node = e.target.closest('.tl-scene');
      if (node) selectScene(node.dataset.id);
    });
    $('#history').addEventListener('click', (e) => {
      const item = e.target.closest('.history-item');
      if (!item) return;
      toast('历史项目为演示数据，当前编辑不会被覆盖');
    });
    $('#expSrt').addEventListener('click', () => download('captions.srt', buildSrt()));
    $('#expMd').addEventListener('click', () => download('storyboard.md', buildMarkdown(), 'text/markdown;charset=utf-8'));
    $('#expJson').addEventListener('click', () => download('spada-video-project.json', JSON.stringify(project, null, 2), 'application/json'));
    $('#expFfmpeg').addEventListener('click', () => {
      const cmd = buildFfmpeg();
      if (navigator.clipboard) navigator.clipboard.writeText(cmd).then(() => toast('ffmpeg 合成命令已复制')).catch(() => {});
      else toast('已生成 ffmpeg 命令');
    });

    $('#btnTopSettings').addEventListener('click', openSettings);
    $('#btnCloseSettings').addEventListener('click', () => { $('#settingsModal').hidden = true; });
    $('#settingsModal').addEventListener('click', (e) => { if (e.target.id === 'settingsModal') $('#settingsModal').hidden = true; });
    $('#btnFetchModels').addEventListener('click', fetchModels);
    $('#btnTestConn').addEventListener('click', testConn);
    $('#btnSaveCfg').addEventListener('click', saveCfg);
    $('#btnResetCfg').addEventListener('click', () => {
      cfg = { ...DEFAULT_CFG, ...(serverCfg.defaultBaseUrl ? { baseUrl: serverCfg.defaultBaseUrl } : {}), ...(serverCfg.defaultModel ? { model: serverCfg.defaultModel } : {}) };
      localStorage.removeItem(LS.settings);
      openSettings(); renderAll(); toast('已恢复默认');
    });
    $('#cfgTemperature').addEventListener('input', (e) => { $('#lblTemp').textContent = Number(e.target.value).toFixed(1); });
    $('#cfgTopP').addEventListener('input', (e) => { $('#lblTopP').textContent = Number(e.target.value).toFixed(2).replace(/0$/, ''); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#settingsModal').hidden = true; });
  }

  async function boot() {
    bind();
    // sync form controls with saved project
    $('#topic').value = '零糖冷萃咖啡：低温慢萃 12 小时，配料表只有 5 个词，主打下午三点提神';
    $('#platform').value = project.platform || '抖音';
    $('#duration').value = String(project.duration || 30);
    $$('#styleSeg button').forEach((b) => b.classList.toggle('on', b.dataset.style === (project.style || '带货种草')));
    renderAll();
    if (location.protocol.startsWith('http')) {
      try {
        const res = await fetch('/api/config');
        if (res.ok) {
          serverCfg = await res.json();
          if (!localStorage.getItem(LS.settings)) {
            cfg = { ...cfg, baseUrl: serverCfg.defaultBaseUrl || '', model: serverCfg.defaultModel || '', apiStyle: serverCfg.defaultApiStyle || 'openai' };
            renderAll();
          }
        }
      } catch { /* ignore */ }
    }
  }
  boot();
})();
