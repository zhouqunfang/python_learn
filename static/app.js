/**
 * Python 学习平台 - 前端应用
 * 负责课程导航、Markdown 渲染、代码编辑器交互和服务端通信
 */

// ============================================================
// 简易 Markdown 渲染器
// 将 Markdown 文本解析为 HTML，支持标题、段落、代码块、表格、列表、引用等
// ============================================================

class SimpleMarkdown {
    constructor() {
        this.blockCounter = 0;
    }

    reset() {
        this.blockCounter = 0;
    }

    parse(md) {
        const lines = md.split('\n');
        const tokens = [];
        let i = 0;

        while (i < lines.length) {
            const line = lines[i];

            if (line.trim().startsWith('```')) {
                const info = line.trim().slice(3).trim();
                const codeLines = [];
                i++;
                while (i < lines.length && !lines[i].trim().startsWith('```')) {
                    codeLines.push(lines[i]);
                    i++;
                }
                i++;
                tokens.push({ type: 'code', info, text: codeLines.join('\n') });
                continue;
            }

            if (line.trim() === '') {
                tokens.push({ type: 'blank' });
                i++;
                continue;
            }

            if (line.startsWith('|') && i + 1 < lines.length && lines[i + 1].startsWith('|') && lines[i + 1].includes('---')) {
                const header = line;
                i += 2;
                const rows = [];
                while (i < lines.length && lines[i].startsWith('|')) {
                    rows.push(lines[i]);
                    i++;
                }
                tokens.push({ type: 'table', header, rows });
                continue;
            }

            const headingMatch = line.match(/^(#{1,6})\s+(.+)/);
            if (headingMatch) {
                tokens.push({ type: 'heading', level: headingMatch[1].length, text: headingMatch[2] });
                i++;
                continue;
            }

            if (line.startsWith('> ')) {
                const quoteLines = [];
                while (i < lines.length && lines[i].startsWith('> ')) {
                    quoteLines.push(lines[i].slice(2));
                    i++;
                }
                tokens.push({ type: 'blockquote', text: quoteLines.join('\n') });
                continue;
            }

            if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
                tokens.push({ type: 'hr' });
                i++;
                continue;
            }

            if (/^(\s*)[-*+]\s/.test(line) || /^(\s*)\d+\.\s/.test(line)) {
                const listItems = [];
                let isOrdered = /^\s*\d+\.\s/.test(line);
                while (i < lines.length) {
                    const trimmed = lines[i].trim();
                    if (isOrdered && /^\d+\.\s/.test(trimmed)) {
                        listItems.push({ text: trimmed.replace(/^\d+\.\s/, '') });
                        i++;
                    } else if (!isOrdered && /^[-*+]\s/.test(trimmed)) {
                        listItems.push({ text: trimmed.replace(/^[-*+]\s/, '') });
                        i++;
                    } else if (trimmed === '') {
                        break;
                    } else {
                        if (listItems.length > 0) {
                            listItems[listItems.length - 1].text += ' ' + trimmed;
                        }
                        i++;
                        if (i < lines.length && lines[i].trim() === '') break;
                    }
                    if (i < lines.length && lines[i].trim() === '' && i + 1 < lines.length) {
                        const next = lines[i + 1].trim();
                        const stillList = isOrdered ? /^\d+\.\s/.test(next) : /^[-*+]\s/.test(next);
                        if (!stillList) break;
                        i++;
                    }
                }
                tokens.push({ type: 'list', items: listItems, ordered: isOrdered });
                continue;
            }

            const paraLines = [];
            while (i < lines.length && lines[i].trim() !== '' && !this._isBlockStart(lines[i])) {
                paraLines.push(lines[i]);
                i++;
            }
            tokens.push({ type: 'paragraph', text: paraLines.join('\n') });
        }

        return this._render(tokens);
    }

    _isBlockStart(line) {
        return /^(#{1,6}\s|```|>|\||[-*+]\s|\d+\.\s|[-*_]{3,})/.test(line.trim());
    }

    _render(tokens) {
        let html = '';
        for (const token of tokens) {
            switch (token.type) {
                case 'blank':
                    break;
                case 'heading':
                    html += `<h${token.level}>${this._inline(token.text)}</h${token.level}>\n`;
                    break;
                case 'paragraph':
                    html += `<p>${this._inline(token.text)}</p>\n`;
                    break;
                case 'code':
                    if (token.info && token.info.includes('runnable')) {
                        this.blockCounter++;
                        const blockId = `code-${this.blockCounter}`;
                        const escapedCode = this._escapeAttr(token.text);
                        html += `<div class="runnable-block" id="${blockId}">`;
                        html += `<textarea class="code-editor" id="${blockId}-editor" spellcheck="false" rows="8">${escapedCode}</textarea>`;
                        html += `<div class="run-bar">`;
                        html += `<button class="run-btn" data-block="${blockId}">▶ 运行</button>`;
                        html += `<span class="run-hint">Ctrl+Enter 运行代码</span>`;
                        html += `</div>`;
                        html += `<div class="output-container" id="${blockId}-output"></div>`;
                        html += `</div>`;
                    } else {
                        const lang = token.info || '';
                        html += `<pre><code class="language-${lang}">${this._escapeHtml(token.text)}</code></pre>\n`;
                    }
                    break;
                case 'blockquote':
                    html += `<blockquote>${this._inline(token.text)}</blockquote>\n`;
                    break;
                case 'hr':
                    html += `<hr>\n`;
                    break;
                case 'list': {
                    const tag = token.ordered ? 'ol' : 'ul';
                    html += `<${tag}>`;
                    for (const item of token.items) {
                        html += `<li>${this._inline(item.text)}</li>`;
                    }
                    html += `</${tag}>\n`;
                    break;
                }
                case 'table':
                    html += this._renderTable(token);
                    break;
            }
        }
        return html;
    }

    _renderTable(token) {
        const headers = token.header.split('|').filter(s => s.trim() !== '').map(s => s.trim());
        let html = '<table><thead><tr>';
        for (const h of headers) {
            html += `<th>${this._inline(h)}</th>`;
        }
        html += '</tr></thead><tbody>';
        for (const row of token.rows) {
            const cells = row.split('|').filter(s => s.trim() !== '').map(s => s.trim());
            html += '<tr>';
            for (const cell of cells) {
                html += `<td>${this._inline(cell)}</td>`;
            }
            html += '</tr>';
        }
        html += '</tbody></table>';
        return html;
    }

    _inline(text) {
        text = text.replace(/`([^`]+)`/g, '<code>$1</code>');
        text = text.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
        text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        text = text.replace(/\*(.+?)\*/g, '<em>$1</em>');
        return text;
    }

    _escapeHtml(text) {
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    _escapeAttr(text) {
        return this._escapeHtml(text)
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }
}


// ============================================================
// 应用主控制器
// ============================================================

class App {
    constructor() {
        this.lessons = [];
        this.currentLessonId = null;
        this.md = new SimpleMarkdown();
        this._sidebarBuilt = false;
        this.init();
    }

    async init() {
        document.getElementById('sidebarToggle').addEventListener('click', () => {
            document.getElementById('sidebar').classList.toggle('open');
        });

        document.getElementById('mainContent').addEventListener('click', () => {
            document.getElementById('sidebar').classList.remove('open');
        });

        // Ctrl+Enter 快捷键运行代码
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                const activeEl = document.activeElement;
                if (activeEl && activeEl.classList.contains('code-editor')) {
                    const blockId = activeEl.closest('.runnable-block').id;
                    this.runCode(blockId);
                }
            }
        });

        // 事件委托：运行按钮点击
        document.getElementById('mainContent').addEventListener('click', (e) => {
            const btn = e.target.closest('.run-btn');
            if (btn && btn.dataset.block) {
                this.runCode(btn.dataset.block);
            }
        });

        await this.loadLessonList();
    }

    async loadLessonList() {
        try {
            const res = await fetch('/api/lessons');
            const data = await res.json();
            this.lessons = data.lessons.sort((a, b) => a.order - b.order);
            this._buildSidebar();
        } catch (err) {
            document.getElementById('chapterList').innerHTML =
                '<li class="loading-item">加载课程失败，请检查服务是否启动</li>';
        }
    }

    _buildSidebar() {
        const list = document.getElementById('chapterList');
        list.innerHTML = '';

        for (const lesson of this.lessons) {
            const li = document.createElement('li');
            const a = document.createElement('a');
            a.href = '#';
            a.textContent = lesson.title;
            a.dataset.lessonId = lesson.id;
            a.addEventListener('click', (e) => {
                e.preventDefault();
                this.loadLesson(lesson.id);
            });
            li.appendChild(a);
            list.appendChild(li);
        }
        this._sidebarBuilt = true;
    }

    _updateSidebarActive() {
        const list = document.getElementById('chapterList');
        for (const a of list.querySelectorAll('a')) {
            a.classList.toggle('active', a.dataset.lessonId === this.currentLessonId);
        }
    }

    async loadLesson(lessonId) {
        try {
            const res = await fetch(`/api/lessons/${lessonId}`);
            if (!res.ok) {
                throw new Error('课程未找到');
            }
            const lesson = await res.json();
            this.currentLessonId = lessonId;
            this._updateSidebarActive();
            this.renderLesson(lesson);
        } catch (err) {
            document.getElementById('mainContent').innerHTML =
                '<div class="welcome"><h2>加载失败</h2><p>无法加载该课程，请稍后重试。</p></div>';
        }
    }

    renderLesson(lesson) {
        const main = document.getElementById('mainContent');
        this.md.reset();

        let html = `<h2 class="lesson-title" style="margin-bottom:24px; font-size:1.5rem;">${lesson.title}</h2>`;

        if (lesson.sections && lesson.sections.length > 0) {
            for (const section of lesson.sections) {
                html += `<div class="section">`;
                html += `<h3 class="section-title">${section.title}</h3>`;
                html += `<div class="section-content">${this.md.parse(section.content)}</div>`;
                html += `</div>`;
            }
        }

        main.innerHTML = html;

        const firstEditor = main.querySelector('.code-editor');
        if (firstEditor) {
            setTimeout(() => firstEditor.focus(), 100);
        }
    }

    async runCode(blockId) {
        const editor = document.getElementById(`${blockId}-editor`);
        const output = document.getElementById(`${blockId}-output`);
        const runBtn = document.querySelector(`.run-btn[data-block="${blockId}"]`);

        if (!editor || !output) return;

        const code = editor.value;

        output.textContent = '运行中...';
        output.classList.remove('has-error');
        if (runBtn) runBtn.disabled = true;

        try {
            const res = await fetch('/api/code/run', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code }),
            });
            const data = await res.json();

            let displayText = '';
            if (data.stdout) {
                displayText += data.stdout;
            }
            if (data.stderr) {
                if (displayText) displayText += '\n';
                displayText += data.stderr;
                output.classList.add('has-error');
            }
            if (data.timedOut) {
                output.classList.add('has-error');
            }
            if (!displayText) {
                displayText = '(无输出)';
            }
            output.textContent = displayText;
        } catch (err) {
            output.textContent = '网络错误：无法连接到服务器';
            output.classList.add('has-error');
        } finally {
            if (runBtn) runBtn.disabled = false;
        }
    }
}


// ============================================================
// 启动应用
// ============================================================

new App();
