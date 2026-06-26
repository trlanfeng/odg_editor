function getTagIcon(tag) {
    const icons = {
        'office:document-content': '📄',
        'draw:page': '📄',
        'draw:frame': '📦',
        'draw:text-box': '📝',
        'draw:image': '🖼️',
        'draw:line': '📏',
        'text:p': '📋',
        'text:span': '✏️',
        'style:style': '🎨',
        'office:automatic-styles': '🎨',
        'office:font-face-decls': '🔤',
    };
    return icons[tag] || '•';
}

function getTagClass(tag) {
    if (tag.includes('page')) return 'page';
    if (tag.includes('frame')) return 'frame';
    if (tag.includes('text-box')) return 'text-box';
    if (tag.includes('text:p') || tag.includes('paragraph')) return 'paragraph';
    if (tag.includes('text:span')) return 'span';
    if (tag.includes('image')) return 'image';
    if (tag.includes('line')) return 'line';
    if (tag.includes('style')) return 'style';
    return 'other';
}

function formatAttrs(attrs) {
    const parts = [];
    for (const [key, value] of Object.entries(attrs)) {
        const shortKey = key.split(':').pop();
        const displayValue = String(value).length > 30 ? String(value).substring(0, 30) + '...' : String(value);
        parts.push(`${shortKey}="${displayValue}"`);
    }
    return parts.join(' ');
}

function showNotification(message, type = 'info') {
    const existing = document.querySelector('.notification');
    if (existing) existing.remove();

    const el = document.createElement('div');
    el.className = `notification ${type}`;
    el.textContent = message;
    document.body.appendChild(el);

    setTimeout(() => el.remove(), 3000);
}

function parseUnitValue(value) {
    if (!value) return { num: 0, unit: 'cm' };
    const match = String(value).match(/^(-?[\d.]+)\s*(cm|mm|in|pt|px)?$/);
    if (!match) return { num: parseFloat(value) || 0, unit: 'cm' };
    return {
        num: parseFloat(match[1]),
        unit: match[2] || 'cm',
    };
}
