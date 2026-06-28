const API = {
    async uploadFile(file) {
        const formData = new FormData();
        formData.append('file', file);
        const res = await fetch('/api/xml/upload', {
            method: 'POST',
            body: formData,
        });
        return res.json();
    },

    async getTree() {
        const res = await fetch('/api/xml/tree');
        return res.json();
    },

    async getNode(path) {
        const res = await fetch(`/api/xml/node?path=${encodeURIComponent(path)}`);
        return res.json();
    },

    async updateNode(path, updates) {
        const res = await fetch('/api/xml/node', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path, updates }),
        });
        return res.json();
    },

    async mergeChildren(parentPath, indices, targetTag) {
        const res = await fetch('/api/xml/merge-children', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: parentPath, indices, targetTag }),
        });
        return res.json();
    },

    async searchNodes(query, tag) {
        const params = new URLSearchParams({ query });
        if (tag) params.append('tag', tag);
        const res = await fetch(`/api/xml/search?${params}`);
        return res.json();
    },

    async filterMultiSpan(minSpans) {
        const params = new URLSearchParams();
        if (minSpans) params.append('minSpans', minSpans);
        const res = await fetch(`/api/xml/filter-multi-span?${params}`);
        return res.json();
    },

    async getVisualFrames() {
        const res = await fetch('/api/xml/visual-frames');
        return res.json();
    },

    async duplicateNodes(paths) {
        const res = await fetch('/api/xml/duplicate-node', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ paths }),
        });
        return res.json();
    },

    async deleteNodes(paths) {
        const res = await fetch('/api/xml/delete-nodes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ paths }),
        });
        return res.json();
    },

    async getTemplates() {
        const res = await fetch('/api/templates');
        return res.json();
    },

    async updateTemplates(variables) {
        const res = await fetch('/api/templates', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ variables }),
        });
        return res.json();
    },

    async saveFile() {
        const res = await fetch('/api/xml/save', { method: 'POST' });
        return res;
    },
};
