// Injected before every document. Shifts Date by the offset the recorder fills in and draws the cursor, captions, key badges and code panel.
(() => {
	const OFFSET = Number('__OFFSET__');
	if (OFFSET !== 0) {
		const RealDate = Date;
		class ShiftedDate extends RealDate {
			constructor(...args) {
				if (args.length === 0) super(RealDate.now() + OFFSET);
				else super(...args);
			}
			static now() {
				return RealDate.now() + OFFSET;
			}
		}
		window.Date = ShiftedDate;
	}

	if (window.top !== window) return;

	const CSS = `
		.cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; transform: translate(-100px, -100px); will-change: transform; }
		.cursor svg { filter: drop-shadow(0 2px 3px rgba(0,0,0,.55)); }
		.ripple { position: fixed; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%;
			border: 3px solid #4E74F8; background: rgba(78,116,248,.25); animation: ripple .55s ease-out forwards; }
		@keyframes ripple { from { transform: scale(.3); opacity: 1; } to { transform: scale(1.4); opacity: 0; } }
		.caption { position: fixed; left: 0; right: 0; margin: 0 auto; width: fit-content; bottom: 34px; transform: translateY(12px); max-width: 1100px;
			padding: 14px 24px 14px 22px; border-radius: 12px; border: 1px solid rgba(255,255,255,.14);
			border-left: 4px solid #4E74F8; background: rgba(12,13,17,.92); color: #f4f5f7;
			font: 500 20px/1.4 Inter, system-ui, sans-serif; letter-spacing: -.005em; opacity: 0;
			box-shadow: 0 12px 32px rgba(0,0,0,.45); transition: opacity .3s ease, transform .3s ease; text-align: left; }
		.caption.on { opacity: 1; transform: translateY(0); }
		.caption code { font: 500 17px/1 'JetBrains Mono', ui-monospace, monospace; color: #9fb4ff;
			background: rgba(78,116,248,.16); padding: 2px 6px; border-radius: 5px; }
		.keys { position: fixed; left: 50%; top: 42%; transform: translate(-50%, -50%) scale(.92); display: flex; gap: 10px;
			align-items: center; opacity: 0; transition: opacity .2s ease, transform .2s ease; }
		.keys.on { opacity: 1; transform: translate(-50%, -50%) scale(1); }
		.key { min-width: 64px; padding: 14px 20px; border-radius: 12px; background: rgba(20,22,28,.94);
			border: 1px solid rgba(255,255,255,.22); border-bottom-width: 4px; color: #fff; text-align: center;
			font: 600 28px/1 Inter, system-ui, sans-serif; box-shadow: 0 10px 30px rgba(0,0,0,.5); }
		.plus { color: rgba(255,255,255,.7); font: 600 24px/1 Inter, system-ui, sans-serif; }
		.code { position: fixed; top: 46%; right: 28px; width: 600px; transform: translate(48px, -50%); opacity: 0;
			transition: opacity .35s ease, transform .35s ease; border-radius: 14px; overflow: hidden;
			background: rgba(13,14,18,.97); border: 1px solid rgba(255,255,255,.12);
			box-shadow: 0 28px 70px rgba(0,0,0,.6), 0 0 0 1px rgba(78,116,248,.12); }
		.code.left { right: auto; left: 28px; transform: translate(-48px, -50%); }
		.code.on { opacity: 1; transform: translate(0, -50%); }
		.bar { display: flex; align-items: center; gap: 8px; padding: 11px 14px; background: rgba(255,255,255,.035);
			border-bottom: 1px solid rgba(255,255,255,.08); color: rgba(255,255,255,.62); font: 500 13px/1 Inter, system-ui, sans-serif; }
		.dot { width: 11px; height: 11px; border-radius: 50%; }
		.file { margin-left: 8px; letter-spacing: .01em; }
		.body { padding: 12px 0 14px; color: #e6e8ee; white-space: pre; font: 400 14.5px/1.62 'Geist Mono', 'JetBrains Mono', ui-monospace, monospace; }
		.ln { display: flex; padding-right: 18px; transition: opacity .3s ease, background .3s ease; }
		.no { flex: none; width: 46px; padding-right: 16px; text-align: right; color: rgba(255,255,255,.24); }
		.marked .ln { opacity: .5; }
		.marked .ln.mark { opacity: 1; background: rgba(78,116,248,.15); box-shadow: inset 3px 0 0 #4E74F8; }
		.t-keyword { color: #ff7ab2; } .t-string { color: #a5e075; } .t-number, .t-literal { color: #f8c555; }
		.t-comment { color: #6b7385; font-style: italic; } .t-fn { color: #7aa2ff; } .t-key { color: #9fd3ff; }
		.t-type { color: #ffb86b; } .t-punct { color: #8b93a7; }
	`;
	const ARROW = `<svg width="26" height="26" viewBox="0 0 26 26"><path d="M3 2 L3 21 L8.2 16.2 L11.6 24 L15 22.5 L11.7 14.9 L18.6 14.6 Z"
		fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

	function mount() {
		if (document.getElementById('__demo_overlay')) return;
		const host = document.createElement('div');
		host.id = '__demo_overlay';
		host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
		const root = host.attachShadow({ mode: 'open' });
		root.innerHTML = `<style>${CSS}</style><div class="code"></div><div class="caption"></div><div class="keys"></div><div class="cursor">${ARROW}</div>`;
		document.documentElement.appendChild(host);

		const cursor = root.querySelector('.cursor');
		const caption = root.querySelector('.caption');
		const keys = root.querySelector('.keys');
		const code = root.querySelector('.code');
		const place = (x, y) => {
			cursor.style.transform = `translate(${x - 3}px, ${y - 2}px)`;
			sessionStorage.setItem('__demo_cursor', JSON.stringify([x, y]));
		};
		const saved = JSON.parse(sessionStorage.getItem('__demo_cursor') ?? 'null');
		if (saved) place(...saved);
		window.addEventListener('mousemove', (e) => place(e.clientX, e.clientY), true);
		window.addEventListener('mousedown', (e) => {
			const ripple = document.createElement('div');
			ripple.className = 'ripple';
			ripple.style.left = `${e.clientX}px`;
			ripple.style.top = `${e.clientY}px`;
			root.appendChild(ripple);
			setTimeout(() => ripple.remove(), 600);
		}, true);

		const setCaption = (html) => {
			sessionStorage.setItem('__demo_caption', html);
			if (!html) {
				caption.classList.remove('on');
				return;
			}
			const swap = () => {
				caption.innerHTML = html;
				caption.classList.add('on');
			};
			if (caption.classList.contains('on') && caption.innerHTML !== html) {
				caption.classList.remove('on');
				setTimeout(swap, 300);
			} else swap();
		};
		const savedCaption = sessionStorage.getItem('__demo_caption');
		if (savedCaption) {
			caption.innerHTML = savedCaption;
			caption.classList.add('on');
		}

		const DOTS = ['#ff5f57', '#febc2e', '#28c840'].map((c) => `<span class="dot" style="background:${c}"></span>`).join('');
		const renderCode = ({ lines, file = '', side = 'right', start = 1, mark = [], width = 600 }) => {
			const marked = new Set(mark);
			const body = lines
				.map((html, i) => `<div class="ln${marked.has(start + i) ? ' mark' : ''}"><span class="no">${start + i}</span><span>${html || ' '}</span></div>`)
				.join('');
			code.className = `code ${side}`;
			code.style.width = `${width}px`;
			code.innerHTML = `<div class="bar">${DOTS}<span class="file">${file}</span></div><div class="body${marked.size ? ' marked' : ''}">${body}</div>`;
			requestAnimationFrame(() => requestAnimationFrame(() => code.classList.add('on')));
		};
		let codeTimer;
		const setCode = (spec) => {
			clearTimeout(codeTimer);
			if (!spec) {
				code.classList.remove('on');
				return;
			}
			if (code.classList.contains('on')) {
				code.classList.remove('on');
				codeTimer = setTimeout(() => renderCode(spec), 350);
			} else renderCode(spec);
		};
		/** Moves the highlight to other lines of the panel on screen. */
		const markCode = (mark) => {
			const marked = new Set(mark);
			const lines = [...code.querySelectorAll('.ln')];
			const start = Number(lines[0]?.querySelector('.no').textContent ?? 1);
			lines.forEach((line, i) => line.classList.toggle('mark', marked.has(start + i)));
			code.querySelector('.body')?.classList.toggle('marked', marked.size > 0);
		};

		let keysTimer;
		window.__demo = {
			code: setCode,
			markCode,
			caption: setCaption,
			keys(list, ms = 1600) {
				keys.innerHTML = list.map((k) => `<span class="key">${k}</span>`).join('<span class="plus">+</span>');
				keys.classList.add('on');
				clearTimeout(keysTimer);
				keysTimer = setTimeout(() => keys.classList.remove('on'), ms);
			},
		};
	}
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
	else mount();
})();
