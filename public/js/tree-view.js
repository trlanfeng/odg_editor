const TreeView = {
    container: null,
    selectedPath: null,
    showLines: false,
    onSelect: null,
    highlightedPaths: new Set(),

    init(container, onSelect) {
        this.container = container;
        this.onSelect = onSelect;
    },

    render(tree) {
        this.container.innerHTML = '';
        const rootEl = this.createNode(tree, 0);
        this.container.appendChild(rootEl);
    },

    createNode(node, depth) {
        const div = document.createElement('div');
        div.className = 'tree-node';

        const item = document.createElement('div');
        item.className = 'tree-node-item';
        item.dataset.path = node.path;

        const toggle = document.createElement('span');
        toggle.className = `tree-node-toggle ${node.hasChildren ? 'collapsed' : 'empty'}`;

        const icon = document.createElement('span');
        icon.className = `tree-node-icon ${getTagClass(node.tag)}`;
        icon.textContent = getTagIcon(node.tag);

        const name = document.createElement('span');
        name.className = 'tree-node-name';
        name.textContent = node.tag;

        const attrs = document.createElement('span');
        attrs.className = 'tree-node-attrs';
        attrs.textContent = formatAttrs(node.attrs);

        item.appendChild(toggle);
        item.appendChild(icon);
        item.appendChild(name);
        item.appendChild(attrs);
        div.appendChild(item);

        if (node.tag === 'draw:line') {
            div.dataset.isLine = 'true';
            if (!this.showLines) {
                div.classList.add('tree-filtered');
            }
        }

        if (this.highlightedPaths.has(node.path)) {
            item.classList.add('highlighted');
        }

        item.addEventListener('click', (e) => {
            e.stopPropagation();
            if (node.hasChildren) {
                this.toggle(div, toggle);
            }
            this.select(node.path);
        });

        if (node.hasChildren) {
            const children = document.createElement('div');
            children.className = 'tree-node-children';
            children.style.display = 'none';

            for (const child of node.children) {
                const childEl = this.createNode(child, depth + 1);
                children.appendChild(childEl);
            }

            div.appendChild(children);
        }

        return div;
    },

    toggle(nodeEl, toggleEl) {
        const childrenEl = nodeEl.querySelector(':scope > .tree-node-children');
        if (!childrenEl) return;

        const isExpanded = toggleEl.classList.contains('expanded');
        
        if (isExpanded) {
            toggleEl.classList.remove('expanded');
            toggleEl.classList.add('collapsed');
            childrenEl.style.display = 'none';
        } else {
            toggleEl.classList.remove('collapsed');
            toggleEl.classList.add('expanded');
            childrenEl.style.display = 'block';
        }
    },

    select(path, scrollToView = false) {
        const prev = this.container.querySelector('.tree-node-item.selected');
        if (prev) prev.classList.remove('selected');

        const el = this.container.querySelector(`[data-path="${path}"]`);
        if (el) {
            el.classList.add('selected');
            if (scrollToView) {
                setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
            }
        }

        this.selectedPath = path;
        if (this.onSelect) this.onSelect(path);
    },

    expandToPath(path) {
        const parts = path.split('/');
        let currentPath = '';
        
        for (let i = 0; i < parts.length - 1; i++) {
            currentPath = currentPath ? `${currentPath}/${parts[i]}` : parts[i];
            const item = this.container.querySelector(`[data-path="${currentPath}"]`);
            if (item) {
                const nodeEl = item.closest('.tree-node');
                const toggleEl = item.querySelector('.tree-node-toggle');
                if (nodeEl && toggleEl && toggleEl.classList.contains('collapsed')) {
                    this.toggle(nodeEl, toggleEl);
                }
            }
        }
    },

    toggleLines(show) {
        this.showLines = show;
        const lineNodes = this.container.querySelectorAll('[data-is-line="true"]');
        lineNodes.forEach(el => {
            el.classList.toggle('tree-filtered', !show);
        });
    },

    filter(query) {
        const allNodes = this.container.querySelectorAll('.tree-node');
        if (!query) {
            allNodes.forEach(n => n.style.display = '');
            return;
        }

        const lowerQuery = query.toLowerCase();
        allNodes.forEach(node => {
            const name = node.querySelector(':scope > .tree-node-item .tree-node-name');
            const path = node.querySelector(':scope > .tree-node-item')?.dataset.path || '';
            const match = (name?.textContent || '').toLowerCase().includes(lowerQuery) ||
                         path.toLowerCase().includes(lowerQuery);
            node.style.display = match ? '' : 'none';
        });
    },

    highlightPaths(paths) {
        // Clear previous highlights
        this.highlightedPaths.clear();
        this.container.querySelectorAll('.tree-node-item.highlighted').forEach(el => {
            el.classList.remove('highlighted');
        });

        // Set new highlights
        paths.forEach(path => {
            this.highlightedPaths.add(path);
            const item = this.container.querySelector(`[data-path="${path}"]`);
            if (item) {
                item.classList.add('highlighted');
                // Expand to show the node
                this.expandToPath(path);
                // Scroll to the node
                item.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        });
    },

    clearHighlights() {
        this.highlightedPaths.clear();
        this.container.querySelectorAll('.tree-node-item.highlighted').forEach(el => {
            el.classList.remove('highlighted');
        });
    },

    updateNode(path, newNodeData) {
        const existingItem = this.container.querySelector(`[data-path="${path}"]`);
        if (!existingItem) {
            // Node not found, fallback to full render
            return false;
        }

        const existingNode = existingItem.closest('.tree-node');
        if (!existingNode) {
            return false;
        }

        // Create new node element
        const newNode = this.createNode(newNodeData, newNodeData.depth || 0);
        
        // Preserve expand/collapse state
        const oldToggle = existingItem.querySelector('.tree-node-toggle');
        const newToggle = newNode.querySelector('.tree-node-toggle');
        if (oldToggle && newToggle) {
            if (oldToggle.classList.contains('expanded')) {
                newToggle.classList.remove('collapsed');
                newToggle.classList.add('expanded');
                const newChildren = newNode.querySelector(':scope > .tree-node-children');
                if (newChildren) {
                    newChildren.style.display = 'block';
                }
            }
        }

        // Preserve selection state
        if (existingItem.classList.contains('selected')) {
            newNode.querySelector('.tree-node-item').classList.add('selected');
        }

        // Preserve highlight state
        if (existingItem.classList.contains('highlighted')) {
            newNode.querySelector('.tree-node-item').classList.add('highlighted');
        }

        // Replace the old node
        existingNode.parentNode.replaceChild(newNode, existingNode);
        
        return true;
    },
};
