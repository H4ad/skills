// Line-by-line syntax highlighting for the short TS, TSX and JSON snippets the code panel shows.
// Tokens never span lines, which is fine for snippets and keeps this dependency free.
const KEYWORDS = new Set(
	'import from export default const let var function return async await if else for of in new type interface extends as typeof class'.split(' '),
);
const LITERALS = new Set(['true', 'false', 'null', 'undefined']);
const TOKEN =
	/(?<comment>\/\/.*$)|(?<string>'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|(?<number>\b\d[\d_.]*\b)|(?<word>[A-Za-z_$][\w$]*)|(?<other>[\s\S])/gm;

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const span = (cls, text) => `<span class="t-${cls}">${escape(text)}</span>`;

/** Returns one HTML string per line of `source`. */
export function highlight(source) {
	return source.split('\n').map((line) => {
		let out = '';
		for (const match of line.matchAll(TOKEN)) {
			const { comment, string, number, word, other } = match.groups;
			const rest = line.slice(match.index + match[0].length);
			if (comment) out += span('comment', comment);
			else if (string) out += span(/^\s*:/.test(rest) ? 'key' : 'string', string);
			else if (number) out += span('number', number);
			else if (word) {
				if (KEYWORDS.has(word)) out += span('keyword', word);
				else if (LITERALS.has(word)) out += span('literal', word);
				else if (/^\s*\(/.test(rest)) out += span('fn', word);
				else if (/^\??\s*:(?!:)/.test(rest)) out += span('key', word);
				else if (/^[A-Z]/.test(word)) out += span('type', word);
				else out += escape(word);
			} else out += /[{}()[\],;.:=<>+*|&?!-]/.test(other) ? span('punct', other) : escape(other);
		}
		return out;
	});
}
