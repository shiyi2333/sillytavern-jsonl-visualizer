import DOMPurify from 'dompurify';
import html2canvas from 'html2canvas';
import { marked } from 'marked';
import { createIcons, Download, FileText, ImageDown, MonitorSmartphone, Moon, PanelRightOpen, RefreshCcw, ShieldCheck, Smartphone, Sun } from 'lucide';
import './styles.css';

type JsonRecord = Record<string, unknown>;

interface ChatMeta {
  userName: string;
  characterName: string;
  createDate: string;
  messageCount: number;
  sourceName: string;
}

interface ChatMessage {
  id: number;
  name: string;
  isUser: boolean;
  isSystem: boolean;
  sendDate: string;
  mes: string;
  model?: string;
}

interface ChatState {
  meta: ChatMeta | null;
  messages: ChatMessage[];
  rawText: string;
  fileName: string;
  hideSystem: boolean;
  compactMode: boolean;
  showMeta: boolean;
}

const SAMPLE_JSONL = [
  JSON.stringify({
    user_name: 'User',
    character_name: 'Character',
    create_date: '2026-05-04@12h03m52s',
    chat_metadata: { main_chat: '示例对话' },
  }),
  JSON.stringify({
    name: 'Character',
    is_user: false,
    is_system: false,
    send_date: 'May 4, 2026 12:03pm',
    mes: '欢迎。这里支持 **Markdown**、列表、引用，以及 `<details><summary>折叠内容</summary>更多文本</details>`。',
  }),
  JSON.stringify({
    name: 'User',
    is_user: true,
    is_system: false,
    send_date: 'May 4, 2026 12:04pm',
    mes: '右侧是用户消息。\n\n- 可以拖入 jsonl\n- 可以导出长图',
  }),
  JSON.stringify({
    name: 'Character',
    is_user: false,
    is_system: false,
    send_date: 'May 4, 2026 12:05pm',
    mes: '<Think>这段会在渲染时移除。</Think>\n\n正文会继续按 Markdown 渲染。\n\n<details><summary>摘要</summary>这段摘要也会移除。</details>',
    extra: { model: 'sample-model' },
  }),
].join('\n');

const state: ChatState = {
  meta: null,
  messages: [],
  rawText: '',
  fileName: '',
  hideSystem: true,
  compactMode: false,
  showMeta: true,
};

marked.setOptions({
  breaks: true,
  gfm: true,
});

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if ('target' in node && node instanceof HTMLAnchorElement) {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noreferrer');
  }
});

const app = document.querySelector<HTMLDivElement>('#app');

if (!app) {
  throw new Error('App container not found.');
}

app.innerHTML = `
  <main class="shell">
    <aside class="control-panel" aria-label="导入与设置">
      <div class="brand-row">
        <div class="brand-mark" aria-hidden="true"><i data-lucide="file-text"></i></div>
        <div>
          <h1>JSONL 聊天可视化</h1>
          <p>SillyTavern 记录转长图</p>
        </div>
      </div>

      <label class="drop-zone" id="dropZone">
        <input id="fileInput" type="file" accept=".jsonl,.txt,application/json,text/plain" />
        <span class="drop-icon"><i data-lucide="download"></i></span>
        <strong>选择或拖入 JSONL 文件</strong>
        <small>本地解析，不上传文件</small>
      </label>

      <div class="tool-grid">
        <button class="tool-button primary" id="exportBtn" type="button">
          <i data-lucide="image-down"></i><span>保存长图</span>
        </button>
        <button class="tool-button" id="sampleBtn" type="button">
          <i data-lucide="refresh-ccw"></i><span>载入示例</span>
        </button>
      </div>

      <section class="option-group">
        <div class="option-row">
          <span><i data-lucide="shield-check"></i>隐藏系统消息</span>
          <label class="switch"><input id="hideSystemToggle" type="checkbox" checked /><span></span></label>
        </div>
        <div class="option-row">
          <span><i data-lucide="panel-right-open"></i>紧凑气泡</span>
          <label class="switch"><input id="compactToggle" type="checkbox" /><span></span></label>
        </div>
        <div class="option-row">
          <span><i data-lucide="monitor-smartphone"></i>显示元信息</span>
          <label class="switch"><input id="metaToggle" type="checkbox" checked /><span></span></label>
        </div>
      </section>

      <section class="stats" id="statsPanel"></section>
    </aside>

    <section class="preview-pane">
      <header class="topbar">
        <div>
          <span class="eyebrow">Preview</span>
          <h2 id="chatTitle">等待导入 JSONL</h2>
        </div>
        <div class="viewport-pills" aria-label="响应式支持">
          <span><i data-lucide="smartphone"></i>移动端</span>
          <span><i data-lucide="monitor-smartphone"></i>桌面端</span>
        </div>
      </header>

      <div class="phone-frame">
        <article class="chat-export" id="chatExport">
          <section class="chat-cover" id="chatCover">
            <div>
              <p class="cover-kicker">SillyTavern JSONL</p>
              <h3>导入后生成聊天预览</h3>
            </div>
            <span class="cover-date">Local</span>
          </section>
          <section class="chat-list empty" id="chatList">
            <div class="empty-state">
              <i data-lucide="moon"></i>
              <p>拖入 .jsonl 文件后，消息会按左右气泡展示，Markdown 会自动渲染。</p>
            </div>
          </section>
        </article>
      </div>
    </section>
  </main>
`;

const fileInput = document.querySelector<HTMLInputElement>('#fileInput')!;
const dropZone = document.querySelector<HTMLLabelElement>('#dropZone')!;
const exportBtn = document.querySelector<HTMLButtonElement>('#exportBtn')!;
const sampleBtn = document.querySelector<HTMLButtonElement>('#sampleBtn')!;
const hideSystemToggle = document.querySelector<HTMLInputElement>('#hideSystemToggle')!;
const compactToggle = document.querySelector<HTMLInputElement>('#compactToggle')!;
const metaToggle = document.querySelector<HTMLInputElement>('#metaToggle')!;

fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (file) {
    await loadFile(file);
  }
});

dropZone.addEventListener('dragover', (event) => {
  event.preventDefault();
  dropZone.classList.add('is-dragging');
});

dropZone.addEventListener('dragleave', () => dropZone.classList.remove('is-dragging'));

dropZone.addEventListener('drop', async (event) => {
  event.preventDefault();
  dropZone.classList.remove('is-dragging');
  const file = event.dataTransfer?.files?.[0];
  if (file) {
    await loadFile(file);
  }
});

sampleBtn.addEventListener('click', () => {
  state.fileName = 'sample.jsonl';
  state.rawText = SAMPLE_JSONL;
  parseAndRender(SAMPLE_JSONL, state.fileName);
});

exportBtn.addEventListener('click', () => exportLongImage());

hideSystemToggle.addEventListener('change', () => {
  state.hideSystem = hideSystemToggle.checked;
  render();
});

compactToggle.addEventListener('change', () => {
  state.compactMode = compactToggle.checked;
  render();
});

metaToggle.addEventListener('change', () => {
  state.showMeta = metaToggle.checked;
  render();
});

createIcons({ icons: { Download, FileText, ImageDown, MonitorSmartphone, Moon, PanelRightOpen, RefreshCcw, ShieldCheck, Smartphone, Sun } });
parseAndRender(SAMPLE_JSONL, 'sample.jsonl');

async function loadFile(file: File) {
  const text = await file.text();
  state.fileName = file.name;
  state.rawText = text;
  parseAndRender(text, file.name);
}

function parseAndRender(text: string, sourceName: string) {
  const records = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => parseJsonLine(line, index + 1));

  const validRecords = records.filter((record): record is JsonRecord => record !== null);
  const metaRecord = validRecords.find((record) => 'chat_metadata' in record || 'user_name' in record || 'character_name' in record);
  const messageRecords = validRecords.filter((record) => 'mes' in record || 'is_user' in record || 'send_date' in record);

  state.messages = messageRecords.map((record, index) => ({
    id: index + 1,
    name: readString(record.name, readBoolean(record.is_user) ? 'User' : 'Character'),
    isUser: readBoolean(record.is_user),
    isSystem: readBoolean(record.is_system),
    sendDate: readString(record.send_date),
    mes: readString(record.mes),
    model: readString((record.extra as JsonRecord | undefined)?.model ?? (record.extra as JsonRecord | undefined)?.api),
  }));

  state.meta = {
    userName: readString(metaRecord?.user_name, 'User'),
    characterName: readString(metaRecord?.character_name, 'Character'),
    createDate: readString(metaRecord?.create_date),
    messageCount: state.messages.length,
    sourceName,
  };

  render();
}

function parseJsonLine(line: string, lineNumber: number): JsonRecord | null {
  try {
    return JSON.parse(line) as JsonRecord;
  } catch (error) {
    console.warn(`JSONL 第 ${lineNumber} 行解析失败`, error);
    return null;
  }
}

function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function readBoolean(value: unknown): boolean {
  return value === true || value === 'true';
}

function render() {
  const chatExport = document.querySelector<HTMLElement>('#chatExport')!;
  const chatCover = document.querySelector<HTMLElement>('#chatCover')!;
  const chatList = document.querySelector<HTMLElement>('#chatList')!;
  const chatTitle = document.querySelector<HTMLElement>('#chatTitle')!;
  const statsPanel = document.querySelector<HTMLElement>('#statsPanel')!;

  const visibleMessages = state.messages.filter((message) => !state.hideSystem || !message.isSystem);
  chatExport.classList.toggle('compact', state.compactMode);
  chatCover.hidden = !state.showMeta;

  const title = state.meta?.sourceName || 'JSONL 聊天记录';
  chatTitle.textContent = title;

  chatCover.innerHTML = `
    <div>
      <p class="cover-kicker">${escapeHtml(state.meta?.createDate || 'Local JSONL')}</p>
      <h3>${escapeHtml(state.meta?.characterName || 'Character')} × ${escapeHtml(state.meta?.userName || 'User')}</h3>
    </div>
    <span class="cover-date">${visibleMessages.length} 条</span>
  `;

  statsPanel.innerHTML = `
    <div><span>文件</span><strong>${escapeHtml(state.meta?.sourceName || '-')}</strong></div>
    <div><span>消息</span><strong>${visibleMessages.length}/${state.messages.length}</strong></div>
    <div><span>角色</span><strong>${escapeHtml(state.meta?.characterName || '-')}</strong></div>
    <div><span>用户</span><strong>${escapeHtml(state.meta?.userName || '-')}</strong></div>
  `;

  if (visibleMessages.length === 0) {
    chatList.className = 'chat-list empty';
    chatList.innerHTML = `
      <div class="empty-state">
        <i data-lucide="moon"></i>
        <p>没有可展示的消息。可以关闭“隐藏系统消息”再试。</p>
      </div>
    `;
    createIcons({ icons: { Moon } });
    return;
  }

  chatList.className = 'chat-list';
  chatList.innerHTML = visibleMessages.map(renderMessage).join('');
}

function renderMessage(message: ChatMessage): string {
  const side = message.isUser ? 'user' : 'character';
  const systemClass = message.isSystem ? ' system' : '';
  const initials = getInitials(message.name);
  const rendered = renderMarkdown(message.mes);

  return `
    <div class="message-row ${side}${systemClass}">
      <div class="avatar" aria-hidden="true">${escapeHtml(initials)}</div>
      <div class="bubble-wrap">
        <div class="message-meta">
          <strong>${escapeHtml(message.name || (message.isUser ? 'User' : 'Character'))}</strong>
          ${message.sendDate ? `<span>${escapeHtml(message.sendDate)}</span>` : ''}
          ${message.model ? `<span>${escapeHtml(message.model)}</span>` : ''}
        </div>
        <div class="bubble markdown-body">${rendered}</div>
      </div>
    </div>
  `;
}

function renderMarkdown(input: string): string {
  const normalized = stripHiddenBlocks(input);
  const html = marked.parse(normalized, { async: false }) as string;
  return DOMPurify.sanitize(html, {
    ADD_TAGS: ['font', 'details', 'summary'],
    ADD_ATTR: ['color', 'style', 'open'],
    ALLOWED_ATTR: ['href', 'title', 'target', 'rel', 'class', 'color', 'style', 'open'],
  });
}

function stripHiddenBlocks(input: string): string {
  return input
    .replace(/<\s*think\s*>[\s\S]*?<\s*\/\s*think\s*>/gi, '')
    .replace(/<details\b[^>]*>\s*<summary\b[^>]*>\s*摘要\s*<\/summary>[\s\S]*?<\/details>/gi, '')
    .replace(/<details\b[^>]*>\s*<summary\b[^>]*>\s*summary\s*<\/summary>[\s\S]*?<\/details>/gi, '');
}

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) {
    return '?';
  }
  return Array.from(clean).slice(0, 2).join('').toUpperCase();
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

async function exportLongImage() {
  const target = document.querySelector<HTMLElement>('#chatExport');
  if (!target || state.messages.length === 0) {
    return;
  }

  exportBtn.disabled = true;
  exportBtn.innerHTML = '<i data-lucide="sun"></i><span>生成中</span>';
  createIcons({ icons: { Sun } });

  try {
    const canvas = await html2canvas(target, {
      backgroundColor: '#f8f7f2',
      scale: Math.min(window.devicePixelRatio || 1, 2),
      useCORS: true,
      logging: false,
      windowWidth: target.scrollWidth,
      windowHeight: target.scrollHeight,
    });
    const link = document.createElement('a');
    const safeName = (state.fileName || 'chat').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_');
    link.download = `${safeName}-long-image.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  } finally {
    exportBtn.disabled = false;
    exportBtn.innerHTML = '<i data-lucide="image-down"></i><span>保存长图</span>';
    createIcons({ icons: { ImageDown } });
  }
}
