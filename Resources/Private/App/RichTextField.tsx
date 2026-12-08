import { useEffect, useRef } from 'react';

/**
 * A small rich-text field of the forms (ActionForm): paragraphs, bold, italic, lists and links, edited in place. Its
 * value is that markup only (p, br, strong, em, ul, ol, li, a href=http(s)): whatever the browser makes while
 * editing or pasting is brought to it (clean()). The package of the form checks it again.
 */
const ALLOWED = new Set(['P', 'BR', 'STRONG', 'EM', 'UL', 'OL', 'LI', 'A']);
const RENAMED: Record<string, string> = { B: 'STRONG', I: 'EM', DIV: 'P', H1: 'P', H2: 'P', H3: 'P', H4: 'P' };

/** the allowed markup of an element's content */
export function clean(root: Node): string {
	const out: string[] = [];
	const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	const walk = (node: Node) => {
		node.childNodes.forEach((child) => {
			if (child.nodeType === Node.TEXT_NODE) {
				out.push(escape(child.textContent ?? ''));
				return;
			}
			if (!(child instanceof Element)) return;
			const name = RENAMED[child.tagName] ?? child.tagName;
			if (!ALLOWED.has(name)) {
				walk(child);
				return;
			}
			const tag = name.toLowerCase();
			if (tag === 'br') {
				out.push('<br>');
				return;
			}
			if (tag === 'a') {
				const href = child.getAttribute('href') ?? '';
				if (!/^https?:\/\/[^\s"]+$/i.test(href)) {
					walk(child);
					return;
				}
				out.push(`<a href="${href.replace(/"/g, '%22')}" rel="noopener nofollow">`);
			} else {
				out.push(`<${tag}>`);
			}
			walk(child);
			out.push(`</${tag}>`);
		});
	};
	walk(root);
	const html = out.join('').replace(/<p><\/p>/g, '').trim();
	return root.textContent?.trim() === '' ? '' : html;
}

export function RichTextField({
	id,
	labelledBy,
	describedBy,
	value,
	invalid,
	onChange
}: {
	id: string;
	labelledBy: string;
	describedBy?: string;
	value: string;
	invalid: boolean;
	onChange: (value: string) => void;
}) {
	const editor = useRef<HTMLDivElement>(null);

	// the value from outside only when it is not what is being edited (else the caret jumps)
	useEffect(() => {
		if (editor.current && clean(editor.current) !== value) {
			editor.current.innerHTML = value;
		}
	}, [value]);

	const update = () => editor.current && onChange(clean(editor.current));
	const command = (name: string, argument?: string) => {
		editor.current?.focus();
		document.execCommand(name, false, argument);
		update();
	};
	const link = () => {
		const href = window.prompt('Adresse des Links (https://…)', 'https://');
		if (href && /^https?:\/\/\S+$/i.test(href)) command('createLink', href);
	};

	return (
		<div className="rich-text" data-invalid={invalid || undefined}>
			<div className="rich-text-toolbar" role="toolbar" aria-label="Formatierung">
				<button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => command('bold')} aria-label="Fett" title="Fett">
					<strong>F</strong>
				</button>
				<button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => command('italic')} aria-label="Kursiv" title="Kursiv">
					<em>K</em>
				</button>
				<button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => command('insertUnorderedList')} aria-label="Liste" title="Liste">
					•
				</button>
				<button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => command('insertOrderedList')} aria-label="Nummerierte Liste" title="Nummerierte Liste">
					1.
				</button>
				<button type="button" onMouseDown={(event) => event.preventDefault()} onClick={link} aria-label="Link" title="Link">
					Link
				</button>
			</div>
			<div
				ref={editor}
				id={id}
				className="rich-text-area control"
				contentEditable
				role="textbox"
				aria-multiline="true"
				aria-labelledby={labelledBy}
				aria-describedby={describedBy}
				aria-invalid={invalid || undefined}
				suppressContentEditableWarning
				onInput={update}
				onBlur={update}
				onPaste={(event) => {
					// text only: the formatting of other pages is not the markup of the form
					event.preventDefault();
					document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
					update();
				}}
			/>
		</div>
	);
}
